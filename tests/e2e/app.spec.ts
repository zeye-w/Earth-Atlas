import { expect, test, type Page } from "@playwright/test";
import { ETNA, QUAKE_POINT, mockNetwork, sceneUrl, waitForGlobe, showLayerGroup, showLayerTab } from "./mocks";

let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await mockNetwork(page);
});

test.afterEach(() => {
  expect(pageErrors, "uncaught page errors").toEqual([]);
});

const layerPanel = (page: Page) => page.locator("#earth-layer-panel");
const inspector = (page: Page) => page.locator("#earth-inspector-panel");
const groupSummary = (page: Page, name: string) => layerPanel(page).locator("summary", { hasText: name });

async function openGroup(page: Page, name: string) {
  await showLayerGroup(page, name);
  const details = layerPanel(page).locator("details", { has: page.locator("summary", { hasText: name }) });
  if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) await groupSummary(page, name).click();
}

test("starts up, dismisses the splash and shows the main controls", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await expect(page.locator(".brand-name")).toHaveText("TERRASCOPE");
  await expect(page.getByRole("button", { name: "图层", exact: true })).toBeVisible();
  await expect(layerPanel(page)).toBeVisible();
  await expect(page.locator(".globe-attribution")).toContainText("USGS");
});

test("settings do not expose the project GitHub repository", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await page.getByRole("button", { name: "更多", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "更多", exact: true })).toBeVisible();
  await expect(page.locator('a[href="https://github.com/zeye-w/Earth-Atlas"]')).toHaveCount(0);
  await expect(page.getByText("GitHub 源代码")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "全屏浏览" })).toBeVisible();
});

test("toggling a layer never scrolls the glass card itself", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await openGroup(page, "GEOLOGY");
  await page.getByRole("checkbox", { name: "全球地质图" }).check({ force: true });
  await expect.poll(() => layerPanel(page).evaluate((el) => el.scrollTop)).toBe(0);
  const box = await layerPanel(page).boundingBox();
  expect(box?.y).toBeGreaterThan(60);
});

test("earthquakes load, report status and open details on click", async ({ page }) => {
  await page.goto(sceneUrl(QUAKE_POINT.longitude, QUAKE_POINT.latitude, 3_000_000, { quakes: true }));
  await waitForGlobe(page);
  await openGroup(page, "TECTONICS");
  await expect(layerPanel(page).locator(".layer-extra .layer-status").first()).toContainText("21 次地震");
  await page.getByRole("button", { name: "收起图层面板" }).click();
  await page.mouse.click(720, 430);
  await expect(inspector(page).locator(".inspect-status")).toHaveText("EARTHQUAKE");
  await expect(inspector(page)).toContainText("M7.1 E2E synthetic event");
});

test("volcanoes load from the bundled catalogue and open details on click", async ({ page }) => {
  await page.goto(sceneUrl(ETNA.longitude, ETNA.latitude, 1_500_000, { volcanoes: true }));
  await waitForGlobe(page);
  await openGroup(page, "TECTONICS");
  await expect(layerPanel(page)).toContainText("座火山");
  await page.getByRole("button", { name: "收起图层面板" }).click();
  await page.mouse.click(720, 430);
  await expect(inspector(page).locator(".inspect-status")).toHaveText("VOLCANO");
  await expect(inspector(page).locator("h2")).toHaveText("Etna");
});

test("clicking the ground queries geology", async ({ page }) => {
  await page.goto(sceneUrl(-100, 40, 3_000_000, {}));
  await waitForGlobe(page);
  await page.getByRole("button", { name: "收起图层面板" }).click();
  await page.mouse.click(720, 430);
  await expect(inspector(page).locator(".inspect-status")).toHaveText("RECORD FOUND");
  await inspector(page).getByRole("tab", { name: "地质", exact: true }).click();
  await expect(inspector(page)).toContainText("E2E Synthetic Formation");
  await expect(inspector(page)).toContainText("沉积岩");
});

test("aurora and Kp panels show live-data status", async ({ page }) => {
  await page.goto(sceneUrl(0, 70, 17_000_000, { aurora: true }));
  await waitForGlobe(page);
  await openGroup(page, "EARTH VIEW");
  await expect(layerPanel(page)).toContainText("最高可见概率 30%");
  await expect(layerPanel(page).locator(".kp-value")).toHaveText("Kp 2.3");
});

