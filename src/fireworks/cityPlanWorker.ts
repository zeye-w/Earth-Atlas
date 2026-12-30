import { festivePlaces, type FestivePlaces } from "./cityFestival.ts";
import { withKnownHeights } from "../knownHeights.ts";
import { festiveTowers } from "./festiveTowers.ts";
import { styleOf } from "./cityStyle.ts";
import { boatPlaces, lampPlaces } from "./cityFurniture.ts";
import { streetSet, type StreetSet } from "./streetPlaces.ts";
import { WALK_REACH_M, walkGrid, type WalkGrid } from "./walkGrid.ts";
import { buildNet } from "./cityTraffic.ts";
import type { StreetThings } from "./cityStreets.ts";
import { outpostOf } from "./landmarks/index.ts";
import { buildMesh, landmarkBlocks, landmarkFaces, type MeshChunk } from "./cityMesh.ts";
import { villageRoads } from "./mountains.ts";
import { coverImage, readTerrain, reliefImage, shadeImage, terrainMesh, type Terrain, type TerrainChunk, type TerrainImage } from "./terrain.ts";
import { checkPlan, drawHeights, drawLight, drawMap, drawPlan, emptyPlan, plantTrees, roofLevels, type CityPlan, type PlanWindow, type Tree } from "./cityPlan.ts";

/** Loads a city's plan, builds its buildings, then draws its ground, its light again whenever the Sun has moved, and a finer piece of both around the point looked at. */
export type PlanRequest = { type: "plan"; url: string | null; terrain?: string; size: number; trees: number; reach: number; lamps: number } | { type: "light"; shadow: readonly [number, number] | null }
  | { type: "detail"; window: PlanWindow; size: number; shadow: readonly [number, number] | null } | { type: "festival"; wished: readonly [number, number] } | { type: "sun"; sun: readonly [number, number, number] } | { type: "walk" } | { type: "map"; window: PlanWindow; size: number };
export type PlanReply = { type: "buildings"; chunks: MeshChunk[]; look: number; green: number } | { type: "plan"; half: number; base: string | null; ground: ImageBitmap; heights: ImageBitmap; outpost: [number, number, number] | null; trees: Tree[]; roofs: Uint8Array } | { type: "light"; light: ImageBitmap }
  | { type: "detail"; window: PlanWindow; ground: ImageBitmap; light: ImageBitmap } | { type: "streets"; things: StreetThings } | { type: "terrain"; terrain: Terrain; chunks: TerrainChunk[]; relief: TerrainImage[]; cover: TerrainImage[] } | { type: "festival"; places: FestivePlaces } | { type: "shade"; shades: TerrainImage[] } | { type: "walk"; grid: WalkGrid; set: StreetSet } | { type: "map"; window: PlanWindow; picture: ImageBitmap; landmark: CityPlan["landmark"] } | { type: "error"; message: string };

const post = (reply: PlanReply, transfer: Transferable[] = []) => (self as unknown as { postMessage(message: PlanReply, transfer: Transferable[]): void }).postMessage(reply, transfer);
/** How far from the centre cars drive and street lamps stand. */
const STREETS_REACH_M = 2_600, LAMPS_REACH_M = 1_700;
let trees: Tree[] = [];
let plan: CityPlan | null = null, size = 4096, terrain: Terrain | null = null;

/** A file that is gzip by itself, unless the server has said so and the browser has unpacked it already. */
async function unzipped(file: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(file, 0, 2);
  return a === 0x1f && b === 0x8b ? new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : file;
}

self.onmessage = async (event: MessageEvent<PlanRequest>) => {
  const request = event.data;
  try {
    if (request.type === "plan") {
      if (request.url) {
        const mountains = request.terrain ? fetch(request.terrain) : null;
        mountains?.catch(() => undefined);
        const response = await fetch(request.url);
        if (!response.ok) throw new Error("City plan HTTP " + response.status);
        plan = checkPlan(await response.json() as CityPlan);
        const { longitude, latitude } = plan as CityPlan & { longitude?: number; latitude?: number };
        if (longitude !== undefined && latitude !== undefined) withKnownHeights(plan, longitude, latitude);
        if (mountains) {
          const file = await mountains;
          if (!file.ok) throw new Error("Terrain HTTP " + file.status);
          const read = readTerrain(await unzipped(await file.arrayBuffer()));
          terrain = read.terrain;
          plan.alpine = true;
          plan.roads = villageRoads(plan);
          const chunks = terrainMesh(terrain), relief = terrain.levels.map(reliefImage), cover = terrain.levels.map((level, i) => coverImage(read.covers[i], level.nodes));
          post({ type: "terrain", terrain, chunks, relief, cover }, [...chunks.flatMap(({ vertices, indices }) => [vertices.buffer as ArrayBuffer, indices.buffer as ArrayBuffer]), ...[...relief, ...cover].map(({ pixels }) => pixels.buffer as ArrayBuffer)]);
        }
      } else plan = emptyPlan();
      size = request.size;
      const chunks = buildMesh(plan, request.reach, true, terrain);
      post({ type: "buildings", chunks, look: styleOf(plan).look, green: plan.ground ? 0 : styleOf(plan).green }, chunks.flatMap((chunk) => [chunk.vertices, chunk.indices.buffer as ArrayBuffer, ...(chunk.ground ? [chunk.ground.buffer as ArrayBuffer] : [])]));
      const ground = drawPlan(plan, size).transferToImageBitmap(), roofs = roofLevels(plan), heights = drawHeights(plan, size / 2, landmarkBlocks(plan), landmarkFaces(plan)).transferToImageBitmap();
      trees = plantTrees(plan, request.trees, request.reach);
      post({ type: "plan", half: plan.half, base: plan.ground ?? null, ground, heights, outpost: outpostOf(plan, request.reach), trees, roofs }, [ground, heights, roofs.buffer as ArrayBuffer]);
      if (!plan.ground) {
        const things = { net: buildNet(plan, STREETS_REACH_M, true), ...(plan.raised?.length ? { paths: buildNet(plan, STREETS_REACH_M) } : {}), lamps: lampPlaces(plan, request.lamps, LAMPS_REACH_M), boats: boatPlaces(plan, 40, request.reach) };
        post({ type: "streets", things }, [things.lamps.buffer as ArrayBuffer, things.boats.buffer as ArrayBuffer]);
      }
    } else if (request.type === "festival") {
      if (!plan || plan.ground) return;
      const places = festivePlaces(plan, request.wished, terrain), towers = terrain ? undefined : festiveTowers(plan, places.spot);
      post({ type: "festival", places: { ...places, towers } }, [places.strings, places.stalls, ...Object.values(towers ?? {})].map(({ buffer }) => buffer as ArrayBuffer));
    } else if (request.type === "walk") {
      if (!plan) return;
      const grid = walkGrid(plan), set = streetSet(plan, WALK_REACH_M + 60, trees);
      post({ type: "walk", grid, set }, [grid.bits.buffer as ArrayBuffer, ...Object.values(set).map(({ buffer }) => buffer as ArrayBuffer)]);
    } else if (request.type === "map") {
      if (!plan) return;
      const picture = drawMap(plan, request.size, request.window).transferToImageBitmap();
      post({ type: "map", window: request.window, picture, landmark: plan.landmark }, [picture]);
    } else if (request.type === "sun") {
      if (!terrain) return;
      const shades = terrain.levels.map((level) => shadeImage(terrain!, level, request.sun));
      post({ type: "shade", shades }, shades.map(({ pixels }) => pixels.buffer as ArrayBuffer));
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
