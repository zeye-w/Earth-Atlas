import { setLocale, t, useLocale } from "../i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Clapperboard, Crosshair, Film, Layers, Maximize, Minimize, Orbit, Search, Share2, Sunrise, SlidersHorizontal } from "lucide-react";
import { AUTO_QUALITY_MIN_FPS, RENDER_QUALITY_LABELS, RENDER_QUALITY_ORDER, type RenderQuality } from "../performance";
import { ICON, Segmented } from "../ui/controls";
import { analyticsOptedOut, setAnalyticsEnabled } from "../analytics";

interface Props {
  tourOpen: boolean;
  tourDisabled: boolean;
  onTour: () => void;
  cinemaDisabled: boolean;
  onCinema: () => void;
  clock: ReactNode;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onShare: () => void;
  livePhotoOpen: boolean;
  onLivePhoto: () => void;
  controlsOpen: boolean;
  onToggleControls: () => void;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  quality: RenderQuality;
  onChooseQuality: (quality: RenderQuality) => void;
  autoQuality: boolean;
  onAutoQuality: (auto: boolean) => void;
}

export function TopBar(props: Props) {
  const locale = useLocale();
  const { clock, searchOpen, onToggleSearch, onShare, controlsOpen, onToggleControls, detailsOpen, onToggleDetails } = props;
  return (
    <header className="topbar">
      <a className="brand" href={"/?lang=" + locale} aria-label={t("TerraScope 首页")}>
        <span className="brand-symbol" aria-hidden="true"><Orbit size={18} strokeWidth={1.6} /></span>
        <span className="brand-name">TERRA<strong>SCOPE</strong></span>
        <span className="brand-divider" />
        <span className="brand-caption">{t("数字地球")}</span>
      </a>
      <div className="header-right">
        {clock}
        <div className="header-actions" role="group" aria-label={t("页面视图控制")}>
          <button type="button" className="header-action language-toggle" lang={locale === "en" ? "zh-CN" : "en"}
            aria-label={locale === "en" ? "切换到中文" : "Switch to English"} title={locale === "en" ? "切换到中文" : "Switch to English"}
            onClick={() => setLocale(locale === "en" ? "zh" : "en")}>{locale === "en" ? "中文" : "EN"}</button>
          <button type="button" className="header-action" aria-label={t("搜索地点")} aria-expanded={searchOpen} aria-controls="place-search-panel" onClick={onToggleSearch}><Search {...ICON} /><span className="action-caption">{t("搜索")}</span></button>
          <button type="button" className="header-action" aria-label={t("分享当前场景")} onClick={onShare}><Share2 {...ICON} /><span className="action-caption">{t("分享")}</span></button>
          <button type="button" className={"header-action" + (props.livePhotoOpen ? " active" : "")} aria-label={t("录制 iPhone 实况图")} aria-expanded={props.livePhotoOpen} onClick={props.onLivePhoto}><Film {...ICON}/><span className="action-caption">{t("实况图")}</span></button>
          <button type="button" className={"header-action" + (controlsOpen ? " active" : "")} onClick={onToggleControls} aria-label={t("图层")} aria-expanded={controlsOpen} aria-controls="earth-layer-panel">
            <Layers {...ICON} aria-hidden="true" /><span className="action-caption">{t("图层")}</span>
          </button>
          <button type="button" className={"header-action" + (detailsOpen ? " active" : "")} onClick={onToggleDetails} aria-label={t("地点")} aria-expanded={detailsOpen} aria-controls="earth-inspector-panel">
            <Crosshair {...ICON} aria-hidden="true" /><span className="action-caption">{t("地点")}</span>
          </button>
          <button type="button" className={"header-action"+(props.tourOpen?" active":"")} aria-label={t("晨昏线旅行")} aria-expanded={props.tourOpen} disabled={props.tourDisabled} onClick={props.onTour}><Sunrise {...ICON}/><span className="action-caption">{t("旅行")}</span></button>
          <button type="button" className="header-action" aria-label={t("电影模式")} title={t("全屏连播整个网站：地球、太空、城市、发射与烟花")} disabled={props.cinemaDisabled} onClick={props.onCinema}><Clapperboard {...ICON} aria-hidden="true" /><span className="action-caption">{t("电影")}</span></button>
          <SettingsMenu {...props} />
        </div>
      </div>
    </header>
  );
}

function SettingsMenu({ quality, onChooseQuality, autoQuality, onAutoQuality }: Props) {
  const [statsOn, setStatsOn] = useState(() => !analyticsOptedOut());
  const anchorRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  // Close the popover on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!anchorRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // The intro lives in index.html and runs before the app: reload with ?intro=1.
  const replayIntro = () => {
    const url = new URL(window.location.href);
    url.searchParams.set("intro", "1");
    url.hash = "";
    window.location.assign(url);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <div className="settings-anchor" ref={anchorRef}>
      <button type="button" className={"header-action" + (open ? " active" : "")} onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="view-settings" aria-label={t("显示设置")}>
        <SlidersHorizontal {...ICON} aria-hidden="true" /><span className="action-caption">{t("设置")}</span>
      </button>
      {open && (
        <div id="view-settings" className="settings-popover" role="dialog" aria-label={t("显示设置")}>
          <div className="metric-label">{t("RENDER QUALITY · 画质")}</div>
          <Segmented label={t("渲染画质")} options={RENDER_QUALITY_ORDER} value={quality} onChange={onChooseQuality} format={(q) => RENDER_QUALITY_LABELS[q]} />
          <p className="settings-hint">{t("省电模式降低分辨率并关闭玻璃模糊，适合笔记本和手机。")}</p>
          <label className="settings-toggle">
            <input type="checkbox" checked={autoQuality} onChange={(event) => onAutoQuality(event.target.checked)} />
            <span><strong>{t("自动调整画质")}</strong><small>{t(autoQuality ? "拖动时帧率持续低于 " + AUTO_QUALITY_MIN_FPS + " fps 会自动降低一档" : "已改为手动选择画质")}</small></span>
          </label>
          <label className="settings-toggle">
            <input type="checkbox" checked={statsOn} onChange={(event) => { setAnalyticsEnabled(event.target.checked); setStatsOn(event.target.checked); }} />
            <span><strong>{t("匿名使用统计")}</strong><small>{t(statsOn ? "只统计匿名的访问与功能使用次数，不收集个人信息" : "已关闭，不再发送任何统计")}</small></span>
          </label>
          <button type="button" className="settings-row" onClick={replayIntro}>
            <Clapperboard {...ICON} aria-hidden="true" />
            <span>{t("重看开场")}</span>
          </button>
          <button type="button" className="settings-row" onClick={toggleFullscreen}>
            {fullscreen ? <Minimize {...ICON} aria-hidden="true" /> : <Maximize {...ICON} aria-hidden="true" />}
            <span>{t(fullscreen ? "退出全屏" : "全屏浏览")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
