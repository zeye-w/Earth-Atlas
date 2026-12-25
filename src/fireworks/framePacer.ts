import { Matrix4, type Viewer } from "cesium";
import { cityRenderSettings, currentRenderQuality, setCityMotionScale } from "../performance.ts";

/** Frames handed to the graphics card and not finished yet: one being drawn, one ready to follow. */
const MAX_WAITING = 2;
/** A frame that never reports back (a lost context) stops counting after this. */
const GIVE_UP_MS = 1_500;
/** No new picture for this long (or four frames, if that is longer than the first): the city stands still. */
const STILL_MIN_MS = 220, STILL_MS = 500;
const TARGET_FRAME_MS = 20, SLOW_FRAME_MS = 25, VERY_SLOW_FRAME_MS = 40, SAMPLE = 12;
const LOWEST_SCALE = 0.55;

/** Pictures of a resting view for what moves by itself in it: this often at the most, and taking no more than about half of the graphics card's time. */
const LIFE_MS = 33, LIFE_SHARE = 0.45;
/** A resting picture is finer and takes longer; past this it would stutter along, and the street stands still instead. */
const LIFE_SLOWEST_MS = 65, LIFE_TRIES = 4;

/** Decides when the next picture of a resting view is due, from how long the last ones took to draw; null once the card is too slow for it. */
export class LifePace {
  private slow = 0;
  /** The first pictures follow a change of resolution and say little. */
  private seen = 0;
  next(cost: number): number | null {
    if (++this.seen > 3) this.slow = cost > LIFE_SLOWEST_MS ? this.slow + 1 : 0;
    return this.slow >= LIFE_TRIES ? null : Math.max(LIFE_MS, Math.min(cost, 200) / LIFE_SHARE) - cost;
  }
}

/** Works out how far to lower the resolution while the city moves, from the time between frames. */
export class MotionScale {
  scale = 1;
  private count = 0;
  private total = 0;
  private held = false;

  /** `held`: a frame had to wait for the graphics card, so the display (perhaps a 30 Hz one) did not set the pace. True when the scale has changed. */
  add(milliseconds: number, held: boolean): boolean {
    this.count++;
    this.total += milliseconds;
    this.held ||= held;
    if (this.count < SAMPLE) return false;
    const average = this.total / this.count, slow = average > (this.held ? SLOW_FRAME_MS : VERY_SLOW_FRAME_MS);
    this.reset();
    if (!slow || this.scale <= LOWEST_SCALE) return false;
    // Drawing time goes with the number of pixels.
    this.scale = Math.max(LOWEST_SCALE, Math.floor(this.scale * Math.max(0.75, Math.sqrt(TARGET_FRAME_MS / average)) * 20) / 20);
    return true;
  }

  reset(): void { this.count = this.total = 0; this.held = false; }
}

/**
 * Even frames on a small graphics card. Cesium starts a frame at every screen
 * refresh; when the card needs longer than that, frames queue up for over a
 * second and the picture then freezes while they drain. Here a frame waits
 * until the card has nearly caught up, and while the city moves it is drawn at
 * the resolution the card can keep up with; standing still, finer than the
 * screen's own.
 */
