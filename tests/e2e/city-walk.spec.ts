import { expect, test, type Page } from "@playwright/test";
import { mockNetwork, waitForGlobe } from "./mocks";

async function openCity(page: Page) {
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  const groups = page.locator("#layer-tab-button-human");
  if (!await groups.isVisible()) await page.getByRole("button", { name: /图层/ }).first().click();
  await groups.click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText: "CITIES" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("radio", { name: "城市模型" }).click();
  await group.getByRole("button", { name: /纽约/ }).click();
  const bar = page.locator(".city-bar");
  await expect(bar.getByRole("radio", { name: "白天" })).toBeChecked({ timeout: 150_000 });
  return bar;
}

const PICTURE = process.env.WALK_PICTURE;

test("one goes for a walk with the keys and the mouse, a map shows the way, and the menu leads back above", async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const bar = await openCity(page);
  await bar.getByRole("button", { name: "街头漫步" }).click();
  const hud = page.locator(".walk-hud"), menu = page.getByRole("dialog", { name: "已暂停" });
  await expect(hud.locator(".walk-radar")).toBeVisible({ timeout: 30_000 });
  // The street alone: no panels, no bars.
  for (const other of [".topbar", ".city-bar"]) await expect(page.locator(other)).toBeHidden();
  await expect(page.locator(".walk-hint")).toContainText("WASD");
  await expect(page.locator(".walk-stick")).toHaveCount(0);
  await page.waitForTimeout(8_000);
  const canvas = page.locator(".globe-mount canvas").first(), holds = () => page.evaluate(() => document.pointerLockElement instanceof HTMLCanvasElement);
  if (!await holds()) await canvas.click({ position: { x: 640, y: 420 }, force: true });
  await expect.poll(holds, { timeout: 15_000 }).toBe(true);
  expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  if (PICTURE) await page.screenshot({ path: PICTURE + ".play.png" });
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2_500);
  await page.keyboard.up("KeyW");
  // The map: a landmark as the destination, then on with the way on the small map.
  await page.keyboard.press("KeyM");
  const map = page.getByRole("dialog", { name: "城市地图" });
  await map.getByRole("button", { name: /伍尔沃斯大楼/ }).click();
  await expect(map.getByRole("button", { name: "取消目的地" })).toBeVisible();
  if (PICTURE) { await page.waitForTimeout(4_000); await page.screenshot({ path: PICTURE + ".map.png" }); }
  await map.getByRole("button", { name: "出发" }).click();
  await expect(hud.locator(".walk-goal")).toContainText("伍尔沃斯大楼");
  await expect(hud.locator(".walk-goal b")).toHaveText(/\d (m|km)/);
  if (PICTURE) { await page.waitForTimeout(3_000); await page.screenshot({ path: PICTURE + ".guide.png" }); }
  // The menu: light and weather, the street's sounds, and the way back.
  await page.keyboard.press("Escape");
  await expect(menu).toBeVisible();
  expect(await holds()).toBe(false);
  await bar.getByRole("radio", { name: "夜晚" }).click();
  await expect(bar.getByRole("radio", { name: "夜晚" })).toBeChecked();
  const sound = bar.getByRole("button", { name: "街头声音" });
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  if (PICTURE) { await page.waitForTimeout(3_000); await page.screenshot({ path: PICTURE + ".menu.png" }); }
  await menu.getByRole("button", { name: "继续漫步" }).click();
  await expect(menu).toHaveCount(0);
  await page.keyboard.press("Escape");
  await menu.getByRole("button", { name: "回到空中俯瞰" }).click();
  await expect(bar.getByRole("button", { name: "街头漫步" })).toBeVisible();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  // Again, and straight out of the city from the street.
  await bar.getByRole("button", { name: "街头漫步" }).click();
  await expect(hud).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await bar.getByRole("button", { name: /离开城市/ }).click();
  await expect(bar).toHaveCount(0);
  await expect(hud).toHaveCount(0);
  expect(errors).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("a stick under the thumb takes the place of the keys", async ({ page }) => {
    test.setTimeout(240_000);
    const bar = await openCity(page);
    await bar.getByRole("button", { name: "街头漫步" }).click();
    const stick = page.locator(".walk-stick");
    await expect(stick).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".walk-hint")).toContainText("摇杆");
    const box = (await stick.boundingBox())!, knob = stick.locator("span");
    for (const part of [box, ...await Promise.all((await page.locator(".walk-hud button").all()).map(async (button) => (await button.boundingBox())!))]) expect(part.x >= 0 && part.x + part.width <= 390 && part.y + part.height <= 844).toBe(true);
    await stick.dispatchEvent("pointerdown", { pointerId: 7, pointerType: "touch", clientX: box.x + box.width / 2, clientY: box.y + 12 });
    await expect(knob).toHaveAttribute("style", /translate\(/);
    await stick.dispatchEvent("pointerup", { pointerId: 7, pointerType: "touch" });
    await expect(knob).not.toHaveAttribute("style", /translate\(/);
    if (PICTURE) { await page.waitForTimeout(9_000); await page.screenshot({ path: PICTURE + ".phone.png" }); }
    await page.getByRole("button", { name: "打开地图" }).tap();
    const map = page.getByRole("dialog", { name: "城市地图" }), low = (await map.boundingBox())!;
    expect(low.x >= 0 && low.x + low.width <= 390 && low.y + low.height <= 844).toBe(true);
    if (PICTURE) { await page.waitForTimeout(3_000); await page.screenshot({ path: PICTURE + ".phonemap.png" }); }
  });
});
