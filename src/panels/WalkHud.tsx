import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { Map as MapIcon, MapPin, Pause, Play, Undo2, X } from "lucide-react";
import { t, useLocale } from "../i18n";
import { REGIONS } from "../cityViews";
import { enterFullscreen, getFullscreen, leaveFullscreen } from "../fullscreen";
import { getWalkMode, isCityWalking, setWalkMode, subscribeCityStatus, walkCity, walkScene, type WalkScene } from "../fireworks/cityContext";
import type { CityMap } from "../fireworks/cityScenery";
import { ahead, Wayfinder } from "../fireworks/wayfinder";
import { walkPlaces, type Place } from "../fireworks/walkPlaces";
import "./walk.css";

const ROUTE = "#ffb84d", TILE_M = 320, TILE_PX = 1_280, WHOLE_PX = 2_600;
/** Metres from the middle of the small map to its rim. */
const RADAR_M = 115;
const touchFirst = () => window.matchMedia("(pointer: coarse)").matches;
const metres = (far: number) => far >= 950 ? (far / 1000).toFixed(1) + " km" : Math.max(0, Math.round(far / 10) * 10) + " m";

let ours = false;
/** The whole screen for the walk, and the mouse for the eyes. To be called within a click or a key press. */
function takeScreen(canvas?: HTMLCanvasElement | null): void {
  if (getFullscreen() === "off") { ours = true; enterFullscreen(); }
  if (touchFirst()) return;
  // Esc then opens the menu here instead of ending the full screen, in browsers that allow it.
  void (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void> } }).keyboard?.lock?.(["Escape"]).catch(() => undefined);
  if (canvas && document.pointerLockElement !== canvas) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => undefined);
}
function giveBack(): void {
  if (document.pointerLockElement) document.exitPointerLock();
  (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard?.unlock?.();
  if (ours) { ours = false; leaveFullscreen(); }
}
/** Down into the street with the whole screen; the browser wants to be asked within the click itself. */
export function startWalking(): void {
  takeScreen();
  walkCity(true);
  // Nowhere to stand there after all.
  window.setTimeout(() => { if (!isCityWalking()) giveBack(); }, 12_000);
}

function trace(context: CanvasRenderingContext2D, line: readonly number[], from = 0): void {
  context.beginPath();
  for (let i = from; i < line.length; i += 2) if (i === from) context.moveTo(line[i], line[i + 1]); else context.lineTo(line[i], line[i + 1]);
}
/** Fits a canvas to its box; returns pixels per CSS pixel. */
function fit(canvas: HTMLCanvasElement): number {
  const ratio = Math.min(2, window.devicePixelRatio || 1), wide = Math.round(canvas.clientWidth * ratio), high = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
  return ratio;
}
function arrow(context: CanvasRenderingContext2D, size: number): void {
  context.beginPath(); context.moveTo(0, -size); context.lineTo(size * 0.72, size * 0.8); context.lineTo(0, size * 0.42); context.lineTo(-size * 0.72, size * 0.8); context.closePath();
  context.fillStyle = "#fff"; context.strokeStyle = "rgba(0,0,0,.65)"; context.lineWidth = size * 0.2; context.lineJoin = "round"; context.stroke(); context.fill();
}
function pin(context: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string): void {
  context.beginPath(); context.arc(x, y, size, 0, 2 * Math.PI); context.fillStyle = colour; context.strokeStyle = "rgba(0,0,0,.6)"; context.lineWidth = size * 0.35; context.stroke(); context.fill();
}

interface Guide { place: Place | null; route: number[] | null; metres: number }

/** The small map: the walker in the middle, ahead is up. */
function Radar({ scene, guide, places }: { scene: WalkScene; guide: Guide; places: readonly Place[] }) {
  const ref = useRef<HTMLCanvasElement>(null), now = useRef({ guide, places });
  now.current = { guide, places };
  useEffect(() => {
    let raf = 0, tile: CityMap | null = null, asked: [number, number] | null = null, gone = false, last = "";
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = ref.current, context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      // Hidden under the menu.
      if (!canvas.clientWidth) return;
      const { east, north, heading } = scene.walker, { guide: { place, route }, places: marks } = now.current;
      if (!asked || Math.hypot(east - asked[0], north - asked[1]) > TILE_M - RADAR_M * 1.5) {
        asked = [east, north];
        void scene.draw({ x: Math.round(east), y: Math.round(north), half: TILE_M }, TILE_PX).then((map) => { if (gone) { map.picture.close(); return; } tile?.picture.close(); tile = map; last = ""; });
      }
      // Nothing has moved: nothing to draw.
      const state = [east.toFixed(1), north.toFixed(1), heading.toFixed(3), place?.name, place?.x, route?.length, canvas.clientWidth, marks.length].join();
      if (state === last) return;
      last = state;
      const ratio = fit(canvas), r = canvas.width / 2, scale = r / RADAR_M, sin = Math.sin(heading), cos = Math.cos(heading);
      context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height);
      context.save(); context.beginPath(); context.arc(r, r, r - ratio * 2, 0, 2 * Math.PI); context.clip();
      context.fillStyle = "#20262d"; context.fillRect(0, 0, canvas.width, canvas.height);
      // Metres east and north from here on: ahead goes up.
      context.setTransform(cos * scale, sin * scale, sin * scale, -cos * scale, r, r); context.translate(-east, -north);
      if (tile) { const { x, y, half } = tile.window; context.drawImage(tile.picture, x - half, y - half, 2 * half, 2 * half); }
      if (route) { const { rest } = ahead(route, east, north); trace(context, rest, 2); context.lineJoin = context.lineCap = "round"; context.lineWidth = 8; context.strokeStyle = "rgba(0,0,0,.45)"; context.stroke(); context.lineWidth = 5; context.strokeStyle = ROUTE; context.stroke(); }
      context.setTransform(1, 0, 0, 1, 0, 0);
      const spot = (x: number, y: number): [number, number, number] => { const dx = x - east, dy = y - north; return [r + (dx * cos - dy * sin) * scale, r - (dx * sin + dy * cos) * scale, Math.hypot(dx, dy) * scale]; };
      for (const mark of marks) { const [x, y, far] = spot(mark.x, mark.y); if (far < r && mark.name !== place?.name) pin(context, x, y, 4 * ratio, "#8fd0ff"); }
      context.restore();
      context.beginPath(); context.arc(r, r, r - ratio * 1.5, 0, 2 * Math.PI); context.lineWidth = ratio * 3; context.strokeStyle = "rgba(10,13,18,.75)"; context.stroke();
      const rim = r - 9 * ratio;
      if (place) { const [x, y, far] = spot(place.x, place.y), part = Math.min(1, rim / Math.max(1, far)); pin(context, r + (x - r) * part, r + (y - r) * part, 6 * ratio, ROUTE); }
      context.fillStyle = "#fff"; context.strokeStyle = "rgba(0,0,0,.8)"; context.lineWidth = 3 * ratio; context.font = `700 ${12 * ratio}px system-ui, sans-serif`; context.textAlign = "center"; context.textBaseline = "middle";
      const nx = r - sin * rim, ny = r - cos * rim; context.strokeText("N", nx, ny); context.fillText("N", nx, ny);
      context.translate(r, r); arrow(context, 9 * ratio);
    };
    raf = requestAnimationFrame(draw);
    return () => { gone = true; cancelAnimationFrame(raf); tile?.picture.close(); };
  }, [scene]);
  return <canvas ref={ref} className="walk-radar" role="img" aria-label={t("小地图")} />;
}