export class FramePacer {
  /** Loading is over: frame times now say what the card can do. */
  measuring = false;
  /** Something moves in the view by itself (traffic): it goes on, if it can, while the view rests. */
  living = false;
  private readonly viewer: Viewer;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly waiting: Array<{ sync: WebGLSync; since: number }> = [];
  private motion = new MotionScale();
  private walking = false;
  private readonly removeListener: () => void;
  private skip = false;
  private held = false;
  private last = 0;
  private quick = 0;
  private stillTimer = 0;
  private pace = new LifePace();
  private tired = false;
  private lifeTimer = 0;
  private lifeFrame = false;
  private readonly seenFrom = new Matrix4();
  private applied: number | null = 1;
  private readonly rendering: string;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    // Cesium has the browser enlarge the picture in hard squares; here it is resized smoothly.
    this.rendering = viewer.canvas.style.imageRendering;
    viewer.canvas.style.imageRendering = "auto";
    const gl = (viewer.scene as unknown as { context?: { _gl?: WebGL2RenderingContext } }).context?._gl;
    this.gl = typeof gl?.fenceSync === "function" ? gl : null;
    const widget = viewer.cesiumWidget, { resize, render } = widget;
    // The widget's loop calls resize, then render. Both wait together: resizing alone would blank the picture.
    widget.resize = () => { this.skip = this.busy(); if (!this.skip) resize.call(widget); };
    widget.render = () => { const skip = this.skip; this.skip = false; if (!skip) render.call(widget); };
    const drawn = viewer.scene.postRender.addEventListener(() => this.drawn());
    this.removeListener = () => {
      drawn();
      delete (widget as { resize?: unknown }).resize;
      delete (widget as { render?: unknown }).render;
    };
  }

  /** Somebody walks in the streets: people and cars never rest there, so neither the resolution nor the pace changes when the walker does. */
  set afoot(on: boolean) {
    if (on === this.walking) return;
    this.walking = on; this.motion = new MotionScale(); this.quick = 0;
    window.clearTimeout(this.stillTimer); window.clearTimeout(this.lifeTimer);
    if (!this.viewer.isDestroyed()) this.viewer.scene.requestRender();
  }

  private busy(most = MAX_WAITING): boolean {
    const { gl, waiting } = this;
    if (!gl) return false;
    const now = performance.now();
    while (waiting.length && (gl.getSyncParameter(waiting[0].sync, gl.SYNC_STATUS) === gl.SIGNALED || now - waiting[0].since > GIVE_UP_MS)) gl.deleteSync(waiting.shift()!.sync);
    if (waiting.length < most) return false;
    this.held = true;
    return true;
  }

  /** The next picture of a resting view, once the last one is finished. */
  private live(since: number): void {
    window.clearTimeout(this.lifeTimer);
    if (!this.gl || this.tired || !this.living || this.viewer.isDestroyed()) return;
    const ask = () => { this.lifeFrame = true; this.viewer.scene.requestRender(); };
    const wait = () => {
      if (document.hidden) { this.lifeTimer = window.setTimeout(wait, 500); return; }
      if (since && this.busy(1)) { this.lifeTimer = window.setTimeout(wait, 5); return; }
      const next = since ? this.pace.next(performance.now() - since) : 0;
      if (next === null) this.tired = true; else this.lifeTimer = window.setTimeout(ask, next);
    };
    wait();
  }

  /** A frame has been handed over. */
  private drawn(): void {
    const { gl } = this, now = performance.now(), gap = now - this.last, view = this.viewer.camera?.viewMatrix;
    const moved = Boolean(view) && !Matrix4.equals(view, this.seenFrom), life = this.lifeFrame && !moved;
    if (view) Matrix4.clone(view, this.seenFrom);
    this.lifeFrame = false;
    this.last = now;
    const sync = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (gl && sync) { this.waiting.push({ sync, since: now }); gl.flush(); }
    window.clearTimeout(this.lifeTimer);
    if (this.walking && this.living) {
      window.clearTimeout(this.stillTimer);
      if (this.measuring && gap < STILL_MS && ++this.quick > 2) this.motion.add(gap, this.held);
      this.held = false;
      this.apply(this.motion.scale);
      this.viewer.scene.requestRender();
      return;
    }
    // The view rests: neither its resolution nor the measure of movement is touched.
    if (life) { this.held = false; this.live(now); return; }
    window.clearTimeout(this.stillTimer);
    this.stillTimer = window.setTimeout(() => { this.quick = 0; this.motion.reset(); if (this.measuring) { this.apply(null); this.live(0); } }, Math.min(STILL_MS, Math.max(STILL_MIN_MS, gap * 4)));
    // One picture now and then (the Sun moving on) is not movement.
    this.quick = gap < STILL_MS ? this.quick + 1 : 0;
    const held = this.held;
    this.held = false;
    if (this.quick < 2) return;
    if (this.measuring) this.motion.add(gap, held);
    this.apply(this.motion.scale);
  }

  /** `scale` as in setCityMotionScale. */
  private apply(scale: number | null): void {
    if (scale === this.applied || this.viewer.isDestroyed()) return;
    this.applied = scale;
    setCityMotionScale(scale);
    this.viewer.resolutionScale = cityRenderSettings(currentRenderQuality(), window.devicePixelRatio).resolutionScale;
    this.viewer.scene.requestRender();
  }

  dispose(): void {
    window.clearTimeout(this.stillTimer);
    window.clearTimeout(this.lifeTimer);
    setCityMotionScale(1);
    if (this.viewer.isDestroyed()) return;
    this.apply(1);
    this.viewer.canvas.style.imageRendering = this.rendering;
    this.removeListener();
    for (const { sync } of this.waiting.splice(0)) this.gl?.deleteSync(sync);
  }
}
