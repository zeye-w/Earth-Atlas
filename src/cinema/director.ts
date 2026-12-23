import type { Viewer } from "cesium";
import { REGIONS } from "../cityViews.ts";
import { CITY_STAGES, SHOW_CITIES } from "../fireworks/cityStages.ts";
import { getCityLight, getCitySeason, getCityStatus, getCityWeather, prepareCity, setCityLight, setCitySeason, setCityWeather, type CityLight } from "../fireworks/cityContext.ts";
import type { CitySeason, CityWeather, Season } from "../fireworks/cityWeather.ts";
import { updateExperience } from "../fireworks/experience.ts";
import type { FireworksOverlay } from "../fireworks/FireworksOverlay.ts";
import { COUNTDOWN_SECONDS } from "../fireworks/launchSequence.ts";
import { FIREWORK_STYLES } from "../fireworks/physics.ts";
import { fireworkShot, TOUR_SECONDS, tourShot, type CityShot } from "../fireworks/shots.ts";
import { LAUNCH_SITES } from "../launchSites.ts";
import { FILM, PLANET_ROUNDS, type Scene, type Topic } from "./film.ts";
import type { Pose } from "./poses.ts";

export interface CinemaState { on: boolean; topic: Topic; label: string; title: string; note: string; credit: string; index: number }

let state: CinemaState = { on: false, topic: "dawn", label: "", title: "", note: "", credit: "", index: 0 };
const listeners = new Set<() => void>();
export const getCinema = () => state;
export function subscribeCinema(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(patch: Partial<CinemaState>) { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); }

/** The page the film is made from (useFilmSet.ts): it switches the layers and knows whether their data has come. */
export interface FilmSet {
  /** Remembers the page as it is and clears it for the film. */
  open(): void;
  /** Only this scene's layers. */
  dress(scene: Scene): void;
  /** "missing": there is nothing to show (no storm right now, a source that is down). */
  ready(scene: Scene): "ready" | "loading" | "missing";
  /** The camera `t` (0 to 1) through the scene; null while it cannot be told yet. */
  pose(scene: Scene, t: number, round: number): Pose | null;
  /** The page as it was. */
  close(): void;
}

const CURTAIN_MS = 900, DISSOLVE_MS = 1_300, CUT_MS = 850;
/** A scene's layers get this long to come up behind the last picture, then the curtain falls. */
const SETTLE_MS = 700, HOLD_MS = 2_600;
/** After this a scene without its data is left out; one with data starts even if the ground is still sharpening. */
const GIVE_UP_MS = 12_000, TILES_MS = 5_000;

/** A copy of the picture just shown, fading out over the next one. */
class Dissolve {
  private readonly canvas = document.createElement("canvas");
  private readonly viewer: Viewer;
  constructor(viewer: Viewer) {
    this.viewer = viewer;
    this.canvas.className = "cinema-cut";
    viewer.container.append(this.canvas);
  }
  private copy(): boolean {
    const { scene, canvas } = this.viewer, context = this.canvas.getContext("2d");
    if (!context || !canvas.width) return false;
    // A WebGL picture can only be read in the same task that drew it.
    scene.requestRender();
    scene.render(this.viewer.clock.currentTime);
    this.canvas.width = canvas.width;
    this.canvas.height = canvas.height;
    context.drawImage(canvas, 0, 0);
    this.canvas.getAnimations().forEach((animation) => animation.cancel());
    return true;
  }
  /** Call before the camera jumps. */
  cut(): void {
    if (this.copy()) this.canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CUT_MS, easing: "ease-in-out", fill: "forwards" });
  }
  /** Keeps the picture, drifting on slowly, while the next scene is set up behind it. */
  hold(): void {
    if (this.copy()) this.canvas.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 1, transform: "scale(1.09)" }], { duration: 5_000, easing: "ease-out", fill: "forwards" });
  }
  release(): void {
    const { transform } = getComputedStyle(this.canvas);
    this.canvas.getAnimations().forEach((animation) => animation.cancel());
    this.canvas.animate([{ opacity: 1, transform }, { opacity: 0, transform }], { duration: DISSOLVE_MS, easing: "ease-in-out", fill: "forwards" });
  }
  clear(): void { this.canvas.getAnimations().forEach((animation) => animation.cancel()); }
  dispose(): void { this.canvas.remove(); }
}

/**
 * Cinema mode: one film through the whole site (film.ts) in full screen, scene
 * after scene until it is left. Scenes over the globe and in space dissolve
 * into each other; to and from the 3D cities and launch pads, where the whole
 * surroundings change, a black curtain falls and opens again.
 */
