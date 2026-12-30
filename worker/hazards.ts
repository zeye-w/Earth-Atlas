import {
  EONET_URL, GDACS_TC_URL, HAZARD_USER_AGENT, mergeStorms, parseEonet, parseGdacsGeometry, parseGdacsList, type HazardSnapshot,
} from "../src/hazardData.ts";

/**
 * GET /api/hazards — open natural events (NASA EONET) and current tropical
 * cyclones (GDACS, with EONET's observed tracks), trimmed to what the globe
 * draws (see src/hazardData.ts).
 *
 * The free Workers plan allows 10 ms of CPU per request (and per cron tick),
 * and parsing EONET, GDACS and each storm's geometry and merging them takes
 * more than that. So .github/workflows/hazard-data.yml builds the snapshot
 * (scripts/fetch-hazards.mjs, with buildHazards below) every 30 minutes and
 * publishes it as a release asset; the Worker relays it after a check of its
 * text, without parsing it. The browser checks it fully (parseHazardSnapshot).
 * Only if the release cannot be read and no copy is left does the Worker build
 * the snapshot itself.
 */
const FRESH_MS = 30 * 60_000;
/** A failed refresh keeps serving the last snapshot this long. */
const STALE_MS = 6 * 3_600_000;
const MAX_BYTES = 3_000_000;
const RELEASE = "https://github.com/zeye-w/Earth-Atlas/releases/download/hazard-data/hazards.json";

import type { LastGood } from "./lastGood.ts";

let cached: { body: string; at: number } | null = null;
let pending: Promise<string> | null = null;

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { "User-Agent": HAZARD_USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(url + " HTTP " + response.status);
  const body = await response.text();
  if (body.length > MAX_BYTES) throw new Error(url + " oversized");
  // EONET labels its JSON application/rss+xml; parse the text whatever the type.
  return JSON.parse(body);
}

export async function buildHazards(now = Date.now()): Promise<HazardSnapshot> {
  const [eonet, gdacs] = await Promise.allSettled([getJson(EONET_URL).then(parseEonet), getJson(GDACS_TC_URL).then(parseGdacsList)]);
  if (eonet.status === "rejected" && gdacs.status === "rejected") throw new Error("Both hazard feeds failed: EONET " + describe(eonet.reason) + "; GDACS " + describe(gdacs.reason));
  const events = eonet.status === "fulfilled" ? eonet.value.events : [];
  const tracks = eonet.status === "fulfilled" ? eonet.value.tracks : [];
  const current = gdacs.status === "fulfilled" ? gdacs.value : [];
  // Each storm's geometry is its own request; one failing only drops its forecast.
  const geometries = await Promise.all(current.map(async (storm) => ({
    storm,
    geometry: storm.geometryUrl ? await getJson(storm.geometryUrl).then((json) => parseGdacsGeometry(json, storm.from ?? now)).catch(() => null) : null,
  })));
  return { v: 1, fetched: now, events, storms: mergeStorms(geometries, tracks) };
}

/** Why a request failed, with the network cause that fetch's own "fetch failed" hides. */
function describe(reason: unknown): string {
  const cause = (reason as { cause?: unknown } | null)?.cause;
  return String(reason) + (cause ? " (" + String((cause as { code?: string }).code ?? cause) + ")" : "");
}

/**
 * buildHazards, tried again after a pause when both feeds fail at once (a
 * passing network fault on the runner, as on Dec 27 and 28 2026), so that one
 * fault doesn't fail the scheduled run. Used by scripts/fetch-hazards.mjs only;
 * the Worker's own fallback builds once.
 */
export async function buildHazardsRetrying(
  { attempts = 3, waitMs = 30_000, build = buildHazards, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), log = console.warn }:
  { attempts?: number; waitMs?: number; build?: () => Promise<HazardSnapshot>; sleep?: (ms: number) => Promise<void>; log?: (m: string) => void } = {},
): Promise<HazardSnapshot> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await build();
    } catch (error) {
      if (attempt >= attempts) throw error;
      log("Attempt " + attempt + " failed: " + describe(error) + "; retrying in " + waitMs / 1000 + " s");
      await sleep(waitMs);
    }
  }
}

function reply(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": status === 200 ? "public, max-age=600" : "no-store" },
  });
}

const HEAD = /^\{"v":1,"fetched":(\d+),"events":\[/;
/** Throws unless the text looks like a complete snapshot fetched less than STALE_MS ago. */
export function checkHazards(body: string, now = Date.now()): void {
  const head = HEAD.exec(body.slice(0, 64));
  if (!head || !/\]\s*\}\s*$/.test(body.slice(-8)) || !body.includes('"storms":[')) throw new Error("Unexpected hazard snapshot");
  const age = now - Number(head[1]);
  if (age > STALE_MS || age < -15 * 60_000) throw new Error("Hazard snapshot is " + Math.round(age / 60_000) + " min old");
}

/** A failed data job is let pass while the published snapshot is younger than this. */
export const QUIET_FAILURE_MS = 2 * 3_600_000;

/**
 * For scripts/fetch-hazards.mjs when every try failed: true if the published
 * snapshot is complete and less than QUIET_FAILURE_MS old, so the job can end
 * with a warning and the next run (30 min later) refreshes it. A feed outage
 * that lasts longer, or a release that can't be read, still fails the job.
 */
export async function publishedIsRecent(now = Date.now()): Promise<boolean> {
  try {
    const body = await published();
    const head = HEAD.exec(body.slice(0, 64));
    return !!head && now - Number(head[1]) < QUIET_FAILURE_MS;
  } catch {
    return false;
  }
}

async function published(): Promise<string> {
  const response = await fetch(RELEASE, { headers: { "User-Agent": HAZARD_USER_AGENT }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("hazard release HTTP " + response.status);
  const body = await response.text();
  if (body.length > MAX_BYTES) throw new Error("hazard release oversized");
  checkHazards(body);
  return body;
}

export async function hazardsResponse(request: Request, store?: LastGood): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const now = Date.now();
  if (cached && now - cached.at < FRESH_MS) return reply(cached.body);
  try {
    pending ??= published().then((body) => {
      cached = { body, at: Date.now() };
      store?.save("hazards", body);
      return body;
    }).finally(() => { pending = null; });
    return reply(await pending);
  } catch (error) {
    console.warn("Hazard snapshot unavailable", String(error));
    if (cached && now - cached.at < STALE_MS) return reply(cached.body);
    const saved = await store?.read("hazards", STALE_MS);
    if (saved) return reply(saved);
    // Last resort (e.g. before the workflow has first run): build it here.
    try {
      const body = JSON.stringify(await buildHazards());
      cached = { body, at: Date.now() };
      store?.save("hazards", body);
      return reply(body);
    } catch (buildError) {
      console.warn("Hazard feeds unavailable", String(buildError));
      return reply(JSON.stringify({ error: "Hazard data unavailable" }), 502);
    }
  }
}
