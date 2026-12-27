import { Axis, Cartesian3, Credit, Model, ShadowMode, Transforms, type Viewer } from "cesium";
import { currentRenderQuality } from "./performance";
import { detailAt, landmarks, type WorldLandmark } from "./worldLandmarks";

type Detail="near"|"far";
type Entry={ current?:Model; level?:Detail; pending?:Model; loading?:Detail; retry?:number; grade:number };
const listeners=new Set<()=>void>();
type State=Detail|"loading"|"failed";
const states=new Map<string,State>();
export function subscribeLandmarks(fn:()=>void) {
  listeners.add(fn);
  return ()=>{ listeners.delete(fn); };
}
export const landmarkState=(id:string)=>states.get(id);
function mark(id:string,state?:State) {
  if (state===states.get(id)) return;
  if (state) states.set(id,state); else states.delete(id);
  listeners.forEach(fn=>fn());
}
const rad=Math.PI/180;
const origins=landmarks.map(site=>({site,point:Cartesian3.fromDegrees(site.lon,site.lat)}));

/** The owner of streamed GLBs. No model URLs are requested outside the local neighbourhood. */
export function landmarkLayer(viewer:Viewer, surface:(lon:number,lat:number)=>{ground:number}|null) {
  const entries=new Map<string,Entry>();
  const active=new Set<string>();
  const credit=new Credit('<a href="https://github.com/codriver-io/codriver-3d-assets">© Codriver / 9570-6198 Québec inc.</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',true);
  const scene=viewer.scene;
  let credited=false, disposed=false, pending=0;
  function remove(model?:Model) {
    if (model && !model.isDestroyed() && !viewer.isDestroyed()) scene.primitives.remove(model);
  }
  async function load(site:WorldLandmark,entry:Entry,level:Detail) {
    const valid=()=>!disposed && !viewer.isDestroyed() && entries.get(site.id)===entry;
    mark(site.id,"loading");
    entry.loading=level;
    pending++;
    try {
      const model=await Model.fromGltfAsync({
        url:"/models/landmarks/"+site.id+"-"+level+".glb",
        modelMatrix:Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(site.lon,site.lat,entry.grade)),
        // The GLBs are already east/up/south. Only convert Y-up to Z-up.
        forwardAxis:Axis.X,shadows:ShadowMode.ENABLED,allowPicking:false,incrementallyLoadTextures:false,
      });
      if (!valid()) { model.destroy(); return; }
      entry.pending=model;
      const ready=()=>{
        if (!valid() || entry.pending!==model) return;
        remove(entry.current);
        entry.current=model;
        entry.level=level;
        entry.loading=entry.pending=undefined;
        active.add(site.id);
        mark(site.id,level);
        scene.requestRender();
      };
      model.errorEvent.addEventListener(()=>{
        if (!valid()) return;
        if (entry.pending===model) entry.loading=entry.pending=undefined;
        if (entry.current===model) {
          entry.current=entry.level=undefined;
          active.delete(site.id);
        }
        entry.retry=Date.now()+30000;
        mark(site.id,"failed");
        queueMicrotask(()=>{ remove(model); if (valid()) scene.requestRender(); });
      });
      scene.primitives.add(model);
      if (model.ready) ready(); else model.readyEvent.addEventListener(ready);
      scene.requestRender();
    } catch {
      if (!valid()) return;
      mark(site.id,"failed");
      entry.retry=Date.now()+30000;
      entry.loading=undefined;
    } finally { pending--; }
  }
  function update() {
    if (disposed || viewer.isDestroyed()) return;
    const quality=currentRenderQuality(), eye=viewer.camera.positionWC;
    const nearby=origins.map(({site,point})=>({site,distance:Cartesian3.distance(eye,point)}))
      .filter(({distance})=>distance<4200).sort((a,b)=>a.distance-b.distance);
    const keep=new Set<string>();
    let count=0;
    for (const {site,distance} of nearby) {
      const base=surface(site.lon*rad,site.lat*rad);
      if (!base) continue;
      if (site.native) {
        if (distance<Math.max(1700,site.height*5)) keep.add(site.id);
        continue;
      }
      if (++count>(quality==="eco"?3:7)) continue;
      keep.add(site.id);
      let entry=entries.get(site.id);
      if (!entry || Math.abs(entry.grade-base.ground)>1) {
        remove(entry?.pending); remove(entry?.current);
        active.delete(site.id);
        entry={grade:base.ground};
        entries.set(site.id,entry);
      }
      const level=detailAt(site,distance,quality,entry.level==="near");
      if (pending<(quality==="eco"?1:2) && !entry.loading && entry.level!==level && Date.now()>(entry.retry??0))
        void load(site,entry,level);
    }
    for (const [id,entry] of entries) if (!keep.has(id)) {
      remove(entry.pending); remove(entry.current); entries.delete(id); mark(id);
    }
    let changed=false;
    for (const id of active) if (!keep.has(id)) { active.delete(id); mark(id); changed=true; }
    for (const id of keep) if (!entries.has(id) && !active.has(id)) { active.add(id); mark(id,"near"); changed=true; }
    if (credited!==!!entries.size) {
      credited=!!entries.size;
      if (credited) viewer.creditDisplay.addStaticCredit(credit);
      else viewer.creditDisplay.removeStaticCredit(credit);
      changed=true;
    }
    if (changed) scene.requestRender();
  }
  return {active,update,dispose(){
    disposed=true;
    for (const entry of entries.values()) { remove(entry.pending); remove(entry.current); }
    if (credited && !viewer.isDestroyed()) viewer.creditDisplay.removeStaticCredit(credit);
    for (const id of [...states.keys()]) mark(id);
    entries.clear(); active.clear();
  }};
}
