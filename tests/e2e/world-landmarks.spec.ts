import { expect, test } from "@playwright/test";
import { buildingTile } from "../buildingFixture.mjs";
import { mockNetwork, waitForGlobe } from "./mocks";

test("world landmarks stay lazy, recover from a failed GLB and release credits", async ({page})=>{
  test.setTimeout(240000);
  const errors:string[]=[], models:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(/shader failed|DeveloperError|rendering has stopped/i.test(m.text())) errors.push(m.text());});
  await mockNetwork(page);
  const base="https://tiles.openfreemap.org/planet",headers={"access-control-allow-origin":"*"};
  await page.route(base+"**",route=>route.request().url()===base
    ? route.fulfill({headers,json:{tiles:[base+"/test/{z}/{x}/{y}.pbf"]}})
    : route.fulfill({headers,body:Buffer.from(buildingTile())}));
  await page.route("**/models/landmarks/*.glb",route=>{
    const url=route.request().url();
    models.push(url);
    return url.includes("paris-tour-eiffel")?route.abort():route.continue();
  });
  await page.goto("/");
  await waitForGlobe(page);
  await page.locator("#layer-tab-button-human").click();
  const group=page.locator("details.layer-group",{has:page.locator("summary",{hasText:"CITIES"})});
  await group.locator(":scope > summary").click();
  await group.getByRole("radio",{name:"全球三维"}).click();
  const list=group.getByRole("combobox",{name:"世界地标"});
  await expect(list.locator("option")).toHaveCount(32);
  expect(models).toEqual([]);
  await group.getByRole("button",{name:"飞往地标"}).click();
  await expect(group.getByRole("alert")).toContainText("地标模型加载失败",{timeout:75000});
  await list.selectOption("paris-arc-de-triomphe");
  await group.getByRole("button",{name:"近看"}).click();
  await expect.poll(()=>models.some(url=>url.includes("paris-arc-de-triomphe-near.glb")),{timeout:60000}).toBeTruthy();
  await expect(group.locator('.world-landmarks [data-detail="near"]')).toBeVisible({timeout:60000});
  await group.getByRole("button",{name:"换个角度"}).click();
  // Round and round by itself, until somebody touches the picture.
  await group.getByRole("button",{name:"自动环绕"}).click();
  const stop=group.getByRole("button",{name:"停止环绕"});
  await expect(stop).toHaveAttribute("aria-pressed","true");
  await page.waitForTimeout(6000);
  await expect(stop).toBeVisible();
  const picture=(await page.locator(".globe-mount canvas").first().boundingBox())!;
  await page.mouse.click(picture.x+picture.width*.6,picture.y+picture.height*.4);
  await expect(group.getByRole("button",{name:"自动环绕"})).toHaveAttribute("aria-pressed","false");
  const credit=page.locator('a[href="https://github.com/codriver-io/codriver-3d-assets"]').first();
  await expect(credit).toBeVisible();
  await group.getByRole("radio",{name:"区域俯瞰"}).click();
  await expect(credit).toBeHidden();
  expect(errors).toEqual([]);
});
