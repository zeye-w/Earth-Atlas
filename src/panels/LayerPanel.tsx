import { t } from "../i18n";
import type { ReactNode } from "react";
import { ChevronDown, Info, X } from "lucide-react";
import type { LayerToggles } from "../hooks/useLayerSettings";
import { LAYER_INFO, PANEL_TABS, TAB_LABELS, openedCounts, openedLayers, type LayerTab } from "./layerTabs";

interface Props {
  open: boolean;
  onClose: () => void;
  tab: LayerTab;
  onTab: (tab: LayerTab) => void;
  layers: LayerToggles;
  setLayer: (key: keyof LayerToggles, value: boolean) => void;
  /** The layer groups, each wrapped in a <TabPane>. */
  children: ReactNode;
}

/** One category's groups; hidden (not unmounted) on other tabs, so their state survives. */
export function TabPane({ tab, current, children }: { tab: LayerTab; current: LayerTab; children: ReactNode }) {
  return <div className="tab-pane" id={"layer-tab-" + tab} role="tabpanel" aria-labelledby={"layer-tab-button-" + tab} hidden={tab !== current}>{children}</div>;
}

/** The left glass card: the layers (category tabs, the layers turned on, the groups) or, on the "play" tab, the experiences. */
export function LayerPanel({ open, onClose, tab, onTab, layers, setLayer, children }: Props) {
  const play = tab === "play";
  const counts = openedCounts(layers);
  const opened = openedLayers(layers);
  return (
    <aside id="earth-layer-panel" aria-label={t(play ? "体验" : "地球图层")} aria-hidden={!open} inert={!open} className={"sidebar glass-panel" + (!open ? " is-collapsed" : "")}>
      <button type="button" className="panel-dismiss" onClick={onClose} aria-label={t("收起图层面板")}><X size={15} aria-hidden="true" /></button>
      <div className="side-content">
        <h1 className="compact">{t(play ? "体验" : "图层")}</h1>
        {play && <p className="lead">{t("走进城市，看一场表演，或跟着镜头旅行。")}</p>}

        {!play && <div className="layer-tabs" role="tablist" aria-label={t("图层分类")}>
          {PANEL_TABS.map((name) => (
            <button key={name} type="button" role="tab" id={"layer-tab-button-" + name} aria-controls={"layer-tab-" + name} aria-selected={tab === name}
              className={tab === name ? "active" : ""} onClick={() => onTab(name)}>
              {t(TAB_LABELS[name])}{counts[name] > 0 && <b aria-label={t("已打开 {0} 个", counts[name])}>{counts[name]}</b>}
            </button>
          ))}
        </div>}

        {!play && opened.length > 0 && (
          <div className="opened-layers" role="group" aria-label={t("已打开的图层")}>
            <span>{t("已打开")}</span>
            {opened.map((key) => (
              <button key={key} type="button" onClick={() => setLayer(key, false)} aria-label={t("关闭{0}", t(LAYER_INFO[key].label))} title={t("关闭{0}", t(LAYER_INFO[key].label))}>
                {t(LAYER_INFO[key].label)}<X size={11} aria-hidden="true" />
              </button>
            ))}
            {opened.length > 1 && <button type="button" className="clear" onClick={() => { for (const key of opened) setLayer(key, false); }}>{t("全部关闭")}</button>}
          </div>
        )}

        {children}

        <details className="sidebar-note">
          <summary><Info size={14} className="note-icon" aria-hidden="true" /><span>{t("数据来源与说明")}</span><ChevronDown size={13} aria-hidden="true" /></summary>
          <p>{t("影像与城市夜光来自 NASA GIBS（Blue / Black Marble）与 Natural Earth，卫星轨道来自 CelesTrak，极光预报与太阳风来自 NOAA SWPC，航班位置来自 OpenSky Network 志愿者 ADS-B 接收网，地震来自 USGS，火山来自 Smithsonian GVP，板块边界来自 Bird (2003) PB2002（Nordpil 整理，ODC-BY），地质数据来自 Macrostrat，月亮、日月食与行星由 astronomy-engine（MIT）计算，流星雨数据来自国际流星组织（IMO），星空来自 NASA SVS 深空星图 2020，太阳图像来自 NASA SDO，耀斑数据来自 NOAA SWPC。卫星位置为轨道推算；地质图反映地表单元，不代表地下岩层。")}</p>
        </details>
      </div>
      <div className="sidebar-bottom">TERRASCOPE <span>—</span> MVP 0.2</div>
    </aside>
  );
}
