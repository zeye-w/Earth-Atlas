import { expect, test } from "@playwright/test";
import { mockNetwork, waitForGlobe } from "./mocks";

test("a phone browser without full screen gets the bare picture instead, and the way back", async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "zh-CN", baseURL: test.info().project.use.baseURL,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" });
  const page = await context.newPage();
  // As on an iPhone.
  await page.addInitScript(() => { for (const name of ["requestFullscreen", "webkitRequestFullscreen"]) Object.defineProperty(Element.prototype, name, { value: undefined, configurable: true }); });
  await mockNetwork(page);
  await page.goto("/");
  await waitForGlobe(page);
  await page.getByRole("button", { name: "更多", exact: true }).click();
  await page.getByRole("button", { name: "全屏浏览" }).click();
  const back = page.getByRole("button", { name: "退出全屏" });
  await expect(back).toBeVisible();
  await expect(page.getByText("添加到主屏幕")).toBeVisible();
  for (const part of [".topbar", ".sidebar", ".globe-dock"]) await expect(page.locator(part)).toBeHidden();
  await expect(page.locator(".globe-attribution")).toBeVisible();
  await back.click();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(back).toHaveCount(0);
  await context.close();
});