test("satellites load from the orbital catalogue", async ({ page }) => {
  await page.goto(sceneUrl(0, 0, 17_000_000, { satellites: true, paths: true }));
  await waitForGlobe(page);
  await openGroup(page, "SATELLITES");
  await expect(layerPanel(page).locator(".satellite-status")).toContainText("已加载");
  await page.getByRole("radio", { name: "60×" }).click();
  await expect(layerPanel(page).locator(".satellite-preview-note")).toBeVisible();
});

test("predicts satellite passes over my location and jumps the timeline to one", async ({ page }) => {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 39.9, longitude: 116.4 });
  await page.goto(sceneUrl(116.4, 39.9, 17_000_000, { satellites: true }));
  await waitForGlobe(page);
  await openGroup(page, "SATELLITES");
  await expect(layerPanel(page).locator(".satellite-status")).toContainText("已加载");
  await page.getByRole("button", { name: "使用我的位置" }).click();
  const predictions = layerPanel(page).locator(".pass-predictions");
  await expect(predictions.locator(".layer-status")).toContainText("我的位置（39.9°N 116.4°E）");
  // Synthetic low-Earth orbits pass over any mid-latitude site within a day.
  const first = predictions.locator(".pass-list button").first();
  await expect(first).toContainText("最高");
  await first.click();
  await expect(page.locator(".online-indicator")).toContainText("回看");
});

test("Layers and Experiences are two views of the left card, and each button closes its own", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  const layers = page.getByRole("button", { name: "图层", exact: true }), experiences = page.getByRole("button", { name: "体验", exact: true });
  await layerPanel(page).getByRole("tab", { name: "太空" }).click();
  await experiences.click();
  await expect(layerPanel(page).getByRole("tab")).toHaveCount(0);
  for (const name of ["三维城市", "烟花与太空观演", "火箭发射"]) await expect(groupSummary(page, name)).toBeVisible();
  for (const name of ["电影模式", "晨昏线旅行"]) await expect(layerPanel(page).getByRole("button", { name })).toBeVisible();
  // Back to the tab one was on.
  await layers.click();
  await expect(layerPanel(page).getByRole("tab", { name: "太空" })).toHaveAttribute("aria-selected", "true");
  await layers.click();
  await expect(layerPanel(page)).toBeHidden();
  await experiences.click();
  await expect(groupSummary(page, "三维城市")).toBeVisible();
});

test("each tab lists its common layers at once and the rest under More layers", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  const panel = layerPanel(page), toggle = (name: string) => panel.getByRole("checkbox", { name, exact: true });
  const more = panel.getByRole("button", { name: /更多图层/ });
  for (const [tab, common, other] of [
    ["earth", ["卫星云图（红外）", "全球气温", "实时地震", "台风路径"], "火山"],
    ["space", ["太阳系", "月亮", "日食与月食"], "流星雨"],
    ["human", ["实时航班", "真实卫星轨道", "星链星座", "海底光缆"], "数据中心"],
  ] as const) {
    await showLayerTab(page, tab);
    for (const name of common) await expect(toggle(name)).toHaveCount(1);
    await expect(toggle(other)).toHaveCount(0); // folded away, so not reachable
    await more.click();
    await expect(toggle(other)).toHaveCount(1); // one click shows every group's layers
    await more.click();
    await expect(toggle(other)).toHaveCount(0);
  }
  // A layer turned on under the fold is counted on it.
  await showLayerTab(page, "earth");
  await more.click();
  await toggle("板块边界").check({ force: true });
  await more.click();
  await expect(more.getByLabel("已打开 1 个")).toBeVisible();
});

test("tracking a satellite shows live telemetry next to it, including from my location", async ({ page }) => {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 39.9, longitude: 116.4 });
  await page.goto(sceneUrl(0, 0, 17_000_000, { satellites: true }));
  await waitForGlobe(page);
  // Permission already granted: the location is shown without asking.
  await expect(page.getByRole("button", { name: "显示我的位置" })).toContainText("我的位置");
  await openGroup(page, "SATELLITES");
  await expect(layerPanel(page).locator(".satellite-status")).toContainText("已加载");
  await page.getByRole("button", { name: "跟踪 ISS · 国际空间站" }).click();
  const card = page.locator(".track-card");
  await expect(card).toContainText("ISS · 国际空间站");
  await expect(card).toContainText(/高度\s*\d+\.\d km/);
  await expect(card).toContainText(/速度\s*7\.\d\d km\/s/);
  await expect(card).toContainText("从我的位置看");
  await card.getByRole("button", { name: "停止跟踪" }).click();
  await expect(card).toHaveCount(0);
});

