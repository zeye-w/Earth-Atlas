import { test, expect } from "@playwright/test";
import { mockNetwork, waitForGlobe } from "./mocks";
import { buildingTile } from "../buildingFixture.mjs";


test("global buildings load on approach and release their credits on exit", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => { if (/rendering has stopped|shader failed|DeveloperError/i.test(msg.text())) errors.push(msg.text()); });
  await mockNetwork(page);
  const domain = "https://tiles.openfreemap.org/planet";
  const body = Buffer.from(buildingTile());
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
  await group.getByRole("radio",{name:"区域俯瞰"}).click();
  await expect(page.getByText("OpenFreeMap",{exact:true}).first()).toBeHidden();
  expect(errors).toEqual([]);
});
