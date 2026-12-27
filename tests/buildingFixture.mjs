import { PbfWriter } from "pbf";

// A square high-rise with a known height, entirely within one vector tile.
export function buildingTile(height = 90) {
  const tile = new PbfWriter();
  tile.writeMessage(3, (_, layer) => {
    layer.writeVarintField(15, 2);
    layer.writeStringField(1, "building");
    layer.writeStringField(3, "render_height");
    layer.writeMessage(4, (_, v) => v.writeVarintField(5, height), null);
    layer.writeMessage(2, (_, f) => {
      f.writePackedVarint(2, [0,0]);
      f.writeVarintField(3, 3);
      f.writePackedVarint(4, [9,3900,3900,26,400,0,0,400,399,0,15]);
    }, null);
  }, null);
  return tile.finish().slice();
}
