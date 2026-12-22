import type { Viewer } from "cesium";
import { REGIONS } from "../cityViews.ts";
import { LAUNCH_SITES } from "../launchSites.ts";
import { prepareCity, setCityLight, getCityLight, getCityStatus, type CityLight } from "./cityContext.ts";
import { CITY_STAGES, SHOW_CITIES } from "./cityStages.ts";
import { COUNTDOWN_SECONDS } from "./launchSequence.ts";
import { updateExperience } from "./experience.ts";
import type { FireworksOverlay } from "./FireworksOverlay.ts";
import { FIREWORK_STYLES } from "./physics.ts";
import { fireworkShot, TOUR_SECONDS, tourShot, type CityShot } from "./shots.ts";

/** What cinema mode plays, one place after another until it is left. */
export type CinemaProgram = "launch" | "fireworks" | "city";
export interface CinemaState { on: boolean; program: CinemaProgram; title: string; place: string }

let state: CinemaState = { on: false, program: "launch", title: "", place: "" };
const listeners = new Set<() => void>();
export const getCinema = () => state;
export function subscribeCinema(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(patch: Partial<CinemaState>) { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); }

const CURTAIN_MS = 900, DISSOLVE_MS = 850;
const TITLES: Record<CinemaProgram, string> = { launch: "虚拟发射", fireworks: "城市烟花", city: "城市巡礼" };

/** A copy of the picture just shown, fading out over the next one. */
class Dissolve {
  private readonly canvas = document.createElement("canvas");
  private readonly viewer: Viewer;
  constructor(viewer: Viewer) {
    this.viewer = viewer;
    this.canvas.className = "cinema-cut";
    viewer.container.append(this.canvas);
  }
  /** Call before the camera jumps. */
  cut(): void {
    const { scene, canvas } = this.viewer, context = this.canvas.getContext("2d");
    if (!context || !canvas.width) return;
    // A WebGL picture can only be read in the same task that drew it.
    scene.requestRender();
    scene.render(this.viewer.clock.currentTime);
    this.canvas.width = canvas.width;
    this.canvas.height = canvas.height;
    context.drawImage(canvas, 0, 0);
    this.canvas.getAnimations().forEach((animation) => animation.cancel());
    this.canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DISSOLVE_MS, easing: "ease-in-out", fill: "forwards" });
  }
  dispose(): void { this.canvas.remove(); }
}

/**
 * Cinema mode: full screen, nothing but the picture. It chooses the camera
 * angles (shots.ts), dissolves from one to the next, and goes to the next
 * place through black, where that place loads.
 */
export class Cinema {
  private readonly viewer: Viewer;
  private readonly overlay: FireworksOverlay;
  private readonly curtain = document.createElement("div");
  private dissolve: Dissolve | null = null;
  private index = 0;
  private round = 0;
  private frame = 0;
  private timer = 0;
  private run = 0;
  private clock = 0;
  private last = 0;
  private shot = -1;
  private light: CityLight = "day";
  private readonly unhook: () => void;

  constructor(viewer: Viewer, overlay: FireworksOverlay) {
    this.viewer = viewer;
    this.overlay = overlay;
    this.curtain.className = "cinema-curtain";
    this.unhook = overlay.onFinished(() => { if (state.on) this.next(); });
  }

  /** `place`: label of the city or launch site to begin with. */
  start(program: CinemaProgram, place: string): void {
    if (state.on || this.viewer.isDestroyed()) return;
    const places = this.places(program);
    this.index = Math.max(0, places.findIndex(({ label }) => label === place));
    this.round = 0;
    this.light = getCityLight();
    this.dissolve = new Dissolve(this.viewer);
    this.viewer.container.append(this.curtain);
    this.curtain.style.opacity = "0";
    publish({ on: true, program, title: TITLES[program], place: "" });
    this.open();
  }

  private places(program: CinemaProgram): readonly { label: string }[] {
    return program === "launch" ? LAUNCH_SITES : program === "fireworks" ? SHOW_CITIES : REGIONS;
  }

  /** On to the next place. */
  next(): void {
    if (!state.on) return;
    this.round++;
    // Each city gets one show in every style.
    if (state.program !== "fireworks" || this.round % FIREWORK_STYLES.length === 0) this.index = (this.index + 1) % this.places(state.program).length;
    this.open();
  }

  /** The next place, whatever is left of this one. */
  skip(): void {
    if (state.program === "fireworks") this.round += FIREWORK_STYLES.length - 1 - this.round % FIREWORK_STYLES.length;
    this.next();
  }

