import { streetState, subscribeStreets, toggleStreet, subscribeWorld, worldStatus, type WorldStatus } from "../worldCityLayer";
import { landmarkState, subscribeLandmarks } from "../worldLandmarkLayer";
import { orbiting, subscribeOrbit } from "../landmarkOrbit";
import { landmarks, type WorldLandmark } from "../worldLandmarks";
import { t, useLocale } from "../i18n";
import { useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Building2, LocateFixed, Rotate3d } from "lucide-react";
import { CITY_VIEWS, REGIONS, type CityView, type Region } from "../cityViews";
import { getCityStatus, prepareCity, subscribeCityStatus } from "../fireworks/cityContext";
import { ICON, LayerGroup, Segmented } from "../ui/controls";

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
  onLandmark:(site:WorldLandmark,close:boolean,heading:number)=>void;
  onCircle:(site:WorldLandmark,heading:number)=>void;
  view: CityView;
  onView: (view: CityView) => void;
  onFlyTo: (region: Region) => void;
}

/** Quick city list: fly over the region, or down to its 3D buildings (src/fireworks/cityScenery.ts). */
export function CitiesGroup({ view, onView, onFlyTo, onLandmark, onCircle }: Props) {
  const locale=useLocale();
  const [site,setSite]=useState(landmarks[0]);
  const detail=useSyncExternalStore(subscribeLandmarks,()=>landmarkState(site.id));
  const [angle,setAngle]=useState(.55);
  const circling=useSyncExternalStore(subscribeOrbit,orbiting)===site.id;
  const status = useSyncExternalStore(subscribeCityStatus, getCityStatus, getCityStatus);
  const streets=useSyncExternalStore(subscribeStreets,streetState,streetState);
  const world = useSyncExternalStore(subscribeWorld, worldStatus, worldStatus);
  const model = view === "model";
  const Mark = view !== "overview" ? Building2 : LocateFixed;
  return (
    <LayerGroup title="三维城市" subtitle="进入城市、街头漫步，或飞往世界地标" icon={<Building2 {...ICON} />}>
      <div className="city-view"><Segmented label={t("城市视图")} options={CITY_VIEWS} value={view} onChange={onView} format={(v) => VIEW_LABELS[v]} /></div>
      {view === "world" && <p className="city-view-note" role="status">{t(messages[world])}<br/>{t("建筑来自 OpenStreetMap，覆盖与高度精度因地区而异，材质和灯光为模拟效果")}</p>}
      {view==="world" && <div className="world-streets">
        <button type="button" aria-pressed={streets.trees} onClick={()=>toggleStreet("trees")}>{t("三维树木")} <span>{streets.canopies}</span></button>
        <button type="button" aria-pressed={streets.cars} onClick={()=>toggleStreet("cars")}>{t("动态车流")} <span>{streets.vehicles}</span></button>
        <button type="button" aria-pressed={streets.life} onClick={()=>toggleStreet("life")}>{t("行人与路口")} <span>{streets.people}</span></button>
        <button type="button" aria-pressed={streets.lights} onClick={()=>toggleStreet("lights")}>{t("夜间路灯")} <span>{streets.lamps}</span></button>
        <p className="city-view-note">{t("低空漫游可见行人、信号灯和斑马线。步道优先采用 OpenStreetMap，行人、过街设施和路灯按路网模拟。")}</p>
        <p className="city-view-note">{t("低空加载。道路来自 OpenStreetMap，车流和夜间车灯为模拟效果。树木优先使用 Overture 点位，按林地和路侧补植。")}</p>
      </div>}
      {view==="world" && <div className="world-landmarks">
        <label>{t("世界地标")}
          <select value={site.id} onChange={e=>{
            const selected=landmarks.find(s=>s.id===e.target.value);
            if (selected) { setSite(selected); setAngle(.55); }
          }}>
            {landmarks.map(s=><option key={s.id} value={s.id}>{locale==="en"?s.english:s.label}</option>)}
          </select>
        </label>
        <div>
          <button onClick={()=>onLandmark(site,false,angle)}>{t("飞往地标")}</button>
          <button onClick={()=>onLandmark(site,true,angle)}>{t("近看")}</button>
          <button onClick={()=>{const next=angle+Math.PI/2; setAngle(next); onLandmark(site,true,next);}}>{t("换个角度")}</button>
        </div>
        <button className="world-orbit" aria-pressed={circling} onClick={()=>onCircle(site,angle)}><Rotate3d size={15} aria-hidden="true"/>{t(circling?"停止环绕":"自动环绕")}</button>
        {detail && detail!=="failed" && <small data-detail={detail} aria-live="polite">
          {t(detail==="loading"?"正在加载地标模型…":detail==="near"?"精细模型已加载":"远景模型已加载")}
        </small>}
        {detail==="failed" && <small role="alert">{t("地标模型加载失败，已保留原有视图，稍后自动重试")}</small>}
        <small>{t("建筑外观重建模型")} · {site.native?"TerraScope":<a href={"/models/landmarks/"+site.id+".json"} target="_blank" rel="noreferrer">Codriver · CC BY 4.0</a>}</small>
      </div>}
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
