import { decodeCity } from "./worldCityData.ts";
import { tileCentre, type Tile } from "./worldBuildings.ts";
import { buildMesh, type MeshChunk } from "./fireworks/cityMesh.ts";
import { drawMap, drawHeights } from "./fireworks/cityPlan.ts";

export interface CityPacket { tile: Tile; chunks: MeshChunk[]; map: ImageBitmap; heights?: ImageBitmap }
self.onmessage = ({data}: MessageEvent<{tile: Tile; bytes: ArrayBuffer; detail: boolean}>) => {
  const {tile,bytes,detail} = data;
  try {
    const {half} = tileCentre(tile);
    const plan = decodeCity(bytes,half);
    // Zoom 13 combines footprints without heights. Keep these on the map only.
    const chunks: MeshChunk[] = [];
    if (tile.z === 14) {
      const towers = plan.buildings.filter(b => b[0]*plan.unit >= 24);
      const low = plan.buildings.filter(b => b[0]*plan.unit < 24);
      chunks.push(...buildMesh({...plan, buildings:towers},half*1.6));
      for (const chunk of buildMesh({...plan, buildings:low},half*1.6)) {
        chunk.reach = 2600;
        chunks.push(chunk);
      }
    }
    const map = drawMap(plan, detail ? 512 : 256).transferToImageBitmap();
    const heights = detail && chunks.length ? drawHeights(plan,256).transferToImageBitmap() : undefined;
    const transfer: Transferable[] = [map];
    if (heights) transfer.push(heights);
    for (const chunk of chunks) transfer.push(chunk.vertices,chunk.indices.buffer as ArrayBuffer);
    self.postMessage({tile,chunks,map,heights}, {transfer});
  } catch {
    self.postMessage({tile,error:true});
  }
};
