import { boatPlaces, lampPlaces } from "./cityFurniture.ts";
import { buildNet } from "./cityTraffic.ts";
import type { StreetThings } from "./cityStreets.ts";
import { outpostOf } from "./landmarks/index.ts";
import { buildMesh, landmarkBlocks, landmarkFaces, type MeshChunk } from "./cityMesh.ts";
import { checkPlan, drawHeights, drawLight, drawPlan, emptyPlan, plantTrees, roofLevels, type CityPlan, type PlanWindow, type Tree } from "./cityPlan.ts";

/** Loads a city's plan, builds its buildings, then draws its ground, its light again whenever the Sun has moved, and a finer piece of both around the point looked at. */
export type PlanRequest = { type: "plan"; url: string | null; size: number; trees: number; reach: number; lamps: number } | { type: "light"; shadow: readonly [number, number] | null }
  | { type: "detail"; window: PlanWindow; size: number; shadow: readonly [number, number] | null };
export type PlanReply = { type: "buildings"; chunks: MeshChunk[] } | { type: "plan"; half: number; base: string | null; ground: ImageBitmap; heights: ImageBitmap; outpost: [number, number, number] | null; trees: Tree[]; roofs: Uint8Array } | { type: "light"; light: ImageBitmap }
  | { type: "detail"; window: PlanWindow; ground: ImageBitmap; light: ImageBitmap } | { type: "streets"; things: StreetThings } | { type: "error"; message: string };

const post = (reply: PlanReply, transfer: Transferable[] = []) => (self as unknown as { postMessage(message: PlanReply, transfer: Transferable[]): void }).postMessage(reply, transfer);
/** How far from the centre cars drive and street lamps stand. */
const STREETS_REACH_M = 2_600, LAMPS_REACH_M = 1_700;
let trees: Tree[] = [];
let plan: CityPlan | null = null, size = 4096;

self.onmessage = async (event: MessageEvent<PlanRequest>) => {
  const request = event.data;
  try {
    if (request.type === "plan") {
      if (request.url) {
        const response = await fetch(request.url);
        if (!response.ok) throw new Error("City plan HTTP " + response.status);
        plan = checkPlan(await response.json() as CityPlan);
      } else plan = emptyPlan();
      size = request.size;
      const chunks = buildMesh(plan, request.reach, true);
      post({ type: "buildings", chunks }, chunks.flatMap((chunk) => [chunk.vertices, chunk.indices.buffer as ArrayBuffer]));
      const ground = drawPlan(plan, size).transferToImageBitmap(), roofs = roofLevels(plan), heights = drawHeights(plan, size / 2, landmarkBlocks(plan), landmarkFaces(plan)).transferToImageBitmap();
      trees = plantTrees(plan, request.trees, request.reach);
      post({ type: "plan", half: plan.half, base: plan.ground ?? null, ground, heights, outpost: outpostOf(plan, request.reach), trees, roofs }, [ground, heights, roofs.buffer as ArrayBuffer]);
      if (!plan.ground) {
        const things = { net: buildNet(plan, STREETS_REACH_M), lamps: lampPlaces(plan, request.lamps, LAMPS_REACH_M), boats: boatPlaces(plan, 40, request.reach) };
        post({ type: "streets", things }, [things.lamps.buffer as ArrayBuffer, things.boats.buffer as ArrayBuffer]);
      }
    } else if (plan && request.type === "detail") {
      const ground = drawPlan(plan, request.size, request.window).transferToImageBitmap(), light = drawLight(plan, request.size / 2, request.shadow, request.window, trees).transferToImageBitmap();
      post({ type: "detail", window: request.window, ground, light }, [ground, light]);
    } else if (plan && request.type === "light") {
      const light = drawLight(plan, size / 2, request.shadow, undefined, trees).transferToImageBitmap();
      post({ type: "light", light }, [light]);
    }
  } catch (error) {
    post({ type: "error", message: String(error) });
  }
};