test("clouds follow the timeline and say when a moment has no frame", async ({ page }) => {
  await page.goto(sceneUrl(0, 0, 17_000_000, { clouds: true }));
  await waitForGlobe(page);
  await openGroup(page, "EARTH VIEW");
  const note = layerPanel(page).locator(".cloud-controls .thematic-note").first();
  await expect(note).toContainText("观测时间");
  // The mocked catalog only has a frame from 30 minutes ago.
  await page.getByRole("button", { name: "打开时间轴" }).click();
  await page.getByRole("button", { name: "向前一步" }).click();
  await expect(note).toContainText("这一时刻没有云图");
});

test("the Starlink constellation loads and follows the timeline", async ({ page }) => {
  await page.goto(sceneUrl(0, 0, 17_000_000, { starlink: true }));
  await waitForGlobe(page);
  await showLayerTab(page, "human");
  const status = layerPanel(page).locator(".layer-extra .layer-status").first();
  await expect(status).toContainText("240 颗卫星");
  await expect(layerPanel(page)).toContainText("53° 120 颗");
  // Far beyond the elements' validity, nothing is drawn rather than guessed.
  await page.getByRole("button", { name: "打开时间轴" }).click();
  await page.getByRole("radio", { name: "30 天" }).click();
  for (let i = 0; i < 12; i++) await page.getByRole("button", { name: "向前一步" }).click();
  await expect(status).toContainText("240 颗根数距所选时刻超过 10 天未显示");
});

test("live flights load, describe a clicked aircraft and hide away from live", async ({ page }) => {
  await page.goto(sceneUrl(0, 0, 8_000_000, { flights: true }));
  await waitForGlobe(page);
  await showLayerTab(page, "human");
  const status = layerPanel(page).getByRole("status").filter({ hasText: "航空器" });
  await expect(status).toContainText("42 架航空器 · 空中 41 架");
  await expect(layerPanel(page)).toContainText("来源：adsb.lol（ODbL）");
  // The cruising aircraft sits under the camera at the centre of the globe.
  const canvas = page.locator(".cesium-widget canvas");
  await expect(async () => {
    // Re-measure each time: a click that misses opens the inspector and resizes the globe.
    const box = (await canvas.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".toast")).toContainText("E2E101 · A20N B-E2E1 · 高度 10,973 m · 地速 833 km/h · 航向 90°", { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  // No flight history: away from live the layer says so and draws nothing.
  await page.getByRole("button", { name: "打开时间轴" }).click();
  await page.getByRole("button", { name: "向前一步" }).click();
  await expect(layerPanel(page)).toContainText("航班数据只有实时位置");
});

test("solar wind drives the magnetopause and says when there is no data", async ({ page }) => {
  await page.goto(sceneUrl(0, 0, 17_000_000, { solarWind: true }));
  await waitForGlobe(page);
  await openGroup(page, "EARTH VIEW");
  const panel = layerPanel(page).locator(".solar-wind-panel");
  await expect(panel).toContainText("450 km/s");
  await expect(panel).toContainText("Bz -6.0 nT（南向）");
  // 6 cm^-3 at 450 km/s is 2.03 nPa; with Bz -6 nT the Shue standoff is ~9.2 Earth radii.
  // Since the English UI, the Chinese text joins the number without spaces.
  await expect(panel).toContainText(/磁层顶距地心\s*9\.\d\s*个地球半径/);
  await panel.getByRole("button", { name: "拉远查看磁层" }).click();
  // The mocked feed covers two hours: a day earlier there is nothing to draw.
  await page.getByRole("button", { name: "打开时间轴" }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "向前一步" }).click();
  await expect(layerPanel(page)).toContainText("这一时刻没有太阳风数据");
});

test("clouds show the observation time", async ({ page }) => {
  await page.goto(sceneUrl(0, 0, 17_000_000, { clouds: true }));
  await waitForGlobe(page);
  await openGroup(page, "EARTH VIEW");
  await expect(layerPanel(page).locator(".cloud-controls .thematic-note").first()).toContainText("观测时间");
});

test("atmosphere shells expose the exaggeration warning", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await openGroup(page, "EARTH VIEW");
  await page.getByRole("checkbox", { name: "大气分层" }).check({ force: true });
  await expect(layerPanel(page).locator(".shell-legend li")).toHaveCount(5);
  await page.getByRole("radio", { name: "放大 20×" }).click();
  await expect(layerPanel(page)).toContainText(/高度已放大\s*20\s*倍/);
});

test("geographic labels are on by default and can be turned off", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await openGroup(page, "EARTH VIEW");
  const toggle = page.getByRole("checkbox", { name: "地理标注" });
  await expect(toggle).toBeChecked();
  await toggle.uncheck({ force: true });
  await expect(toggle).not.toBeChecked();
});

