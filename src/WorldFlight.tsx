import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Cartesian3, type Viewer } from "cesium";
import { t } from "./i18n";
import { orbiting, stopOrbit, subscribeOrbit } from "./landmarkOrbit";
import { subscribeWorld, worldStatus, worldSurface } from "./worldCityLayer";

const buttons = [["KeyW","↑","前进"],["KeyS","↓","后退"],["KeyA","←","左移"],["KeyD","→","右移"],["KeyQ","−","下降"],["KeyE","+","上升"]] as const;

export function WorldFlight({viewer}:{viewer:Viewer}) {
  const status = useSyncExternalStore(subscribeWorld,worldStatus);
  const [active,setActive] = useState(false);
  const [height,setHeight] = useState(0);
  const keys = useRef(new Set<string>());
  const pad = useRef<HTMLDivElement>(null);
  const ready = status==="ready" || status==="partial" || status==="flat";
  useEffect(() => {
    if (!active || !ready || viewer.isDestroyed()) return;
    const {scene,camera} = viewer, controller = scene.screenSpaceCameraController;
    const before = controller.enableInputs;
    controller.enableInputs = false;
    const held = keys.current;
    const reset = () => held.clear();
    const key = (e:KeyboardEvent) => {
      if (e.code==="Escape") setActive(false);
      if (!buttons.some(([code]) => code===e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,[contenteditable=true]")) return;
      e.preventDefault();
      if (e.type==="keydown") held.add(e.code); else held.delete(e.code);
    };
    const start = camera.positionCartographic;
    let lon = start.longitude, lat = start.latitude, heading = camera.heading, pitch = -.27;
    let target = 140, elevation = start.height, last = performance.now(), frame = 0;
    const area = pad.current!;
    let dirty = true;
    let pointer = -1, x=0, y=0;
    area.onpointerdown = e => {
      pointer=e.pointerId; x=e.clientX; y=e.clientY;
      area.setPointerCapture(pointer);
    };
    area.onpointermove = e => {
      if (pointer!==e.pointerId) return;
      dirty=true;
      // The picture goes with the hand, as in the streets of a city (cityWalk.ts).
      heading -= (e.clientX-x)*.005;
      pitch = Math.min(1.4,Math.max(-1.5,pitch+(e.clientY-y)*.005));
      x=e.clientX; y=e.clientY;
    };
    area.onlostpointercapture = () => { pointer=-1; };
    const axis = (a:string,b:string) => Number(held.has(a))-Number(held.has(b));
    const tick = (now:number) => {
      if (viewer.isDestroyed()) return;
      const elapsed = Math.max(0,(now-last)/1000);
      const dt = Math.min(.15,elapsed);
      last=now;
      const f=axis("KeyW","KeyS"), r=axis("KeyD","KeyA");
      target=Math.max(18,Math.min(900,target+axis("KeyE","KeyQ")*dt*100));
      const step=dt*Math.min(220,45+target*.38)/6378137;
      const east=lon+step*(f*Math.sin(heading)+r*Math.cos(heading))/Math.cos(lat);
      const north=lat+step*(f*Math.cos(heading)-r*Math.sin(heading));
      const floor=worldSurface(east,north);
      if (floor) {
        lon=east; lat=north;
        const desired=Math.max(floor.roof+12,floor.ground+target);
        if (!dirty && !f && !r && Math.abs(desired-elevation)<.05) {
          frame=requestAnimationFrame(tick);
          return;
        }
        dirty=false;
        elevation=Math.max(floor.roof+12,elevation+(desired-elevation)*(1-Math.exp(-elapsed*3)));
        setHeight(Math.round(elevation-floor.ground));
        camera.setView({destination:Cartesian3.fromRadians(lon,lat,elevation),orientation:{heading,pitch,roll:0}});
      }
      frame=requestAnimationFrame(tick);
    };
    window.addEventListener("keydown",key);
    window.addEventListener("keyup",key);
    window.addEventListener("blur",reset);
    frame=requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      reset();
      window.removeEventListener("keydown",key);
      window.removeEventListener("keyup",key);
      window.removeEventListener("blur",reset);
      if (!viewer.isDestroyed()) { controller.enableInputs=before; scene.requestRender(); }
    };
  },[active,ready,viewer]);
  useEffect(() => { if (!ready) setActive(false); },[ready]);
  // One at a time holds the camera.
  useEffect(() => subscribeOrbit(() => { if (orbiting()) setActive(false); }),[]);
  if (!ready) return null;
  return <>
    {active && <div className="world-flight-pad" ref={pad}/>}
    <div className="world-flight">
      {active && <>
        <span>{height} m · {t("拖动环视")}</span>
        {buttons.map(([code,glyph,label]) => <button key={code} aria-label={t(label)} title={t(label)}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId); keys.current.add(code);}}
          onLostPointerCapture={()=>keys.current.delete(code)}>{glyph} <small>{code.slice(-1)}</small></button>)}
      </>}
      <button onClick={()=>{ stopOrbit(); setActive(!active); }}>{t(active?"退出漫游":"低空漫游")}</button>
    </div>
  </>;
}
