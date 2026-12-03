const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr3-1-1/gauge');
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
  await page.evaluate(() => window.__golf.golfer?.ready);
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
 try{const {ctx,page}=await context(browser);const shot=async name=>page.screenshot({path:path.join(output,name+'.png')});
 await check('READY/outbound/reverse/automatic cancel and no unlimited cycle',async()=>{
  await reset(page);const before=await current(page);await shot('ready-1440');await page.locator('canvas').focus();await page.keyboard.press('Space');await page.clock.runFor(650);
  let s=await current(page);assert.equal(s.status,'POWER');assert.equal(s.gauge.direction,'outbound');assert.ok(s.power>.4);await shot('power-outbound');
  await page.clock.runFor(800);s=await current(page);assert.equal(s.gauge.direction,'return');assert.ok(s.power<1);await shot('automatic-return');
  await page.clock.runFor(1200);s=await current(page);assert.equal(s.status,'IDLE');assert.equal(s.strokes,0);assert.deepEqual(s.ball,before.ball);assert.equal(s.feedback,'POWER CANCELED');await shot('automatic-ready');
  await page.clock.runFor(8000);assert.equal((await current(page)).status,'IDLE');return {before,after:s};});
 await check('retry, three clicks launch once and repeated keydown has one transition',async()=>{
  await page.locator('canvas').focus();await page.keyboard.down('Space');await page.keyboard.down('Space');await page.keyboard.up('Space');assert.equal((await current(page)).status,'POWER');
  await page.clock.runFor(600);await page.keyboard.press('Space');await page.clock.runFor(64);assert.equal((await current(page)).status,'ACCURACY');await shot('impact');
  for(let i=0;i<300;i++){if(Math.abs((await current(page)).accuracy)<.05)break;await page.clock.runFor(4);}
  await page.keyboard.press('Space');const s=await current(page);assert.equal(s.status,'BALL_MOVING');assert.equal(s.strokes,1);await page.keyboard.press('Space');assert.equal((await current(page)).strokes,1);return s;});
 await check('missed third click returns READY with no launch/stroke, then focus loss safely cancels',async()=>{
  await reset(page);const before=await current(page);await page.locator('canvas').focus();await page.keyboard.press('Space');await page.clock.runFor(600);await page.keyboard.press('Space');await page.clock.runFor(2500);
  const s=await current(page);assert.equal(s.status,'IDLE');assert.equal(s.feedback,'IMPACT CANCELED');assert.equal(s.strokes,0);assert.deepEqual(s.ball,before.ball);
  await page.keyboard.press('Space');await page.clock.runFor(200);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.clock.runFor(64);assert.equal((await current(page)).status,'IDLE');return s;});
 await check('desktop sizes, target camera, driver/iron/wedge and green putting',async()=>{
  await reset(page);for(const width of [1280,1440,1920]){await page.setViewportSize({width,height:width===1280?720:width===1440?900:1080});await page.clock.runFor(200);await shot('tee-'+width);
   const bounds=await page.getByLabel('Shot gauge panel',{exact:true}).boundingBox();assert.ok(bounds.height<85);assert.ok(bounds.x>0&&bounds.x+bounds.width<=width);}
  await page.setViewportSize({width:1440,height:900});await page.clock.runFor(200);
  for(const id of ['1W','7I','SW']){await page.locator('canvas').focus();const ids=['1W','3W','5W','3I','4I','5I','6I','7I','8I','9I','PW','SW','PT'];for(let i=0;i<15;i++){const s=await current(page);if(s.clubId===id)break;await page.keyboard.press(ids.indexOf(s.clubId)>ids.indexOf(id)?'ArrowUp':'ArrowDown');}await page.clock.runFor(100);await shot('club-'+id);}
  await page.keyboard.press('KeyV');await page.clock.runFor(1600);await shot('target-view');await reset(page);
  await page.evaluate(()=>{const e=window.__golf,g=e.game;Object.assign(g.ball.position,{x:0,z:65});g.ball.position.y=g.terrain.heightAt(0,65)+g.config.ballRadius;e.presentation.reset(g.ball);e.refreshPrediction(true);e.publish();});await page.clock.runFor(1500);assert.equal((await current(page)).clubId,'PT');await shot('green-putting');
  await page.locator('canvas').focus();await page.keyboard.press('Space');await page.clock.runFor(516);await page.keyboard.press('Space');
  for(let i=0;i<300;i++){const timing=await current(page);assert.equal(timing.status,'ACCURACY');if(timing.feedback==='PERFECT')break;await page.clock.runFor(4);}await page.keyboard.press('Space');await page.clock.runFor(15000);
  const end=await current(page);assert.equal(end.status,'HOLE_COMPLETE');assert.equal(end.strokes,1);await shot('hole-complete');return {fixture:'explicit green screenshot/putt fixture; natural playthrough run separately',end};});
 await ctx.close();}finally{await browser.close();save();}
 assert.ok(report.results.every(r=>r.status==='PASS'));assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);
}
main().catch(e=>{console.error(e);save();process.exitCode=1;});
