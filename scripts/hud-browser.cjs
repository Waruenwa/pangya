const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr3-1/visual');
fs.mkdirSync(output, { recursive: true });
const report = { target: 'http://localhost:3000/game', isolation: 'owned Chromium, ephemeral contexts, no personal profile', results: [], consoleErrors: [], pageErrors: [] };
const save = () => fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify(report, null, 2));
async function attach(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas'); if (!canvas) return false;
    const key = Object.keys(canvas).find(key => key.startsWith('__reactFiber'));
    for (let fiber = canvas[key]; fiber; fiber = fiber.return) for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
      const value = hook.memoizedState?.current;
      if (value?.game?.shot && value?.world?.scene) { window.__golf = value; return true; }
    }
    return false;
  });
}
async function context(browser, virtual = true) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('**/*', route => new URL(route.request().url()).origin === 'http://localhost:3000' ? route.continue() : route.abort());
  const page = await ctx.newPage();
  page.on('console', msg => { if (msg.type() === 'error') report.consoleErrors.push(msg.text()); });
  page.on('pageerror', error => report.pageErrors.push(error.stack));
  if (virtual) await page.clock.install();
  await page.goto(report.target); await attach(page);
  if (virtual) { await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000)); await page.clock.runFor(800); }
  return { ctx, page };
}
async function state(page) {
  return page.evaluate(() => {
    const e = window.__golf, c = e.camera.camera;
    return { game: e.game.exportState(), prediction: e.prediction, basis: e.predictionBasis, mode: e.camera.mode,
      camera: { alpha: c.alpha, beta: c.beta, radius: c.radius, target: c.target.asArray() },
      meshes: e.world.scene.meshes.length, loops: e.engine.activeRenderLoops.length, visible: e.world.aim.isEnabled() };
  });
}
async function check(name, fn) {
  try { const evidence = await fn(); report.results.push({ name, status: 'PASS', evidence }); console.log(`PASS ${name}`); }
  catch (error) { report.results.push({ name, status: 'FAIL', error: error.stack }); console.log(`FAIL ${name}: ${error.message}`); }
  save();
}
async function reset(page) { await page.getByRole('button', { name: /Reset game/ }).click({ force: true }); await page.clock.runFor(100); }
async function current(page) {
  return page.evaluate(() => { const e=window.__golf;return {...e.game.snapshot(),prediction:e.prediction,basis:e.predictionBasis,ball:structuredClone(e.game.ball),
    camera:{alpha:e.camera.camera.alpha,beta:e.camera.camera.beta,radius:e.camera.camera.radius,target:e.camera.camera.target.asArray(),mode:e.camera.mode},loops:e.engine.activeRenderLoops.length}; });
}
async function waitPreview(page, text) {
 for(let i=0;i<60;i++) {
  if((await page.getByLabel('Club preview status',{exact:true}).textContent()).includes(text)) return;
  await page.clock.runFor(250); await page.waitForTimeout(25);
 }
 throw new Error(`Preview did not reach ${text}`);
}
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 try{const {ctx,page}=await context(browser);
 const shot=async(name)=>page.screenshot({path:path.join(output,name+'.png')});
 await check('edge HUD safe areas and bounds across desktop and compact viewports',async()=>{
  const rows=[];for(const [width,height] of [[1440,900],[1280,720],[1920,1080],[640,640]]){await page.setViewportSize({width,height});await page.clock.runFor(200);await shot('tee-'+width);
   const layout=await page.evaluate(()=>{const rect=l=>{const r=document.querySelector(`[aria-label="${l}"]`).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right}};return {club:rect('Current club'),gauge:rect('Shot gauge panel'),controls:rect('Shot aiming controls'),target:rect('Aiming direction')};});
   for(const r of Object.values(layout)){assert.ok(r.x>=0&&r.y>=0&&r.right<=width+1&&r.bottom<=height+1);}
   assert.ok(layout.gauge.height<150);assert.ok(layout.club.y>height*.65);rows.push({width,height,layout});}
  await page.setViewportSize({width:1440,height:900});return rows;});
 await check('actual Driver / Iron / Wedge HUD and active gauge',async()=>{
  await page.locator('canvas').focus();for(const [id,steps,key] of [['1W',7,'ArrowUp'],['7I',7,'ArrowDown'],['SW',4,'ArrowDown']]){for(let i=0;i<steps;i++)await page.keyboard.press(key);assert.equal((await current(page)).clubId,id);await page.clock.runFor(150);await shot('selected-'+id);}
  await page.keyboard.press('Space');await page.clock.runFor(600);assert.equal((await current(page)).status,'POWER');await shot('active-power');await page.keyboard.press('Space');assert.equal((await current(page)).status,'ACCURACY');await page.clock.runFor(64);await shot('active-accuracy');return current(page);});
 await check('world wind compass follows actual vectors and remains intentional during orbit',async()=>{
  await reset(page);const rows=[];for(const [x,z,degrees] of [[0,3,0],[3,0,90],[0,-3,180],[-3,0,270]]){await page.evaluate(({x,z})=>{const e=window.__golf;e.game.wind={...e.game.wind,x,z,speed:3,enabled:true};e.publish();},{x,z});
   const transform=await page.getByTestId('wind-arrow').getAttribute('style');assert.ok(transform.includes(`rotate(${degrees}deg)`));await shot('wind-'+degrees);rows.push({x,z,degrees,transform});}
  const before=await page.getByTestId('wind-arrow').getAttribute('style');await page.mouse.move(800,300);await page.mouse.down();await page.mouse.move(950,350,{steps:6});await page.mouse.up();await page.clock.runFor(300);assert.equal(await page.getByTestId('wind-arrow').getAttribute('style'),before);return {fixture:'explicit read-only HUD vector scenarios via controlled wind state; compass fixed to labelled WORLD coordinates',rows};});
 await check('target camera and PT slope HUD fixture',async()=>{
  await reset(page);await page.keyboard.press('KeyV');await page.clock.runFor(1800);await shot('target-camera');
  await reset(page);await page.evaluate(()=>{const e=window.__golf,g=e.game;Object.assign(g.ball.position,{x:0,z:65});g.ball.position.y=g.terrain.heightAt(0,65)+g.config.ballRadius;e.presentation.reset(g.ball);e.refreshPrediction(true);e.publish();});await page.clock.runFor(1800);assert.equal((await current(page)).clubId,'PT');await shot('putting-green');return {fixture:'explicit green lie for screenshot only; no-fixture round tested separately',state:await current(page)};});
 await check('secondary settings retain debug, wind/spin and optional asset controls',async()=>{
  await page.getByRole('button',{name:'Show shot settings',exact:true}).click();await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.clock.runFor(300);await shot('advanced-debug');await page.getByRole('button',{name:'FPS ON',exact:true}).click();await page.getByRole('button',{name:'Hide shot settings',exact:true}).click();assert.equal(await page.getByRole('button',{name:'FPS OFF',exact:true}).count(),0);return {normalViewDebugHidden:true};});
 await ctx.close();}finally{await browser.close();save();}
 assert.ok(report.results.every(x=>x.status==='PASS'));assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);
}
main().catch(e=>{console.error(e);save();process.exitCode=1;});
