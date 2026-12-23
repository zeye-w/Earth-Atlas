/**
 * "Browse full screen". Where the browser lets a page have the whole screen,
 * it does; iPhones and the browsers inside other apps do not, so there the
 * page clears away everything but the picture instead ("page").
 */
export type FullscreenMode = "off" | "screen" | "page";
type Doc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type Root = HTMLElement & { webkitRequestFullscreen?: () => void };

let cleared = false;
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((listener) => listener());
/** A browser may accept the request and then do nothing. */
const ANSWER_MS = 900;

const filled = (): boolean => typeof document !== "undefined" && Boolean(document.fullscreenElement ?? (document as Doc).webkitFullscreenElement);
export const getFullscreen = (): FullscreenMode => filled() ? "screen" : cleared ? "page" : "off";

function changed() {
  // The real thing came after all.
  if (filled()) cleared = false;
  publish();
}
export function subscribeFullscreen(listener: () => void): () => void {
  if (!listeners.size) for (const name of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(name, changed);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) for (const name of ["fullscreenchange", "webkitfullscreenchange"]) document.removeEventListener(name, changed);
  };
}

let asked = 0;
export function enterFullscreen(): void {
  const root = document.documentElement as Root, mine = ++asked;
  const instead = () => { if (mine === asked && !filled() && !cleared) { cleared = true; publish(); } };
  const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
  if (!request) { instead(); return; }
  try { void Promise.resolve(request.call(root)).catch(instead); } catch { instead(); return; }
  globalThis.setTimeout(instead, ANSWER_MS);
}

export function leaveFullscreen(): void {
  asked++;
  if (filled()) {
    const doc = document as Doc;
    if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => undefined); else doc.webkitExitFullscreen?.();
  }
  if (cleared) { cleared = false; publish(); }
}

/** An iPhone or iPad page that still has the browser's bars around it: from the home screen it would not. */
export function homeScreenHelps(): boolean {
  const { userAgent, platform, maxTouchPoints } = navigator;
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  return apple && !window.matchMedia("(display-mode: standalone)").matches && !(navigator as Navigator & { standalone?: boolean }).standalone;
}
