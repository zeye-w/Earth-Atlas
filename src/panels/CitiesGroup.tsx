import { t } from "../i18n";
import { useSyncExternalStore } from "react";
import { ArrowUpRight, Building2, LocateFixed } from "lucide-react";
import { CITY_VIEWS, REGIONS, type CityView, type Region } from "../cityViews";
import { canLoadCity, getCityStatus, prepareCities, subscribeCityStatus } from "../fireworks/cityContext";
import { LayerGroup, Segmented } from "../ui/controls";

const VIEW_LABELS: Record<CityView, string> = { overview: "区域俯瞰", model: "城市模型" };

interface Props {
  view: CityView;
  onView: (view: CityView) => void;
  onFlyTo: (region: Region) => void;
}

/** Quick city list: fly over the region, or down to its 3D buildings (the fireworks' city backdrop). */
export function CitiesGroup({ view, onView, onFlyTo }: Props) {
  const status = useSyncExternalStore(subscribeCityStatus, getCityStatus, getCityStatus);
  const available = canLoadCity(import.meta.env.VITE_CESIUM_ION_TOKEN);
  const model = available && view === "model";
  const Mark = model ? Building2 : LocateFixed;
  return (
    <LayerGroup title="CITIES" subtitle={t("城市快速定位")}>
      <div onPointerEnter={prepareCities} onFocus={prepareCities}>
      {available && <div className="city-view"><Segmented label={t("城市视图")} options={CITY_VIEWS} value={view} onChange={onView} format={(v) => VIEW_LABELS[v]} /></div>}
      <div className="regions">
        {REGIONS.map((region) => (
          <button key={region.label} type="button" className="region-btn" onClick={() => onFlyTo(region)}>
            <Mark size={16} strokeWidth={1.7} className="region-mark" aria-hidden="true" />
            <span><strong>{t(region.label)}</strong><small>{t(model ? region.model.label : region.subtitle)}</small></span>
            <ArrowUpRight size={14} className="region-arrow" aria-hidden="true" />
          </button>
        ))}
      </div>
      {model && <p className="city-view-note" role="status">
        {t(status === "loading" ? "正在加载三维建筑…" : status === "failed" ? "城市模型加载失败，可再次点击城市重试" : "建筑、道路、水面和绿地来自 OpenStreetMap；外墙、屋顶、树木、天空、白天光照与夜间灯光均为示意，不代表真实外观或当地此刻的情况")}
      </p>}
      </div>
    </LayerGroup>
  );
}
