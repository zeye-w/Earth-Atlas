import { t, localeTag, useLocale } from "../i18n";
import { useMemo } from "react";
import { FastForward, Orbit, Pause, Play, Sun, Telescope, Undo2 } from "lucide-react";
import type { LayerToggles } from "../hooks/useLayerSettings";
import type { AstronomyModule } from "../layers/useAstronomy";
import type { SolarBody } from "../layers/useSolarSystem";
import { distanceLabel, lightTimeLabel } from "../spaceData";
import { ICON, LayerGroup, ToggleRow } from "../ui/controls";
import { now } from "../clock";
import "./solarsystem.css";

export interface SolarLapse { time: number; playing: boolean; daysPerSecond: 1 | 10 | 100 }
const SPEEDS = [1, 10, 100] as const;
const VISIBILITY = { morning: "黎明前在东方", evening: "日落后在西方", night: "整夜可见", hidden: "太靠近太阳，看不到" } as const;

const dayLabel = (time: number) => new Intl.DateTimeFormat(localeTag(), { year: "numeric", month: "short", day: "numeric" }).format(time);

interface Props {
  layers: LayerToggles;
  setLayer: (key: keyof LayerToggles, value: boolean) => void;
  module: AstronomyModule | null;
  failed: boolean;
  lapse: SolarLapse | null;
  onLapse: (lapse: SolarLapse | null) => void;
  onView: (scale: "inner" | "outer") => void;
  selected: SolarBody | null;
  onSelectPlanet: (key: SolarBody) => void;
  /** Fly close to a moon that has a map. */
  onViewMoon: (key: string) => void;
  reveal?: unknown;
}

/** The planets and their orbits around the globe, with a fast-forward clock. */
export function SolarSystemGroup({ layers, setLayer, module, failed, lapse, onLapse, onView, selected, onSelectPlanet, onViewMoon, reveal }: Props) {
  const locale = useLocale();
  const at = lapse?.time ?? now();
  // Ten-minute steps are plenty for the list.
  const step = Math.floor(at / 600_000);
  const planets = useMemo(() => (module && layers.solarSystem ? module.planetsNow(step * 600_000) : []), [module, layers.solarSystem, step]);
  return (
    <LayerGroup title="SOLAR SYSTEM" subtitle={t("太阳系 · 行星与轨道")} reveal={reveal}>
      <ToggleRow icon={<Sun {...ICON} />} title={t("太阳系")} caption={t("八大行星与冥王星的位置和轨道 · 小行星带与柯伊伯带")}
        checked={layers.solarSystem} onChange={(v) => setLayer("solarSystem", v)} />
      {layers.solarSystem && (
        <div className="layer-extra solar-system">
          {!module && <p className="layer-status">{t(failed ? "天文计算模块加载失败，请刷新页面重试。" : "正在加载天文计算…")}</p>}
          <div className="solar-views">
            <button type="button" className="cislunar-button" onClick={() => onView("inner")}><Telescope size={14} aria-hidden="true" />{t("内太阳系")}</button>
            <button type="button" className="cislunar-button" onClick={() => onView("outer")}><Orbit size={14} aria-hidden="true" />{t("外太阳系")}</button>
          </div>
          <div className="solar-clock" role="group" aria-label={t("太阳系时间快进")}>
            <button type="button" aria-label={t(lapse?.playing ? "暂停" : "快进")} onClick={() => onLapse({ time: lapse?.time ?? now(), daysPerSecond: lapse?.daysPerSecond ?? 10, playing: !lapse?.playing })}>
              {lapse?.playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            </button>
            <div className="solar-speeds" role="radiogroup" aria-label={t("快进速度")}>
              {SPEEDS.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={(lapse?.daysPerSecond ?? 10) === s}
                  onClick={() => onLapse({ time: lapse?.time ?? now(), playing: lapse?.playing ?? false, daysPerSecond: s })}>{t("{0} 天/秒", s)}</button>
              ))}
            </div>
            <output>{dayLabel(at)}</output>
            {lapse && <button type="button" aria-label={t("回到现在")} title={t("回到现在")} onClick={() => onLapse(null)}><Undo2 size={14} aria-hidden="true" /></button>}
          </div>
          {lapse && <p className="layer-note"><FastForward size={11} aria-hidden="true" /> {t("快进只移动行星和探测器；地球的昼夜和其他图层仍按时间轴显示。")}</p>}
          <ul className="space-list planets">
            {module && <li>
              <button type="button" onClick={() => onViewMoon("moon")}>
                <i style={{ background: "#ddd6c8" }} />
                <span><strong>{t("月球")}</strong>
                  <small>{t("离地球 {0}", distanceLabel(module.moonState(step * 600_000).distanceKm, locale))} · {t("飞过去")}</small>
                  <small>{t("直径 {0} 公里", number(module.moonsOf("Earth")[0].radius * 2, 1))} · {t("周期 {0}", duration(module.moonsOf("Earth")[0].period))}</small>
                </span>
              </button>
            </li>}
            {planets.map((p) => {
              const info = module!.SOLAR_PLANETS.find((x) => x.key === p.key)!;
              return (
                <li key={p.key}>
                  <button type="button" className={selected === p.key ? "selected" : ""} onClick={() => onSelectPlanet(p.key)}>
                    <i style={{ background: info.color }} />
                    <span>
                      <strong>{t(info.name)}</strong>
                      <small>{t("离太阳 {0}", distanceLabel(p.sunKm, locale))} · {t("离地球 {0}", distanceLabel(p.earthKm, locale))} · {t("信号单程 {0}", lightTimeLabel(p.earthKm, locale))}</small>
                      <small>{t(VISIBILITY[p.visibility])}{p.visibility !== "hidden" && " · " + t("亮度 {0} 等", p.magnitude.toFixed(1))}</small>
                    </span>
                  </button>
                  {selected === p.key && <PlanetFacts module={module!} planet={p.key} onViewMoon={onViewMoon} />}
                </li>
              );
            })}
          </ul>
          <p className="layer-note">{t("月球贴图：Solar System Scope（CC BY 4.0），8192 × 4096；三维地形：NASA LRO LOLA LDEM_64，真实高程，随缩放分级加载，赤道最细约 474 米。近景可切换地形斜照，使用中性底色与低角度辅助光观察真实起伏。")}</p>
          <p className="layer-note">{t("轨道和距离按真实比例；行星本身太小，在这个尺度下画成发光的点。拉远到内太阳系或外太阳系视角可以看到全貌；点一颗行星，镜头飞到它附近，看到带真实贴图、按真实自转的行星和它的主要卫星；大卫星和冥王星、冥卫一可以单独飞过去近看。位置由 astronomy-engine 计算；行星贴图来自 Solar System Scope（CC BY 4.0）；冥王星、卫星地图来自 USGS 天体地质中心整理的 NASA 新视野号、伽利略号、旅行者号与卡西尼号数据，冥王星和木卫一的颜色取自 NASA/JHUAPL/SwRI 与 JPL（D. Seal）的彩色图，木卫二、木卫三、木卫四和冥卫一为灰度图加整体色调，土卫六画成它的橙色大气，未观测区域按周围亮度填充。")}</p>
        </div>
      )}
    </LayerGroup>
  );
}

