import { expect, test } from "@playwright/test";
import { inflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { mockNetwork, sceneUrl, waitForGlobe, showLayerGroup } from "./mocks";

// Decode Chromium's 8-bit RGB/RGBA PNG screenshots with Node only (no new dependency).
// Count warm/pink spark pixels in the central view, excluding the panels and toolbar.
function centralSparkPixels(png: Buffer): number {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  const channels = png[25] === 6 ? 4 : 3;
  expect(png[24]).toBe(8);
  expect([2, 6]).toContain(png[25]);
  const chunks: Buffer[] = [];
  for (let offset = 8; offset < png.length;) {
    const size = png.readUInt32BE(offset);
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT") chunks.push(png.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks)), stride = width * channels;
  let previous = Buffer.alloc(stride), count = 0;
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(stride), start = y * (stride + 1), filter = raw[start];
    expect(filter).toBeLessThanOrEqual(4);
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? row[i - channels] : 0, above = previous[i], corner = i >= channels ? previous[i - channels] : 0;
      const p = left + above - corner;
      const paeth = Math.abs(p - left) <= Math.abs(p - above) && Math.abs(p - left) <= Math.abs(p - corner) ? left : Math.abs(p - above) <= Math.abs(p - corner) ? above : corner;
      const prediction = filter === 1 ? left : filter === 2 ? above : filter === 3 ? Math.floor((left + above) / 2) : filter === 4 ? paeth : 0;
      row[i] = (raw[start + 1 + i] + prediction) & 255;
    }
    // The sky only: warm street lamps below the skyline pass for sparks.
    if (y > height * 0.12 && y < height * 0.39) for (let x = Math.ceil(width * 0.3); x < width * 0.7; x++) {
      const i = x * channels, r = row[i], g = row[i + 1], b = row[i + 2];
      if (r > 180 && b > 100 && r > g * 1.15) count++;
    }
    previous = row;
  }
  return count;
}

test("fireworks can be launched and stopped without changing scientific layers", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  const panel = page.locator("#earth-layer-panel");
  await showLayerGroup(page, "EXPERIENCES");
  const group = panel.locator("details.layer-group", { has: page.locator("summary", { hasText: "EXPERIENCES" }) });
  await group.locator(":scope > summary").click();
  await expect(group).toContainText("烟花表演");
  await group.getByRole("radio", { name: "环形" }).click();
  await group.getByRole("button", { name: "东京" }).click();
  await expect(group).toContainText("地点：东京");
  await group.getByRole("button", { name: "开始烟花表演" }).click();
  await expect(group.getByRole("button", { name: "重新播放" })).toBeVisible();
  await group.getByRole("button", { name: "停止烟花表演" }).click();
  await expect(group.getByRole("button", { name: "开始烟花表演" })).toBeVisible();
  await showLayerGroup(page, "TECTONICS");
  const tectonics = panel.locator("details.layer-group", { has: page.locator("summary", { hasText: "TECTONICS" }) });
  await tectonics.locator(":scope > summary").click();
  await expect(panel.getByRole("checkbox", { name: "实时地震" })).not.toBeChecked();
  expect(errors).toEqual([]);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
  test(`fireworks burst is visible inside the central ${viewport.width}px view`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // On an ordinary day: the brims of the towers' Christmas hats pass for sparks.
    await page.addInitScript(() => {
      const Real = Date, ordinary = new Real(); ordinary.setUTCMonth(5, 15);
      const shift = ordinary.getTime() - Real.now(), now = () => performance.timeOrigin + performance.now() + shift;
      window.Date = new Proxy(Real, {
        construct: (target, args, self) => Reflect.construct(target, args.length ? args : [now()], self === window.Date ? target : self),
        apply: () => new Real(now()).toString(),
        get: (target, key) => key === "now" ? now : Reflect.get(target, key),
      });
    });
    await mockNetwork(page);
    await page.goto(sceneUrl(116.4074, 39.9042, 2_000_000, {}));
    await waitForGlobe(page);
    const panel = page.locator("#earth-layer-panel");
    if (!(await panel.isVisible())) await page.getByRole("button", { name: "图层", exact: true }).click();
    await showLayerGroup(page, "EXPERIENCES");
    const group = panel.locator("details.layer-group", { has: page.locator("summary", { hasText: "EXPERIENCES" }) });
    await group.locator(":scope > summary").click();
    await group.getByRole("button", { name: "开始烟花表演" }).click();
    if (viewport.width > 760) await panel.getByRole("button", { name: "收起图层面板" }).click();
    await expect(panel).toHaveCSS("opacity", "0");
    let screenshot!: Buffer;
    await expect.poll(async () => {
      screenshot = await page.screenshot();
      return centralSparkPixels(screenshot);
    }, { timeout: 30_000, intervals: [200, 300, 500], message: "Visible pink sparks must reach the sky in the central view" }).toBeGreaterThan(20);
    await testInfo.attach(`fireworks-${viewport.width}`, { body: screenshot, contentType: "image/png" });
    await mkdir(".cache", { recursive: true });
    await writeFile(`.cache/fireworks-${viewport.width}.png`, screenshot);
    await page.getByRole("button", { name: "图层", exact: true }).click();
    await group.getByRole("button", { name: "停止烟花表演" }).click();
    await expect(group.getByRole("button", { name: "开始烟花表演" })).toBeVisible();
    await panel.getByRole("button", { name: "收起图层面板" }).click();
    // One 1440px screenshot alone takes 9-15 s under CI's software GL, so give the
    // poll the same budget as the one above; the pixel threshold stays strict.
    await expect.poll(async () => centralSparkPixels(await page.screenshot()), {
      timeout: 30_000, message: "Stopping removes sparks; the pixel check must not mistake the background for fireworks",
    }).toBeLessThanOrEqual(5);
  });
}