test("the timeline moves the scene time and replays earthquakes", async ({ page }) => {
  await page.goto(sceneUrl(QUAKE_POINT.longitude, QUAKE_POINT.latitude, 3_000_000, { quakes: true }));
  await waitForGlobe(page);
  await page.getByRole("button", { name: "打开时间轴" }).click();
  await page.getByRole("button", { name: "向前一步" }).click();
  await expect(page.locator(".online-indicator")).toContainText("回看");
  await openGroup(page, "TECTONICS");
  await expect(layerPanel(page).locator(".layer-extra .layer-status").first()).toContainText(/回放：截至所选时刻 1?\d 次地震/);
  await page.getByRole("button", { name: "回到实时", exact: true }).click();
  await expect(page.locator(".online-indicator")).toContainText("LIVE");
  await expect(layerPanel(page).locator(".layer-extra .layer-status").first()).toContainText("21 次地震");
});

test("recording mode exposes the capture API only with ?record", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  expect(await page.evaluate(() => "__terrascope" in window)).toBe(false);
  await page.goto("about:blank");
  await page.goto("/?record" + sceneUrl(10, 20, 17_000_000, {}).slice(1));
  await page.waitForFunction(() => "__terrascope" in window);
  const loaded = await page.evaluate(async () => {
    const api = (window as unknown as { __terrascope: { ready(): Promise<void>; setUi(m: string): void; setTime(t: number | null): void; setCamera(p: object): void; idle(ms?: number): Promise<boolean> } }).__terrascope;
    await api.ready();
    api.setUi("clean");
    api.setTime(Date.now() - 6 * 3_600_000);
    api.setCamera({ longitude: 30, latitude: 10, height: 15_000_000 });
    return api.idle(20_000);
  });
  expect(loaded).toBe(true);
  await expect(page.locator(".topbar")).toBeHidden();
  await expect(page.locator("#earth-layer-panel")).toBeHidden();
});

test("recording: a virtual clock moves live layers in video time; camera pose and projection", async ({ page }) => {
  await page.goto("/?record" + sceneUrl(0, 0, 8_000_000, { satellites: true, flights: true, starlink: true }).slice(1));
  await page.waitForFunction(() => "__terrascope" in window);
  type Api = {
    ready(): Promise<void>; idle(ms?: number): Promise<boolean>; setVirtualNow(t: number | null): void;
    satellitePosition(id: string): number[] | null; flight(hex: string): { position: number[]; flight: { callsign: string } } | null;
    setCameraPose(p: object): void; project(points: number[][]): { x: number; y: number; visible: boolean }[];
    setLayerAlpha(layer: string, a: number): void; version: number;
  };
  const result = await page.evaluate(async () => {
    const api = (window as unknown as { __terrascope: Api }).__terrascope;
    await api.ready();
    for (let i = 0; i < 100 && (!api.satellitePosition("iss") || !api.flight("e2e001")); i++) await new Promise((r) => setTimeout(r, 300));
    // Close to the snapshot time: aircraft are dead-reckoned for at most two minutes.
    const t0 = Date.now() + 1_000;
    api.setVirtualNow(t0);
    const issA = api.satellitePosition("iss")!;
    const planeA = api.flight("e2e001")!;
    api.setVirtualNow(t0 + 10_000);
    const issB = api.satellitePosition("iss")!;
    const planeB = api.flight("e2e001")!;
    const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // Straight down onto 0°N 0°E from 8,000 km: the origin of the map projects to the centre.
    api.setCameraPose({ position: [6_378_137 + 8_000_000, 0, 0], direction: [-1, 0, 0], up: [0, 0, 1], fov: 40 });
    api.setLayerAlpha("starlink", 0.3);
    api.setLayerAlpha("flights", 0.5);
    await api.idle(20_000);
    const [centre, farSide] = api.project([[6_378_137, 0, 0], [-6_378_137, 0, 0]]);
    return { version: api.version, issMoved: dist(issA, issB), planeMoved: dist(planeA.position, planeB.position), callsign: planeA.flight.callsign, centre, farSide, width: innerWidth, height: innerHeight };
  });
  expect(result.version).toBe(2);
  // ~7.66 km/s for 10 s, and the mocked aircraft at 231.5 m/s.
  expect(result.issMoved).toBeGreaterThan(70_000);
  expect(result.issMoved).toBeLessThan(85_000);
  expect(result.planeMoved).toBeGreaterThan(2_200);
  expect(result.planeMoved).toBeLessThan(2_400);
  expect(result.callsign).toBe("E2E101");
  expect(Math.abs(result.centre.x - result.width / 2)).toBeLessThan(2);
  expect(Math.abs(result.centre.y - result.height / 2)).toBeLessThan(2);
  expect(result.centre.visible).toBe(true);
  expect(result.farSide.visible).toBe(false);
});

