import { expect, test } from "@playwright/test";
import { mockNetwork, waitForGlobe } from "../mocks";
test("c", async ({ page }) => {
  test.setTimeout(580_000); const errors:string[]=[]; page.on("pageerror",e=>errors.push(e.message)); page.on("console",m=>{ if(m.type()==="error"&&!/Failed to load/.test(m.text()))errors.push(m.text().slice(0,900)); });
  await mockNetwork(page); await page.setViewportSize({width:1100,height:620}); await page.goto("/"); await waitForGlobe(page);
  await page.locator("#layer-tab-button-play").click();
  const g=page.locator("details.layer-group",{has:page.locator("summary",{hasText:"LAUNCHES"})}); await g.locator(":scope > summary").click();
  await g.getByRole("button",{name:/电影模式/}).click(); await expect(page.locator(".cinema")).toBeVisible();
  console.log("RESULT full", await page.evaluate(()=>Boolean(document.fullscreenElement)));
  let n=0;
  for(const night of [false,true]){
    if(night){ await page.mouse.move(500,300); await page.getByRole("button",{name:"下一个地点"}).click(); await page.waitForTimeout(3000); }
    await page.waitForFunction(()=>{const f=(window as any).__f;return f.rocketShow&&f.rocketShow.frameId;},null,{timeout:120_000}); await page.waitForTimeout(2500);
    for(const t of (night?[2,9.6,12.5,16,22]:[1.5,5,9.6,12.5,16.5,22,29.5,32.4,36,48])){
      await page.evaluate(t=>{const f=(window as any).__f,r=f.rocketShow;cancelAnimationFrame(r.frameId);r.frameId=0;r.elapsed=t;r.previousTime=0;r.frame(performance.now());cancelAnimationFrame(r.frameId);r.frameId=1;f.viewer.scene.requestRender();},t);
      await page.waitForTimeout(2300); await page.screenshot({path:`/tmp/c-${n++}.png`,timeout:90_000});
    }
    if(!night) await page.evaluate(()=>{(window as any).__f.rocketShow.frameId=0;});
  }
  await page.keyboard.press("Escape"); await page.waitForTimeout(2500);
  console.log("RESULT left", await page.locator(".cinema").count(), await page.locator(".cinema-cut,.cinema-curtain,.sky-veil").count(), JSON.stringify(errors)); await page.screenshot({path:`/tmp/c-left.png`,timeout:90_000}); expect(errors).toEqual([]);
});
