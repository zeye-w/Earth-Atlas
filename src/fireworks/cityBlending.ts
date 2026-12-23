import type { Scene } from "cesium";

/**
 * Cesium blends translucent surfaces with three passes over the whole screen
 * in every frame, whether or not anything is translucent. Skipped, translucent
 * things are drawn back to front instead.
 *
 * The scene asks `isSupported()`, calls `update()` and `clear()`, then asks
 * again whether to blend: only that second answer becomes no. The object stays
 * in place because translucent commands made meanwhile prepare their blended
 * form through it and need it when blending is back. None of this is in
 * Cesium's types; tests/cityBlending.test.mjs checks the order.
 */
interface Blending { isSupported(): boolean; update(...args: unknown[]): void; clear(...args: unknown[]): void; _numSamples?: number }

export function skipBlending(scene: Scene, skip: boolean): void {
  const blending = (scene as unknown as { _defaultView?: { oit?: Blending } })._defaultView?.oit;
  if (!blending || Object.hasOwn(blending, "isSupported") === skip) return;
  if (!skip) {
    for (const name of ["isSupported", "update", "clear"] as const) delete (blending as Partial<Blending>)[name];
    // Its framebuffers hold the depth texture of the time before. The city changes the resolution, which replaces that
    // texture, but back at the old size Cesium sees no difference: a new sample count makes it build them again.
    // Without this nothing translucent (aurora, satellites, orbits) was drawn after a visit to a city.
    blending._numSamples = undefined;
    return;
  }
  const supported = blending.isSupported;
  let refuse = false;
  blending.update = () => { refuse = true; };
  blending.clear = () => undefined;
  blending.isSupported = () => {
    if (refuse) { refuse = false; return false; }
    return supported.call(blending);
  };
}