export class Cinema {
  private readonly viewer: Viewer;
  private readonly overlay: FireworksOverlay;
  private readonly curtain = document.createElement("div");
  private dissolve: Dissolve | null = null;
  private set: FilmSet | null = null;
  private index = 0;
  private round = 0;
  /** Which of a city's fireworks shows is on. */
  private take = 0;
  private frame = 0;
  private timer = 0;
  private run = 0;
  private clock = 0;
  private last = 0;
  private shot = -1;
  /** Where the curtain is or is moving to. */
  private closing: 0 | 1 = 0;
  private onStage = false;
  private playing = false;
  private light: CityLight = "day";
  private weather: CityWeather = "live";
  private season: CitySeason = "live";
  private readonly unhook: () => void;

  constructor(viewer: Viewer, overlay: FireworksOverlay) {
    this.viewer = viewer;
    this.overlay = overlay;
    this.curtain.className = "cinema-curtain";
    this.unhook = overlay.onFinished(() => { if (state.on && this.onStage) this.finished(); });
  }

  start(set: FilmSet): void {
    if (state.on || this.viewer.isDestroyed()) return;
    this.set = set;
    this.index = this.round = this.take = 0;
    this.onStage = this.playing = false;
    this.closing = 0;
    this.light = getCityLight();
    this.weather = getCityWeather();
    this.season = getCitySeason();
    this.dissolve = new Dissolve(this.viewer);
    this.viewer.container.append(this.curtain);
    this.curtain.style.opacity = "0";
    this.viewer.camera.cancelFlight();
    set.open();
    publish({ on: true, title: "", note: "", label: "", credit: "", topic: FILM[0].topic, index: 0 });
    this.open(true);
  }

  private get scene(): Scene { return FILM[this.index]; }

  /** On to the next scene. */
  next(): void {
    if (!state.on) return;
    this.take = 0;
    this.index = (this.index + 1) % FILM.length;
    if (this.index === 0) this.round++;
    this.open(false);
  }

  /** A launch or a fireworks show has ended by itself; a city gets one show in every style. */
  private finished(): void {
    if (this.scene.topic !== "fireworks") { this.next(); return; }
    if (++this.take >= FIREWORK_STYLES.length) { this.next(); return; }
    const run = ++this.run;
    cancelAnimationFrame(this.frame);
    this.begin(run);
  }

