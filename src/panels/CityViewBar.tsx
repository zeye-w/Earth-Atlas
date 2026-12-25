import { t } from "../i18n";
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Check, Footprints, Gift, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Flower2, Leaf, LoaderCircle, LogOut, Snowflake, Sun, TreeDeciduous, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { CITY_LIGHTS, getCityFestival, getCityLight, getCityNow, getCitySeason, getCityStatus, getCityWeather, isCityViewing, isCityWalking, isStreetSoundOn, setStreetSound, steerWalk, walkCity, setCityFestival, visitFestival, setCityLight, setCitySeason, setCityWeather, subscribeCityStatus, viewedKind, type CityLight } from "../fireworks/cityContext";
import { canSound } from "../fireworks/streetSound";
import { CITY_SEASONS, CITY_WEATHERS, kindOf, type CitySeason, type CityWeather, type Season, type WeatherKind } from "../fireworks/cityWeather";
import { CITY_FESTIVALS, type CityFestival, type Festival } from "../fireworks/cityFestival";
import { Segmented } from "../ui/controls";

const LIGHT_LABELS: Record<CityLight, string> = { day: "白天", dusk: "黄昏", night: "夜晚", live: "实时" };
const WEATHER_LABELS: Record<CityWeather, string> = { live: "实时天气", clear: "晴天", rain: "雨天", snow: "雪天", fog: "雾天" };
const WEATHER_ICONS: Record<Exclude<CityWeather, "live">, LucideIcon> = { clear: Sun, rain: CloudRain, snow: CloudSnow, fog: CloudFog };
const KIND_ICONS: Record<WeatherKind, LucideIcon> = { clear: Sun, cloudy: CloudSun, overcast: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };
const KIND_LABELS: Record<WeatherKind, string> = { clear: "晴", cloudy: "多云", overcast: "阴", fog: "雾", rain: "雨", snow: "雪", storm: "雷雨" };
const SEASON_LABELS: Record<CitySeason, string> = { live: "当前季节", spring: "春", summer: "夏", autumn: "秋", winter: "冬" };
const FESTIVAL_LABELS: Record<Exclude<CityFestival, "live">, string> = { none: "无装扮", christmas: "圣诞节", lunar: "春节" };
const VISIT_LABELS: Record<Festival, string> = { christmas: "去看圣诞树", lunar: "去看灯会" };
const SEASON_ICONS: Record<Season, LucideIcon> = { spring: Flower2, summer: TreeDeciduous, autumn: Leaf, winter: Snowflake };

/** A button showing the choice, and the choices above it once pressed. */
function Menu<T extends string>({ label, options, value, onChange, icon: Icon, caption, format, note }: {
  label: string; options: readonly T[]; value: T; onChange: (value: T) => void; icon: LucideIcon; caption: string; format: (value: T) => string; note?: ReactNode;
}) {
  const [open, setOpen] = useState(false), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const press = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", press, true); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="city-menu" ref={root}>
      <button type="button" className="city-menu-button" aria-label={label + " · " + caption} aria-expanded={open} title={label} onClick={() => setOpen(!open)}><Icon size={15} aria-hidden="true" /><span>{caption}</span></button>
      {open && <div className="city-menu-list" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => { onChange(option); setOpen(false); }}>{format(option)}{value === option && <Check size={13} aria-hidden="true" />}</button>
        ))}
        {note && <p>{note}</p>}
      </div>}
    </div>
  );
}

/** A stick under the thumb: pushed ahead one walks, to the rim one runs. */
function WalkStick() {
  const [knob, setKnob] = useState<[number, number] | null>(null), id = useRef(-1);
  useEffect(() => () => steerWalk(0, 0), []);
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect(), reach = box.width * 0.36;
    const x = (event.clientX - box.left - box.width / 2) / reach, y = (event.clientY - box.top - box.height / 2) / reach, long = Math.max(1, Math.hypot(x, y));
    setKnob([x / long * reach, y / long * reach]);
    // Nothing for a thumb that only rests there.
    const push = Math.hypot(x / long, y / long), share = push < 0.15 ? 0 : 0.85;
    steerWalk(-y / long * share, x / long * share);
  };
  const stop = (event: ReactPointerEvent<HTMLDivElement>) => { if (event.pointerId !== id.current) return; id.current = -1; setKnob(null); steerWalk(0, 0); };
  return (
    <div className="walk-stick" role="application" aria-label={t("行走摇杆")}
      onPointerDown={(event) => { if (id.current !== -1) return; id.current = event.pointerId; move(event); try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ } }}
      onPointerMove={(event) => { if (event.pointerId === id.current) move(event); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <span style={knob ? { transform: `translate(${knob[0]}px, ${knob[1]}px)` } : undefined} />
    </div>
  );
}

/** How to get about on foot; goes away by itself. */
function WalkHint() {
  const [shown, setShown] = useState(true), touch = window.matchMedia("(pointer: coarse)").matches;
  useEffect(() => { const timer = window.setTimeout(() => setShown(false), 11_000); return () => window.clearTimeout(timer); }, []);
  return <>
    {shown && <p className="walk-hint" role="status">{t(touch ? "左下角摇杆行走 · 拖动画面看四周 · 点地面走过去" : "WASD 或方向键行走 · Shift 快跑 · 拖动画面看四周 · 点地面走过去 · Esc 返回")}</p>}
    {touch && <WalkStick />}
  </>;
}