  private open(): void {
    const run = ++this.run, stays = state.program === "fireworks" && this.round % FIREWORK_STYLES.length > 0;
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.timer);
    if (stays) { this.begin(run); return; }
    this.fade(1);
    this.timer = window.setTimeout(() => this.begin(run), CURTAIN_MS);
  }

  private fade(to: 0 | 1): void {
    this.curtain.animate([{ opacity: getComputedStyle(this.curtain).opacity }, { opacity: to }], { duration: CURTAIN_MS, easing: "ease-in-out", fill: "forwards" });
  }

  private begin(run: number): void {
    if (run !== this.run || this.viewer.isDestroyed()) return;
    const { program } = state;
    this.shot = -1;
    this.clock = 0;
    this.last = 0;
    if (program === "launch") {
      const site = LAUNCH_SITES[this.index];
      publish({ place: site.label });
      updateExperience({ mode: "rocket", phase: "idle", altitude: 0, speed: 0, countdown: COUNTDOWN_SECONDS });
      setCityLight(this.round % 2 ? "night" : "day");
      this.overlay.launch({ label: site.label, latitude: site.latitude, longitude: site.longitude }, "bloom", "rocket", { cut: () => this.dissolve?.cut() });
      const { id } = LAUNCH_SITES[(this.index + 1) % LAUNCH_SITES.length];
      void fetch(`/data/launch-sites/${id}.json`).catch(() => undefined);
    } else if (program === "fireworks") {
      const city = SHOW_CITIES[this.index];
      publish({ place: city.label });
      updateExperience({ mode: "fireworks", phase: "idle" });
      this.overlay.launch(city, FIREWORK_STYLES[this.round % FIREWORK_STYLES.length], "fireworks", { cut: null });
      prepareCity(SHOW_CITIES[(this.index + 1) % SHOW_CITIES.length].city);
    } else {
      const { label, model } = REGIONS[this.index];
      publish({ place: label });
      setCityLight("day");
      this.overlay.viewCity({ id: model.id, latitude: model.lat, longitude: model.lon }, true);
      prepareCity(REGIONS[(this.index + 1) % REGIONS.length].model.id);
    }
    this.wait(run);
  }

  /** Behind the curtain until everything is there. */
  private wait(run: number): void {
    const since = performance.now(), check = () => {
      if (run !== this.run) return;
      this.steer();
      if (getCityStatus() === "loading" && performance.now() - since < 20_000) { this.frame = requestAnimationFrame(check); return; }
      if (Number(getComputedStyle(this.curtain).opacity) > 0) this.fade(0);
      this.last = 0;
      this.frame = requestAnimationFrame(this.step);
    };
    check();
  }

  private step = (time: number): void => {
    if (!state.on || this.viewer.isDestroyed()) return;
    this.frame = requestAnimationFrame(this.step);
    // A hidden tab must not skip ahead.
    if (this.last) this.clock += Math.min(0.25, (time - this.last) / 1000);
    this.last = time;
    this.steer();
    if (state.program === "city" && this.clock >= TOUR_SECONDS) this.next();
  };

  /** Cities are flown round here; a rocket's camera moves with the rocket (RocketOverlay.ts). */
  private steer(): void {
    const { program } = state;
    if (program === "launch") return;
    const id = program === "fireworks" ? SHOW_CITIES[this.index].city : REGIONS[this.index].model.id, stage = CITY_STAGES[id];
    const shot: CityShot = program === "fireworks" ? fireworkShot(stage, this.overlay.showTime, this.round) : tourShot(stage, this.clock);
    const key = shot.id + 10 * this.round;
    if (key !== this.shot) {
      if (this.shot >= 0 || (program === "fireworks" && this.round % FIREWORK_STYLES.length > 0)) this.dissolve?.cut();
      this.shot = key;
      if (program === "city") setCityLight(shot.night ? "night" : "day");
    }
    this.overlay.steer(shot.orbit);
  }

  /** Back to the ordinary page. */
  stop(): void {
    if (!state.on) return;
    this.run++;
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.timer);
    publish({ on: false });
    this.overlay.stop();
    this.overlay.steer(null);
    setCityLight(this.light);
    this.dissolve?.dispose();
    this.dissolve = null;
    this.curtain.getAnimations().forEach((animation) => animation.cancel());
    this.curtain.remove();
  }

  dispose(): void { this.stop(); this.unhook(); }
}