test("manual quality choice turns off automatic quality", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await page.getByRole("button", { name: "更多", exact: true }).click();
  const auto = page.getByRole("checkbox", { name: /自动调整画质/ });
  await expect(auto).toBeChecked();
  await page.getByRole("radio", { name: "高清" }).click();
  await expect(auto).not.toBeChecked();
  await expect(page.locator(".app-shell")).toHaveClass(/quality-high/);
});

test("search flies to a place and shared links restore layers", async ({ page }) => {
  await page.goto("/");
  await waitForGlobe(page);
  await page.getByRole("button", { name: "搜索地点" }).click();
  await page.locator("#place-query").fill("北京");
  await page.locator("#place-query").press("Enter");
  await page.locator(".search-results button").first().click();
  await expect(inspector(page).locator(".coordinate-values")).toContainText("39.9");

  // A hash-only change does not reload the app; start a fresh document.
  await page.goto("about:blank");
  await page.goto(sceneUrl(116, 40, 2_000_000, { quakes: true, plates: true }, { atmosphereShells: 5 }));
  await waitForGlobe(page);
  await openGroup(page, "TECTONICS");
  await expect(page.getByRole("checkbox", { name: "实时地震" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "板块边界" })).toBeChecked();
  await openGroup(page, "EARTH VIEW");
  await expect(page.getByRole("checkbox", { name: "大气分层" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "放大 5×" })).toHaveAttribute("aria-checked", "true");
});

test("Live Photo: without an H.264 encoder the panel says so, also on a phone", async ({ page }) => {
  await page.addInitScript(() => { delete (window as { VideoEncoder?: unknown }).VideoEncoder; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(sceneUrl(100, 20, 17_000_000, {}));
  await waitForGlobe(page);
  const opener = page.getByRole("button", { name: "更多", exact: true });
  await opener.click();
  await page.getByRole("button", { name: "录制 iPhone 实况图", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "录制 iPhone 实况图" });
  await expect(panel.getByRole("alert")).toContainText("不支持 H.264");
  await expect(panel.getByRole("button", { name: "录制当前场景 · 3 秒", exact: true })).toBeDisabled();
  const box = await panel.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
});

// Synthetic tiles verify lifecycle only; these are not observation screenshots.
test("clouds retain displayed observation when replacement tiles fail", async ({ page }) => {
  const newest=Math.floor(Date.now()/3_600_000)*3_600_000;
  const older=newest-3_600_000;
  const stamp=(time:number)=>new Date(time).toISOString().replace(/[-:]/g, "").replace("T", ".").slice(0,15);
  await page.route("**/api/products?**",route=>route.fulfill({json:[{id:"globalir",times:[stamp(older),stamp(newest)]}]}));
  let release:()=>void=()=>{};
  const held=new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/image?**",async route=>{
    if(new URL(route.request().url()).searchParams.get("products")?.includes(stamp(older).replace(".","_"))) {
      await held; await route.abort();
    } else await route.fallback();
  });
  await page.goto(sceneUrl(0,0,17_000_000,{clouds:true}).replace("/#","/?record#"));
  await waitForGlobe(page); await openGroup(page,"EARTH VIEW");
  const note=layerPanel(page).locator(".cloud-controls .thematic-note").first();
  const shown=new Date(newest).toISOString().slice(0,16).replace("T"," ");
  await expect(note).toContainText("观测时间 "+shown);
  await page.evaluate(time=>(window as unknown as {__terrascope:{setTime:(t:number)=>void}}).__terrascope.setTime(time),older);
  await expect(note).toContainText("正在更新云图 · 当前显示 "+shown);
  release();
  await expect(note).toContainText("云图更新失败 · 保留观测 "+shown);
});