  private open(first: boolean): void {
    const run = ++this.run, stage = this.scene.shot === "stage";
    // The reel moves on at once; the caption follows with the picture.
    publish({ index: this.index });
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.timer);
    // From one view of the globe to another: through the last picture. A scene skipped before it was seen has none.
    if (!first && !stage && !this.onStage && this.playing) { this.playing = false; this.dissolve?.hold(); this.begin(run); return; }
    this.playing = false;
    this.fade(1);
    this.timer = window.setTimeout(() => this.begin(run), CURTAIN_MS);
  }

  private fade(to: 0 | 1): void {
    if (to === this.closing) return;
    this.closing = to;
    const { opacity } = getComputedStyle(this.curtain);
    this.curtain.animate([{ opacity }, { opacity: to }], { duration: CURTAIN_MS, easing: "ease-in-out", fill: "forwards" });
  }

  private begin(run: number): void {
    if (run !== this.run || this.viewer.isDestroyed()) return;
    const { scene, round } = this;
    this.shot = -1;
    this.clock = 0;
    this.last = 0;
    if (scene.shot !== "stage") {
      if (this.onStage) {
        this.onStage = false;
        this.overlay.stop();
        this.overlay.steer(null);
        this.overlay.clearBackdrop();
      }
      this.set?.dress(scene);
      this.prepare();
      this.wait(run);
      return;
    }
    if (this.take === 0) {
      this.set?.dress(scene);
      if (this.onStage) this.overlay.steer(null);
    }
    this.onStage = true;
    this.dissolve?.clear();
    if (scene.topic === "launch") {
      const site = LAUNCH_SITES[round % LAUNCH_SITES.length];
      this.caption(site.label, "虚拟发射");
      updateExperience({ mode: "rocket", phase: "idle", altitude: 0, speed: 0, countdown: COUNTDOWN_SECONDS });
      setCityLight(round % 2 ? "night" : "day");
      this.overlay.launch({ label: site.label, latitude: site.latitude, longitude: site.longitude }, "bloom", "rocket", { cut: () => this.dissolve?.cut() });
    } else if (scene.topic === "fireworks") {
      const city = showCity(round);
      this.caption(city.label, "城市烟花");
      updateExperience({ mode: "fireworks", phase: "idle" });
      this.overlay.launch(city, FIREWORK_STYLES[(this.take + round) % FIREWORK_STYLES.length], "fireworks", { cut: null });
    } else {
      const { label, model } = REGIONS[round % REGIONS.length];
      this.caption(label, "城市巡礼");
      setCityLight("day");
      const [weather, season] = CITY_ROUNDS[round % CITY_ROUNDS.length];
      setCityWeather(weather);
      setCitySeason(season);
      this.overlay.viewCity({ id: model.id, latitude: model.lat, longitude: model.lon }, true);
    }
    this.prepare();
    this.wait(run);
  }

  private caption(title: string, note: string): void {
    const { topic, label, credit } = this.scene;
    publish({ topic, label, title, note, credit: credit ?? "" });
  }

  /** The next city or launch site comes over the network while something else is on. */
  private prepare(): void {
    for (let ahead = 1; ahead <= 3; ahead++) {
      const at = this.index + ahead, { topic } = FILM[at % FILM.length], round = this.round + (at >= FILM.length ? 1 : 0);
      if (topic === "city") prepareCity(REGIONS[round % REGIONS.length].model.id);
      else if (topic === "fireworks") prepareCity(showCity(round).city);
      else if (topic === "launch") void fetch(`/data/launch-sites/${LAUNCH_SITES[round % LAUNCH_SITES.length].id}.json`).catch(() => undefined);
    }
  }

  /** Behind the last picture or the curtain until everything is there. */
  private wait(run: number): void {
    const since = performance.now(), { scene } = this, check = () => {
      if (run !== this.run || this.viewer.isDestroyed()) return;
      this.steer();
      const waited = performance.now() - since;
      if (scene.shot === "stage") {
        if (getCityStatus() === "loading" && waited < 20_000) { this.frame = requestAnimationFrame(check); return; }
      } else {
        this.viewer.scene.requestRender();
        const status = waited < SETTLE_MS ? "loading" : this.set?.ready(scene) ?? "missing";
        if (status === "missing" || (status === "loading" && waited > GIVE_UP_MS)) { this.next(); return; }
        if (status === "loading" || (!this.viewer.scene.globe.tilesLoaded && waited < TILES_MS)) {
          if (waited > HOLD_MS) this.fade(1);
          this.frame = requestAnimationFrame(check);
          return;
        }
        const planet = PLANET_ROUNDS[this.round % PLANET_ROUNDS.length];
        if (scene.topic === "planet") this.caption(planet.title, planet.note); else this.caption(scene.title, scene.note);
      }
      // Under a closed curtain the last picture has done its part.
      if (Number(getComputedStyle(this.curtain).opacity) >= 1) this.dissolve?.clear(); else if (scene.shot !== "stage") this.dissolve?.release();
      this.fade(0);
      this.playing = true;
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
    const { topic, shot, seconds } = this.scene;
    if (shot === "stage" ? topic === "city" && this.clock >= TOUR_SECONDS : this.clock >= seconds) this.next();
  };

  /** A rocket's camera moves with the rocket (RocketOverlay.ts); every other one is moved here. */
  private steer(): void {
    const { scene, round, viewer } = this;
    if (scene.shot !== "stage") {
      // The mouse has no hold on the camera while the film moves it.
      viewer.scene.screenSpaceCameraController.enableInputs = false;
      const pose = this.set?.pose(scene, this.clock / scene.seconds, round);
      if (pose) viewer.camera.setView({ destination: pose.destination, orientation: { direction: pose.direction, up: pose.up } });
      return;
    }
    if (scene.topic === "launch") return;
    const fireworks = scene.topic === "fireworks", id = fireworks ? showCity(round).city : REGIONS[round % REGIONS.length].model.id, stage = CITY_STAGES[id];
    const shot: CityShot = fireworks ? fireworkShot(stage, this.overlay.showTime, this.take + round) : tourShot(stage, this.clock);
    if (shot.id !== this.shot) {
      if (this.shot >= 0 || this.take > 0) this.dissolve?.cut();
      this.shot = shot.id;
      if (!fireworks) setCityLight(shot.light ?? "day");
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
    this.overlay.clearBackdrop();
    setCityLight(this.light);
    setCityWeather(this.weather);
    setCitySeason(this.season);
    this.dissolve?.dispose();
    this.dissolve = null;
    this.curtain.getAnimations().forEach((animation) => animation.cancel());
    this.curtain.remove();
    if (!this.viewer.isDestroyed()) {
      this.viewer.scene.screenSpaceCameraController.enableInputs = true;
      this.set?.close();
    }
    this.set = null;
  }

  dispose(): void { this.stop(); this.unhook(); }
}

/** The city tour as it is there now, then through the year. */
const CITY_ROUNDS: readonly (readonly [CityWeather, "live" | Season])[] = [["live", "live"], ["clear", "autumn"], ["rain", "summer"], ["snow", "winter"], ["fog", "spring"]];

/** Another city than the round's tour, which has just been seen. */
export const showCity = (round: number) => SHOW_CITIES[(round + 3) % SHOW_CITIES.length];
