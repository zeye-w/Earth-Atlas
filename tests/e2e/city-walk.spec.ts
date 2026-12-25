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

test("one goes for a walk in a city with the keys, and Escape leads back above it", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const bar = await openCity(page);
  await bar.getByRole("button", { name: "街头漫步" }).click();
  await expect(bar.getByRole("button", { name: "返回俯瞰" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".walk-hint")).toContainText("WASD");
  await expect(page.locator(".walk-stick")).toHaveCount(0);
  // The street can be heard, and hushed with one click.
  const sound = bar.getByRole("button", { name: "街头声音" });
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  if (process.env.WALK_PICTURE) await page.screenshot({ path: process.env.WALK_PICTURE + ".desktop.png" });
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.click();
  await page.waitForTimeout(8_000);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2_500);
  await page.keyboard.up("KeyW");
  // Down in the street the picture is not the one from above any more; light and weather stay at hand.
  await bar.getByRole("radio", { name: "夜晚" }).click();
  await expect(bar.getByRole("radio", { name: "夜晚" })).toBeChecked();
  // The button just pressed does not keep the keys to itself.
  await page.keyboard.press("Escape");
  await expect(bar.getByRole("button", { name: "街头漫步" })).toBeVisible();
  // Again, and straight out of the city from the street.
  await bar.getByRole("button", { name: "街头漫步" }).click();
  await expect(bar.getByRole("button", { name: "返回俯瞰" })).toBeVisible({ timeout: 30_000 });
  await bar.getByRole("button", { name: /离开城市/ }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator(".walk-hint")).toHaveCount(0);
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
    for (const part of [box, ...await Promise.all((await bar.getByRole("button").all()).map(async (button) => (await button.boundingBox())!))]) expect(part.x >= 0 && part.x + part.width <= 390 && part.y + part.height <= 844).toBe(true);
    await stick.dispatchEvent("pointerdown", { pointerId: 7, pointerType: "touch", clientX: box.x + box.width / 2, clientY: box.y + 12 });
    await expect(knob).toHaveAttribute("style", /translate\(/);
    await stick.dispatchEvent("pointerup", { pointerId: 7, pointerType: "touch" });
    await expect(knob).not.toHaveAttribute("style", /translate\(/);
    if (process.env.WALK_PICTURE) { await page.waitForTimeout(9_000); await page.screenshot({ path: process.env.WALK_PICTURE }); }
  });
});
