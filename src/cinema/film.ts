import type { LayerToggles } from "../hooks/useLayerSettings.ts";
import type { SolarBodyKey } from "../astronomy/solarSystem.ts";

/**
 * Cinema mode's programme: one film through the whole site. It starts with the
 * Earth, goes on to what people built on it, leaves with a rocket for space,
 * and comes home to a city at night. Every round shows other cities, launch
 * sites and planets. Pure data and arithmetic; director.ts plays it.
 */
export const TOPICS = ["dawn", "temperature", "storms", "quakes", "geology", "flights", "cables", "city", "launch", "satellites", "aurora", "magnetosphere", "belts", "moon", "planet", "solar", "home", "fireworks"] as const;
export type Topic = (typeof TOPICS)[number];

/** Where the camera looks (degrees) and from how far (km); pitch −90 is straight down, heading 0 looks north. */
export interface Look { lon: number; lat: number; range: number; heading: number; pitch: number }
/** Round something in space: turned by `turn` (radians) about its vertical, at `zoom` times its usual distance. */
export interface Orbit { turn: number; zoom: number }

interface Text { title: string; note: string; label: string; credit?: string }
export type Shot =
  /** Over the ground; longitudes count from the subsolar point with `from: "sun"`, from a storm or a city with "subject". */
  | { kind: "look"; from: "map" | "sun" | "subject"; start: Look; end: Look }
  | { kind: "orbit"; around: "magnetosphere" | "belts" | "moon" | "planet"; start: Orbit; end: Orbit }
  /** The planets from above the Sun, out from `start` to `end` astronomical units. */
  | { kind: "solar"; start: number; end: number };
export interface Scene extends Text {
  topic: Topic;
  /** "stage": a city, launch or fireworks, at its own length (src/fireworks/). */
  shot: Shot | "stage";
  seconds: number;
  layers: Partial<LayerToggles>;
}

const REAL = "实时数据", MODEL = "计算位置", ART = "艺术模拟", MAP = "地图数据";
const DAY: Partial<LayerToggles> = { clouds: false, dayNight: false };
const look = (lon: number, lat: number, range: number, heading = 0, pitch = -90): Look => ({ lon, lat, range, heading, pitch });

export const FILM: readonly Scene[] = [
  { topic: "dawn", title: "此刻的地球", note: "晨昏线正扫过大地，夜的一侧亮着城市的灯火", label: REAL,
    seconds: 14, layers: { dayNight: true, lights: true, clouds: true },
    shot: { kind: "look", from: "sun", start: look(-128, 12, 17_500), end: look(-72, 24, 13_500) } },
  { topic: "temperature", title: "全球气温", note: "同一时刻，从极地的严寒到赤道的炎热", label: REAL, credit: "NOAA GFS",
    seconds: 11, layers: { ...DAY, temperature: true },
    shot: { kind: "look", from: "map", start: look(35, 18, 15_500), end: look(92, 26, 13_000) } },
  { topic: "storms", title: "正在移动的风暴", note: "热带气旋的路径与未来几天的预报", label: REAL, credit: "GDACS · NASA EONET",
    seconds: 11, layers: { ...DAY, clouds: true, storms: true },
    shot: { kind: "look", from: "subject", start: look(-6, -4, 7_800, 0, -72), end: look(0, 0, 4_200, 12, -58) } },
  { topic: "quakes", title: "环太平洋火环", note: "最近的地震，沿着板块的边界和火山排列", label: REAL, credit: "USGS · Bird (2003) PB2002 · Smithsonian GVP",
    seconds: 13, layers: { ...DAY, quakes: true, plates: true, volcanoes: true },
    shot: { kind: "look", from: "map", start: look(118, 4, 12_000), end: look(172, 22, 10_500) } },
  { topic: "geology", title: "大地的年代", note: "每一种颜色，都是一段地质年代的岩石", label: MAP, credit: "Macrostrat (CC BY 4.0)",
    seconds: 11, layers: { ...DAY, geology: true },
    shot: { kind: "look", from: "map", start: look(76, 24, 5_200, 0, -70), end: look(98, 31, 4_300, 18, -56) } },
  { topic: "flights", title: "此刻的航班", note: "每一个光点，都是一架正在飞行的飞机", label: REAL, credit: "adsb.lol (ODbL) · OpenSky Network",
    seconds: 13, layers: { dayNight: true, lights: true, flights: true },
    shot: { kind: "look", from: "map", start: look(-6, 45, 4_600, 10, -62), end: look(16, 50, 2_700, 38, -44) } },
  { topic: "cables", title: "海底的互联网", note: "大洋底部的光缆，连接着各个大陆", label: MAP, credit: "© OpenStreetMap contributors (ODbL)",
    seconds: 12, layers: { ...DAY, cables: true },
    shot: { kind: "look", from: "map", start: look(-58, 26, 8_200, 0, -78), end: look(-22, 42, 6_000, 22, -58) } },
  { topic: "city", title: "", note: "", label: ART, seconds: 0, layers: {}, shot: "stage" },
  // Over a pad the layers are out of sight, but their data come in: the satellites are ready when the rocket has gone.
  { topic: "launch", title: "", note: "", label: ART, seconds: 0, layers: { lights: true, starlink: true }, shot: "stage" },
  { topic: "satellites", title: "近地轨道上的星群", note: "数千颗星链卫星，每 95 分钟左右绕地球一圈", label: MODEL, credit: "CelesTrak",
    seconds: 13, layers: { dayNight: true, lights: true, starlink: true },
    shot: { kind: "look", from: "sun", start: look(66, 8, 9_000, 0, -90), end: look(112, 24, 15_000, 0, -90) } },
  { topic: "aurora", title: "极光", note: "太阳风的粒子，点亮了极地的夜空", label: REAL, credit: "NOAA SWPC",
    seconds: 13, layers: { dayNight: true, lights: true, aurora: true },
    shot: { kind: "look", from: "sun", start: look(150, 66, 5_600, -12, -52), end: look(188, 71, 4_000, 22, -36) } },
  { topic: "magnetosphere", title: "地球的护盾", note: "磁层在太阳风中撑开，挡住带电的粒子", label: REAL, credit: "NOAA SWPC",
    seconds: 13, layers: { dayNight: true, solarWind: true },
    shot: { kind: "orbit", around: "magnetosphere", start: { turn: -0.35, zoom: 1.15 }, end: { turn: 0.3, zoom: 0.82 } } },
  { topic: "belts", title: "辐射带与轨道", note: "从低轨道到 36,000 千米高的地球同步轨道", label: MODEL, credit: "CelesTrak",
    seconds: 12, layers: { dayNight: true, orbitBands: true, radiationBelts: true, geoSats: true },
    shot: { kind: "orbit", around: "belts", start: { turn: -0.3, zoom: 0.72 }, end: { turn: 0.45, zoom: 1.05 } } },
  { topic: "moon", title: "月球", note: "离我们约 38 万千米，是人类到过的最远的地方", label: MODEL, credit: "Solar System Scope (CC BY 4.0)",
    seconds: 12, layers: { dayNight: true, solarSystem: true },
    shot: { kind: "orbit", around: "moon", start: { turn: -0.55, zoom: 1.35 }, end: { turn: 0.35, zoom: 0.78 } } },
  { topic: "planet", title: "", note: "", label: MODEL, credit: "Solar System Scope (CC BY 4.0)",
    seconds: 12, layers: { dayNight: true, solarSystem: true },
    shot: { kind: "orbit", around: "planet", start: { turn: -0.5, zoom: 1.4 }, end: { turn: 0.3, zoom: 0.85 } } },
  { topic: "solar", title: "太阳系", note: "行星沿着各自的轨道运行，这里每秒走过 10 天", label: MODEL,
    seconds: 16, layers: { dayNight: true, solarSystem: true },
    shot: { kind: "solar", start: 2.2, end: 58 } },
  { topic: "home", title: "回家", note: "从太空，回到有灯火的地方", label: REAL,
    seconds: 9, layers: { dayNight: true, lights: true, clouds: true },
    shot: { kind: "look", from: "subject", start: look(-50, -6, 62_000), end: look(0, 0, 2_600) } },
  { topic: "fireworks", title: "", note: "", label: ART, seconds: 0, layers: {}, shot: "stage" },
];