/** The whole city as a map: a click sets where to go. */
function BigMap({ scene, map, guide, places, onChoose, onClose }: { scene: WalkScene; map: CityMap | null; guide: Guide; places: readonly Place[]; onChoose: (place: Place | null) => void; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), view = useRef({ x: scene.walker.east, y: scene.walker.north, across: 1_700 }), hand = useRef<{ id: number; x: number; y: number; far: number } | null>(null);
  const paint = useCallback(() => {
    const canvas = ref.current, context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const ratio = fit(canvas), { x, y, across } = view.current, scale = canvas.width / across, { east, north, heading } = scene.walker, w = canvas.width / 2, h = canvas.height / 2;
    context.setTransform(1, 0, 0, 1, 0, 0); context.fillStyle = "#171c22"; context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(scale, 0, 0, -scale, w - x * scale, h + y * scale);
    if (map) { const { window: part, picture } = map; context.drawImage(picture, part.x - part.half, part.y - part.half, 2 * part.half, 2 * part.half); }
    if (guide.route) { trace(context, ahead(guide.route, east, north).rest); context.lineJoin = context.lineCap = "round"; context.lineWidth = 4.5 * ratio / scale; context.strokeStyle = ROUTE; context.stroke(); }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.font = `600 ${12 * ratio}px system-ui, sans-serif`; context.textAlign = "left"; context.textBaseline = "middle"; context.lineJoin = "round";
    for (const place of guide.place && !places.some(({ name }) => name === guide.place!.name) ? [...places, guide.place] : places) {
      const px = w + (place.x - x) * scale, py = h - (place.y - y) * scale, chosen = place.name === guide.place?.name;
      pin(context, px, py, (chosen ? 7 : 5) * ratio, chosen ? ROUTE : "#8fd0ff");
      context.lineWidth = 3 * ratio; context.strokeStyle = "rgba(0,0,0,.8)"; context.fillStyle = "#fff"; context.strokeText(place.label, px + 11 * ratio, py); context.fillText(place.label, px + 11 * ratio, py);
    }
    context.translate(w + (east - x) * scale, h - (north - y) * scale); context.rotate(heading); arrow(context, 11 * ratio);
  }, [scene, map, guide, places]);
  useEffect(() => { paint(); window.addEventListener("resize", paint); return () => window.removeEventListener("resize", paint); }, [paint]);
  const keep = () => { const v = view.current, { reach } = scene; v.across = Math.min(reach * 2.4, Math.max(300, v.across)); v.x = Math.min(reach, Math.max(-reach, v.x)); v.y = Math.min(reach, Math.max(-reach, v.y)); paint(); };
  useEffect(() => {
    const canvas = ref.current!, wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = canvas.getBoundingClientRect(), v = view.current, by = Math.exp(Math.max(-120, Math.min(120, event.deltaY)) * 0.0022), before = v.across, dx = (event.clientX - box.left - box.width / 2) / box.width, dy = (event.clientY - box.top - box.height / 2) / box.width;
      v.across = Math.min(scene.reach * 2.4, Math.max(300, v.across * by));
      // What is under the pointer stays there.
      v.x += dx * (before - v.across); v.y -= dy * (before - v.across); keep();
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  });
  const up = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const held = hand.current;
    if (!held || held.id !== event.pointerId) return;
    hand.current = null;
    if (held.far > 6 || event.type !== "pointerup") return;
    const box = event.currentTarget.getBoundingClientRect(), v = view.current, scale = v.across / box.width, px = event.clientX - box.left - box.width / 2, py = event.clientY - box.top - box.height / 2;
    const near = places.map((place) => ({ place, far: Math.hypot((place.x - v.x) / scale - px, (v.y - place.y) / scale - py) })).filter(({ far }) => far < 16).sort((a, b) => a.far - b.far)[0];
    const x = v.x + px * scale, y = v.y - py * scale;
    if (near) onChoose(near.place); else if (Math.hypot(x, y) < scene.reach) onChoose({ name: "spot", label: t("标记点"), x, y, close: 18 });
  };
  return (
    <div className="walk-map" role="dialog" aria-label={t("城市地图")}>
      <canvas ref={ref} aria-label={t("城市地图")} onPointerDown={(event) => { if (hand.current) return; hand.current = { id: event.pointerId, x: event.clientX, y: event.clientY, far: 0 }; try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ } }}
        onPointerMove={(event) => { const held = hand.current; if (!held || held.id !== event.pointerId) return; const v = view.current, scale = v.across / event.currentTarget.clientWidth, dx = event.clientX - held.x, dy = event.clientY - held.y; held.x = event.clientX; held.y = event.clientY; held.far += Math.abs(dx) + Math.abs(dy); v.x -= dx * scale; v.y += dy * scale; keep(); }}
        onPointerUp={up} onPointerCancel={up} />
      <div className="walk-map-side">
        <header><strong>{t("想去哪里？")}</strong><button type="button" onClick={onClose} aria-label={t("关闭地图")}><X size={16} aria-hidden="true" /></button></header>
        <p>{t("点地图上任意位置设为目的地，滚轮缩放，拖动平移")}</p>
        <ul>{places.map((place) => <li key={place.name}><button type="button" aria-pressed={guide.place?.name === place.name} onClick={() => { view.current.x = (place.x + scene.walker.east) / 2; view.current.y = (place.y + scene.walker.north) / 2; view.current.across = Math.max(700, Math.hypot(place.x - scene.walker.east, place.y - scene.walker.north) * 2.2); onChoose(place); }}>
          <MapPin size={14} aria-hidden="true" /><span>{place.label}</span><small>{metres(Math.hypot(place.x - scene.walker.east, place.y - scene.walker.north))}</small></button></li>)}</ul>
        {guide.place && <button type="button" className="walk-map-clear" onClick={() => onChoose(null)}>{t("取消目的地")}</button>}
        <button type="button" className="walk-map-go" onClick={onClose}>{t(guide.place ? "出发" : "继续漫步")}</button>
      </div>
    </div>
  );
}

