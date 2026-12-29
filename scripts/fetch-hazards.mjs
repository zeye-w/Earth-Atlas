/**
 * Builds the natural-hazards snapshot served at /api/hazards (open NASA EONET
 * events and current GDACS tropical cyclones, see worker/hazards.ts) and
 * writes it to a file. Run by .github/workflows/hazard-data.yml, so that the
 * Worker only relays it and stays within the free plan's CPU limit.
 *
 *   node --experimental-strip-types scripts/fetch-hazards.mjs hazards.json
 */
import { writeFileSync } from "node:fs";
import { buildHazardsRetrying, checkHazards } from "../worker/hazards.ts";
import { parseHazardSnapshot } from "../src/hazardData.ts";

const out = process.argv[2] ?? "hazards.json";
const body = JSON.stringify(await buildHazardsRetrying());
// The same checks as the Worker's and the browser's, before it is published.
checkHazards(body);
const snapshot = parseHazardSnapshot(JSON.parse(body));
writeFileSync(out, body);
console.log(snapshot.events.length, "events,", snapshot.storms.length, "storms");