/** The planet of each round, with its line. */
export const PLANET_ROUNDS: readonly { key: SolarBodyKey; title: string; note: string }[] = [
  { key: "Saturn", title: "土星", note: "光环直径约 28 万千米，主要由冰组成" },
  { key: "Jupiter", title: "木星", note: "最大的行星，质量超过其他行星总和的两倍" },
  { key: "Mars", title: "火星", note: "一颗寒冷、布满氧化铁尘土的红色星球" },
  { key: "Neptune", title: "海王星", note: "离太阳最远的行星，绕行一圈约 165 年" },
  { key: "Venus", title: "金星", note: "浓密的大气使它成为最热的行星" },
  { key: "Uranus", title: "天王星", note: "自转轴几乎躺在轨道平面上" },
];

const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** Moving all the time, a little slower at both ends: a shot never stands still. */
export const glide = (t: number) => { const x = Math.min(1, Math.max(0, t)); return 0.6 * x + 0.4 * ease(x); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Distances change by equal factors, so a long way in or out looks even. */
const scale = (a: number, b: number, t: number) => a * (b / a) ** t;

const clampLatitude = (lat: number) => Math.min(84, Math.max(-84, lat));
/** `origin`: the subsolar point, the storm or the city the shot counts from. */
export function lookAt(shot: Extract<Shot, { kind: "look" }>, t: number, origin: { longitude: number; latitude: number }): Look {
  const s = glide(t), { start, end } = shot;
  return {
    lon: (shot.from === "map" ? 0 : origin.longitude) + mix(start.lon, end.lon, s),
    lat: clampLatitude((shot.from === "subject" ? origin.latitude : 0) + mix(start.lat, end.lat, s)),
    range: scale(start.range, end.range, s), heading: mix(start.heading, end.heading, s), pitch: mix(start.pitch, end.pitch, s),
  };
}
export function orbitAt(shot: Extract<Shot, { kind: "orbit" }>, t: number): Orbit {
  const s = glide(t);
  return { turn: mix(shot.start.turn, shot.end.turn, s), zoom: scale(shot.start.zoom, shot.end.zoom, s) };
}
export const solarDistanceAt = (shot: Extract<Shot, { kind: "solar" }>, t: number) => scale(shot.start, shot.end, glide(t));
