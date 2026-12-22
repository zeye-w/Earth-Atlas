/**
 * When the moving layers (aurora, satellites, aircraft…) rest although they are
 * switched on: in the far view (src/farView.ts), and in the 3D city view, where
 * they are out of sight but each of their updates would redraw the whole city.
 * Layers keep their data, so coming back is immediate.
 */
import { isFarView, onFarView } from "./farView.ts";

let city = false;
const listeners = new Set<(paused: boolean) => void>();

/** The 3D city view is on screen, or being flown to. */
export const cityFocused = (): boolean => city;

export const layersPaused = (): boolean => city || isFarView();

export function setCityFocus(value: boolean): void {
  const before = layersPaused();
  city = value;
  if (layersPaused() !== before) for (const listener of listeners) listener(layersPaused());
}

export function onLayersPaused(listener: (paused: boolean) => void): () => void {
  const offFar = onFarView(() => listener(layersPaused()));
  listeners.add(listener);
  return () => { offFar(); listeners.delete(listener); };
}
