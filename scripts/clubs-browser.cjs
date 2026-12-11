const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr3/clubs-browser');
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
async function main() {
 const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 try {
  const {ctx,page}=await context(browser);
  await check('default 13-club set, compact nominal HUD and immediate UP/DOWN prediction update',async()=>{
   const initial=await current(page);assert.equal(initial.clubId,'7I');assert.equal(initial.clubNominalDistance,88);assert.ok(initial.clubAutomatic);
   await page.locator('canvas').focus();await page.keyboard.press('KeyV');const before=await current(page);
   await page.keyboard.press('ArrowUp');const after=await current(page);assert.equal(after.clubId,'6I');assert.equal(after.clubAutomatic,false);
   assert.notDeepEqual(after.prediction.position,before.prediction.position);assert.equal(after.aimAngle,before.aimAngle);assert.deepEqual(after.ball,before.ball);assert.deepEqual(after.camera,before.camera);
   await page.getByRole('button',{name:'Shorter club',exact:true}).click();assert.equal((await current(page)).clubId,'7I');
   assert.ok((await page.getByLabel('Club reference distance',{exact:true}).textContent()).includes('88 m'));
   await page.clock.runFor(1600);await page.screenshot({path:path.join(output,'target-club-hud.png')});return {initial,after};
  });
  await check('entire keyboard order, boundaries, manual persistence and explicit Auto recommendation',async()=>{
   await reset(page);await page.locator('canvas').focus();
   const ids=['1W','3W','5W','3I','4I','5I','6I','7I','8I','9I','PW','SW'];
   for(let i=0;i<20;i++)await page.keyboard.press('ArrowUp');assert.equal((await current(page)).clubId,'1W');
   const rows=[];for(const id of ids){const s=await current(page);assert.equal(s.clubId,id);rows.push({id,nominal:s.clubNominalDistance,target:s.prediction?.position});await page.keyboard.press('ArrowDown');}
   assert.equal((await current(page)).clubId,'SW');await page.clock.runFor(1000);assert.equal((await current(page)).clubId,'SW');
   await page.getByRole('button',{name:'Recommend club',exact:true}).click();assert.equal((await current(page)).clubId,'7I');return rows;
  });
  await check('actual gauge locks switching in POWER, ACCURACY and flight; final shot uses selected club',async()=>{
   await reset(page);await page.locator('canvas').focus();await page.keyboard.press('ArrowDown');const selected=(await current(page)).clubId;assert.equal(selected,'8I');
   const evidence=[];for(const phase of ['POWER','ACCURACY','BALL_MOVING']){
    await page.keyboard.press('Space');await page.clock.runFor(100);assert.equal((await current(page)).status,phase);
    await page.keyboard.press('ArrowUp');const s=await current(page);assert.equal(s.clubId,selected);assert.equal(await page.getByRole('button',{name:'Longer club',exact:true}).isDisabled(),true);evidence.push(s.status);
   }
   const cmd=await page.evaluate(()=>window.__golf.game.shot.lastCommand);assert.equal(cmd.version,2);assert.equal(cmd.clubId,selected);assert.equal(cmd.clubSetId,'standard-mockup-v1');
   await page.clock.runFor(15000);const settled=await current(page);assert.equal(settled.clubAutomatic,true);assert.equal(settled.strokes,1);return {evidence,cmd,settled};
  });
  await check('controlled real green selects PT, supports manual chip and actual putting completion',async()=>{
   await reset(page);await page.evaluate(()=>{const e=window.__golf,g=e.game;Object.assign(g.ball.position,{x:0,z:65});g.ball.position.y=g.terrain.heightAt(0,65)+g.config.ballRadius;g.setWindEnabled(false);e.presentation.reset(g.ball);e.refreshPrediction(true);e.publish();});await page.clock.runFor(100);
   assert.equal((await current(page)).clubId,'PT');assert.ok((await current(page)).putting);
   await page.getByRole('button',{name:'Longer club',exact:true}).click();assert.equal((await current(page)).clubId,'SW');assert.equal((await current(page)).putting,false);
   await page.getByRole('button',{name:'Shorter club',exact:true}).click();assert.equal((await current(page)).clubId,'PT');
   await page.locator('canvas').focus();await page.keyboard.press('Space');await page.clock.runFor(516);await page.keyboard.press('Space');
   for(let i=0;i<300;i++){const timing=await current(page);assert.equal(timing.status,'ACCURACY');if(timing.feedback==='PERFECT')break;await page.clock.runFor(4);}
   await page.keyboard.press('Space');const launched=await current(page);assert.equal(launched.motionState,'ROLLING');assert.equal(launched.prediction.kind,'roll');
   await page.clock.runFor(15000);const end=await current(page);assert.equal(end.status,'HOLE_COMPLETE');assert.equal(end.strokes,1);
   return {fixture:'one explicit initial green lie; actual button/keyboard club selection and gauge input',launched,end};
  });
  await check('Azure Comet GLB loads once across club changes in optional static equipment preview',async()=>{
   await reset(page);await page.getByRole('button',{name:'Show shot settings',exact:true}).click();let loads=0;page.on('request',r=>{if(r.url().endsWith('/driver_01.glb'))loads++;});
   await page.getByRole('button',{name:'Preview club mockup',exact:true}).click();
   await waitPreview(page,'Azure Comet Driver 01');
   for(let i=0;i<4;i++)await page.getByRole('button',{name:'Longer club',exact:true}).click();
   assert.equal(loads,1);assert.equal((await current(page)).loops,1);assert.equal(await page.locator('canvas').count(),2);
   await page.screenshot({path:path.join(output,'azure-comet-preview.png')});
   await page.getByRole('button',{name:'Preview club mockup',exact:true}).click();assert.equal(await page.locator('canvas').count(),1);
   await page.setViewportSize({width:1280,height:720});await page.clock.runFor(500);await page.screenshot({path:path.join(output,'hud-1280.png')});
   return {loads,preview:'separate static scene; zero additional RAF loops; shared driver materials/proportions'};
  });
  await ctx.close();
  await check('missing GLB is visible optional fallback while club selection and live shot still work',async()=>{
   const errorStart=report.consoleErrors.length,failed=await context(browser);await failed.ctx.route('**/assets/clubs/driver_01.glb',r=>r.abort());
   await failed.page.getByRole('button',{name:'Show shot settings',exact:true}).click();
   await failed.page.getByRole('button',{name:'Preview club mockup',exact:true}).click();
   await waitPreview(failed.page,'Mockup unavailable');
   await failed.page.getByRole('button',{name:'Longer club',exact:true}).click();assert.equal((await current(failed.page)).clubId,'6I');
   await failed.page.locator('canvas').first().focus();await failed.page.keyboard.press('Space');await failed.page.clock.runFor(300);await failed.page.keyboard.press('Space');await failed.page.clock.runFor(200);await failed.page.keyboard.press('Space');
   const shot=await current(failed.page);assert.equal(shot.strokes,1);assert.equal(shot.status,'BALL_MOVING');
   report.expectedAssetErrors=report.consoleErrors.splice(errorStart);
   assert.ok(report.expectedAssetErrors.every(message=>message.includes('net::ERR_FAILED')));
   await failed.page.screenshot({path:path.join(output,'missing-asset-fallback.png')});await failed.ctx.close();
   return {fixture:'explicitly blocked GLB request',status:shot.status,strokes:shot.strokes,expectedAssetErrors:report.expectedAssetErrors};
  });
 }finally{await browser.close();save();}
 assert.ok(report.results.every(r=>r.status==='PASS'));assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);
}
main().catch(error=>{console.error(error);save();process.exitCode=1;});
