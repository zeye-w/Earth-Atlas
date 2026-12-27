import { landmarkChunks } from "./worldLandmarkMesh.ts";
import { surfaceMesh, terrainGrid } from "./worldTerrain.ts";
import type { Terrain } from "./fireworks/terrain.ts";
import { decodeCity } from "./worldCityData.ts";
import { tileCentre, type Tile } from "./worldBuildings.ts";
import { buildMesh, type MeshChunk } from "./fireworks/cityMesh.ts";
import { drawMap, drawHeights } from "./fireworks/cityPlan.ts";

export interface CityPacket { tile: Tile; chunks: MeshChunk[]; map: ImageBitmap; heights?: ImageBitmap; terrain?: Terrain; surface?: ReturnType<typeof surfaceMesh>; clearance?: Uint8ClampedArray }
self.onmessage = async ({data}: MessageEvent<{tile: Tile; bytes: ArrayBuffer; dem?: Blob; detail: boolean}>) => {
  const {tile,bytes,detail} = data;
  try {
    const {half} = tileCentre(tile);
    const plan = decodeCity(bytes,half);
    let terrain: Terrain | undefined;
    if (data.dem) {
      try {
        const image = await createImageBitmap(data.dem,{colorSpaceConversion:"none"});
        const ctx = new OffscreenCanvas(256,256).getContext("2d")!;
        ctx.drawImage(image,0,0);
        image.close();
        terrain = terrainGrid(ctx.getImageData(0,0,256,256).data,half,detail ? 128 : 64);
      } catch { /* Keep the streets and buildings usable when DEM decoding fails. */ }
    }
    const surface = terrain && surfaceMesh(tile,terrain);
    // Zoom 13 combines footprints without heights. Keep these on the map only.
    const chunks: MeshChunk[] = [];
    if (tile.z === 14) {
      // Draw the original footprints into the roof lookup and street map.
      const trimmed={...plan};
      chunks.push(...landmarkChunks(trimmed,tile,terrain));
      const towers = trimmed.buildings.filter(b => b[0]*plan.unit >= 24);
      const low = trimmed.buildings.filter(b => b[0]*plan.unit < 24);
      chunks.push(...buildMesh({...plan, buildings:towers},half*1.6,false,terrain,false));
      for (const chunk of buildMesh({...plan, buildings:low},half*1.6,false,terrain,false)) {
        chunk.reach = 2600;
        chunks.push(chunk);
      }
    }
    const map = drawMap(plan, detail ? 512 : 256).transferToImageBitmap();
    const roofs = chunks.length ? drawHeights(plan,256) : undefined;
    const clearance = roofs?.getContext("2d")!.getImageData(0,0,256,256).data;
    const heights = detail ? roofs?.transferToImageBitmap() : undefined;
    const transfer: Transferable[] = [map];
    if (heights) transfer.push(heights);
    if (surface && terrain) transfer.push(surface.xyz.buffer,surface.uv.buffer,surface.indices.buffer,terrain.levels[0].heights.buffer);
    if (clearance) transfer.push(clearance.buffer);
    for (const chunk of chunks) {
      transfer.push(chunk.vertices,chunk.indices.buffer as ArrayBuffer);
      if (chunk.ground) transfer.push(chunk.ground.buffer);
    }
    self.postMessage({tile,chunks,map,heights,terrain,surface,clearance}, {transfer});
  } catch {
    self.postMessage({tile,error:true});
  }
};
