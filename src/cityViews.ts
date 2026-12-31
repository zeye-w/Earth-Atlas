/** The layer panel's quick city list, with where each city's 3D buildings are looked at. */
export interface Region {
  label: string;
  subtitle: string;
  lat: number;
  lon: number;
  /** The "city model" view (`id`: its ground plan, scripts/city/build-ground.py): a district with buildings worth seeing, which the city centre point often is not. */
  model: { id: string; label: string; lat: number; lon: number };
}

/** "overview": the region from 3,500 km up; "model": its 3D buildings up close. */
export type CityView = "overview" | "model" | "world";
export const CITY_VIEWS: readonly CityView[] = ["overview", "world", "model"];

export const OVERVIEW_HEIGHT_M = 3_500_000;

export const REGIONS: readonly Region[] = [
  { label: "北京", subtitle: "Beijing · 中国", lat: 39.9042, lon: 116.4074, model: { id: "beijing", label: "国贸 CBD", lat: 39.9087, lon: 116.4605 } },
  { label: "上海", subtitle: "Shanghai · 中国", lat: 31.2304, lon: 121.4737, model: { id: "shanghai", label: "陆家嘴 · 外滩", lat: 31.2370, lon: 121.5010 } },
  { label: "华盛顿", subtitle: "Washington, D.C. · 美国", lat: 38.9072, lon: -77.0369, model: { id: "washington", label: "国家广场", lat: 38.8895, lon: -77.0353 } },
  { label: "伦敦", subtitle: "London · 英国", lat: 51.5074, lon: -0.1278, model: { id: "london", label: "伦敦金融城", lat: 51.5138, lon: -0.0837 } },
  { label: "巴黎", subtitle: "Paris · 法国", lat: 48.8566, lon: 2.3522, model: { id: "paris", label: "埃菲尔铁塔", lat: 48.8584, lon: 2.2945 } },
  { label: "东京", subtitle: "Tokyo · 日本", lat: 35.6762, lon: 139.6503, model: { id: "tokyo", label: "东京站 · 丸之内", lat: 35.6812, lon: 139.7671 } },
  { label: "纽约", subtitle: "New York · 美国", lat: 40.7128, lon: -74.0060, model: { id: "new-york", label: "曼哈顿下城", lat: 40.7075, lon: -74.0113 } },
  { label: "采尔马特", subtitle: "Zermatt · 瑞士", lat: 46.0207, lon: 7.7491, model: { id: "zermatt", label: "马特洪峰", lat: 46.0207, lon: 7.7491 } },
  { label: "香港", subtitle: "Hong Kong · 中国", lat: 22.3193, lon: 114.1694, model: { id: "hong-kong", label: "维多利亚港", lat: 22.2850, lon: 114.1620 } },
  { label: "迪拜", subtitle: "Dubai · 阿联酋", lat: 25.2048, lon: 55.2708, model: { id: "dubai", label: "哈利法塔", lat: 25.1960, lon: 55.2760 } },
  { label: "悉尼", subtitle: "Sydney · 澳大利亚", lat: -33.8688, lon: 151.2093, model: { id: "sydney", label: "悉尼港", lat: -33.8600, lon: 151.2110 } },
  { label: "雷克雅未克", subtitle: "Reykjavík · 冰岛", lat: 64.1466, lon: -21.9426, model: { id: "reykjavik", label: "老城 · 哈帕音乐厅", lat: 64.1460, lon: -21.9330 } },
  { label: "曼彻斯特", subtitle: "Manchester · 英国", lat: 53.4808, lon: -2.2426, model: { id: "manchester", label: "迪恩斯盖特", lat: 53.4770, lon: -2.2490 } },
  { label: "开普敦", subtitle: "Cape Town · 南非", lat: -33.9249, lon: 18.4241, model: { id: "cape-town", label: "桌山 · 海滨区", lat: -33.9140, lon: 18.4200 } },
  { label: "大溪地", subtitle: "Tahiti · 法属波利尼西亚", lat: -17.5350, lon: -149.5696, model: { id: "papeete", label: "帕皮提", lat: -17.5375, lon: -149.5665 } },
];

/** Great-circle distance in km. */
function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * The listed city the camera is at (within 150 km, no higher than the
 * overview), so that changing the view moves the camera only then.
 */
export function cityAtCamera(camera: { lat: number; lon: number; height: number }): Region | null {
  if (!(camera.height <= OVERVIEW_HEIGHT_M * 1.3)) return null;
  return REGIONS.find((r) => distanceKm(camera.lat, camera.lon, r.lat, r.lon) <= 150) ?? null;
}
