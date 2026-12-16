// Temporary: open production, record what the city lights and aurora layers request, and screenshot.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = "https://earth-atlas.edwardlab.workers.dev";
fs.mkdirSync("out", { recursive: true });
const scene = (lon, lat, h, layers) => "/?lang=zh#scene=" + encodeURIComponent(JSON.stringify({ v: 1, camera: [lon, lat, h, 0, -Math.PI / 2 + 1e-6, 0],
  layers: { clouds: false, geology: false, dayNight: true, cities: true, atmosphere: true, aurora: true, lights: true, quakes: false, plates: false, volcanoes: false, satellites: false, paths: false, ...layers },
  options: { cloudOpacity: 65, opacity: 90, mapMode: "raster", ageFilter: "all", rockFilter: "all", quakeRange: "week" } }));
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [name, path] of [["default", "/?lang=zh"], ["night-arctic", scene(150, 70, 14_000_000, {})]]) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 } });
  const page = await context.newPage();
  const log = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) log.push(`console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => log.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => { if (/gibs|swpc|Black_Marble|BlueMarble/.test(r.url())) log.push(`FAILED ${r.url().slice(0, 160)} ${r.failure()?.errorText}`); });
  page.on("response", (r) => { if (/swpc|Black_Marble/.test(r.url())) log.push(`${r.status()} ${r.url().slice(0, 160)}`); });
  await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(8000);
  // First-visit intro / home page: enter the globe.
  for (const label of ["进入", "Enter", "跳过", "Skip", "进入地球"]) {
    const b = page.getByRole("button", { name: label, exact: true });
    if (await b.count()) { await b.first().click().catch(() => {}); log.push("clicked " + label); break; }
  }
  await page.waitForTimeout(40_000);
  const layers = await page.evaluate(() => {
    try { return { stored: Object.fromEntries(Object.entries(localStorage)), url: location.href.slice(0, 200) }; } catch (e) { return String(e); }
  });
  log.push("state " + JSON.stringify(layers).slice(0, 1500));
  log.push("panel " + (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 1500));
  await page.screenshot({ path: `out/${name}.png` });
  const counts = log.reduce((m, l) => { const k = l.replace(/\/\d+\/\d+\/\d+\.png.*/, "/{z}/{y}/{x}.png"); m[k] = (m[k] || 0) + 1; return m; }, {});
  fs.writeFileSync(`out/${name}.log`, Object.entries(counts).map(([k, n]) => `${n}x ${k}`).join("\n"));
  console.log(`===== ${name}\n` + fs.readFileSync(`out/${name}.log`, "utf8"));
  await context.close();
}
await browser.close();
// run 2
