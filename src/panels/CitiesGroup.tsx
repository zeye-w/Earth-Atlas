import { subscribeWorld, worldStatus, type WorldStatus } from "../worldCityLayer";
import { t } from "../i18n";
import { useSyncExternalStore } from "react";
import { ArrowUpRight, Building2, LocateFixed } from "lucide-react";
import { CITY_VIEWS, REGIONS, type CityView, type Region } from "../cityViews";
import { getCityStatus, prepareCity, subscribeCityStatus } from "../fireworks/cityContext";
import { LayerGroup, Segmented } from "../ui/controls";

const VIEW_LABELS: Record<CityView, string> = { overview: "区域俯瞰", world: "全球三维", model: "城市模型" };

const messages: Record<WorldStatus,string> = {
  flat: "部分地形暂不可用，已用平地替代，仍可倾斜视角",
  far: "选择城市或放大到 9 公里以下查看街区，继续放大查看建筑",
  loading: "正在加载三维建筑…",
  ready: "按住鼠标中键拖动可倾斜视角，灯光随地球时间变化",
  failed: "建筑数据暂不可用，稍后自动重试",
  partial: "部分街区加载失败，稍后自动重试",
};

interface Props {
  view: CityView;
  onView: (view: CityView) => void;
  onFlyTo: (region: Region) => void;
}

/** Quick city list: fly over the region, or down to its 3D buildings (src/fireworks/cityScenery.ts). */
export function CitiesGroup({ view, onView, onFlyTo }: Props) {
  const status = useSyncExternalStore(subscribeCityStatus, getCityStatus, getCityStatus);
  const world = useSyncExternalStore(subscribeWorld, worldStatus, worldStatus);
  const model = view === "model";
  const Mark = view !== "overview" ? Building2 : LocateFixed;
  return (
    <LayerGroup title="CITIES" subtitle={t("城市快速定位")}>
      <div className="city-view"><Segmented label={t("城市视图")} options={CITY_VIEWS} value={view} onChange={onView} format={(v) => VIEW_LABELS[v]} /></div>
      {view === "world" && <p className="city-view-note" role="status">{t(messages[world])}<br/>{t("建筑来自 OpenStreetMap，覆盖与高度精度因地区而异，材质和灯光为模拟效果")}</p>}
      <div className="regions">
        {REGIONS.map((region) => (
          <button key={region.label} type="button" className="region-btn" onClick={() => onFlyTo(region)}
            onPointerEnter={() => { if (model) prepareCity(region.model.id); }}>
            <Mark size={16} strokeWidth={1.7} className="region-mark" aria-hidden="true" />
            <span><strong>{t(region.label)}</strong><small>{t(view !== "overview" ? region.model.label : region.subtitle)}</small></span>
            <ArrowUpRight size={14} className="region-arrow" aria-hidden="true" />
          </button>
        ))}
      </div>
      {model && <p className="city-view-note" role="status">
        {t(status === "loading" ? "正在加载三维建筑…" : status === "failed" ? "城市模型加载失败，可再次点击城市重试" : "建筑、道路、水面和绿地来自 OpenStreetMap；外墙、屋顶、树木、车辆、船只、路灯、天空、白天光照与夜间灯光均为示意，不代表真实外观或当地此刻的情况")}
      </p>}
    </LayerGroup>
  );
}
