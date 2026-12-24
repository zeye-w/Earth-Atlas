import { weatherResponse } from "./weather.ts";
import { dnsFlowsResponse, type DnsFlowsContext } from "./ripeAtlas.ts";
import { adminPage, collectStats, statsSummary, type StatsEnv } from "./stats.ts";
import { launchesResponse } from "./launches.ts";
import { hazardsResponse } from "./hazards.ts";
import { spaceResponse } from "./space.ts";
import { runSchedule, type DispatchEnv } from "./dispatch.ts";
import { lastGood, type LastGood } from "./lastGood.ts";
/**
 * Cloudflare Worker in front of the static site. Only /api/* reaches it
 * (see run_worker_first in wrangler.jsonc); everything else is served
 * straight from the assets.
 *
 * GET /api/internet/dns-flows — measured root-server queries (worker/ripeAtlas.ts).
 *
 * POST /api/stats/collect, GET /api/stats/summary, GET /admin — anonymous
 * usage statistics and their dashboard (worker/stats.ts).
 *
 * GET /api/launches — the real launch calendar snapshot (worker/launches.ts).
 *
 * GET /api/hazards — natural events and tropical cyclones (worker/hazards.ts).
 *
 * GET /api/space — near-Earth asteroids and deep space probes (worker/space.ts).
 *
 * Every 15 minutes a cron trigger starts the data workflows on GitHub
 * (worker/dispatch.ts), which GitHub's own schedules do not run on time.
 *
 * GET /api/flights — aircraft positions: the OpenSky snapshot the
 * flight-data workflow publishes every 15 minutes (src/flightData.ts), checked
 * and relayed. One upstream request per isolate every FRESH_MS.
 */
import { FLIGHT_SNAPSHOT_MAX_AGE_MS, FLIGHT_SNAPSHOT_URL, FLIGHT_USER_AGENT } from "../src/flightData.ts";

interface Env extends StatsEnv, DispatchEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const FRESH_MS = 2 * 60_000;
/** A failed refresh may keep serving the last snapshot this long. */
const STALE_MS = 15 * 60_000;
const MAX_SNAPSHOT_BYTES = 5_000_000;

let cached: { body: string; fetchedAt: number } | null = null;
let pending: Promise<string> | null = null;

/**
 * Throws unless the snapshot is complete, large enough and recent enough to show.
 * The free Workers plan allows 10 ms of CPU per request, and JSON.parse of the
 * ~0.4 MB snapshot alone takes about that much in a fresh isolate, so the
 * Worker checks the text instead: the header written by scripts/fetch-flights.mjs,
 * a complete ending and the number of aircraft. The browser decodes it fully.
 */
const HEAD = /^\{"v":1,"source":"[a-z.]+","time":(\d+),"aircraft":\[/;
function checkFlights(body: string): void {
  const head = HEAD.exec(body.slice(0, 120));
  if (!head || !/\]\s*\}\s*$/.test(body.slice(-8))) throw new Error("Unexpected flight snapshot");
  let count = body.length > head[0].length + 2 ? 1 : 0;
  for (let at = body.indexOf("],[", head[0].length); at !== -1 && count < 100; at = body.indexOf("],[", at + 3)) count++;
  if (count < 100) throw new Error("flight snapshot: only " + count + " aircraft");
  const age = Date.now() - Number(head[1]);
  // Old traffic is not shown as current: the workflow has stopped or its feed failed.
  if (age > FLIGHT_SNAPSHOT_MAX_AGE_MS) throw new Error("flight snapshot is " + Math.round(age / 60_000) + " min old");
}

async function refresh(): Promise<string> {
  const response = await fetch(FLIGHT_SNAPSHOT_URL, { headers: { "User-Agent": FLIGHT_USER_AGENT }, signal: AbortSignal.timeout(15_000) })
    .catch((error) => { throw new Error("flight snapshot: " + (error instanceof Error ? error.message : String(error))); });
  if (!response.ok) throw new Error("flight snapshot: HTTP " + response.status);
  const body = await response.text();
  if (body.length > MAX_SNAPSHOT_BYTES) throw new Error("flight snapshot: oversized");
  checkFlights(body);
  cached = { body, fetchedAt: Date.now() };
  return body;
}

function reply(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": status === 200 ? "public, max-age=60" : "no-store" },
  });
}

async function flights(store?: LastGood): Promise<Response> {
  const now = Date.now();
  if (cached && now - cached.fetchedAt < FRESH_MS) return reply(cached.body);
  try {
    pending ??= refresh().then((body) => { store?.save("flights", body); return body; }).finally(() => { pending = null; });
    return reply(await pending);
  } catch (error) {
    console.warn("Flight feeds unavailable", String(error));
    if (cached && now - cached.fetchedAt < STALE_MS) return reply(cached.body);
    // Another isolate's last good snapshot, if its traffic is still recent enough to show.
    const saved = await store?.read("flights", FLIGHT_SNAPSHOT_MAX_AGE_MS);
    if (saved) { try { checkFlights(saved); return reply(saved); } catch { /* too old: report the outage */ } }
    // Which feeds failed and how (public hosts and status codes only).
    return reply(JSON.stringify({ error: "Flight data unavailable", detail: (error instanceof Error ? error.message : String(error)).slice(0, 300) }), 502);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: DnsFlowsContext): Promise<Response> {
    const url = new URL(request.url);
    const store = () => lastGood(env.STATS, ctx);
    if (url.pathname === "/data/weather/latest.json") return weatherResponse(request, env.ASSETS, store());
    if (url.pathname === "/api/internet/dns-flows") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      return dnsFlowsResponse(request, env.ASSETS, ctx, store());
    }
    if (url.pathname === "/api/launches") return launchesResponse(request, store());
    if (url.pathname === "/api/hazards") return hazardsResponse(request, store());
    if (url.pathname === "/api/space") return spaceResponse(request, store());
    if (url.pathname === "/api/stats/collect") return collectStats(request, env, ctx);
    if (url.pathname === "/api/stats/summary") return statsSummary(request, env);
    if (url.pathname === "/admin" || url.pathname === "/admin/") return adminPage();
    if (url.pathname === "/api/flights") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      return flights(store());
    }
    return env.ASSETS.fetch(request);
  },

  /** Cron trigger (wrangler.jsonc): start the data workflows that are due (worker/dispatch.ts). */
  async scheduled(controller: { scheduledTime: number }, env: Env, ctx: DnsFlowsContext): Promise<void> {
    ctx.waitUntil(runSchedule(controller.scheduledTime, env));
    // Keep the D1 copy of the flight snapshot under 15 minutes old even with no visitors, so a
    // request that meets the release asset mid-replacement (404) still has a fallback.
    ctx.waitUntil(flights(lastGood(env.STATS, ctx)).then(() => undefined, () => undefined));
    // The same for natural hazards: if EONET and GDACS both fail, the copy served is at most
    // about 30 minutes old (FRESH_MS) instead of however long ago the last visitor came.
    ctx.waitUntil(hazardsResponse(new Request("https://cron.invalid/api/hazards"), lastGood(env.STATS, ctx)).then(() => undefined, () => undefined));
  },
};