// The rocket and space shows build Cesium primitives that only fail when drawn
// (a bad geometry stops all rendering, possibly seconds into the show), so play
// each one past ignition and pitch-over, watching for Cesium's render error.
// Rockets start from LAUNCHES (real launch sites); the space show from Experiences.
for (const mode of ["rocket", "space"] as const) {
  test(`${mode} show plays without stopping the renderer`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error" && message.text().includes("rendering")) errors.push(message.text()); });
    await mockNetwork(page);
    await page.goto("/");
    await waitForGlobe(page);
    const panel = page.locator("#earth-layer-panel");
    await showLayerGroup(page, mode === "rocket" ? "LAUNCHES" : "EXPERIENCES");
    const group = panel.locator("details.layer-group", { has: page.locator("summary", { hasText: mode === "rocket" ? "LAUNCHES" : "EXPERIENCES" }) });
    await group.locator(":scope > summary").click();
    if (mode === "rocket") {
      await group.getByRole("radio", { name: "发射场" }).click();
      await group.getByRole("button", { name: "在文昌观看虚拟发射" }).click();
      await expect(group.locator(".launch-show-phase")).toContainText(/转向/, { timeout: 90_000 });
    } else {
      await group.getByRole("radio", { name: "太空观演" }).click();
      // Rockets in the space show come only from launch sites: no free choice of show type.
      await expect(group.locator(".space-site-list select")).toHaveCount(0);
      await expect(group.locator(".space-site-list")).toContainText("文昌");
      await group.locator("button.fireworks-launch").click();
      await expect(group).toContainText(/多点表演进行中/, { timeout: 60_000 });
    }
    await page.waitForTimeout(5000);
    expect(errors).toEqual([]);
    await expect(page.locator(".cesium-widget-errorPanel")).toHaveCount(0, { timeout: 1000 });
    await group.getByRole("button", { name: mode === "rocket" ? "停止虚拟发射" : "停止太空表演" }).click();
  });
}
