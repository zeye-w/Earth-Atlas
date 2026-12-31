<div align="center">

# TerraScope · 数字地球

**An interactive 3D digital Earth in the browser — Earth science, astronomy, satellites, natural hazards, global infrastructure and walkable 3D cities, brought together with open data.**

English · [简体中文](README.zh-CN.md)

[**Live demo →**](https://earth-atlas.edwardlab.workers.dev/)

[![CI](https://github.com/zeye-w/Earth-Atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/zeye-w/Earth-Atlas/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![CesiumJS](https://img.shields.io/badge/CesiumJS-1.146-6caddf)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

![TerraScope — the globe with real-time sunlight, city lights and the layer panel](docs/screenshots/hero.jpg)

</div>

## Highlights

- **Real Earth, right now** — sunlight from the current UTC time, NASA Blue Marble by day and Black Marble city lights by night, with earthquakes, aurora, clouds, temperature, storms and flights from open data feeds.
- **3D cities** — fifteen detailed city models from Beijing to Tahiti, by day, dusk or night, in the weather and season of the moment, and a global 3D view of streets, buildings and terrain anywhere OpenStreetMap has them.
- **Walk the streets** — go down to street level with keyboard, mouse or touch, among people, traffic, shops and sound.
- **From the ground to Pluto** — satellites and Starlink, the structure of near-Earth space, the Moon with NASA LOLA terrain, and the whole solar system to scale.
- **Astronomy for your place** — the Moon, eclipses, meteor showers and what is up tonight, computed in the browser.
- **Shows and cinema mode** — fireworks over the 3D cities, virtual rocket launches from real launch sites, and one button that plays the whole site as a film.
- **Today's highlights** — a card in the top bar picks what is worth a look right now from the live feeds: a red-alert typhoon, an imminent launch, a large earthquake, a geomagnetic storm, a big solar flare, a close asteroid. One click shows it.
- **Travel in time** — replay the past 24 hours, 7 or 30 days, and look a day ahead.
- **Honest by design** — no fabricated data. When a feed is down the layer says so and draws nothing; predictions, estimates and illustrative elements are labelled.
- **Fast and open** — render-on-demand, automatic quality, layers loaded only when used, English and Simplified Chinese, phones included. No API key is needed.

## Feature tour

<table>
<tr>
<td width="50%"><img src="docs/screenshots/night-lights.jpg" alt="City lights on the night side"><br><b>City lights</b><br>NASA Black Marble (VIIRS) lights on the night side across the real terminator, with only the lights kept and a soft glow over a darkened copy of the day imagery.</td>
<td width="50%"><img src="docs/screenshots/aurora.jpg" alt="Aurora oval and Kp panel"><br><b>Aurora and geomagnetic activity</b><br>Aurora curtains around both poles, placed from the NOAA SWPC OVATION nowcast, with the current planetary K-index, NOAA G-scale level and 24-hour history.</td>
</tr>
<tr>
<td><img src="docs/screenshots/tectonics.jpg" alt="Earthquakes, plate boundaries and volcanoes"><br><b>Earthquakes, plates and volcanoes</b><br>USGS real-time earthquakes (size = magnitude, colour = depth), Bird (2003) plate boundaries with subduction zones, and ~1,200 Holocene volcanoes. Click for details.</td>
<td><img src="docs/screenshots/satellites.jpg" alt="Satellites and orbit paths"><br><b>Satellites</b><br>ISS, Tiangong, Hubble and Earth-observation satellites moving along SGP4-predicted orbits, with optional 60× / 300× time preview. <i>Track</i> (or click a satellite) locks the camera to it and shows live readouts beside it: sub-satellite point, altitude, speed, heading, sunlight, period, and its azimuth, elevation and range from your location. <i>Passes over me</i> lists the next 24 hours of passes over your location (or any picked point) — time, peak elevation, direction and whether it is visible to the naked eye — and jumps the timeline to one.</td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/starlink.jpg" alt="The Starlink constellation"><br><b>Starlink constellation</b><br>All ~11,000 Starlink satellites from CelesTrak, propagated with SGP4 in a Web Worker twice a second. Sunlit satellites are bright, those in Earth's shadow faint; the 53°, 43°, 70° and 97° shells and freshly launched "trains" are visible. Follows the timeline.</td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/solar-wind.jpg" alt="Solar wind and the magnetosphere"><br><b>Solar wind and the magnetosphere</b><br>Measured solar wind at the L1 point (NOAA SWPC real-time solar wind: speed, density, IMF Bz) sets the size of Earth's magnetopause through the Shue et al. (1998) model, shown with an approximate bow shock; particles stream from the Sun and flow around them. The particle paths are illustrative and sped up; the boundary sizes come from the measurements. Follows the timeline over the last ~24 hours.</td>
</tr>
<tr>
<td colspan="2"><img src="docs/screenshots/flights.jpg" alt="Live flights over Europe"><br><b>Flights</b><br>Aircraft positions broadcast over ADS-B and collected by the OpenSky Network's volunteer receivers. A scheduled workflow takes a snapshot about every 15 minutes (adsb.lol now needs an API key, and neither feed answers the site's Cloudflare Worker), which the Worker relays. Each aircraft is drawn at its altitude, pointing along its track and coloured by altitude; between snapshots cruising aircraft move on at their reported speed for up to 20 minutes (an estimate), aircraft climbing or landing for 2. Click one for callsign, type, altitude and speed. Coverage follows the receivers, so oceans and some countries are sparse; live only, as the feeds keep no history.</td>
</tr>
<tr>
<td><img src="docs/screenshots/geology.jpg" alt="Geologic map and inspector"><br><b>Global geology</b><br>Macrostrat geologic map (raster, or experimental age / lithology vector views). Click the ground to list the mapped units, ages and rock types there.</td>
<td><img src="docs/screenshots/atmosphere-layers.jpg" alt="Atmosphere layers at the limb"><br><b>Atmosphere layers</b><br>Troposphere, stratosphere, mesosphere, Kármán line and thermosphere drawn at their real heights (U.S. Standard Atmosphere 1976), with labelled 5× / 20× exaggeration.</td>
</tr>
<tr>
<td><img src="docs/screenshots/timeline.jpg" alt="Timeline replaying earthquakes"><br><b>Timeline</b><br>Drag or replay through the last 24 h / 7 / 30 days: the terminator, earthquakes (appearing as they happened), satellite positions and the daily imagery follow the chosen moment. Live-only feeds (aurora, clouds) say so instead of showing stale data.</td>
<td><img src="docs/screenshots/true-color.jpg" alt="Daily true-colour imagery"><br><b>Daily true colour</b><br>NASA GIBS NOAA-21 VIIRS corrected reflectance for the selected UTC day — the real clouds, snow and smoke of that day rather than the static Blue Marble.</td>
</tr>
<tr>
<td><img src="docs/screenshots/geo-labels.jpg" alt="Geographic labels over East Asia"><br><b>Geographic labels</b><br>Oceans, seas, straits, mountain ranges, deserts, plains, basins and rivers in Chinese, placed from Natural Earth geometry, with collision-aware layout that reveals more as you zoom in.</td>
<td><img src="docs/screenshots/clouds.jpg" alt="Infrared cloud imagery"><br><b>Satellite clouds</b><br>SSEC RealEarth hourly multi-satellite infrared composite, pinned to one observation time that is shown in the panel; about 30 days of frames are kept, so the clouds follow the timeline and move during replay.</td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/mobile.jpg" alt="TerraScope on a phone" width="260"><br><sub>Works on phones too: panels become bottom sheets and quality starts in Eco mode.</sub></p>

## In depth

The top bar has Search, Layers, Explore and More. Layers sit under three tabs: Earth, Space and Human activity, each listing its common layers first and the rest under More layers; the 3D cities, the shows, cinema mode and the terminator tour are under Explore. Active layers appear as chips that can be switched off one by one or all at once.

### 3D cities

The 3D cities card under Explore offers three views: the region from above, **Global 3D** and **City model**.

**City models.** Fifteen places open as a scene of their own: Beijing, Shanghai, Hong Kong, Tokyo, Dubai, London, Manchester, Paris, Reykjavík, Zermatt, New York, Washington, Cape Town, Sydney and Tahiti (Papeete).

- *Plan* — buildings, streets, water, parks and trees within about 3 km come from one bundled plan per city (OpenStreetMap, via Overture Maps). No token and no aerial imagery.
- *Landmarks* — the CITIC Tower, Shanghai Tower, Burj Khalifa, Tower Bridge, the Sydney Opera House and many others are modelled by hand at their mapped places. They are simplified, and some proportions are estimates.
- *Light and weather* — day, dusk, night or the live Sun. Season and weather follow the scene's time (Open-Meteo hourly values, last 31 days), or can be chosen by hand.
- *Relief* — Zermatt lies in about 33 km square of real mountains with the Matterhorn. Cape Town has Table Mountain, Tahiti its ranges, and Reykjavík Mount Esja across the bay. Outside Zermatt the streets themselves are level.
- *Festivals* — Christmas trees, markets and street lights from 1 December to 6 January; red lanterns in Beijing, Shanghai and Hong Kong around the lunar New Year, and a golden dragon.
- *Illustrative* — facades, roofs, rooms behind windows, night lights, traffic, boats, street furniture and decorations are generated. House styles are typical of the place, not a record of any one house.

**Walk around.** WASD or arrow keys to walk, Shift to run, drag to look, click the ground to go there; a stick on touch screens. Houses and water stop you, bridges can be crossed, and a small map shows the way. The people, cars and shops are generated. The sound is made by the browser without recordings and can be muted.

**Global 3D.** Zoom in below about 9 km anywhere on Earth to load streets and buildings from OpenStreetMap on real terrain, with shadows and window lights that follow the Sun.

- *Low flight* — W/S/A/D to move and Q/E to go down or up, or the on-screen buttons.
- *Landmarks* — 45 world landmarks to fly to, view close up or circle, from the Colosseum to the CN Tower.
- *Street life* — trees, traffic, people, crossings, traffic lights and street lamps, each of which can be switched off. Traffic, people, crossings and lamps are simulated along the mapped roads.
- *Limits* — coverage and height accuracy vary by region, and buildings without a mapped height get an illustrative one. It is not photogrammetry.

### Shows and cinema mode

- **Fireworks.** A short multi-burst show in the night sky of any of the fifteen city models, with sphere, ring and golden-willow effects and a coordinated finale. The bursts light the walls and the water, and the camera turns freely.
- **Virtual rocket launch.** Choose one of 14 real launch sites or an upcoming mission from the launch calendar. The rocket stands on a launch complex with a service tower and swing arms, runs a T−10 sequence, lifts off and is followed through booster separation and the clouds, by day or by night. Coast, roads and greenery within about 12 km come from OpenStreetMap.
- **Cinema mode.** One button under Explore plays the site as a full-screen film: the Earth, temperature, storms, earthquakes, geology, flights, cables, a 3D city, a launch, satellites, the aurora, the magnetosphere, the Moon, a planet, the solar system, and home again to fireworks. Each round shows other places, and scenes without data are left out. → skips a scene; Esc leaves and puts the page back as it was.
- **Terminator tour.** A guided flight along the sunrise or sunset line, following the scene's time.

Fireworks and launches are visual simulations, not real events, telemetry or physically modelled trajectories.

### Astronomy and space

- **Moon, eclipses and meteors** — the Moon's phase and where it is overhead; solar and lunar eclipses for the next three years, with the Moon's shadow crossing the Earth; ten major meteor showers; and "what's up tonight" for your location or a picked place.
- **Sky and Sun** — NASA's Deep Star Maps 2020 with about 15,000 Hipparcos stars drawn over it as sharp points and optional constellation figures; NASA SDO's latest images of the Sun in five wavelengths, and X-ray flares from NOAA GOES.
- **Solar system** — planets and Pluto with their orbits, the asteroid and Kuiper belts and the deep space probes, to scale, with a clock of 1, 10 or 100 days a second. Fly to any planet, to Pluto and Charon, or to Io, Europa, Ganymede, Callisto, Titan and Triton, all as mapped, turning spheres.
- **The Moon up close** — an 8K surface map over NASA LRO LOLA terrain (474 m grid, true scale), down to an altitude of about 18 km, with an optional relief light for inspecting craters.
- **Structure of near-Earth space** — orbit bands and the geostationary ring, the Van Allen belts with the South Atlantic Anomaly, the Earth–Moon Lagrange points, and an altitude ruler from the ISS to Webb.
- **Asteroids and probes** — asteroids passing within 10 lunar distances in the next 60 days, with their tracks, and where Webb, Parker, JUICE, the Voyagers and other probes are now.

### Hazards and weather

- **Natural events** — wildfires, icebergs, dust, floods and volcanoes from NASA EONET.
- **Tropical cyclones** — observed track by intensity, forecast track, uncertainty cone and wind swaths from GDACS, replayable on the timeline. Western Pacific typhoons show their Chinese names; Chinese readers get the CMA grades, English readers Saffir–Simpson.
- **Global temperature** — the 2 m temperature of the latest NOAA GFS analysis. It is a model product, not point-by-point observation.
- **Any place** — click the ground for nearby cities, current model weather, elevation, time zone and geology.

### Internet infrastructure

Five layers, each labelled with what it is:

- *Submarine cables* — communication cables mapped by OpenStreetMap volunteers (ODbL), drawn with pulses running along them. The pulses only mark the line as a communication route; they are **illustrative**, not traffic. Mapping is incomplete (see the notes below), and landing stations are not shown because OSM does not tag them.
- *Data centres* — sites tagged as data centres in OpenStreetMap; faint from afar so thousands of points stay readable.
- *Internet exchanges* — exchanges recorded in Wikidata (CC0) with a location. Where Wikidata gives only the city, the city's coordinates are used, so those positions are **estimated**.
- *DNS queries (measured)* — RIPE Atlas probes querying the 13 root servers; each arc runs from a probe to the anycast instance that answered it, and the packet flies slower for a longer round trip. Queries whose answering site cannot be identified are left out, never guessed.
- *DNS root servers* — the instances those measured queries reached, with query count, probes and median round trip. The full instance list is not republished.

### Also included

A 1080p globe-ascent intro that can be skipped or replayed; your location on the globe (only when you ask, never uploaded); place and coordinate search; shareable scene links that restore the camera, layers, filters and timeline moment; fullscreen; reduced-motion support; eco / balanced / high quality presets.

## Data sources

| Layer | Source | Update |
| --- | --- | --- |
| Day imagery | NASA GIBS — Blue Marble shaded relief & bathymetry | static |
| Daily true colour | NASA GIBS — NOAA-21 VIIRS corrected reflectance | daily (previous UTC day when live) |
| City lights | NASA GIBS — VIIRS Black Marble 2016 | 2016 composite (not tonight's lights) |
| Aurora | NOAA SWPC — OVATION aurora nowcast | every 10 min |
| Kp index | NOAA SWPC — planetary K-index | every 10 min |
| Solar wind | NOAA SWPC — real-time solar wind (RTSW) at L1 | 1-minute data, refreshed every 10 min |
| Flights | OpenSky Network (anonymous API), snapshot published by the [Update flight snapshot](.github/workflows/flight-data.yml) workflow and served at `/api/flights` | about every 15 minutes (live only) |
| Natural events | NASA EONET — Earth Observatory Natural Event Tracker, built by the [Update natural hazards data](.github/workflows/hazard-data.yml) workflow and served at `/api/hazards` | every 30 minutes |
| Tropical cyclones | GDACS (alerts, forecast tracks, cones, wind swaths) merged with EONET's JTWC/NHC tracks, in the same snapshot | every 30 minutes |
| Global temperature | NOAA GFS 0.25° analysis (2 m temperature), thinned to 1° by the [weather-data](.github/workflows/weather-data.yml) workflow | four times a day |
| Weather at a place and in the city models | [Open-Meteo](https://open-meteo.com/) forecast API | on demand |
| Launch calendar | The Space Devs — Launch Library 2, fetched by the [Update launch calendar](.github/workflows/launch-data.yml) workflow and served at `/api/launches` | every 2 hours |
| Launch sites | 14 bundled real launch pads in `src/launchSites.ts` | bundled |
| Near-Earth space geometry | IGRF-14 dipole approximation for the radiation belts; circular restricted three-body model for Earth–Moon Lagrange points | computed in the browser |
| Earthquakes | USGS — GeoJSON summary feeds | every 5 min |
| Volcanoes | Smithsonian GVP — *Volcanoes of the World* | bundled, refreshed by workflow |
| Plate boundaries | Bird (2003) PB2002, GeoJSON by Hugo Ahlenius / Nordpil (ODC-BY) | bundled |
| Moon, eclipses, planets | Computed in the browser with [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT); within a minute of NASA's eclipse catalogue | — |
| Moon | Surface: [Solar System Scope](https://www.solarsystemscope.com/textures/) 8K map, based on NASA data (CC BY 4.0). Terrain: NASA LRO [LOLA](https://pds-geosciences.wustl.edu/missions/lro/lola.htm) LDEM_64 V3.1 (public domain) | bundled |
| Pluto and moon maps | USGS Astrogeology global mosaics from NASA's New Horizons, Galileo, Voyager and Cassini (public domain); Pluto's colour from NASA/JHUAPL/SwRI (PIA11707), Io's from JPL (D. Seal); built by the [Moon and Pluto textures](.github/workflows/moon-textures.yml) workflow | bundled |
| Starry sky | NASA SVS — [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851/) (public domain), its Milky Way and star layers turned into sky box faces by the [Sky layers](.github/workflows/sky-layers.yml) workflow | bundled |
| Bright stars | ESA — Hipparcos catalogue (1997), via CDS [VizieR I/239](https://vizier.cds.unistra.fr/viz-bin/VizieR?-source=I/239), stars down to V 7 drawn as points | bundled |
| Live Sun | NASA SDO latest images (AIA 171/193/304 Å, HMI); NOAA SWPC GOES X-ray flares | images every ~15 min, flares every 5 min |
| Near-Earth asteroids, probes | NASA JPL — SBDB close-approach API and Horizons ephemerides, fetched by the [Update near-Earth space data](.github/workflows/space-data.yml) workflow and served at `/api/space` | daily |
| Meteor showers | International Meteor Organization — working list of visual meteor showers (bundled) | — |
| Satellites | CelesTrak — GP elements (OMM JSON), SGP4 via `satellite.js` | cached ≥ 2 h |
| Starlink constellation | CelesTrak — GP group `starlink` (OMM CSV, ~1.7 MB) | cached ≥ 2 h |
| Clouds | SSEC / UW–Madison RealEarth — `globalir` | hourly |
| Geology | Macrostrat (CC BY 4.0) | live tiles & queries |
| Submarine cables | OpenStreetMap contributors, via Overpass (ODbL 1.0) | bundled, refreshed weekly by workflow |
| Data centres | OpenStreetMap contributors, via Overpass (ODbL 1.0) | bundled, refreshed weekly by workflow |
| Zermatt terrain | swissALTI3D (© swisstopo); Copernicus DEM GLO-30 (© DLR e.V. 2010-2014, © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA); ESA WorldCover via Overture Maps (CC BY 4.0) | bundled, rebuilt by hand (`city-ground` workflow) |
| Shops along the streets | modelled and rendered for this project (`scripts/shops/build.py`, Blender); the clothes on the figures are Microsoft Rocketbox's (MIT) | bundled, rebuilt by hand |
| People in the streets | Microsoft Rocketbox avatars (MIT) | bundled, rebuilt by hand (`scripts/people/build.mjs`) |
| City models and launch site surroundings | OpenStreetMap contributors, via Overture Maps (ODbL 1.0) | bundled, rebuilt by hand (`city-ground` workflow) |
| Relief around Cape Town, Tahiti and Reykjavík | Copernicus DEM GLO-30 | bundled, rebuilt by hand |
| Global 3D streets and buildings | [OpenFreeMap](https://openfreemap.org/) / © [OpenMapTiles](https://openmaptiles.org/), data from OpenStreetMap contributors (ODbL 1.0) | live tiles |
| Global 3D terrain | [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) (Terrarium) | live tiles |
| Global 3D landmarks | 22 models from [Codriver 3D Assets](public/models/landmarks/README.md) (CC BY 4.0); 23 modelled for this project | bundled |
| Internet exchanges | Wikidata, via SPARQL (CC0 1.0) | bundled, refreshed weekly by workflow |
| DNS queries | RIPE Atlas built-in root-server measurements (RIPE NCC; Service Terms and Conditions, article 4 — commercial use needs prior permission), via the site's Worker | every 5 min (live only) |
| DNS root instances | root-servers.org — used on the server only to identify the answering site; not republished | on demand |
| Labels | Natural Earth (public domain) | bundled |
| Search | Open-Meteo / GeoNames; mledoze/countries (ODbL) | on demand |

Full attribution and scientific limits are in [docs/TECHNICAL.md](docs/TECHNICAL.md).

## Privacy and usage analytics

The anonymous usage analytics feature can be switched off in Settings. When enabled on the production site, it records a random browser visitor ID, a per-tab session ID, interface language, broad device category, feature-use events and foreground session duration. Cloudflare supplies the country; referrers are reduced to their domain.

TerraScope does **not** collect names, precise coordinates, search terms or full page URLs. Analytics are not sent in recording mode, on non-production deployments, or when the browser sends Do Not Track / Global Privacy Control. Turning the setting off removes the stored visitor ID. Events are stored in the project's Cloudflare D1 database and records older than 400 days are cleaned up automatically. The light-themed maintainer dashboard is available at `/admin` and is protected by a runtime secret.

## Getting started

Requires Node.js 22+.

```bash
npm install
npm run dev          # start the dev server
npm test             # unit tests
npm run build        # production build
npm run test:e2e     # Playwright end-to-end tests against the build (all services mocked)
```

The core globe and open-data layers need no API keys. A network connection is required for live imagery and data feeds.

### Experimental iPhone Live Photo capture

The **实况图** toolbar action records the current globe for about three seconds and lets you pick the key photo; the browser then builds the iPhone Live Photo itself — no server involved, so it works on the hosted site. Frames are encoded to H.264 with WebCodecs (Safari 16.4+ on iOS/macOS, or Chrome) and packaged as a QuickTime MOV carrying Apple's content identifier and still-image-time metadata track, plus a JPEG key photo with the matching identifier (`src/livePhotoFormat.ts`). On an iPhone, *存到照片* opens the share sheet with both files; on a Mac, import the ZIP's JPG + MOV together into Photos and they merge into one Live Photo (then sync via iCloud Photos). Whether iOS merges a pair saved from the share sheet still needs checking on a device. The files are checked with ffprobe/ExifTool in unit tests, and the whole flow runs in Google Chrome in the [Live Photo export](.github/workflows/live-photo.yml) workflow, which keeps the generated pair as an artifact. `tools/live-photo/` is the earlier local-service version, kept as a reference implementation and validator.

## Project structure

```
src/
  App.tsx            composes hooks and panels
  hooks/             viewer, render quality, layer settings, polled live data
  layers/            one hook per map layer (lights, aurora, quakes, satellites, …)
  fireworks/         city models, street walks, fireworks and rocket shows
  world*.ts          the global 3D view (streets, buildings, terrain, landmarks)
  cinema/            cinema mode
  astronomy/ stars/  sky calculations and the bright stars
  internet/          cables, exchanges, data centres and DNS queries
  locales/ i18n/     English and Chinese text
  panels/ ui/        glass-card UI
  data/              bundled datasets (volcanoes, plate boundaries, labels)
public/              bundled city plans, landmark models, planet and sky textures
worker/              Cloudflare Worker: data relays, scheduler, statistics
scripts/             data generators, live smoke tests, screenshot capture
tests/               unit tests (node:test) and e2e tests (Playwright)
```

Deployed on Cloudflare Workers (`wrangler.jsonc`): static assets, plus a small Worker (`worker/`) that serves flight snapshots at `/api/flights`, the launch calendar at `/api/launches`, natural hazards at `/api/hazards`, near-Earth space data at `/api/space`, measured DNS queries at `/api/internet/dns-flows`, and anonymous analytics at `/api/stats/collect` and `/api/stats/summary`. The protected statistics dashboard is served at `/admin`. The screenshots in this README are rendered with live data by the [README Screenshots](.github/workflows/screenshots.yml) workflow.

The data workflows (flight snapshot every 15 minutes, natural hazards every 30 minutes, launch calendar and site health every two hours, GFS weather four times a day, near-Earth space data daily) are started by the Worker's cron trigger through the GitHub API (`worker/dispatch.ts`), because GitHub's own schedules often run hours late; their schedules remain as a fallback. This needs the Worker secret `GITHUB_DISPATCH_TOKEN`: a fine-grained GitHub token for this repository with only *Actions: read and write*.

## Scientific notes

- Satellite positions are SGP4 **predictions** from public orbital elements, not live telemetry.
- Fireworks and virtual rocket launches are artistic simulations. Their particles, smoke, countdown, trajectory, altitude and speed are not observations or telemetry from real events.
- City models combine mapped plans with generated detail: facades, window lights, people, traffic and decorations are illustrative, and landmark proportions are partly estimated. Outside Zermatt the streets are level; only Cape Town, Tahiti and Reykjavík have mapped mountains around them.
- In the global 3D view, building coverage and heights depend on OpenStreetMap; traffic, people, crossings and street lamps are simulated.
- The temperature layer is a numerical model analysis, not an observation at every point.
- Example orbit orientations in the near-Earth-space diagram are illustrative; the documented orbital altitudes and inclinations are the reference quantities.
- City lights are a 2016 annual composite; the aurora curtain shape and motion are stylised, while its position and brightness follow the NOAA forecast.
- Flight coverage depends on volunteer receivers, so it is not every flight; between updates positions are extrapolated from speed and track.
- Volcano colours reflect catalogued eruption years, not current alert levels.
- Geologic units are mapped surface units; overlapping map results are shown as candidates.
- Submarine cables are those OpenStreetMap volunteers have mapped: about 240,000 km against roughly 1.4 million km in service, mostly near coasts and in the North Atlantic and Europe, and many are short unnamed pieces. Few carry a ready-for-service year, so there is no year slider for them.
- Wikidata lists only a few dozen internet exchanges with a location, far fewer than exist; data centres are the sites OSM has tagged.
- DNS queries come from a small sample of RIPE Atlas probes (32 public anchors in 32 countries on six continents), so they show how anycast routing behaves, not where internet traffic flows.

More detail: [docs/TECHNICAL.md](docs/TECHNICAL.md).

## License

Code: MIT. Third-party datasets keep their own licenses (see the table above).
