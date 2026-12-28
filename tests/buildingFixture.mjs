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

export function roadTile(tags={class:"primary"}, geometry=[9,199,4096,10,8600,0]) {
  const tile=new PbfWriter();
  tile.writeMessage(3,(_,layer)=>{
    layer.writeVarintField(15,2);
    layer.writeStringField(1,"transportation");
    const pairs=[];
    Object.entries(tags).forEach(([k,v],i)=>{
      layer.writeStringField(3,k);
      layer.writeMessage(4,(_,value)=>value.writeStringField(1,v),null);
      pairs.push(i,i);
    });
    for(const line of Array.isArray(geometry[0]) ? geometry : [geometry]) layer.writeMessage(2,(_,f)=>{
      f.writePackedVarint(2,pairs);
      f.writeVarintField(3,2);
      f.writePackedVarint(4,line);
    },null);
  },null);
  return tile.finish().slice();
}

export function intersectionTile() {
  return roadTile({class:"secondary"},[
    [9,0,4096,18,4096,0,4096,0],
    [9,4096,0,18,0,4096,0,4096]
  ]);
}
