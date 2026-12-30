/**
 * Builds the natural-hazards snapshot served at /api/hazards (open NASA EONET
 * events and current GDACS tropical cyclones, see worker/hazards.ts) and
 * writes it to a file. Run by .github/workflows/hazard-data.yml, so that the
 * Worker only relays it and stays within the free plan's CPU limit.
 *
 *   node --experimental-strip-types scripts/fetch-hazards.mjs hazards.json
 */
import { writeFileSync } from "node:fs";
import { buildHazardsRetrying, checkHazards, publishedIsRecent, QUIET_FAILURE_MS } from "../worker/hazards.ts";
import { parseHazardSnapshot } from "../src/hazardData.ts";

const out = process.argv[2] ?? "hazards.json";
let body;
try {
  body = JSON.stringify(await buildHazardsRetrying());
} catch (error) {
  // Both feeds down on every try (usually this runner's network, as on Dec 30
  // 2026): if the published snapshot is still recent, warn and leave it for the
  // next run, writing no file, so the job doesn't mail a failure.
  if (!(await publishedIsRecent())) throw error;
  console.log("::warning::Hazard feeds unreachable; the published snapshot is under " + QUIET_FAILURE_MS / 3_600_000 + " h old, so it stays until the next run. " + String(error));
  process.exit(0);
}
// The same checks as the Worker's and the browser's, before it is published.
checkHazards(body);
const snapshot = parseHazardSnapshot(JSON.parse(body));
writeFileSync(out, body);
console.log(snapshot.events.length, "events,", snapshot.storms.length, "storms");