test("high-DPI interaction lowers pixel budget then restores clarity", async ({ browser }) => {
  const context=await browser.newContext({viewport:{width:1440,height:860},deviceScaleFactor:2});
  const p=await context.newPage(); await mockNetwork(p);
  // A 4-core machine starts at "balanced" (a capable one would start at "high").
  await p.addInitScript(()=>Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4}));
  try {
    await p.goto("http://localhost:4173/"); await waitForGlobe(p);
    const canvas=p.locator(".cesium-widget canvas");
    await expect.poll(()=>canvas.evaluate(el=>(el as HTMLCanvasElement).width)).toBe(1800);
    await p.mouse.move(900,430); await p.mouse.down();
    for(let i=0;i<6;i++) {await p.mouse.move(900+i*35,430+i*5);await p.waitForTimeout(70);}
    await expect.poll(()=>canvas.evaluate(el=>(el as HTMLCanvasElement).width)).toBe(1440);
    await p.mouse.up();
    await expect.poll(()=>canvas.evaluate(el=>(el as HTMLCanvasElement).width),{timeout:15000}).toBe(1800);
  } finally {await context.close();}
});

test("a capable computer with a high-density screen starts in high quality", async ({ browser }) => {
  const context=await browser.newContext({viewport:{width:1440,height:860},deviceScaleFactor:2});
  const p=await context.newPage(); await mockNetwork(p);
  await p.addInitScript(()=>Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>12}));
  try {
    await p.goto("http://localhost:4173/"); await waitForGlobe(p);
    // The screen's own resolution: 1440 CSS px × 2.
    await expect.poll(()=>p.locator(".cesium-widget canvas").evaluate(el=>(el as HTMLCanvasElement).width)).toBe(2880);
  } finally {await context.close();}
});

test("recording keeps its pixel budget during camera motion", async ({ browser }) => {
  const context=await browser.newContext({viewport:{width:1440,height:860},deviceScaleFactor:2});
  const p=await context.newPage(); await mockNetwork(p);
  // A 4-core machine starts at "balanced" (a capable one would start at "high").
  await p.addInitScript(()=>Object.defineProperty(navigator,"hardwareConcurrency",{get:()=>4}));
  try {
    await p.goto("http://localhost:4173/?record"); await waitForGlobe(p);
    const canvas=p.locator(".cesium-widget canvas");
    await expect.poll(()=>canvas.evaluate(el=>(el as HTMLCanvasElement).width)).toBe(1800);
    await p.mouse.move(900,430);await p.mouse.down();
    for(let i=0;i<6;i++){await p.mouse.move(900+i*35,430+i*5);await p.waitForTimeout(70);}
    await expect.poll(()=>canvas.evaluate(el=>(el as HTMLCanvasElement).width)).toBe(1800);
    await p.mouse.up();
  } finally {await context.close();}
});
test("hidden browsing pauses its animation loop and resumes on return", async ({ page }) => {
  await page.addInitScript(()=>{
    const target=window as unknown as {__scheduledFrames:number};target.__scheduledFrames=0;
    const original=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=(callback)=>{if(callback.toString().includes("_useDefaultRenderLoop")) target.__scheduledFrames++;return original(callback);};
  });
  await page.goto(sceneUrl(0,0,17_000_000,{aurora:false}));await waitForGlobe(page);await page.waitForTimeout(2000);
  const count=()=>page.evaluate(()=>(window as unknown as {__scheduledFrames:number}).__scheduledFrames);
  await page.evaluate(()=>{Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});document.dispatchEvent(new Event("visibilitychange"));});
  await page.waitForTimeout(300);const paused=await count();expect(paused).toBeGreaterThan(0);await page.waitForTimeout(400);expect(await count()).toBe(paused);
  await page.evaluate(()=>{Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"});document.dispatchEvent(new Event("visibilitychange"));});
  await expect.poll(count).toBeGreaterThan(paused+2);
});
