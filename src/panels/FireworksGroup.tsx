import { t } from "../i18n";
import { Clapperboard, Sparkles, Square } from "lucide-react";
import { useSyncExternalStore } from "react";
import { getCityStatus, prepareCity, subscribeCityStatus } from "../fireworks/cityContext";
import { SHOW_CITIES } from "../fireworks/cityStages";
import { LayerGroup, Segmented } from "../ui/controls";
import type { FireworkSite } from "../fireworks/FireworksOverlay";
import { FIREWORK_STYLES, type FireworkStyle } from "../fireworks/physics";
import { getExperience, subscribeExperience, updateExperience, type ExperienceMode } from "../fireworks/experience";
import "./fireworks.css";
import { SpaceShowControls } from "./SpaceShowControls";
import { requestShowWarmup } from "../fireworks/shaderWarmup";

const STYLE_LABELS: Record<FireworkStyle, string> = { bloom: "球形", ring: "环形", willow: "金柳" };

interface Props {
  site: FireworkSite;
  style: FireworkStyle;
  running: boolean;
  ready: boolean;
  onChooseSite: (site: FireworkSite) => void;
  onChooseStyle: (style: FireworkStyle) => void;
  onLaunch: () => void;
  onStop: () => void;
  onCinema: () => void;
}

export function FireworksGroup({ site, style, running, ready, onChooseSite, onChooseStyle, onLaunch, onStop, onCinema }: Props) {
  const cityStatus = useSyncExternalStore(subscribeCityStatus, getCityStatus, getCityStatus);
  const experience = useSyncExternalStore(subscribeExperience, getExperience, getExperience);
  const space = experience.mode === "space";
  // A virtual launch started from LAUNCHES is not this panel's show.
  const showing = running && experience.mode === "fireworks";
  return (
    <LayerGroup title="EXPERIENCES" subtitle={t("互动体验 · 烟花与太空观演")}>
      <div className="fireworks-controls" onPointerEnter={requestShowWarmup} onFocus={requestShowWarmup}>
        <Segmented label={t("互动体验")} options={["fireworks", "space"] as const} value={space ? "space" : "fireworks"}
          onChange={(mode: ExperienceMode) => { onStop(); updateExperience({ mode, phase: "idle", altitude: 0, speed: 0 }); }}
          format={mode => mode === "space" ? t("太空观演") : t("虚拟烟花")} />
        {space ? <SpaceShowControls running={running} ready={ready} onLaunch={onLaunch} onStop={onStop} /> : <>
        <div className="fireworks-heading"><Sparkles size={16} aria-hidden="true" /><span>{t("FIREWORKS")} <small>{t("烟花表演")}</small></span></div>
        <p className="fireworks-note">{t("在三维城市的夜空中燃放烟花。效果为艺术模拟，不代表真实事件。")}</p>
        <div className="fireworks-cities" aria-label={t("烟花表演地点")}>
          {SHOW_CITIES.map((preset) => (
            <button key={preset.label} type="button" className={site.label === preset.label ? "selected" : ""}
              aria-pressed={site.label === preset.label} onClick={() => { prepareCity(preset.city); onChooseSite(preset); }}>{t(preset.label)}</button>
          ))}
        </div>
        <p className="fireworks-site" role="status">{t("地点：{0}·{1}°,{2}°", t(site.label), t(site.latitude.toFixed(2)), t(site.longitude.toFixed(2)))}</p>
        <Segmented label={t("烟花样式")} options={FIREWORK_STYLES} value={style} onChange={onChooseStyle} format={(value) => STYLE_LABELS[value]} />
        <div className="fireworks-actions">
          <button type="button" className="fireworks-launch" onClick={onLaunch} disabled={!ready}>
            <Sparkles size={14} aria-hidden="true" /> {t(showing ? "重新播放" : "开始烟花表演")}
          </button>
          <button type="button" className="fireworks-stop" onClick={onStop} disabled={!showing} aria-label={t("停止烟花表演")}><Square size={13} aria-hidden="true" />{t("停止")}</button>
        </div>
        <button type="button" className="cinema-open" disabled={!ready} onClick={onCinema}><Clapperboard size={14} aria-hidden="true" />{t("电影模式 · 全屏连播")}</button>
        <p className="fireworks-note">{t("自动播放三轮 · 在城市中可随时转动和缩放镜头 · 结束后可留在城市里再放一场")}</p>
        <p className="fireworks-note">{t("想看火箭发射？在「LAUNCHES · 火箭发射」里选择真实发射场。")}</p>
        <p className="fireworks-note">{t("夜间窗灯为艺术示意，不代表真实亮灯情况")}</p>
        {cityStatus === "failed" && (
          <p className="fireworks-note" role="status">{t("{0}·{1}仍可正常播放", t("城市模型加载失败"), t("烟花"))}</p>
        )}
        </>}
      </div>
    </LayerGroup>
  );
}
