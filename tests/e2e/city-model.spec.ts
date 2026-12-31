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
  await page.locator("#layer-tab-button-play").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "三维城市" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("radio", { name: "城市模型" }).click();
  await group.getByRole("button", { name: /纽约/ }).click();
  const bar = page.locator(".city-bar");
  await expect(bar.getByRole("radio", { name: "白天" })).toBeChecked({ timeout: 150_000 });
  await bar.getByRole("radio", { name: "实时" }).click();
  await expect(bar.getByRole("radio", { name: "实时" })).toBeChecked();
  // Without weather data (all outside addresses are blocked here) "live" is clear, the season still follows the date.
  await expect(bar.getByRole("button", { name: /城市天气/ })).toContainText("实时天气");
  for (const [menu, choice] of [["城市天气", "雪天"], ["季节", "秋"], ["城市天气", "雨天"], ["节日", "春节"], ["节日", "圣诞节"]]) {
    await bar.getByRole("button", { name: new RegExp("^" + menu) }).click();
    await bar.getByRole("radio", { name: choice, exact: true }).click();
    await expect(bar.getByRole("button", { name: new RegExp("^" + menu) })).toContainText(choice);
  }
  // The camera goes to the great tree, and it gets dark enough for its lights.
  await bar.getByRole("radio", { name: "白天" }).click();
  await expect(async () => { await bar.getByRole("button", { name: "去看圣诞树" }).click(); await expect(bar.getByRole("radio", { name: "黄昏" })).toBeChecked({ timeout: 2_000 }); }).toPass({ timeout: 60_000 });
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
  await page.locator("#layer-tab-button-play").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "三维城市" }) });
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
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "烟花与太空观演" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("button", { name: "巴黎", exact: true }).click();
  await group.getByRole("button", { name: "开始烟花表演" }).click();
  const bar = page.locator(".city-bar");
  await expect(bar).toContainText("正在加载");
  // Out of the way while it plays, back when it is over.
  await expect(bar).toHaveCount(0, { timeout: 150_000 });
  await group.getByRole("button", { name: "停止烟花表演" }).click();
  await expect(bar.getByRole("radio", { name: "夜晚" })).toBeChecked();
  await bar.getByRole("button", { name: /离开城市/ }).click();
  await expect(bar).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("cinema mode plays the whole site as one film and gives the page back", async ({ page }) => {
  test.setTimeout(400_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && message.text().includes("rendering")) errors.push(message.text()); });
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  const layers = () => page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>("#earth-layer-panel input")].map((input) => input.checked));
  const before = await layers();
  await page.locator("#layer-tab-button-play").click();
  await page.getByRole("button", { name: "电影模式" }).click();
  const cinema = page.locator(".cinema"), curtain = page.locator(".cinema-curtain");
  const skipTo = async (scene: number) => {
    while (await page.locator(".cinema-reel .seen").count() < scene) await page.keyboard.press("ArrowRight");
  };
  await expect(cinema).toContainText("此刻的地球", { timeout: 60_000 });
  await expect(page.locator("#earth-layer-panel")).toBeHidden();
  // One view of the globe to another, then from the globe to a launch pad and out into space.
  await skipTo(4);
  await expect(cinema).toContainText("环太平洋火环", { timeout: 60_000 });
  await skipTo(9);
  await expect(cinema).toContainText("文昌");
  await expect(cinema.locator(".cinema-count")).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press("ArrowRight");
  await expect(cinema).toContainText("近地轨道上的星群", { timeout: 60_000 });
  await expect(curtain).toHaveCSS("opacity", "0", { timeout: 30_000 });
  await page.mouse.move(400, 300);
  await page.getByRole("button", { name: "下一个场景" }).click();
  await expect(cinema).toContainText("极光", { timeout: 60_000 });
  await page.keyboard.press("Escape");
  await expect(cinema).toHaveCount(0);
  await expect(page.locator("#earth-layer-panel")).toBeVisible();
  await expect(page.locator(".cinema-curtain, .cinema-cut")).toHaveCount(0);
  expect(await layers()).toEqual(before);
  expect(errors).toEqual([]);
});