const NOWHERE: Guide = { place: null, route: null, metres: 0 };

/** What lies over the street on foot: a small map with the way to go, the time, a menu and the big map. */
export function WalkHud({ weather }: { weather: string | null }) {
  const mode = useSyncExternalStore(subscribeCityStatus, getWalkMode), chinese = useLocale() === "zh", [scene] = useState(walkScene), touch = useMemo(touchFirst, []);
  const [guide, setGuide] = useState(NOWHERE), [whole, setWhole] = useState<CityMap | null>(null), [locked, setLocked] = useState(false), [said, setSaid] = useState<string | null>(null), [hour, setHour] = useState(() => scene?.hour() ?? 12);
  const guided = useRef(guide), held = useRef(false);
  guided.current = guide;
  // Worked out when it is first needed: it takes a moment.
  const found = useRef<Wayfinder | null>(null), finder = useCallback(() => found.current ??= scene && new Wayfinder(scene.blocked, scene.net, scene.reach, scene.walker.east, scene.walker.north), [scene]);
  const places = useMemo(() => scene ? walkPlaces(scene.city, scene.reach, chinese, whole?.landmark) : [], [scene, chinese, whole]);

  const go = useCallback(() => { setWalkMode("play"); takeScreen(walkScene()?.canvas); }, []);
  const halt = useCallback((next: "pause" | "map") => { setWalkMode(next); if (document.pointerLockElement) document.exitPointerLock(); }, []);
  const choose = useCallback((place: Place | null) => {
    if (!scene || !place) { setGuide(NOWHERE); return; }
    const { east, north } = scene.walker, route = finder()?.route(east, north, place.x, place.y);
    // Over the river without a bridge, for one.
    if (!route) { setSaid(t("从这里走不到：{0}", place.label)); return; }
    setGuide({ place, route, metres: ahead(route, east, north).metres });
  }, [scene, finder]);

  useEffect(() => {
    if (!scene) return;
    let gone = false;
    void scene.draw({ x: 0, y: 0, half: scene.reach }, WHOLE_PX).then((map) => { if (gone) map.picture.close(); else setWhole(map); });
    return () => { gone = true; };
  }, [scene]);
  useEffect(() => () => whole?.picture.close(), [whole]);

  // The mouse is taken as one arrives, if the browser still lets it count for the click; or with the next click.
  useEffect(() => {
    if (!scene || touch) return;
    const { canvas } = scene;
    if (getWalkMode() === "play") takeScreen(canvas);
    const change = () => {
      const on = document.pointerLockElement === canvas;
      setLocked(on);
      // Esc has let go of it.
      if (held.current && !on && getWalkMode() === "play" && isCityWalking()) setWalkMode("pause");
      held.current = on;
    };
    const click = () => { if (getWalkMode() === "play" && document.pointerLockElement !== canvas) takeScreen(canvas); };
    document.addEventListener("pointerlockchange", change); canvas.addEventListener("click", click);
    return () => { document.removeEventListener("pointerlockchange", change); canvas.removeEventListener("click", click); };
  }, [scene, touch]);
  useEffect(() => giveBack, []);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement | null)?.closest?.("input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]")) return;
      const now = getWalkMode();
      // An open menu closes first.
      if (event.code === "Escape") { if (!document.querySelector('[aria-expanded="true"].city-menu-button')) { if (now === "play") halt("pause"); else go(); } } else if (event.code === "KeyM") { if (now === "map") go(); else halt("map"); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go, halt]);

  // How far it still is; anew when one has left the way.
  useEffect(() => {
    if (!scene) return;
    const timer = window.setInterval(() => {
      setHour(scene.hour());
      const { place, route } = guided.current, { east, north } = scene.walker;
      if (!place || !route || getWalkMode() !== "play") return;
      if (Math.hypot(place.x - east, place.y - north) < place.close || ahead(route, east, north).metres < 14) { setGuide(NOWHERE); setSaid(t("已到达：{0}", place.label)); return; }
      const now = ahead(route, east, north);
      if (now.off > 45) choose(place); else setGuide((old) => old.place === place && Math.round(old.metres / 10) !== Math.round(now.metres / 10) ? { ...old, metres: now.metres } : old);
    }, 700);
    return () => window.clearInterval(timer);
  }, [scene, choose]);
  useEffect(() => { if (!said) return; const timer = window.setTimeout(() => setSaid(null), 5_000); return () => window.clearTimeout(timer); }, [said]);
  const [hint, setHint] = useState(true);
  useEffect(() => { const timer = window.setTimeout(() => setHint(false), 14_000); return () => window.clearTimeout(timer); }, []);

  if (!scene) return null;
  const region = REGIONS.find(({ model }) => model.id === scene.city), clock = String(Math.floor(hour) % 24).padStart(2, "0") + ":" + String(Math.floor(hour % 1 * 60)).padStart(2, "0");
  return (
    <div className={"walk-hud is-" + mode}>
      <div className="walk-guide">
        <Radar scene={scene} guide={guide} places={places} />
        <button type="button" className="walk-radar-open" aria-label={t("打开地图")} title={t("打开地图") + " · M"} onClick={() => halt("map")} />
        {guide.place && <p className="walk-goal" role="status"><MapPin size={14} aria-hidden="true" /><span>{guide.place.label}</span><b>{metres(guide.metres)}</b></p>}
      </div>
      <div className="walk-corner">
        <div className="walk-time"><b>{clock}</b><span>{region ? t(region.label) : ""}{weather ? " · " + weather : ""}</span></div>
        {touch && <button type="button" aria-label={t("打开菜单")} onClick={() => halt("pause")}><Pause size={18} aria-hidden="true" /></button>}
      </div>
      {mode !== "pause" && said && <p className="walk-said" role="status">{said}</p>}
      {mode === "play" && !said && (touch ? hint && <p className="walk-hint" role="status">{t("左下角摇杆行走 · 拖动画面看四周 · 点地面走过去 · 点小地图选目的地")}</p>
        : locked ? hint && <p className="walk-hint" role="status">{t("鼠标看四周 · WASD 行走 · Shift 快跑 · M 地图 · Esc 菜单")}</p>
          : <p className="walk-hint" role="status">{t("点一下画面，用鼠标看四周 · WASD 行走 · M 地图 · Esc 菜单")}</p>)}
      {mode === "pause" && <div className="walk-menu" role="dialog" aria-label={t("已暂停")}>
        <h2>{t("已暂停")}</h2>
        <button type="button" className="is-first" onClick={go}><Play size={18} aria-hidden="true" />{t("继续漫步")}</button>
        <button type="button" onClick={() => halt("map")}><MapIcon size={18} aria-hidden="true" />{t("地图与目的地")}</button>
        <button type="button" onClick={() => walkCity(false)}><Undo2 size={18} aria-hidden="true" />{t("回到空中俯瞰")}</button>
        {!touch && <p>{t("WASD 或方向键行走 · Shift 快跑 · 鼠标看四周 · M 地图")}</p>}
      </div>}
      {mode === "map" && <BigMap scene={scene} map={whole} guide={guide} places={places} onChoose={choose} onClose={go} />}
    </div>
  );
}
