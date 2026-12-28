import { test, expect } from "@playwright/test";
import { mockNetwork, waitForGlobe } from "./mocks";
import { buildingTile, intersectionTile } from "../buildingFixture.mjs";


test("global buildings load on approach and release their credits on exit", async ({ page }) => {
  test.setTimeout(210000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => { if (/rendering has stopped|shader failed|DeveloperError/i.test(msg.text())) errors.push(msg.text()); });
  await mockNetwork(page);
  // A 128 m plateau in Terrarium RGB. Distinct from the sea-level fallback.
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width=c.height=256;
    const ctx=c.getContext("2d")!;
    ctx.fillStyle="rgb(128,128,0)";
    ctx.fillRect(0,0,256,256);
    return c.toDataURL().split(",")[1];
  });
  let terrainRequests=0;
  await page.route("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**", route => {
    terrainRequests++;
    return route.fulfill({headers:{"access-control-allow-origin":"*"},contentType:"image/png",body:Buffer.from(png,"base64")});
  });
  const domain = "https://tiles.openfreemap.org/planet";
  const body = Buffer.concat([buildingTile(),intersectionTile()]);
  let requests = 0;
  await page.route(domain+"**", route => {
    const headers = { "access-control-allow-origin":"*" };
    if (route.request().url() === domain) return route.fulfill({headers,json:{tiles:[domain+"/test/{z}/{x}/{y}.pbf"]}});
    requests++;
    return route.fulfill({headers,body});
  });
  await page.goto("/");
  await waitForGlobe(page);
  await page.locator("#layer-tab-button-human").click();
  const group = page.locator("details.layer-group", { has: page.locator("summary", { hasText:"CITIES" }) });
  await group.locator(":scope > summary").click();
  await group.getByRole("radio", {name:"全球三维"}).click();
  expect(requests).toBe(0);
  await group.getByRole("button",{name:/纽约/}).click();
  await expect(group.getByRole("status")).toContainText("倾斜视角",{timeout:60000});
  await expect(page.getByText("OpenFreeMap",{exact:true}).first()).toBeVisible();
  expect(requests).toBeGreaterThan(0);
  expect(terrainRequests).toBeGreaterThan(0);
  await expect(group.getByRole("status")).not.toContainText("平地替代");
  await page.getByRole("button",{name:"低空漫游"}).click();
  await expect(page.locator(".world-flight span")).toHaveText(/1[34]\d m · 拖动环视/,{timeout:45000});
  const traffic=group.getByRole("button",{name:/动态车流/});
  const trees=group.getByRole("button",{name:/三维树木/});
  for (const control of [traffic,trees,group.getByRole("button",{name:/行人与路口/}),group.getByRole("button",{name:/夜间路灯/})]) {
    await expect(control.locator("span")).toHaveText(/^[1-9]/,{timeout:60000});
    await control.click();
    await expect(control.locator("span")).toHaveText("0");
  }
  await page.keyboard.down("e");
  await expect(page.locator(".world-flight span")).not.toHaveText(/1[34]\d m · 拖动环视/);
  await page.keyboard.up("e");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:"低空漫游"})).toBeVisible();
  await group.getByRole("radio",{name:"区域俯瞰"}).click();
  await expect(page.getByText("OpenFreeMap",{exact:true}).first()).toBeHidden();
  expect(errors).toEqual([]);
});
