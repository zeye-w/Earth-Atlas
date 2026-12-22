import { t } from "../i18n";
import { useSyncExternalStore } from "react";
import { LoaderCircle, LogOut } from "lucide-react";
import { CITY_LIGHTS, getCityLight, getCityStatus, isCityViewing, setCityLight, subscribeCityStatus, viewedKind, type CityLight } from "../fireworks/cityContext";
import { Segmented } from "../ui/controls";

const LIGHT_LABELS: Record<CityLight, string> = { day: "白天光照", night: "夜晚光照", live: "实时光照" };

/** Over the globe while the 3D city view is open: its loading note, then the light switch; and the way out, since zooming out stops at the city's edge. */
export function CityViewBar({ playing, onLeave }: { playing: boolean; onLeave: () => void }) {
  const viewing = useSyncExternalStore(subscribeCityStatus, isCityViewing);
  const status = useSyncExternalStore(subscribeCityStatus, getCityStatus);
  const light = useSyncExternalStore(subscribeCityStatus, getCityLight);
  // Out of the way of a show, except to say what it is waiting for.
  if (!viewing || (playing && status !== "loading")) return null;
  return (
    <div className="city-bar" title={status === "ready" ? t("白天与夜晚光照为示意，不代表当地此刻的昼夜") : undefined}>
      {status === "loading" ? <p role="status"><LoaderCircle size={14} aria-hidden="true" />{t("正在加载三维建筑…")}</p>
        : status === "failed" ? <p role="alert">{t("三维建筑加载失败，请稍后再试")}</p>
        : <Segmented label="城市光照" options={CITY_LIGHTS} value={light} onChange={setCityLight} format={(value) => LIGHT_LABELS[value]} />}
      <button type="button" className="city-leave" onClick={onLeave}><LogOut size={13} aria-hidden="true" />{t(viewedKind() === "launch" ? "离开发射场" : "离开城市")}</button>
    </div>
  );
}
