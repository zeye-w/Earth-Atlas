import { useCallback, useRef } from "react";
import { Cartesian3, Cartographic, type Viewer } from "cesium";
import type { LayerOptions, LayerToggles } from "../hooks/useLayerSettings";
import type { AstronomyModule } from "../layers/useAstronomy";
import { loadAstronomy } from "../layers/useAstronomy";
import type { SolarLapse } from "../panels/SolarSystemGroup";
import type { HazardSnapshot, Storm } from "../hazardData";
import { stormAt } from "../hazardData";
import type { TimeController } from "../timeline";
import { isCityViewing } from "../fireworks/cityContext";
import { sideViewCamera } from "../nearEarthOverlay";
import { subsolarPoint } from "../solar";
import { now } from "../clock";
import { showCity, type FilmSet } from "./director";
import { lookAt, orbitAt, PLANET_ROUNDS, solarDistanceAt, type Scene } from "./film";
import { ahead, around, groundPose, magnetosphereCamera, type Pose } from "./poses";

/** What the film needs from the page; kept current in a ref, as the film runs outside React. */
export interface FilmPage {
  viewer: Viewer | null;
  timeline: TimeController;
  layers: LayerToggles;
  options: LayerOptions;
  setLayers: (layers: LayerToggles) => void;
  setOptions: (options: LayerOptions) => void;
  astronomy: AstronomyModule | null;
  solarLapse: SolarLapse | null;
  setSolarLapse: (lapse: SolarLapse | null) => void;
  hazards: HazardSnapshot | null;
  /** Of the scenes that wait for data from the network. */
  status: Partial<Record<Scene["topic"], "ready" | "loading" | "missing">>;
  /** Closes what is selected or followed on the globe; the result puts it back. */
  clearSelection: () => () => void;
}

const HOME_HEIGHT = 1_500_000;

/** The strongest storm there is at the moment. */
function strongest(snapshot: HazardSnapshot | null): Storm | null {
  return (snapshot?.storms ?? []).reduce<Storm | null>((best, storm) => !best || (storm.maxWindKmh ?? 0) > (best.maxWindKmh ?? 0) ? storm : best, null);
}

export function useFilmSet(page: FilmPage): () => FilmSet | null {
  const ref = useRef(page);
  ref.current = page;
  return useCallback(() => {
    const { viewer } = ref.current;
    if (!viewer) return null;
    let restore = () => {};
    let lapseStart = 0;
    const sceneTime = () => { const { live, time } = ref.current.timeline.getState(); return live ? now() : time; };

    const origin = (scene: Scene, round: number): { longitude: number; latitude: number } | null => {
      if (scene.topic === "home") return showCity(round);
      if (scene.topic === "storms") {
        const storm = strongest(ref.current.hazards);
        return storm ? stormAt(storm, sceneTime()) ?? storm.track.at(-1) ?? null : null;
      }
      return subsolarPoint(new Date(sceneTime()));
    };

    return {
      open() {
        const { layers, options, timeline, solarLapse, clearSelection } = ref.current;
        const { camera } = viewer, time = timeline.getState(), inCity = isCityViewing();
        const at = Cartographic.fromCartesian(camera.positionWC);
        const view = { destination: Cartesian3.clone(camera.positionWC), orientation: { direction: Cartesian3.clone(camera.directionWC), up: Cartesian3.clone(camera.upWC) } };
        const reselect = clearSelection();
        // Flights, the aurora and the weather exist only for "now".
        timeline.goLive();
        void loadAstronomy().catch(() => undefined);
        restore = () => {
          const current = ref.current;
          current.setLayers(layers);
          current.setOptions(options);
          current.setSolarLapse(solarLapse);
          if (!time.live) current.timeline.setTime(time.time);
          // The 3D city is gone by now: up above it.
          viewer.camera.setView(inCity && at ? { destination: Cartesian3.fromRadians(at.longitude, at.latitude, HOME_HEIGHT) } : view);
          reselect();
        };
      },
      dress(scene) {
        const { layers, options, setLayers, setOptions, setSolarLapse } = ref.current;
        const bare = Object.fromEntries(Object.keys(layers).map((key) => [key, false])) as unknown as LayerToggles;
        setLayers({ ...bare, atmosphere: true, realSky: true, dayNight: true, ...scene.layers });
        setOptions({ ...options, cloudOpacity: 70, mapMode: "raster", opacity: 78 });
        lapseStart = now();
        setSolarLapse(scene.topic === "solar" ? { time: lapseStart, playing: true, daysPerSecond: 10 } : null);
      },
      ready(scene) {
        const { shot } = scene, { status, astronomy } = ref.current;
        if (shot !== "stage" && (shot.kind === "solar" || (shot.kind === "orbit" && (shot.around === "moon" || shot.around === "planet"))) && !astronomy) return "loading";
        return status[scene.topic] ?? "ready";
      },
      pose(scene, t, round): Pose | null {
        const { shot } = scene, { astronomy, timeline, solarLapse } = ref.current;
        if (shot === "stage") return null;
        if (shot.kind === "look") {
          const from = origin(scene, round);
          return from && groundPose(lookAt(shot, t, from));
        }
        // The bodies stand where the last tick of the timeline put them.
        const time = timeline.getState().time;
        if (shot.kind === "solar") {
          if (!astronomy) return null;
          // Over the Sun, on the side of the Earth at the start: the camera does not go round with it.
          return astronomy.solarSystemCamera(viewer, solarDistanceAt(shot, t), lapseStart, 0, astronomy.sunFromEarth(solarLapse?.time ?? lapseStart));
        }
        const orbit = orbitAt(shot, t);
        if (shot.around === "belts") return around(sideViewCamera(18), Cartesian3.ZERO, orbit);
        if (shot.around === "magnetosphere") { const view = magnetosphereCamera(time); return around(view, view.target, orbit); }
        if (!astronomy) return null;
        if (shot.around === "moon") {
          const view = astronomy.moonCamera(viewer, "moon", time);
          return view && around(view, ahead(view, astronomy.moonViewDistanceKm(astronomy.MOONS[0]) * 1000), orbit);
        }
        const { key } = PLANET_ROUNDS[round % PLANET_ROUNDS.length];
        if (!astronomy.hasSphere(key)) return null;
        const view = astronomy.planetCamera(viewer, key, time);
        return around(view, ahead(view, astronomy.closeViewDistanceKm(key) * 1000), orbit);
      },
      close() { restore(); },
    };
  }, []);
}
