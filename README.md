<div align="center">

# TerraScope · 数字地球

**An interactive 3D digital Earth in the browser — Earth science, astronomy, satellites, space weather, natural hazards and global infrastructure, brought together with open data and immersive 3D experiences.**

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

- **Real Earth, right now** — sunlight from the current UTC time, NASA Blue Marble by day and NASA Black Marble city lights on the night side.
- **Live geophysics** — USGS earthquakes, NOAA aurora forecast and Kp index, Smithsonian volcano catalogue, PB2002 plate boundaries.
- **Flights** — thousands of aircraft from volunteer ADS-B receivers (OpenSky Network), drawn at their altitude and heading, refreshed about every 15 minutes and dead-reckoned in between.
- **Today's highlights** — a card in the top bar picks what is worth a look right now from the live feeds (a red-alert typhoon, an imminent launch, a large earthquake, a geomagnetic storm, an erupting volcano, or the day–night line and the ISS on a quiet day); one click turns on the layer and shows it.
- **Interactive experiences** — launch artistic fireworks in the night sky of twelve 3D cities, with spherical, ring and golden-willow effects. A virtual rocket show can be watched from a real launch site. "Jump to a city" can also show the 3D cities on their own (switch it to "3D city"); facades, roofs and window lights are generated and labelled as illustrative. Paris, London, New York, Washington, Tokyo, Shanghai and Beijing each have their own typical wall colours and house forms (zinc mansards in Paris, stock brick in London); these, the lawns between houses and the quarters beyond the loaded area are typical of the place, not a record of any one house. "Walk around" goes down into the street: WASD or arrow keys to walk, Shift to run, drag to look, click the ground to go there, a stick on touch screens; houses and water stop one, bridges can be crossed, and the pace is brisker than life. The people, parked and moving cars, kerbs, benches, bins, bicycles, awnings, café tables and shop windows one meets there are generated, not mapped. What one hears there is worked out by the browser, without recordings, and can be muted. The 3D city loads buildings within about 3 km only, on a ground drawn from OpenStreetMap streets, water and green areas (via Overture Maps, no aerial photograph), has its own camera handling, and rests the layers that are out of sight.
- **Bilingual interface and intro** — English and Simplified Chinese UI; first-time visitors start in English, and the chosen language is remembered. A short 1080p globe-ascent intro leads into the live scene.
- **Layer navigation** — four tabs organise Earth, Space, Human activity and Interactive layers. The panel shows active-layer chips with one-click controls, and remembers the last tab.
- **Usage analytics** — anonymous usage statistics can be switched off in Settings. The dashboard reports aggregate visits, sessions, retention and feature use without collecting names, coordinates, search terms or full URLs.
- **Astronomy** — the Moon (where it is overhead, the half of the Earth that sees it, its phase and the coming quarters, and the Moon itself in the sky), solar and lunar eclipses for the next three years (the central path and its limits, and the Moon's shadow crossing the Earth on the eclipse's own clock, with how much of the Sun is covered at a picked place), the ten major meteor showers (peaks, rates, moonlight, and where the radiant is up in a dark sky right now), and "what's up tonight" for your location or a picked place: darkness, the Moon, the naked-eye planets, active showers and the next eclipse seen from there. All computed in the browser with astronomy-engine; eclipse and meteor peaks show up in today's highlights.
- **Sky and Sun** — the real sky behind the globe: NASA's Deep Star Maps 2020 (the Milky Way and the fainter stars where they really are, with optional constellation figures) as the sky box, loaded after the globe, with the 15,000 Hipparcos stars down to V 7 drawn over it as points of light, sharp at any screen resolution; and the live Sun: NASA SDO's latest images in five wavelengths, the X-ray level now and the week's flares from NOAA GOES. A big flare joins today's highlights.
- **Solar system** — the planets and Pluto where they are, with their full orbits, the Sun, the asteroid and Kuiper belts and the deep space probes, to scale around the globe; inner (5 AU) and outer (80 AU) views, a click on a planet flies close to it (a mapped sphere turning as it really does, with Saturn's and Uranus's rings), and Pluto, Charon and the large moons — Io, Europa, Ganymede, Callisto, Titan and Triton — are mapped spheres too, each keeping one face to its planet, that one can fly to; a fast-forward clock (1, 10 or 100 days a second) sets them moving. The list gives each planet's distance from the Sun and the Earth, the light time, and when it can be seen. Computed with astronomy-engine.
- **Structure of near-Earth space** — the orbit bands (low Earth orbit, the navigation satellites' medium orbits, the geostationary ring and the graveyard orbit, a Molniya orbit) with CelesTrak's geosynchronous satellites as the ring over the equator; the Van Allen belts as shells along the tilted geomagnetic dipole's field lines, with the South Atlantic Anomaly; the Earth–Moon Lagrange points L1–L5 turning with the Moon; a side view; and an altitude ruler (log scale from the ISS to Webb) that flies out to each item.
- **Near-Earth space** — asteroids passing within 10 lunar distances in the next 60 days (date, distance, speed, size from brightness) with their real tracks, and where the deep space probes are now (Webb, SOHO, Parker, Europa Clipper, JUICE, Psyche, Lucy, Juno, New Horizons, the Voyagers) with their distance and one-way light time. A cislunar view from about 6.5 million km shows the Moon's orbit, the Sun–Earth L1 and L2 points, the asteroids' tracks and the probes (or the direction to the far ones). A flyby inside the Moon's distance joins today's highlights.
- **Natural hazards** — open natural events (wildfires, icebergs, dust, floods, volcanoes…) from NASA EONET, and tropical cyclones with their observed track coloured by intensity, forecast track, uncertainty cone and wind swaths from GDACS, replayable along the timeline. Western Pacific typhoons show their Chinese names; Chinese readers get the CMA grades, English readers Saffir–Simpson.
- **Launches and virtual rocket shows** — an upcoming worldwide launch calendar with live countdowns, launch-site markers and mission details, plus 14 built-in launch sites for a simulated space show. The rocket stands on a detailed launch complex, vents, waits through a T−10 countdown, clears the service arms, ignites and lifts off with a follow camera.
- **Satellites in orbit** — positions predicted with SGP4 from CelesTrak orbital elements, with orbit paths at true altitude, pass predictions for your location, and a tracking camera with live telemetry beside the satellite.
- **Internet infrastructure** — submarine cables and data centres mapped in OpenStreetMap, internet exchanges from Wikidata, and **measured** DNS queries: RIPE Atlas probes reaching the root-server instance that actually answered.
- **Geology on demand** — Macrostrat global geologic map; click anywhere for rock units, ages and lithology.
- **Travel in time** — a timeline replays the past 24 hours, 7 or 30 days (and looks a day ahead): sunlight, earthquakes, satellite positions and daily satellite imagery all follow it.
- **Honest by design** — no fabricated data. When a feed is down the layer says so and draws nothing; illustrative elements are labelled.
- **Fast and light** — render-on-demand, device-aware starting quality, automatic quality reduction when frame rates fall, finer imagery after the globe settles, and larger tile caches. No API key is needed.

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

## Interactive experiences

- **Fireworks.** Choose Beijing, Shanghai, Washington, London, Paris, Tokyo, New York, Zermatt, Hong Kong, Dubai, Sydney, Reykjavík, Manchester, Cape Town or Tahiti (Papeete) for a show inside the city model at night (the bursts light its walls and water, the camera turns freely, no token needed). Three artistic styles — sphere, ring and golden willow — play as a short multi-burst show with a coordinated finale. This is a visual simulation, not a real event or a physically modelled ballistic trajectory.
- **Virtual rocket launch.** Choose one of the 14 bundled real launch sites or open an upcoming mission from the launch calendar. The show builds a launch complex with a service tower and swing arms, runs a T−10 sequence with venting and engine ignition, then follows the rocket through booster separation and the clouds, by day or by night. Coast, roads and greenery within about 12 km come from OpenStreetMap via Overture Maps. Altitude, speed, smoke and trajectory are visualised effects, not telemetry from a real launch.
- **Cinema mode.** One button in the top bar plays the whole site as a film in full screen: the turning Earth, temperature, storms, earthquakes, geology, flights, submarine cables, a 3D city, a rocket launch, satellites, the aurora, the magnetosphere, the Moon, a planet, the solar system, and home again to fireworks over a city. Scenes change by themselves with dissolves, each round shows other places, and scenes without data at the moment are left out. → skips a scene; Esc leaves it and puts the page back as it was.
- **City models.** The CITIES group can open fifteen places as a separate 3D scene. Buildings, streets, water, parks and trees within about 3 km all come from one bundled plan per city (OpenStreetMap, via Overture Maps): no token, no aerial imagery. Light: day, dusk, night or the live Sun. Weather and season follow the scene's time by default, the timeline included: the season from the date, the weather from Open-Meteo's hourly values for that place (last 31 days). Clear, rain, snow, fog and the four seasons can also be chosen; these are illustrative. Rooms behind the windows, reflections in glass and water, and the shadows buildings cast on each other are worked out from the same plan. Facades, night lights, traffic, street lamps, boats and what stands on the roofs are generated and illustrative. Cars go on driving in a resting view where the graphics card is quick enough. Zermatt lies in real mountains: about 33 km square around the village with the Matterhorn, from swissALTI3D (© swisstopo) and Copernicus DEM heights and ESA WorldCover land cover; snow line, forest colours and alpine glow are illustrative, and its houses get chalet roofs that are not mapped. Roads that pass over others stand on viaducts, with ramps and traffic on them. All other cities stand on level ground, Hong Kong without its Peak and Reykjavík without its church hill too, and the Sydney Harbour Bridge carries its road at street level. Some fifty landmarks (CITIC Tower and the CCTV building, Shanghai Tower, Jin Mao and the Bund, the Capitol and the Lincoln Memorial, Tower Bridge, Big Ben and St Paul's, the Arc de Triomphe, Tokyo Tower, the Statue of Liberty, Brooklyn Bridge, the Bank of China Tower, Burj Khalifa, the Sydney Opera House and Hallgrímskirkja among them) are modelled by hand at their mapped places; they are simplified, and some proportions are estimates. For feasts the cities are decorated: from the first of December to 6 January a great tree with a market, lights over the streets, along houses and in the trees, and a sleigh on the 24th and 25th; around the lunar New Year red lanterns in Beijing, Shanghai and Hong Kong. It follows the date or is chosen by hand, and where things stand is illustrative. It gets loud, too: moving pictures of light on towers, buildings tied up as presents, Santa hats on roofs, the Eiffel Tower and the Matterhorn, snowmen, and for the New Year a golden dragon flying round the city.
- **Opening and language.** The 1080p intro can be skipped or replayed; English and Simplified Chinese are available, with the first-visit default set to English and the user's choice remembered.

**Internet infrastructure** (screenshots to follow with the layer panel). Five layers, each labelled with what it is:

- *Submarine cables* — communication cables mapped by OpenStreetMap volunteers (ODbL), drawn with pulses running along them. The pulses only mark the line as a communication route; they are **illustrative**, not traffic. Mapping is incomplete (see the notes below), and landing stations are not shown because OSM does not tag them.
- *Data centres* — sites tagged as data centres in OpenStreetMap; faint from afar so thousands of points stay readable.
- *Internet exchanges* — exchanges recorded in Wikidata (CC0) with a location. Where Wikidata gives only the city, the city's coordinates are used, so those positions are **estimated**.
- *DNS queries (measured)* — RIPE Atlas probes querying the 13 root servers; each arc runs from a probe to the anycast instance that answered it, and the packet flies slower for a longer round trip. Queries whose answering site cannot be identified are left out, never guessed.
- *DNS root servers* — the instances those measured queries reached, with query count, probes and median round trip. The full instance list is not republished.

**Also included:** your location on the globe (only when you ask, never uploaded); place and coordinate search; shareable scene links that restore the camera, layers, filters and timeline moment; fullscreen; reduced-motion support; eco / balanced / high quality presets.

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
| Natural events | NASA EONET — Earth Observatory Natural Event Tracker, via the site's Worker (`/api/hazards`) | every 30 minutes |
| Tropical cyclones | GDACS (alerts, forecast tracks, cones, wind swaths) merged with EONET's JTWC/NHC tracks, via `/api/hazards` | every 30 minutes |
| Launch calendar | The Space Devs — Launch Library 2, fetched by the [Update launch calendar](.github/workflows/launch-data.yml) workflow and served at `/api/launches` | every 2 hours |
| Launch sites | 14 bundled real launch pads in `src/launchSites.ts` | bundled |
| Near-Earth space geometry | IGRF-14 dipole approximation for the radiation belts; circular restricted three-body model for Earth–Moon Lagrange points | computed in the browser |
| Earthquakes | USGS — GeoJSON summary feeds | every 5 min |
| Volcanoes | Smithsonian GVP — *Volcanoes of the World* | bundled, refreshed by workflow |
| Plate boundaries | Bird (2003) PB2002, GeoJSON by Hugo Ahlenius / Nordpil (ODC-BY) | bundled |
| Moon, eclipses, planets | Computed in the browser with [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT); within a minute of NASA's eclipse catalogue | — |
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
| 3D cities and launch site surroundings | OpenStreetMap contributors, via Overture Maps (ODbL 1.0) | bundled, rebuilt by hand (`city-ground` workflow) |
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
  panels/ ui/        glass-card UI
  data/              bundled datasets (volcanoes, plate boundaries, labels)
scripts/             data generators, live smoke tests, screenshot capture
tests/               unit tests (node:test) and e2e tests (Playwright)
```

Deployed on Cloudflare Workers (`wrangler.jsonc`): static assets, plus a small Worker (`worker/`) that serves flight snapshots at `/api/flights`, the launch calendar at `/api/launches`, natural hazards at `/api/hazards`, near-Earth space data at `/api/space`, measured DNS queries at `/api/internet/dns-flows`, and anonymous analytics at `/api/stats/collect` and `/api/stats/summary`. The protected statistics dashboard is served at `/admin`. The screenshots in this README are rendered with live data by the [README Screenshots](.github/workflows/screenshots.yml) workflow.

The data workflows (flight snapshot every 15 minutes, launch calendar and site health every two hours, GFS weather four times a day) are started by the Worker's cron trigger through the GitHub API (`worker/dispatch.ts`), because GitHub's own schedules often run hours late; their schedules remain as a fallback. This needs the Worker secret `GITHUB_DISPATCH_TOKEN`: a fine-grained GitHub token for this repository with only *Actions: read and write*.

## Scientific notes

- Satellite positions are SGP4 **predictions** from public orbital elements, not live telemetry.
- Fireworks and virtual rocket launches are artistic simulations. Their particles, smoke, countdown, trajectory, altitude and speed are not observations or telemetry from real events.
- The optional city backdrop is local to the selected show or launch site; it is not a complete, uniformly surveyed 3D model of every city. Window lighting is illustrative.
- Example orbit orientations in the near-Earth-space diagram are illustrative; the documented orbital altitudes and inclinations are the reference quantities.
- City lights are a 2016 annual composite; the aurora curtain shape and motion are stylised, while its position and brightness follow the NOAA forecast.
- Flight coverage depends on volunteer receivers, so it is not every flight; between updates positions are extrapolated from speed and track.
- Volcano colours reflect catalogued eruption years, not current alert levels.
- Geologic units are mapped surface units; overlapping map results are shown as candidates.
- Submarine cables are those OpenStreetMap volunteers have mapped: about 240,000 km against roughly 1.4 million km in service, mostly near coasts and in the North Atlantic and Europe, and many are short unnamed pieces. Few carry a ready-for-service year, so there is no year slider for them.
- Wikidata lists only a few dozen internet exchanges with a location, far fewer than exist; data centres are the sites OSM has tagged.
- DNS queries come from a small sample of RIPE Atlas probes (48, six in each of eight countries), so they show how anycast routing behaves, not where internet traffic flows.

More detail: [docs/TECHNICAL.md](docs/TECHNICAL.md).

## License

Code: MIT. Third-party datasets keep their own licenses (see the table above).
