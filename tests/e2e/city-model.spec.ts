import { expect, test } from "@playwright/test";
import { mockNetwork, waitForGlobe } from "./mocks";

// The 3D cities come from public/data/cities alone, so they work here as they do live.
test("a city model opens from its button, changes its light and closes again", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  await page.locator("#layer-tab-button-human").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "CITIES" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("radio", { name: "城市模型" }).click();
  await group.getByRole("button", { name: /纽约/ }).click();
  const bar = page.locator(".city-bar");
  await expect(bar.getByRole("radio", { name: "白天光照" })).toBeChecked({ timeout: 150_000 });
  await bar.getByRole("radio", { name: "实时光照" }).click();
  await expect(bar.getByRole("radio", { name: "实时光照" })).toBeChecked();
  await bar.getByRole("button", { name: /离开城市/ }).click();
  await expect(bar).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a city whose data cannot be loaded says so", async ({ page }) => {
  test.setTimeout(120_000);
  await mockNetwork(page);
  await page.route("**/data/cities/london.json", (route) => route.fulfill({ status: 503, body: "" }));
  await page.goto("/");
  await waitForGlobe(page);
  await page.locator("#layer-tab-button-human").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "CITIES" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("radio", { name: "城市模型" }).click();
  await group.getByRole("button", { name: /伦敦/ }).click();
  await expect(page.locator(".city-bar").getByRole("alert")).toBeVisible({ timeout: 60_000 });
});

test("fireworks play in the city model at night, and the city stays open afterwards", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  await page.locator("#layer-tab-button-play").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "EXPERIENCES" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("button", { name: "巴黎", exact: true }).click();
  await group.getByRole("button", { name: "开始烟花表演" }).click();
  const bar = page.locator(".city-bar");
  await expect(bar).toContainText("正在加载");
  // Out of the way while it plays, back when it is over.
  await expect(bar).toHaveCount(0, { timeout: 150_000 });
  await group.getByRole("button", { name: "停止烟花表演" }).click();
  await expect(bar.getByRole("radio", { name: "夜晚光照" })).toBeChecked();
  await bar.getByRole("button", { name: /离开城市/ }).click();
  await expect(bar).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("cinema mode hides the page, plays a launch, moves on and gives the page back", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && message.text().includes("rendering")) errors.push(message.text()); });
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  await page.locator("#layer-tab-button-play").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "LAUNCHES" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("button", { name: /电影模式/ }).click();
  const cinema = page.locator(".cinema");
  await expect(cinema).toContainText("文昌");
  await expect(page.locator("#earth-layer-panel")).toBeHidden();
  await expect(cinema.locator(".cinema-count")).toBeVisible({ timeout: 90_000 });
  await page.mouse.move(400, 300);
  await page.getByRole("button", { name: "下一个地点" }).click();
  await expect(cinema).toContainText("酒泉");
  await page.keyboard.press("Escape");
  await expect(cinema).toHaveCount(0);
  await expect(page.locator("#earth-layer-panel")).toBeVisible();
  await expect(page.locator(".cinema-curtain, .cinema-cut")).toHaveCount(0);
  expect(errors).toEqual([]);
});
