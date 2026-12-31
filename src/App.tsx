import { t, useLocale } from "./i18n";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BoundingSphere, Cartesian2, Cartesian3, Cartographic, Ellipsoid, HeadingPitchRange, Math as CesiumMath, type Entity, type Viewer } from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { Clapperboard, Move3d, X, Sunrise } from "lucide-react";
import { QUAKE_ID_PREFIX, type Earthquake } from "./earthquakeData";
import { VOLCANO_ID_PREFIX, type Volcano } from "./volcanoData";
import type { Observer, SatellitePass } from "./satellitePasses";
import { RENDER_QUALITY_LABELS } from "./performance";
import { MAX_CAMERA_HEIGHT, readScene, sceneHash, type SceneState } from "./sceneState";
import { track } from "./analytics";
import { HOME_VIEW, useViewer } from "./hooks/useViewer";
import { useRenderQuality } from "./hooks/useRenderQuality";
import { sceneLayers, useLayerSettings } from "./hooks/useLayerSettings";
import { useSceneClock, useTimeSelector, useTimeline } from "./hooks/useTimeline";
import { useUserLocation, useUserLocationMarker } from "./hooks/useUserLocation";
import { SPAN_MS, type TimeSpan } from "./timeline";
import { useEarthView } from "./layers/useEarthView";
import { useClouds } from "./layers/useClouds";
import { useAurora } from "./layers/useAurora";
import { useAtmosphereShells } from "./layers/useAtmosphereShells";
import { useEarthquakes } from "./layers/useEarthquakes";
import { useGeoLabels } from "./layers/useGeoLabels";
import { useTrueColor } from "./layers/useTrueColor";
import { useConstellation } from "./layers/useConstellation";
import { useSolarWind } from "./layers/useSolarWind";
import { useWeather } from "./layers/useWeather";
import { TemperatureLayer } from "./panels/WeatherGroup";
import { FireworksGroup } from "./panels/FireworksGroup";
import { LaunchesGroup } from "./panels/LaunchesGroup";
import { HazardsGroup, StormsLayer } from "./panels/HazardsGroup";
import { HazardCard, type HazardSelection } from "./panels/HazardCard";
import { useHazards } from "./layers/useHazards";
import { useHighlights } from "./layers/useHighlights";
import { HighlightsCard } from "./panels/HighlightsCard";
import { AstronomyGroup, MoonLayers } from "./panels/AstronomyGroup";
import { SkyGroup } from "./panels/SkyGroup";
import { DeepSpaceGroup } from "./panels/DeepSpaceGroup";
import { NearEarthGroup } from "./panels/NearEarthGroup";
import { SolarSystemLayer, type SolarLapse } from "./panels/SolarSystemGroup";
import { useSolarSystem, type SolarBody } from "./layers/useSolarSystem";
import { useNearEarth } from "./layers/useNearEarth";
import { altitudeCamera, sideViewCamera } from "./nearEarthOverlay";
import type { RulerItem } from "./nearEarth";
import { useSpace } from "./layers/useSpace";
import { cislunarCamera } from "./spaceOverlay";
import type { Asteroid } from "./spaceData";
import { useSky } from "./layers/useSky";
import { useFarView } from "./hooks/useFarView";
import { EclipseCard } from "./panels/EclipseCard";
import { loadAstronomy, useAstronomy, useAstronomyModule } from "./layers/useAstronomy";
import type { Eclipse, EclipseView, MeteorShower } from "./astronomy/index";
import type { Highlight } from "./highlights";
import { EVENT_CATEGORIES, HAZARD_ID_PREFIX, stormAt, type EventCategory, type NaturalEvent, type Storm } from "./hazardData";
import { useLaunches } from "./layers/useLaunches";
import { headlineLaunch, LAUNCH_PAD_ID_PREFIX, launchPads, type Launch } from "./launchData";
import { getExperience, updateExperience } from "./fireworks/experience";
import { COUNTDOWN_SECONDS } from "./fireworks/launchSequence";
import type { LaunchSite } from "./launchSites";
import { useFireworks } from "./fireworks/useFireworks";
import type { FireworkSite } from "./fireworks/FireworksOverlay";
import { SHOW_CITIES } from "./fireworks/cityStages";
import type { FireworkStyle } from "./fireworks/physics";
import { useSelectedLocationMarker } from "./hooks/useSelectedLocationMarker";
import { useFlights } from "./layers/useFlights";
import { useInternet } from "./layers/useInternet";
import type { InternetSelection } from "./internet/types";
import { FLIGHT_ID_PREFIX } from "./flightOverlay";
import { describeFlight } from "./flightData";
import { subsolarPoint } from "./solar";
import { EARTH_RADIUS_KM } from "./solarWindData";
import { GEOSYNC, STARLINK } from "./constellationData";
import { CONSTELLATION_ID_PREFIX } from "./constellationOverlay";
import { usePlateBoundaries, useVolcanoes } from "./layers/useTectonics";
import { useSatellites } from "./layers/useSatellites";
import { useGeologyMap } from "./layers/useGeologyMap";
import { useGeologyQuery } from "./layers/useGeologyQuery";
import { TopBar } from "./panels/TopBar";
import { ImmersiveBar } from "./panels/ImmersiveBar";
import { getFullscreen, subscribeFullscreen } from "./fullscreen";
import { TabPane, LayerPanel } from "./panels/LayerPanel";
import { WorldFlight } from "./WorldFlight";
import { framing, initialGrade, type WorldLandmark } from "./worldLandmarks";
import { streamBuildings, worldSurface } from "./worldCityLayer";
import { orbiting, startOrbit, stopOrbit } from "./landmarkOrbit";
import { cityAtCamera, OVERVIEW_HEIGHT_M, type CityView, type Region } from "./cityViews";
import { openedInMore, savedTab, saveTab, type LayerTab } from "./panels/layerTabs";
import { CloudsLayer, EarthViewGroup } from "./panels/EarthViewGroup";
import { QuakesLayer, TectonicsGroup } from "./panels/TectonicsGroup";
import { SatellitesLayer, StarlinkLayer } from "./panels/SatellitesGroup";
import { CitiesGroup } from "./panels/CitiesGroup";
import { ActionCard, ICON, MoreLayers } from "./ui/controls";
import { FlightsLayer } from "./panels/FlightsGroup";
import { CablesLayer, InternetGroup } from "./panels/InternetGroup";
import { InternetCard } from "./panels/InternetCard";
import { GeologyGroup } from "./panels/GeologyGroup";
import { Inspector } from "./panels/Inspector";
import { SearchPanel, SharePanel } from "./panels/SceneTools";
import { GlobeDock, SceneSubtitle, TimeIndicator } from "./panels/TimeBar";
import { TrackCard } from "./panels/TrackCard";
import { CityViewBar } from "./panels/CityViewBar";
import { CinemaView } from "./cinema/CinemaView";
import { getCinema, subscribeCinema } from "./cinema/director";
import { magnetosphereCamera } from "./cinema/poses";
import { useFilmSet } from "./cinema/useFilmSet";
import { getWalkMode, isCityViewing, isCityWalking, subscribeCityStatus } from "./fireworks/cityContext";
import { RECORDING, installRecordingApi, type RecordUi } from "./recording";
import type { LayerOptions, LayerToggles } from "./hooks/useLayerSettings";
import "./styles.css";
import { now } from "./clock";

const isNarrow = () => window.innerWidth < 760;
const TerminatorTour = lazy(() => import("./panels/TerminatorTour"));
const LivePhotoPanel = lazy(() => import("./panels/LivePhotoPanel"));
const FormulaPanel = lazy(() => import("./panels/FormulaPanel"));

// Touch screens (phones, tablets) zoom with a pinch and tap rather than click.
const TOUCH = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