const number = (n: number, digits = 0) => new Intl.NumberFormat(localeTag(), { maximumFractionDigits: digits }).format(n);
const duration = (days: number) => Math.abs(days) < 2 ? t("{0} 小时", number(Math.abs(days) * 24, 1)) : Math.abs(days) < 730 ? t("{0} 天", number(Math.abs(days), 1)) : t("{0} 年", number(Math.abs(days) / 365.25, 1));

/** The chosen planet's size, day and year, and its main moons. */
function PlanetFacts({ module, planet, onViewMoon }: { module: AstronomyModule; planet: SolarBody; onViewMoon: (key: string) => void }) {
  const info = module.SOLAR_PLANETS.find((x) => x.key === planet)!;
  const facts = module.hasSphere(planet) ? module.PLANET_FACTS[planet] : null;
  const moons = module.moonsOf(planet);
  return (
    <div className="planet-facts">
      {facts && (
        <dl>
          <div><dt>{t("直径")}</dt><dd>{t("{0} 公里", number(facts.radius * 2))}</dd></div>
          <div><dt>{t("自转")}</dt><dd>{duration(facts.dayHours / 24)}{facts.dayHours < 0 && " · " + t("逆向")}</dd></div>
          <div><dt>{t("公转")}</dt><dd>{duration(info.period)}</dd></div>
          <div><dt>{t("已知卫星")}</dt><dd>{t("{0} 颗", facts.moons)}</dd></div>
        </dl>
      )}
      {moons.length > 0 && (
        <ul className="planet-moons">
          {moons.map((m) => (
            <li key={m.key}>
              <span><strong>{t(m.name)}</strong> {t("直径 {0} 公里", number(m.radius * 2))} · {t("距离 {0} 公里", number(m.distance))} · {t("周期 {0}", duration(m.period))}{m.approximate && <em> · {t("位置为近似")}</em>}</span>
              {m.texture && <button type="button" className="moon-fly" onClick={() => onViewMoon(m.key)}>{t("飞过去")}</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