/** The street's sounds on or off. */
function SoundButton() {
  const on = useSyncExternalStore(subscribeCityStatus, isStreetSoundOn);
  if (!canSound()) return null;
  return <button type="button" className="city-menu-button city-sound" aria-pressed={on} aria-label={t("街头声音")} title={t(on ? "声音开" : "静音")} onClick={(event) => { event.currentTarget.blur(); setStreetSound(!on); }}>{on ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}</button>;
}

/** Over the globe while the 3D city view is open: its loading note, then light, weather and season; and the way out, since zooming out stops at the city's edge. */
export function CityViewBar({ playing, onLeave }: { playing: boolean; onLeave: () => void }) {
  const viewing = useSyncExternalStore(subscribeCityStatus, isCityViewing);
  const status = useSyncExternalStore(subscribeCityStatus, getCityStatus);
  const light = useSyncExternalStore(subscribeCityStatus, getCityLight);
  const weather = useSyncExternalStore(subscribeCityStatus, getCityWeather), season = useSyncExternalStore(subscribeCityStatus, getCitySeason), festival = useSyncExternalStore(subscribeCityStatus, getCityFestival);
  const now = useSyncExternalStore(subscribeCityStatus, getCityNow), launch = viewedKind() === "launch", walking = useSyncExternalStore(subscribeCityStatus, isCityWalking);
  // Out of the way of a show, except to say what it is waiting for.
  if (!viewing || (playing && status !== "loading")) return null;
  const kind = now.weather ? kindOf(now.weather.code) : null, shown = season === "live" ? now.season : season;
  const feast = festival === "live" ? (season === "live" || season === "winter" ? now.festival : null) : festival === "none" ? null : festival;
  const current = kind ? t(KIND_LABELS[kind]) + (now.weather!.temperature === null ? "" : " " + Math.round(now.weather!.temperature) + "°C") : null;
  return <>
    {walking && <WalkHint />}
    <div className={walking ? "city-bar is-walking" : "city-bar"} title={status === "ready" ? t("除“实时”外，光照、天气、季节和节日装扮均为示意") : undefined}>
      {status === "loading" ? <p role="status"><LoaderCircle size={14} aria-hidden="true" />{t("正在加载三维建筑…")}</p>
        : status === "failed" ? <p role="alert">{t("三维建筑加载失败，请稍后再试")}</p>
        : <>
          <Segmented label="城市光照" options={launch ? CITY_LIGHTS.filter((value) => value !== "dusk") : CITY_LIGHTS} value={launch && light === "dusk" ? "day" : light} onChange={setCityLight} format={(value) => LIGHT_LABELS[value]} />
          {!launch && <>
            <div className="city-foot"><button type="button" className="city-menu-button city-walk" aria-pressed={walking} onClick={(event) => { event.currentTarget.blur(); walkCity(!walking); }}><Footprints size={15} aria-hidden="true" /><span>{t(walking ? "返回俯瞰" : "街头漫步")}</span></button>{walking && <SoundButton />}</div>
            <Menu label={t("城市天气")} options={CITY_WEATHERS} value={weather} onChange={setCityWeather} icon={weather !== "live" ? WEATHER_ICONS[weather] : kind ? KIND_ICONS[kind] : Sun}
              caption={weather !== "live" ? t(WEATHER_LABELS[weather]) : current ?? t("实时天气")} format={(value) => t(WEATHER_LABELS[value])}
              note={current ? <>{t("当地：{0}", current)} · <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0)</> : weather === "live" ? t("暂时没有这一时刻的天气数据，按晴天显示") : null} />
            <Menu label={t("季节")} options={CITY_SEASONS} value={season} onChange={setCitySeason} icon={SEASON_ICONS[shown]} caption={t(SEASON_LABELS[shown])}
              format={(value) => value === "live" ? t("当前季节") + " · " + t(SEASON_LABELS[now.season]) : t(SEASON_LABELS[value])} />
            <Menu label={t("节日")} options={CITY_FESTIVALS} value={festival} onChange={setCityFestival} icon={Gift} caption={t(feast ? FESTIVAL_LABELS[feast] : "节日")}
              format={(value) => value === "live" ? t("按日期") + " · " + t(now.festival ? FESTIVAL_LABELS[now.festival] : "平日") : t(FESTIVAL_LABELS[value])} />
            {feast && status === "ready" && <button type="button" className="city-menu-button city-visit" onClick={visitFestival}>{t(VISIT_LABELS[feast])}</button>}
          </>}
        </>}
      <button type="button" className="city-leave" onClick={onLeave} aria-label={t(launch ? "离开发射场" : "离开城市")}><LogOut size={13} aria-hidden="true" /><span>{t(launch ? "离开发射场" : "离开城市")}</span></button>
    </div>
  </>;
}
