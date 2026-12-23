import { t } from "../i18n";
import { useSyncExternalStore } from "react";
import { CloudFog, CloudRain, LoaderCircle, LogOut, Sun } from "lucide-react";
import { CITY_LIGHTS, CITY_WEATHERS, getCityLight, getCityStatus, isCityViewing, getCityWeather, setCityLight, setCityWeather, subscribeCityStatus, viewedKind, type CityLight, type CityWeather } from "../fireworks/cityContext";
import { Segmented } from "../ui/controls";

const LIGHT_LABELS: Record<CityLight, string> = { day: "白天", dusk: "黄昏", night: "夜晚", live: "实时" };
const WEATHER_LABELS: Record<CityWeather, string> = { clear: "晴天", rain: "雨天", fog: "雾天" };
const WEATHER_ICONS = { clear: Sun, rain: CloudRain, fog: CloudFog } as const;

/** Over the globe while the 3D city view is open: its loading note, then the light switch; and the way out, since zooming out stops at the city's edge. */
export function CityViewBar({ playing, onLeave }: { playing: boolean; onLeave: () => void }) {
  const viewing = useSyncExternalStore(subscribeCityStatus, isCityViewing);
  const status = useSyncExternalStore(subscribeCityStatus, getCityStatus);
  const light = useSyncExternalStore(subscribeCityStatus, getCityLight);
  const weather = useSyncExternalStore(subscribeCityStatus, getCityWeather), launch = viewedKind() === "launch";
  // Out of the way of a show, except to say what it is waiting for.
  if (!viewing || (playing && status !== "loading")) return null;
  return (
    <div className="city-bar" title={status === "ready" ? t("光照与天气为示意，不代表当地此刻的情况") : undefined}>
      {status === "loading" ? <p role="status"><LoaderCircle size={14} aria-hidden="true" />{t("正在加载三维建筑…")}</p>
        : status === "failed" ? <p role="alert">{t("三维建筑加载失败，请稍后再试")}</p>
        : <>
          <Segmented label="城市光照" options={launch ? CITY_LIGHTS.filter((value) => value !== "dusk") : CITY_LIGHTS} value={launch && light === "dusk" ? "day" : light} onChange={setCityLight} format={(value) => LIGHT_LABELS[value]} />
          {!launch && <div className="city-weather" role="radiogroup" aria-label={t("城市天气")}>
            {CITY_WEATHERS.map((value) => { const Icon = WEATHER_ICONS[value]; return (
              <button key={value} type="button" role="radio" aria-checked={weather === value} aria-label={t(WEATHER_LABELS[value])} title={t(WEATHER_LABELS[value])} onClick={() => setCityWeather(value)}><Icon size={15} aria-hidden="true" /></button>); })}
          </div>}
        </>}
      <button type="button" className="city-leave" onClick={onLeave}><LogOut size={13} aria-hidden="true" />{t(viewedKind() === "launch" ? "离开发射场" : "离开城市")}</button>
    </div>
  );
}