function App() {
  const locale = useLocale();
  const [initialScene] = useState(() => readScene(window.location.hash));
  const { layers, setLayer, setLayers, options, setOption, setOptions } = useLayerSettings(initialScene);
  // A shared moment older than the timeline reaches opens live instead.
  const timeline = useTimeline({
    span: options.quakeRange,
    time: initialScene?.time !== undefined && initialScene.time > Date.now() - SPAN_MS.month ? initialScene.time : undefined,
  });
  const live = useTimeSelector(timeline, (state) => state.live);
  const [timebarOpen, setTimebarOpen] = useState(() => !live);
  const shellRef = useRef<HTMLDivElement>(null);
  const onFoot = useSyncExternalStore(subscribeCityStatus, () => isCityWalking() ? getWalkMode() : null);
  const immersive = useSyncExternalStore(subscribeFullscreen, getFullscreen) === "page";
  const mountRef = useRef<HTMLDivElement>(null);

  const [tourOpen, setTourOpen] = useState(false);
  const previousTourLayers = useRef<{dayNight:boolean;temperature:boolean}|null>(null);
  const closeTour = useCallback(() => {
    setTourOpen(false);
    const previous = previousTourLayers.current;
    if (previous) {
      setLayer("dayNight", previous.dayNight);
      setLayer("temperature", previous.temperature);
      previousTourLayers.current = null;
    }
  }, [setLayer]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [livePhotoOpen, setLivePhotoOpen] = useState(false);
  const [livePhotoRecording, setLivePhotoRecording] = useState(false);
  const closeLivePhoto = useCallback(() => setLivePhotoOpen(false), []);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [controlsOpen, setControlsOpen] = useState(() => typeof window === "undefined" || window.innerWidth >= 760);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedQuake, setSelectedQuake] = useState<Earthquake | null>(null);
  const [selectedVolcano, setSelectedVolcano] = useState<Volcano | null>(null);
  const [selectedSatelliteId, setSelectedSatelliteId] = useState<string | null>(null);
  const [trackedSatelliteId, setTrackedSatelliteId] = useState<string | null>(null);
  const [formulasOpen, setFormulasOpen] = useState(false);
  const [internetSelection, setInternetSelection] = useState<InternetSelection | null>(null);
  const [fireworksSite, setFireworksSite] = useState<FireworkSite>(SHOW_CITIES[0]);
  const [fireworksStyle, setFireworksStyle] = useState<FireworkStyle>("bloom");
  const [cityView, setCityView] = useState<CityView>("overview");
  const [selectedLaunch, setSelectedLaunch] = useState<Launch | null>(null);
  const [rocketSite, setRocketSite] = useState<FireworkSite | null>(null);
  const [hazardSelection, setHazardSelection] = useState<HazardSelection | null>(null);
  const [hazardCategories, setHazardCategories] = useState<ReadonlySet<EventCategory>>(() => new Set(EVENT_CATEGORIES));
  // Bumped when a hazard is picked on the globe, to open the hazards group.
  const [hazardReveal, setHazardReveal] = useState<number | null>(null);
  // Bumped when a pad is picked on the globe, to open the launch list.
  const [launchReveal, setLaunchReveal] = useState<number | null>(null);
  // An eclipse being viewed, at its own clock; the meteor shower on the map; whether "tonight" asked for the astronomy code.
  const [eclipseView, setEclipseView] = useState<EclipseView | null>(null);
  const [showerCode, setShowerCode] = useState<string | null>(null);
  const [astronomyWanted, setAstronomyWanted] = useState(false);
  const [astronomyReveal, setAstronomyReveal] = useState<number | null>(null);
  const [skyReveal, setSkyReveal] = useState<number | null>(null);
  const [spaceReveal, setSpaceReveal] = useState<number | null>(null);
  const [selectedAsteroid, setSelectedAsteroid] = useState<string | null>(null);
  // The solar system's fast-forward clock (null: follow the timeline) and the planet picked.
  const [solarLapse, setSolarLapse] = useState<SolarLapse | null>(null);
  const [selectedPlanet, setSelectedPlanet] = useState<SolarBody | null>(null);
  // The layer panel's category tab (remembered); revealing a group switches to its tab.
  const [panelTab, setPanelTab] = useState<LayerTab>(savedTab);
  const choosePanelTab = (tab: LayerTab) => { setPanelTab(tab); saveTab(tab); };
  const lastLayerTab = useRef(panelTab);
  useEffect(() => { if (panelTab !== "play") lastLayerTab.current = panelTab; }, [panelTab]);
  /** The top bar's Layers and Experiences buttons: show that view of the left card, or close it if it is showing. */
  const togglePanel = (play: boolean) => {
    if (controlsOpen && (panelTab === "play") === play) { setControlsOpen(false); return; }
    setPanelTab(play ? "play" : lastLayerTab.current);
    setControlsOpen(true);
    if (isNarrow()) setDetailsOpen(false);
  };
  useEffect(() => { if (hazardReveal !== null) setPanelTab("earth"); }, [hazardReveal]);
  useEffect(() => { if (astronomyReveal !== null || skyReveal !== null || spaceReveal !== null) setPanelTab("space"); }, [astronomyReveal, skyReveal, spaceReveal]);
  // Rocket launches sit with the experiences: the virtual launches, the fireworks and the cities.
  useEffect(() => { if (launchReveal !== null) setPanelTab("play"); }, [launchReveal]);
  useEffect(() => { if (!trackedSatelliteId) setFormulasOpen(false); }, [trackedSatelliteId]);
  const userLocation = useUserLocation();
  const [recordUi, setRecordUi] = useState<RecordUi>("full");
  const geology = useGeologyQuery();

  const openDetails = () => {
    setDetailsOpen(true);
    if (isNarrow()) setControlsOpen(false);
  };

  const selectLocation = (latitude: number, longitude: number) => {
    setSelectedQuake(null);
    setSelectedVolcano(null);
    openDetails();
    geology.query(latitude, longitude);
  };

  // Clicks pick, in order: launch pads, volcanoes, earthquakes, satellites, aircraft, then the ground.
  const handleClick = (viewer: Viewer, position: Cartesian2) => {
    if (tourOpen || isCityViewing() || getCinema().on) return;
    const picked = viewer.scene.pick(position);
    const pickedId: unknown = picked && typeof picked === "object" && "id" in picked ? (picked as { id?: unknown }).id : undefined;
    if (typeof pickedId === "string" && pickedId.startsWith(HAZARD_ID_PREFIX)) {
      const [kind, ...rest] = pickedId.slice(HAZARD_ID_PREFIX.length).split(":");
      const id = rest.join(":");
      const snapshot = hazards.snapshot;
      const event = kind === "event" ? snapshot?.events.find((e) => e.id === id) : undefined;
      const storm = kind === "storm" ? snapshot?.storms.find((s) => s.id === id) : undefined;
      if (event || storm) {
        setInternetSelection(null);
        setHazardSelection(event ? { kind: "event", event } : { kind: "storm", storm: storm! });
        setHazardReveal((n) => (n ?? 0) + 1);
        return;
      }
    }
    if (typeof pickedId === "string" && pickedId.startsWith(LAUNCH_PAD_ID_PREFIX)) {
      const pad = launchPads(launches.snapshot?.launches ?? []).find((p) => p.id === pickedId.slice(LAUNCH_PAD_ID_PREFIX.length));
      if (pad) {
        setSelectedLaunch(headlineLaunch(pad, now()));
        setLaunchReveal((n) => (n ?? 0) + 1);
        setControlsOpen(true);
        if (isNarrow()) setDetailsOpen(false);
        return;
      }
    }
    if (typeof pickedId === "string" && pickedId.startsWith(VOLCANO_ID_PREFIX)) {
      const volcano = volcanoes.result?.byId.get(pickedId.slice(VOLCANO_ID_PREFIX.length));
      if (volcano) {
        setSelectedQuake(null);
        setSelectedVolcano(volcano);
        openDetails();
        return;
      }
    }
    if (typeof pickedId === "string" && pickedId.startsWith(QUAKE_ID_PREFIX)) {
      const quake = quakes.byId.get(pickedId.slice(QUAKE_ID_PREFIX.length));
      if (quake) {
        setSelectedVolcano(null);
        setSelectedQuake(quake);
        openDetails();
        return;
      }
    }
    if (typeof pickedId === "string" && pickedId.startsWith(CONSTELLATION_ID_PREFIX)) {
      const satellite = starlink.describe(Number(pickedId.split(":").at(-1)));
      if (satellite) setToast(satellite.name + " · 高度 " + Math.round(satellite.altitudeKm) + " km · " + (satellite.sunlit ? "日照中" : "地球阴影中"));
      return;
    }
    if (typeof pickedId === "string" && pickedId.startsWith(FLIGHT_ID_PREFIX)) {
      const flight = flights.describe(Number(pickedId.slice(FLIGHT_ID_PREFIX.length)));
      if (flight) setToast(describeFlight(flight, now()));
      return;
    }
    const internetItem = internet.select(pickedId);
    if (internetItem) {
      setInternetSelection(internetItem);
      return;
    }
    const entityId = (pickedId as Entity | undefined)?.id;
    if (typeof entityId === "string" && entityId.startsWith("satellite:")) {
      // Clicking a satellite starts tracking it.
      const id = entityId.slice("satellite:".length);
      setSelectedSatelliteId(id);
      setTrackedSatelliteId(id);
      return;
    }
    const ground = viewer.camera.pickEllipsoid(position, Ellipsoid.WGS84);
    if (!ground) return;
    const cartographic = Cartographic.fromCartesian(ground);
    selectLocation(CesiumMath.toDegrees(cartographic.latitude), CesiumMath.toDegrees(cartographic.longitude));
  };

  const { viewer, globeError } = useViewer(mountRef, shellRef, initialScene, handleClick);
  const fireworks = useFireworks(viewer);
  const inCinema = useSyncExternalStore(subscribeCinema, getCinema).on;
  useEffect(() => { if (viewer && !viewer.isDestroyed()) viewer.scene.requestRender(); }, [viewer, locale]);
  useSceneClock(viewer, timeline, eclipseView?.time ?? null);
  const render = useRenderQuality(viewer, (quality, fps) =>
    setToast("画面帧率较低（约 " + Math.round(fps) + " fps），已自动切换为「" + RENDER_QUALITY_LABELS[quality] + "」画质"), RECORDING || livePhotoRecording, fireworks.running || inCinema);
  // Far view (src/farView.ts): ground-level detail paused and hidden, a sharper sky.
  const farView = useFarView(viewer);
  // The 3D city view: layers out of sight there rest (see also src/layerPause.ts), so a still city needs no redrawing.
  const inCity = useSyncExternalStore(subscribeCityStatus, isCityViewing);
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || cityView !== "world" || inCity || inCinema || fireworks.running || trackedSatelliteId || selectedPlanet) return;
    const controller = viewer.scene.screenSpaceCameraController;
    const previous = controller.minimumZoomDistance;
    controller.minimumZoomDistance = 65;
    const dispose = streamBuildings(viewer);
    return () => {
      stopOrbit();
      dispose();
      if (!viewer.isDestroyed() && controller.minimumZoomDistance === 65) controller.minimumZoomDistance = previous;
    };
  }, [viewer, cityView, inCity, inCinema, fireworks.running, trackedSatelliteId, selectedPlanet]);
  const resting = farView || inCity;
  useEarthView(viewer, resting ? { ...layers, cities: false } : layers, timeline);
  // The Sun's disc shows with the solar system too.
  useSky(viewer, { ...layers, sun: layers.sun || layers.solarSystem }, render.quality, farView);
  const trueColor = useTrueColor(viewer, layers.trueColor, timeline);
  const clouds = useClouds(viewer, layers.clouds, options.cloudOpacity, timeline);
  // The aurora forecast only exists for "now": hidden while viewing another moment.
  const aurora = useAurora(viewer, layers.aurora && live, inCity);
  useAtmosphereShells(viewer, layers.shells && !inCity, options.shellScale);
  const quakes = useEarthquakes(viewer, layers.quakes, options.quakeRange, timeline, resting);
  useGeoLabels(viewer, layers.geoLabels && !resting);
  const plateStatus = usePlateBoundaries(viewer, layers.plates && !inCity);
  const volcanoes = useVolcanoes(viewer, layers.volcanoes && !resting);
  const satellites = useSatellites(viewer, { visible: layers.satellites, paths: layers.paths, speed: options.satelliteSpeed, selectedId: selectedSatelliteId, trackedId: layers.satellites ? trackedSatelliteId : null, followCamera: !RECORDING, timeline });
  useUserLocationMarker(viewer, userLocation.location);
  useSelectedLocationMarker(viewer, selectedQuake || selectedVolcano ? null : geology.coordinates);
  const starlink = useConstellation(viewer, layers.starlink, STARLINK, timeline, true);
  const solarWind = useSolarWind(viewer, layers.solarWind, timeline, inCity);
  // Aircraft positions exist only for "now": hidden while viewing another moment.
  const flights = useFlights(viewer, layers.flights && live);
  const internet = useInternet(viewer, { cables: layers.cables, ixps: layers.ixps, dataCenters: layers.dataCenters, rootServers: layers.rootServers, dnsFlows: layers.dnsFlows }, live, inCity);
  const weather = useWeather(viewer, layers.temperature, live);
  const launches = useLaunches(viewer, layers.launches, layers.launches ? selectedLaunch?.padId ?? null : null);
  const highlights = useHighlights(!RECORDING);
  const hazards = useHazards(viewer, { events: layers.naturalEvents, storms: layers.storms }, hazardCategories, timeline, locale,
    hazardSelection?.kind === "storm" ? hazardSelection.storm.id : null);
  // Turning a hazard layer off closes its card.
  useEffect(() => {
    setHazardSelection((current) => (current?.kind === "event" && !layers.naturalEvents) || (current?.kind === "storm" && !layers.storms) ? null : current);
  }, [layers.naturalEvents, layers.storms]);
  useEffect(() => { if (!layers.launches) setSelectedLaunch(null); }, [layers.launches]);
  const astronomy = useAstronomyModule(layers.moon || layers.eclipses || layers.meteors || layers.solarSystem || astronomyWanted);
  // The shower on the meteor map: the one picked, else the next to peak.
  const shower: MeteorShower | null = useMemo(() => {
    if (!astronomy.module || !layers.meteors) return null;
    const { METEOR_SHOWERS, showerOutlook } = astronomy.module;
    return METEOR_SHOWERS.find((s) => s.code === showerCode) ?? showerOutlook(now())[0]?.shower ?? null;
  }, [astronomy.module, layers.meteors, showerCode]);
  useAstronomy(viewer, astronomy.module, { moon: layers.moon, meteors: layers.meteors, solarSystem: layers.solarSystem }, shower, layers.eclipses ? eclipseView : null, timeline);
  // Turning eclipses off closes the eclipse (and gives the globe back to the timeline).
  useEffect(() => { if (!layers.eclipses) setEclipseView(null); }, [layers.eclipses]);

  // Near-Earth space reaches millions of kilometres, the planets billions:
  // allow zooming out that far while those layers are on.
  useEffect(() => {
    if (!viewer) return;
    // By default out to 600,000 km (past the far view's 100,000 km, beyond the Moon's orbit).
    viewer.scene.screenSpaceCameraController.maximumZoomDistance = layers.solarSystem ? 2.0e13 : layers.asteroids || layers.probes || layers.lagrange ? 6_000_000_000 : MAX_CAMERA_HEIGHT;
  }, [viewer, layers.asteroids, layers.probes, layers.lagrange, layers.solarSystem]);
  // Cesium draws nothing farther than 10 million km from the camera by default; the planets are billions away.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    viewer.camera.frustum.far = layers.solarSystem ? 5.0e13 : 1.0e10;
    viewer.scene.requestRender();
  }, [viewer, layers.solarSystem]);
  const solarSystem = useSolarSystem(viewer, astronomy.module, layers.solarSystem, solarLapse?.time ?? null, selectedPlanet, timeline);
  // The fast-forward clock: a tenth of a second at a time while playing.
  useEffect(() => {
    if (!solarLapse?.playing) return;
    const step = solarLapse.daysPerSecond * 86_400_000 / 10;
    const timer = window.setInterval(() => setSolarLapse((l) => (l && l.playing ? { ...l, time: l.time + step } : l)), 100);
    return () => window.clearInterval(timer);
  }, [solarLapse?.playing, solarLapse?.daysPerSecond]);
  useEffect(() => { if (!layers.solarSystem) { setSolarLapse(null); setSelectedPlanet(null); } }, [layers.solarSystem]);
  useNearEarth(viewer, { orbitBands: layers.orbitBands && !inCity, radiationBelts: layers.radiationBelts && !inCity, lagrange: layers.lagrange && !inCity }, timeline);
  const geoSats = useConstellation(viewer, layers.geoSats, GEOSYNC, timeline);
  const space = useSpace(viewer, { asteroids: layers.asteroids, probes: layers.probes }, selectedAsteroid, timeline);
  useEffect(() => { if (!layers.asteroids) setSelectedAsteroid(null); }, [layers.asteroids]);
  const trackedSatellite = satellites.catalog.find(({ choice }) => choice.id === trackedSatelliteId)?.choice ?? null;
  const vectorState = useGeologyMap(viewer, { visible: layers.geology, opacity: options.opacity, mapMode: options.mapMode, ageFilter: options.ageFilter, rockFilter: options.rockFilter });

  // The time-bar range also picks the matching USGS feed, so replay has data.
  useEffect(() => {
    let span: TimeSpan = timeline.getState().span;
    return timeline.subscribe((state) => {
      if (state.span === span) return;
      span = state.span;
      setOption("quakeRange", state.span);
    });
  }, [timeline, setOption]);

  useEffect(() => {
    if (initialScene?.point) selectLocation(initialScene.point.latitude, initialScene.point.longitude);
    // Only the scene from the initial URL selects a point.
  }, [initialScene]);

  useEffect(() => {
    if (!searchOpen && !shareUrl) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setSearchOpen(false); setShareUrl(null); } };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [searchOpen, shareUrl]);

  // Moving the camera on purpose ends a show, whose follow camera would pull it back.
  const takeCamera = () => {
    stopOrbit();
    closeTour();
    if (fireworks.running) fireworks.stop();
  };

  // Plays the current experience (fireworks, rocket or space show) at `site`.
  const startShow = (site: FireworkSite) => {
    closeTour();
    setTrackedSatelliteId(null);
    setDetailsOpen(false);
    setInternetSelection(null);
    if (!fireworks.launch(site, fireworksStyle)) { setToast("三维地球尚未就绪，无法开始烟花表演"); return; }
    if (isNarrow()) setControlsOpen(false);
  };
  // Cinema mode: one film through the whole site, in full screen where the browser allows it (from a click), else the whole window.
  const filmSet = useFilmSet({
    viewer, timeline, layers, options, setLayers, setOptions, astronomy: astronomy.module, solarLapse, setSolarLapse, hazards: hazards.snapshot,
    status: {
      temperature: weather.data ? "ready" : weather.message && !weather.message.startsWith("正在加载") ? "missing" : "loading",
      storms: hazards.snapshot ? (hazards.snapshot.storms.length ? "ready" : "missing") : hazards.status === "error" ? "missing" : "loading",
      flights: flights.state.status === "ready" ? "ready" : flights.state.status === "error" ? "missing" : "loading",
      cables: internet.state.datasets.cables === "ready" ? "ready" : internet.state.datasets.cables === "error" ? "missing" : "loading",
      satellites: starlink.status.state === "ready" ? "ready" : starlink.status.state === "error" ? "missing" : "loading",
      aurora: aurora.status.state === "ready" ? "ready" : aurora.status.state === "error" || aurora.status.state === "quiet" ? "missing" : "loading",
      magnetosphere: solarWind.status === "ready" ? "ready" : solarWind.status === "error" || solarWind.status === "nodata" ? "missing" : "loading",
    },
    clearSelection: () => {
      const satellite = trackedSatelliteId, details = detailsOpen;
      setTrackedSatelliteId(null);
      setDetailsOpen(false);
      setInternetSelection(null);
      // The film switches these layers off and on, which closes what is selected on them.
      return () => {
        setSelectedLaunch(selectedLaunch);
        setHazardSelection(hazardSelection);
        setSelectedAsteroid(selectedAsteroid);
        setSelectedPlanet(selectedPlanet);
        setEclipseView(eclipseView);
        setTrackedSatelliteId(satellite);
        setDetailsOpen(details);
      };
    },
  });
  const enterCinema = () => {
    const set = filmSet();
    if (!set || livePhotoRecording) return;
    closeTour();
    setLivePhotoOpen(false);
    setSearchOpen(false);
    setShareUrl(null);
    void shellRef.current?.requestFullscreen?.().catch(() => undefined);
    fireworks.startCinema(set);
  };
  const leaveCinema = () => {
    fireworks.stopCinema();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  // The Experiences panel plays fireworks and the space show; rockets start from the launches card.
  const launchFireworks = () => {
    if (getExperience().mode === "rocket") updateExperience({ mode: "fireworks", phase: "idle" });
    startShow(fireworksSite);
  };

  // Selecting a launch shows its region from above; "Fly to the pad" then
  // looks down at the pad itself, as close as the globe's zoom limit allows.
  const flyToLaunch = (launch: Launch, close = false) => {
    takeCamera();
    setTrackedSatelliteId(null);
    if (!viewer) return;
    if (!close) { viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(launch.longitude, launch.latitude, 1_500_000), duration: 1.6 }); return; }
    viewer.camera.flyToBoundingSphere(new BoundingSphere(Cartesian3.fromDegrees(launch.longitude, launch.latitude), 500), {
      offset: new HeadingPitchRange(0, CesiumMath.toRadians(-45), 45_000), duration: 2,
    });
  };
  const selectHazardEvent = (event: NaturalEvent) => {
    takeCamera();
    setTrackedSatelliteId(null);
    setInternetSelection(null);
    setHazardSelection({ kind: "event", event });
    viewer?.camera.flyTo({ destination: Cartesian3.fromDegrees(event.longitude, event.latitude, 1_200_000), duration: 1.6 });
  };
  const selectStorm = (storm: Storm) => {
    takeCamera();
    setTrackedSatelliteId(null);
    setInternetSelection(null);
    setHazardSelection({ kind: "storm", storm });
    const state = timeline.getState();
    const at = stormAt(storm, state.live ? now() : state.time) ?? storm.track.at(-1) ?? storm.forecast[0];
    if (at) viewer?.camera.flyTo({ destination: Cartesian3.fromDegrees(at.longitude, at.latitude, 3_500_000), duration: 1.6 });
  };
  const startTour = () => {
    if (!viewer || livePhotoRecording) return;
    setTrackedSatelliteId(null);
    setLivePhotoOpen(false);
    previousTourLayers.current = { dayNight: layers.dayNight, temperature: layers.temperature };
    setLayer("dayNight", true);
    setLayer("temperature", false);
    setControlsOpen(false);
    setDetailsOpen(false);
    setTourOpen(true);
    track("tour");
  };

  // Today's highlights: each one turns on its layer and shows its subject.
  const showHighlight = (item: Highlight) => {
    track("highlight", item.kind);
    if (!viewer || viewer.isDestroyed()) { setToast("地球尚未就绪"); return; }
    if (isNarrow()) setControlsOpen(false);
    switch (item.kind) {
      case "storm":
        setLayer("storms", true);
        selectStorm(item.storm);
        break;
      case "launch":
        setLayer("launches", true);
        setSelectedLaunch(item.launch);
        setLaunchReveal((n) => (n ?? 0) + 1);
        flyToLaunch(item.launch);
        break;
      case "quake":
        takeCamera();
        setTrackedSatelliteId(null);
        setLayer("quakes", true);
        setSelectedVolcano(null);
        setSelectedQuake(item.quake);
        openDetails();
        viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(item.quake.longitude, item.quake.latitude, 2_500_000), duration: 1.6 });
        break;
      case "aurora": {
        takeCamera();
        setTrackedSatelliteId(null);
        setLayer("aurora", true);
        // Look down on the northern auroral oval over the night side.
        const sun = subsolarPoint(new Date(now()));
        viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(((sun.longitude + 360) % 360) - 180, 72, 9_000_000), duration: 1.8 });
        break;
      }
      case "volcano":
        setLayer("naturalEvents", true);
        selectHazardEvent(item.event);
        break;
      case "terminator":
        if (!tourOpen) startTour();
        break;
      case "iss":
        takeCamera();
        setLayer("satellites", true);
        setSelectedSatelliteId("iss");
        setTrackedSatelliteId("iss");
        break;
      case "eclipse":
        setPanelTab("space");
        void selectEclipse(item.eclipse);
        break;
      case "asteroid":
        setSpaceReveal((n) => (n ?? 0) + 1);
        selectAsteroid(item.asteroid);
        break;
      case "flare":
        setLayer("sun", true);
        setSkyReveal((n) => (n ?? 0) + 1);
        if (!controlsOpen) setControlsOpen(true);
        break;
      case "meteor":
        setLayer("meteors", true);
        setShowerCode(item.outlook.shower.code);
        setAstronomyReveal((n) => (n ?? 0) + 1);
        break;
    }
  };

  // An eclipse: switch the globe to its greatest moment and look at where it is seen.
  const selectEclipse = async (eclipse: Eclipse) => {
    if (!viewer || viewer.isDestroyed()) return;
    track("eclipse", eclipse.type + ":" + eclipse.kind);
    setLayer("eclipses", true);
    setEclipseView({ eclipse, time: eclipse.peak });
    takeCamera();
    setTrackedSatelliteId(null);
    if (isNarrow()) setControlsOpen(false);
    const module = astronomy.module ?? await loadAstronomy();
    let target: { latitude: number; longitude: number };
    if (eclipse.type === "solar" && eclipse.latitude !== null && eclipse.longitude !== null) target = { latitude: eclipse.latitude, longitude: eclipse.longitude };
    else if (eclipse.type === "solar") {
      // A partial-only eclipse: where most of the Sun is covered at the greatest moment.
      const grid = module.obscurationGrid(eclipse.peak, 90, 45);
      const best = grid.values.indexOf(grid.max);
      target = { latitude: 90 - (Math.floor(best / 90) + 0.5) * 4, longitude: -180 + ((best % 90) + 0.5) * 4 };
    } else target = module.sublunarPoint(eclipse.peak);
    viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(target.longitude, target.latitude, eclipse.type === "solar" ? 9_000_000 : 20_000_000), duration: 1.8 });
  };

  const selectLaunch = (launch: Launch) => {
    if (selectedLaunch?.id === launch.id) { setSelectedLaunch(null); return; }
    setSelectedLaunch(launch);
    flyToLaunch(launch);
  };
  // The virtual launch, always at a real launch pad (the calendar's or a bundled one).
  const launchRocket = (site: FireworkSite) => {
    setRocketSite(site);
    fireworks.stop();
    updateExperience({ mode: "rocket", phase: "idle", altitude: 0, speed: 0, countdown: COUNTDOWN_SECONDS });
    startShow(site);
  };
  const watchLaunch = (launch: Launch) => launchRocket({ label: launch.location || launch.pad, latitude: launch.latitude, longitude: launch.longitude });
  const watchSite = (site: LaunchSite) => launchRocket({ label: site.label, latitude: site.latitude, longitude: site.longitude });

  // Recording mode (?record): a scripted capture API, see src/recording.ts.
  const telemetryOf = useRef(satellites.telemetryOf);
  telemetryOf.current = satellites.telemetryOf;
  const recordingLayers = useRef({ records: satellites.records, flights, starlink });
  recordingLayers.current = { records: satellites.records, flights, starlink };
  useEffect(() => {
    if (!RECORDING || !viewer) return;
    return installRecordingApi({
      viewer,
      timeline,
      setLayers: (next: Partial<LayerToggles>) => { for (const [key, value] of Object.entries(next)) setLayer(key as keyof LayerToggles, Boolean(value)); },
      setOptions: (next: Partial<LayerOptions>) => { for (const [key, value] of Object.entries(next)) setOption(key as keyof LayerOptions, value as never); },
      setUi: (mode) => { setRecordUi(mode); setTimebarOpen(mode === "timebar"); },
      setTrackCard: setTrackedSatelliteId,
      satelliteTelemetry: (id) => telemetryOf.current(id),
      satelliteRecord: (id) => recordingLayers.current.records.find((record) => record.choice.id === id) ?? null,
      locateFlight: (hex) => recordingLayers.current.flights.locate(hex),
      setLayerAlpha: (layer, alpha) => (layer === "flights" ? recordingLayers.current.flights : recordingLayers.current.starlink).setAlpha(alpha),
    });
  }, [viewer, timeline, setLayer, setOption]);

  const locationError = userLocation.state.status === "error" ? userLocation.state.message : null;
  useEffect(() => { if (locationError) setToast(locationError); }, [locationError]);

  // A camera flight cannot run while the camera is locked to a satellite.
  useEffect(() => { if (!layers.satellites) setTrackedSatelliteId(null); }, [layers.satellites]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const shareScene = async () => {
    if (!viewer || viewer.isDestroyed()) { setToast("地球尚未就绪"); return; }
    const camera = viewer.camera;
    const position = camera.positionCartographic;
    const point = selectedVolcano ? { latitude: selectedVolcano.lat, longitude: selectedVolcano.lon } : selectedQuake ? { latitude: selectedQuake.latitude, longitude: selectedQuake.longitude } : geology.coordinates;
    const scene: SceneState = {
      v: 1,
      camera: [CesiumMath.toDegrees(position.longitude), CesiumMath.toDegrees(position.latitude), Math.max(15000, Math.min(MAX_CAMERA_HEIGHT, position.height)), camera.heading, camera.pitch, camera.roll],
      layers: sceneLayers(layers),
      point: point ?? undefined,
      time: live ? undefined : timeline.getState().time,
      options: { cloudOpacity: options.cloudOpacity, opacity: options.opacity, mapMode: options.mapMode, ageFilter: options.ageFilter, rockFilter: options.rockFilter, quakeRange: options.quakeRange, atmosphereShells: layers.shells ? options.shellScale : 0 },
    };
    const url = new URL(window.location.href);
    url.searchParams.set("lang", locale);
    try { url.hash = sceneHash(scene); } catch { setToast("当前视角无法分享，请调整视角后重试"); return; }
    setShareUrl(url.toString());
    track("share");
    try { await navigator.clipboard.writeText(url.toString()); setToast("场景链接已复制"); }
    catch { setToast("请在分享框中手动复制链接"); }
  };

  // A predicted pass: highlight that satellite, move the timeline to its
  // highest point and look down on the observer.
  const showPass = (pass: SatellitePass, observer: Observer) => {
    takeCamera();
    setSelectedSatelliteId(pass.id);
    setTrackedSatelliteId(null);
    timeline.setTime(pass.peak.getTime());
    setTimebarOpen(true);
    viewer?.camera.flyTo({ destination: Cartesian3.fromDegrees(observer.longitude, observer.latitude, 4_000_000), duration: 1.6 });
  };

  // Show (asking for permission the first time) and fly to the user's position.
  const locateMe = async () => {
    takeCamera();
    setTrackedSatelliteId(null);
    const location = userLocation.location ?? await userLocation.locate();
    if (!location) return;
    viewer?.camera.flyTo({ destination: Cartesian3.fromDegrees(location.longitude, location.latitude, 2_500_000), duration: 1.6 });
  };

  // Side view of the magnetosphere: Sun to one side, Earth in the middle.
  // Near-Earth space, from about three million kilometres.
  const viewCislunar = () => {
    if (!viewer) return;
    takeCamera();
    setTrackedSatelliteId(null);
    if (isNarrow()) setControlsOpen(false);
    const state = timeline.getState();
    // With the layer panel open on a wide screen, centre the Earth in the space beside it.
    const view = cislunarCamera(6_500_000, state.live ? now() : state.time, controlsOpen && !isNarrow() ? 0.24 : 0);
    viewer.camera.flyTo({ destination: view.destination, orientation: { direction: view.direction, up: view.up }, duration: 2.4 });
  };
  const selectAsteroid = (asteroid: Asteroid) => {
    track("layer", "asteroid");
    setLayer("asteroids", true);
    setSelectedAsteroid(asteroid.id);
    viewCislunar();
  };

  // The belts and orbits in profile: from the side, about 18 Earth radii out.
  const viewSide = () => {
    if (!viewer) return;
    takeCamera();
    setTrackedSatelliteId(null);
    if (isNarrow()) setControlsOpen(false);
    const view = sideViewCamera(18);
    viewer.camera.flyTo({ destination: view.destination, orientation: { direction: view.direction, up: view.up }, duration: 2.2 });
  };
  const showRulerItem = (item: RulerItem) => {
    if (!viewer) return;
    if (item.group === "belt") setLayer("radiationBelts", true);
    else if (item.group === "moon") setLayer("lagrange", true);
    else if (item.group === "far") setLayer("probes", true);
    else setLayer("orbitBands", true);
    takeCamera();
    setTrackedSatelliteId(null);
    if (isNarrow()) setControlsOpen(false);
    if (item.group === "far") { viewCislunar(); return; }
    const view = altitudeCamera(item.toKm ?? item.altitudeKm);
    viewer.camera.flyTo({ destination: view.destination, orientation: { direction: view.direction, up: view.up }, duration: 2.2 });
  };

  // The solar system from above the ecliptic (inner: 5 AU, outer: 80 AU), or close to one planet.
  const viewSolarSystem = async (scale: "inner" | "outer" | SolarBody) => {
    if (!viewer) return;
    const module = astronomy.module ?? await loadAstronomy();
    takeCamera();
    setTrackedSatelliteId(null);
    if (isNarrow()) setControlsOpen(false);
    const time = solarLapse?.time ?? (timeline.getState().live ? now() : timeline.getState().time);
    const shift = controlsOpen && !isNarrow() ? 0.24 : 0;
    const view = scale === "inner" ? module.solarSystemCamera(viewer, 5, time, shift)
      : scale === "outer" ? module.solarSystemCamera(viewer, 80, time, shift)
      : module.planetCamera(viewer, scale, time, shift);
    // Once there, rotation and zoom turn around the Sun (or the planet), not the Earth.
    viewer.camera.flyTo({ destination: view.destination, orientation: { direction: view.direction, up: view.up }, duration: 2.6,
      complete: () => solarSystem.setPivot(scale === "inner" || scale === "outer" ? "sun" : scale) });
  };

  // Close to one of the moons drawn as spheres; rotation and zoom then turn around it.
  const viewMoon = async (key: string) => {
    if (!viewer) return;
    const module = astronomy.module ?? await loadAstronomy();
    takeCamera();
    setTrackedSatelliteId(null);
    if (isNarrow()) setControlsOpen(false);
    const time = solarLapse?.time ?? (timeline.getState().live ? now() : timeline.getState().time);
    const view = module.moonCamera(viewer, key, time, controlsOpen && !isNarrow() ? 0.24 : 0);
    if (!view) return;
    viewer.camera.flyTo({ destination: view.destination, orientation: { direction: view.direction, up: view.up }, duration: 2.6,
      complete: () => solarSystem.setPivot(key) });
  };

  const viewMagnetosphere = () => {
    takeCamera();
    if (!viewer) return;
    setTrackedSatelliteId(null);
    const state = timeline.getState();
    const view = magnetosphereCamera(state.live ? now() : state.time);
    viewer.camera.flyTo({ destination: view.destination, orientation: { direction: view.direction, up: view.up }, duration: 2.2 });
  };

  const visitLandmark = (site:WorldLandmark,close:boolean,heading:number) => {
    if (!viewer || viewer.isDestroyed()) return;
    takeCamera();
    setTrackedSatelliteId(null);
    setSelectedPlanet(null);
    if (inCity) fireworks.clearCity();
    const base=worldSurface(CesiumMath.toRadians(site.lon),CesiumMath.toRadians(site.lat))?.ground ?? initialGrade[site.id];
    const centre=Cartesian3.fromDegrees(site.lon,site.lat,base+site.height*.48);
    viewer.camera.flyToBoundingSphere(new BoundingSphere(centre,1),{
      offset:new HeadingPitchRange(heading,close ? -.21 : -.5,framing(site,close)),duration:1.6,
    });
    if (isNarrow()) setControlsOpen(false);
  };

  /** Round a landmark by itself, or no longer. */
  const circleLandmark = (site:WorldLandmark,heading:number) => {
    if (!viewer || viewer.isDestroyed()) return;
    if (orbiting() === site.id) { stopOrbit(); return; }
    takeCamera();
    setTrackedSatelliteId(null);
    setSelectedPlanet(null);
    if (inCity) fireworks.clearCity();
    startOrbit(viewer,site,heading,initialGrade[site.id] ?? 0,(lon,lat)=>worldSurface(lon,lat));
    setToast("正在环绕，拖动画面即可停止");
    if (isNarrow()) setControlsOpen(false);
  };

  const flyTo = (region: Region, view: CityView = cityView) => {
    takeCamera();
    setTrackedSatelliteId(null);
    if (view === "world") {
      if (inCity) fireworks.clearCity();
      setSelectedPlanet(null);
      const { lat, lon } = region.model;
      viewer?.camera.flyToBoundingSphere(new BoundingSphere(Cartesian3.fromDegrees(lon,lat,region.model.id==="zermatt" ? 1620 : 0), 200), {
        offset: new HeadingPitchRange(.35, -.63, 1750), duration: 1.8,
      });
      if (isNarrow()) setControlsOpen(false);
      return;
    }
    if (view === "model") {
      const { id, lat, lon } = region.model;
      if (!fireworks.viewCity({ id, latitude: lat, longitude: lon })) { setToast("地球尚未就绪"); return; }
      if (isNarrow()) setControlsOpen(false);
      return;
    }
    viewer?.camera.flyTo({ destination: Cartesian3.fromDegrees(region.lon, region.lat, OVERVIEW_HEIGHT_M), duration: 1.8 });
  };
  /** Out of the 3D city, however it was entered (the city list or a fireworks show). */
  const leaveCity = () => {
    setCityView("overview");
    if (!viewer || viewer.isDestroyed()) return;
    const { latitude, longitude, height } = viewer.camera.positionCartographic;
    const region = cityAtCamera({ lat: CesiumMath.toDegrees(latitude), lon: CesiumMath.toDegrees(longitude), height });
    if (region) flyTo(region, "overview");
    // A launch site: up above its region.
    else viewer.camera.flyTo({ destination: Cartesian3.fromRadians(longitude, latitude, 1_500_000), duration: 1.8 });
  };
  // Switching the view while at a listed city shows that city the other way.
  const changeCityView = (view: CityView) => {
    setCityView(view);
    if (view === cityView || !viewer || viewer.isDestroyed()) return;
    const { latitude, longitude, height } = viewer.camera.positionCartographic;
    const region = cityAtCamera({ lat: CesiumMath.toDegrees(latitude), lon: CesiumMath.toDegrees(longitude), height });
    if (region) flyTo(region, view);
  };

  const resetCamera = () => {
    takeCamera();
    setTrackedSatelliteId(null);
    viewer?.camera.flyTo({ destination: HOME_VIEW, duration: 1.6 });
  };

  useEffect(() => { if (trackedSatelliteId || livePhotoRecording) closeTour(); }, [trackedSatelliteId, livePhotoRecording, closeTour]);
  // Layer switches in the panels count as feature use; tour and scene changes do not.
  const setPanelLayer: typeof setLayer = (key, value) => { if (value) track("layer", key); setLayer(key, value); };
  const groupProps = { layers, setLayer: setPanelLayer, options, setOption };
  const selectedHazardId = hazardSelection ? hazardSelection.kind + ":" + (hazardSelection.kind === "event" ? hazardSelection.event.id : hazardSelection.storm.id) : null;

  return (
    <div ref={shellRef} className={"app-shell quality-" + render.quality + (inCinema ? " in-cinema" : "") + (immersive ? " immersive" : "") + (onFoot ? " on-foot foot-" + onFoot : "") + (RECORDING ? " recording record-ui-" + recordUi : "")}>
      {searchOpen && <SearchPanel onClose={() => setSearchOpen(false)} onSelect={(place) => {
        if (!viewer || viewer.isDestroyed()) { setToast("地球尚未就绪"); return; }
        track("search");
        takeCamera();
        setTrackedSatelliteId(null);
        viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(place.longitude, place.latitude, place.height), duration: 1.5 });
        selectLocation(place.latitude, place.longitude);
        setSearchOpen(false);
      }} />}
      {shareUrl && <SharePanel url={shareUrl} onClose={() => setShareUrl(null)} />}
      {livePhotoOpen && <Suspense fallback={<div className="toast" role="status">{t("正在打开实况图录制…")}</div>}><LivePhotoPanel viewer={viewer} allowOrbit={!trackedSatelliteId} onRecordingChange={setLivePhotoRecording}
        onClose={closeLivePhoto} getScene={() => ({
          sceneTime: new Date(timeline.getState().time).toISOString(), live: timeline.getState().live,
          layers: sceneLayers(layers), options,
          camera: viewer ? {position: viewer.camera.positionWC.clone(), heading: viewer.camera.heading, pitch: viewer.camera.pitch, roll: viewer.camera.roll} : null,
          clouds, aurora: aurora.status, trueColor,
        })}/></Suspense>}
      <TopBar
        clock={<TimeIndicator timeline={timeline} />}
        searchOpen={searchOpen}
        onToggleSearch={() => setSearchOpen((open) => !open)}
        onShare={() => void shareScene()}
        onLivePhoto={() => {closeTour();if (!livePhotoOpen) track("live_photo");setLivePhotoOpen(open => !open); setSearchOpen(false); setShareUrl(null);}}
        layersShown={controlsOpen && panelTab !== "play"}
        onToggleLayers={() => togglePanel(false)}
        experiencesShown={controlsOpen && panelTab === "play"}
        onToggleExperiences={() => togglePanel(true)}
        quality={render.quality}
        onChooseQuality={render.chooseQuality}
        autoQuality={render.autoQuality}
        onAutoQuality={render.setAutoQuality}
      />

      <main className="workspace">
        <LayerPanel open={controlsOpen} onClose={() => setControlsOpen(false)} tab={panelTab} onTab={choosePanelTab} layers={layers} setLayer={setPanelLayer}>
          <TabPane tab="earth" current={panelTab}>
            <div className="common-layers">
              <CloudsLayer {...groupProps} clouds={clouds} live={live} />
              <TemperatureLayer layers={layers} setLayer={setPanelLayer} weather={weather} />
              <QuakesLayer {...groupProps} quakes={quakes.status} quakeList={quakes.list} timeline={timeline} />
              <StormsLayer layers={layers} setLayer={setPanelLayer} hazards={hazards} timeline={timeline} selectedId={selectedHazardId} onSelectStorm={selectStorm} />
            </div>
            <MoreLayers hint="昼夜、夜光、极光、火山、地质等" opened={openedInMore(layers, "earth")} reveal={hazardSelection?.kind === "event" ? hazardReveal : null}>
              <EarthViewGroup {...groupProps} aurora={aurora.status} geomagnetic={aurora.geomagnetic} live={live} trueColor={trueColor} solarWind={solarWind} onViewMagnetosphere={viewMagnetosphere} />
              <TectonicsGroup layers={layers} setLayer={setPanelLayer} volcanoes={volcanoes} plateStatus={plateStatus} />
              <GeologyGroup {...groupProps} vectorState={vectorState} />
              <HazardsGroup layers={layers} setLayer={setPanelLayer} hazards={hazards} timeline={timeline} categories={hazardCategories}
                onToggleCategory={(category) => setHazardCategories((current) => { const next = new Set(current); if (!next.delete(category)) next.add(category); return next; })}
                reveal={hazardReveal} selectedId={selectedHazardId} onSelectEvent={selectHazardEvent} />
            </MoreLayers>
          </TabPane>
          <TabPane tab="space" current={panelTab}>
            <div className="common-layers">
              <SolarSystemLayer layers={layers} setLayer={setPanelLayer} module={astronomy.module} failed={astronomy.failed} lapse={solarLapse} onLapse={setSolarLapse}
                onView={(scale) => void viewSolarSystem(scale)} selected={selectedPlanet}
                onSelectPlanet={(key) => { setSelectedPlanet(key); void viewSolarSystem(key); }} onViewMoon={(key) => void viewMoon(key)} />
              <MoonLayers layers={layers} setLayer={setPanelLayer} module={astronomy.module} failed={astronomy.failed} timeline={timeline}
                selectedEclipse={eclipseView?.eclipse.id ?? null} onSelectEclipse={(eclipse) => void selectEclipse(eclipse)} />
            </div>
            <MoreLayers hint="星空、流星雨、小行星、探测器等" opened={openedInMore(layers, "space")} reveal={(astronomyReveal ?? 0) + (skyReveal ?? 0) + (spaceReveal ?? 0) || null}>
              <SkyGroup layers={layers} setLayer={setPanelLayer} reveal={skyReveal} />
              <AstronomyGroup layers={layers} setLayer={setPanelLayer} module={astronomy.module} failed={astronomy.failed} timeline={timeline}
                shower={shower?.code ?? null} onSelectShower={(s) => setShowerCode(s.code)}
                selectedPoint={geology.coordinates} location={userLocation.state} onLocate={userLocation.locate}
                onWantModule={() => setAstronomyWanted(true)} reveal={astronomyReveal} />
              <DeepSpaceGroup layers={layers} setLayer={setPanelLayer} space={space} selected={selectedAsteroid} onSelectAsteroid={selectAsteroid} onViewCislunar={viewCislunar} reveal={spaceReveal} />
              <NearEarthGroup layers={layers} setLayer={setPanelLayer} geoStatus={geoSats.status} onSideView={viewSide} onRulerItem={showRulerItem} />
            </MoreLayers>
          </TabPane>
          <TabPane tab="human" current={panelTab}>
            <div className="common-layers">
              <FlightsLayer layers={layers} setLayer={setPanelLayer} flights={flights.state} live={live} />
              <SatellitesLayer {...groupProps} status={satellites.status} catalog={satellites.catalog} selectedId={selectedSatelliteId} timeline={timeline}
                records={satellites.records} selectedPoint={geology.coordinates} onSelectPass={showPass}
                trackedId={trackedSatelliteId} onTrack={(id) => { setSelectedSatelliteId(id); setTrackedSatelliteId(id); }} onStopTracking={() => setTrackedSatelliteId(null)}
                location={userLocation.state} onLocate={userLocation.locate} />
              <StarlinkLayer layers={layers} setLayer={setPanelLayer} starlink={starlink.status} />
              <CablesLayer layers={layers} setLayer={setPanelLayer} internet={internet.state} onCableYear={internet.setCableYear} />
            </div>
            <MoreLayers hint="交换中心、数据中心、DNS" opened={openedInMore(layers, "human")}>
              <InternetGroup layers={layers} setLayer={setPanelLayer} internet={internet.state} live={live} />
            </MoreLayers>
          </TabPane>
          <TabPane tab="play" current={panelTab}>
          <CitiesGroup onLandmark={visitLandmark} onCircle={circleLandmark} view={cityView} onView={changeCityView} onFlyTo={(region) => flyTo(region)} />
          <FireworksGroup site={fireworksSite} style={fireworksStyle} running={fireworks.running} ready={Boolean(viewer)}
            onChooseSite={setFireworksSite} onChooseStyle={setFireworksStyle}
            onLaunch={launchFireworks} onStop={fireworks.stop} />
          <LaunchesGroup layers={layers} setLayer={setPanelLayer} launches={launches} selectedId={selectedLaunch?.id ?? null} reveal={launchReveal} ready={Boolean(viewer)} showRunning={fireworks.running}
            onStopShow={fireworks.stop} onSelect={selectLaunch} onFlyTo={(launch) => { flyToLaunch(launch, true); if (isNarrow()) setControlsOpen(false); }} onWatch={watchLaunch}
            onWatchSite={watchSite} showSite={rocketSite?.label ?? ""} onReplay={() => { if (rocketSite) launchRocket(rocketSite); }} />
          <ActionCard icon={<Clapperboard {...ICON} />} title="电影模式" subtitle="全屏连播整个网站的精彩场景" disabled={!viewer || livePhotoRecording} onClick={enterCinema} />
          <ActionCard icon={<Sunrise {...ICON} />} title="晨昏线旅行" subtitle="沿着日出或日落线环游地球" disabled={!viewer || livePhotoRecording} onClick={() => { if (tourOpen) closeTour(); else startTour(); }} />
          </TabPane>
        </LayerPanel>

        <section className="globe-panel" aria-label={t("可交互三维数字地球")}>
          <div className="globe-mount" ref={mountRef} />
          {!inCinema && <ImmersiveBar />}
          {!inCity && <div className="globe-top-left">
            <span className="map-tag"><span className="tag-dot" /> 3D DIGITAL EARTH</span>
            <SceneSubtitle timeline={timeline} dayNight={layers.dayNight} />
            {farView && <span className="far-view-note" role="status">{t("远景模式 · 已暂停地表细节")}</span>}
          </div>}
          {!tourOpen && !fireworks.running && <HighlightsCard highlights={highlights.highlights} ready={highlights.ready} onSelect={showHighlight} />}
          {tourOpen && viewer && <Suspense fallback={null}><TerminatorTour viewer={viewer} timeline={timeline} timebarOpen={timebarOpen} onClose={closeTour} /></Suspense>}
          {viewer && cityView==="world" && !inCity && !inCinema && !fireworks.running && !trackedSatelliteId && !selectedPlanet && <WorldFlight viewer={viewer}/>}
          <CityViewBar playing={fireworks.running} onLeave={leaveCity} />
          <CinemaView onNext={fireworks.nextInCinema} onExit={leaveCinema} />
          {toast && <div className="toast" role="status">{t(toast)}<button type="button" onClick={() => setToast(null)} aria-label={t("关闭提示")}><X size={13} aria-hidden="true" /></button></div>}
          {viewer && trackedSatellite && satellites.status === "ready" && (
            <TrackCard viewer={viewer} title={t(trackedSatellite.title)} satelliteId={trackedSatellite.id} modelStatus={satellites.modelStatus} onViewModel={satellites.viewModel} live={live} tracking={satellites.tracking}
              location={userLocation.location} onLocate={() => void userLocation.locate()} onStop={() => setTrackedSatelliteId(null)}
              formulasOpen={formulasOpen} onToggleFormulas={() => setFormulasOpen((open) => !open)} />
          )}
          {internetSelection && !formulasOpen && <InternetCard selection={internetSelection} onClose={() => setInternetSelection(null)} />}
          {hazardSelection && !internetSelection && !formulasOpen && <HazardCard selection={hazardSelection} timeline={timeline} onClose={() => setHazardSelection(null)} />}
          {eclipseView && astronomy.module && !hazardSelection && !internetSelection && !formulasOpen && (
            <EclipseCard module={astronomy.module} view={eclipseView} point={geology.coordinates}
              onTime={(time) => setEclipseView((current) => (current ? { ...current, time } : current))} onClose={() => setEclipseView(null)} />
          )}
          {formulasOpen && trackedSatellite && satellites.status === "ready" && (
            <Suspense fallback={null}>
              <FormulaPanel title={t(trackedSatellite.title)} derivation={satellites.tracking.derivation} observer={userLocation.location} live={live}
                onLocate={() => void userLocation.locate()} onClose={() => setFormulasOpen(false)} />
            </Suspense>
          )}
          <GlobeDock timeline={timeline} open={timebarOpen} onToggle={() => setTimebarOpen((open) => !open)} onReset={resetCamera}
            onLocateMe={() => void locateMe()} locating={userLocation.state.status === "locating"} />
          {!timebarOpen && !tourOpen && <div className="globe-guide"><span className="guide-orbit"><Move3d size={14} aria-hidden="true" /></span><span>{t(inCity ? (TOUCH ? "单指旋转 · 双指平移和缩放" : "左键旋转 · 右键平移 · 滚轮缩放 · 双击靠近") : TOUCH ? "拖动旋转 · 双指缩放 · 轻点地表查询地质" : "拖动旋转 · 滚轮缩放 · 点击地表查询地质")}</span></div>}
          <div className="globe-attribution">{inCity ? <>Zermatt terrain: © <a href="https://www.swisstopo.admin.ch/en/height-model-swissalti3d" target="_blank" rel="noreferrer">swisstopo</a>, Copernicus DEM; Reykjavík, Cape Town and Tahiti surroundings: Copernicus DEM (© DLR, © Airbus, EU/ESA), ESA WorldCover (CC BY 4.0) · City streets &amp; buildings: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors, <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps</a> (ODbL) · City weather: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0)</> : <>Earthquakes: <a href="https://earthquake.usgs.gov/" target="_blank" rel="noreferrer">USGS</a> · Plates: Bird (2003) PB2002 / Nordpil, ODC-BY · Volcanoes: <a href="https://volcano.si.edu/" target="_blank" rel="noreferrer">Smithsonian GVP</a> · Satellite orbits: <a href="https://celestrak.org/" target="_blank" rel="noreferrer">CelesTrak</a> · Aurora: <a href="https://www.swpc.noaa.gov/products/aurora-30-minute-forecast" target="_blank" rel="noreferrer">NOAA SWPC</a>{layers.flights && <> · Flights: <a href="https://opensky-network.org/" target="_blank" rel="noreferrer">OpenSky Network</a></>}{(layers.cables || layers.dataCenters) && <> · Cables &amp; data centres: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors (ODbL)</>}{(layers.naturalEvents || layers.storms) && <> · Hazards: <a href="https://eonet.gsfc.nasa.gov/" target="_blank" rel="noreferrer">NASA EONET</a> / <a href="https://www.gdacs.org/" target="_blank" rel="noreferrer">GDACS</a></>}{layers.launches && <> · Launches: <a href="https://thespacedevs.com/llapi" target="_blank" rel="noreferrer">The Space Devs Launch Library 2</a></>}{layers.ixps && <> · IXPs: <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">Wikidata</a> (CC0)</>}{layers.solarSystem && <> · Planet maps: <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noreferrer">Solar System Scope</a> (CC BY 4.0)</>}{(layers.rootServers || layers.dnsFlows) && <> · DNS: <a href="https://atlas.ripe.net/" target="_blank" rel="noreferrer">RIPE Atlas</a> / <a href="https://root-servers.org/" target="_blank" rel="noreferrer">root-servers.org</a></>} · Basemap: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA Blue Marble / Black Marble</a> · Natural Earth · Geology: <a href="https://macrostrat.org/" target="_blank" rel="noreferrer">Macrostrat</a> · CC BY 4.0</>}</div>
          {globeError && <div className="globe-error" role="alert">{t("三维地球启动失败：")}{t(globeError)}<p>{t("请检查 WebGL 支持和浏览器环境。")}</p></div>}
        </section>

        <Inspector live={live} onCenter={() => {
          if (!geology.coordinates) return;
          takeCamera();
          setTrackedSatelliteId(null);
          viewer?.camera.flyTo({destination:Cartesian3.fromDegrees(geology.coordinates.longitude,geology.coordinates.latitude,1500000),duration:1.2});
        }} onCopy={async () => {
          if (!geology.coordinates) return;
          const text=`${geology.coordinates.latitude.toFixed(6)}, ${geology.coordinates.longitude.toFixed(6)}`;
          try { await navigator.clipboard.writeText(text); setToast("坐标已复制"); }
          catch { setToast("请手动复制坐标："+text); }
        }} onShare={() => void shareScene()} open={detailsOpen} onClose={() => setDetailsOpen(false)} quake={selectedQuake} volcano={selectedVolcano} geology={geology} />
      </main>
    </div>
  );
}

export default App;
