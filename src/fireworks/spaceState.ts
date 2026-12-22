import { SHOW_CITIES } from "./cityStages.ts";
import { planError, type SpaceSite } from "./spacePlan.ts";
/** Fireworks belong to the listed cities, here as in the city shows. */
function fireworksIn(id: string): SpaceSite {
  const { label, longitude, latitude } = SHOW_CITIES.find(({ city }) => city === id)!;
  return { label, longitude, latitude, kind: "fireworks" };
}
let snapshot: {
  sites: SpaceSite[]; relay: boolean; tilt: number; zoom: number; heading: number; reset: number;
  phase: "idle" | "flying" | "playing" | "complete"; elapsed: number; message: string;
} = {
  sites: [
    fireworksIn("beijing"),
    // Rockets rise only from real launch pads (src/launchSites.ts): Wenchang.
    { label: "文昌", longitude: 110.951, latitude: 19.6145, kind: "rocket" },
    fireworksIn("tokyo"),
  ],
  relay: false, tilt: 20, zoom: 1.15, heading: 0, reset: 0, phase: "idle", elapsed: 0, message: "",
};
const listeners = new Set<() => void>();
export const getSpaceState = () => snapshot;
export function subscribeSpace(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function updateSpace(patch: Partial<typeof snapshot>) { snapshot = { ...snapshot, ...patch }; listeners.forEach(listener => listener()); }
export function addSpaceSite(site: SpaceSite) {
  const error = planError([...snapshot.sites, site]);
  if (error) { updateSpace({ message: error }); return; }
  updateSpace({ sites: [...snapshot.sites, site], message: "" });
}
