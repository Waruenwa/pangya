const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr3-1-3/visual');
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
function stable(s){const g=structuredClone(s.game);delete g.shot.elapsed;return g;}
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 try{const {ctx,page}=await context(browser);
 await check('actual normal and top viewport captures, all 13 club marker alignment',async()=>{
  const evidence=[];
  for(const [width,height]of [[1280,720],[1440,900],[1920,1080]]){
   await reset(page);await page.setViewportSize({width,height});await page.clock.runFor(1800);
   await page.screenshot({path:path.join(output,'normal-'+width+'.png')});
   await page.locator('canvas').focus();await page.keyboard.press('Digit0');await page.clock.runFor(1800);
   await page.screenshot({path:path.join(output,'top-'+width+'.png')});
   await page.keyboard.press('KeyV');await page.clock.runFor(1800);await page.screenshot({path:path.join(output,'returned-'+width+'.png')});await page.keyboard.press('KeyV');await page.clock.runFor(1800);
   const s=await state(page);assert.equal(s.mode,'target');assert.ok(s.camera.beta<.11);
  }
  await reset(page);await page.setViewportSize({width:1440,height:900});await page.clock.runFor(1800);
  await page.locator('canvas').focus();for(let i=0;i<12;i++)await page.keyboard.press('ArrowUp');
  for(let i=0;i<12;i++){
   await page.clock.runFor(100);
   const marker=await page.evaluate(()=>{const e=__golf,v=e.targetView,p=e.game.ball.position,aim=e.game.shot.aim;return {labelClearance:Math.min(...Array.from({length:v.labels.items.length*4},(_,i)=>{const a=v.labels.positions;return a[i*3+1]-e.game.terrain.heightAt(a[i*3],a[i*3+2]);})),club:e.game.snapshot().clubId,ref:v.referencePosition,contact:v.predictionPosition,pred:e.prediction,align:(v.referencePosition.x-p.x)*Math.cos(aim)-(v.referencePosition.z-p.z)*Math.sin(aim),distance:Math.hypot(v.referencePosition.x-p.x,v.referencePosition.z-p.z),meshes:e.world.scene.meshes.length};});
   assert.ok(marker.labelClearance>.119);assert.ok(Math.abs(marker.align)<1e-9);assert.deepEqual(marker.contact,marker.pred.position);assert.ok(Math.abs(marker.distance-marker.pred.distance)<1e-7);assert.equal(marker.meshes,34);evidence.push(marker);
   if(['1W','7I','SW'].includes(marker.club)){
    await page.screenshot({path:path.join(output,marker.club+'-normal.png')});await page.keyboard.press('KeyV');await page.clock.runFor(1800);
    await page.screenshot({path:path.join(output,marker.club+'-top.png')});await page.keyboard.press('KeyV');await page.clock.runFor(1800);
   }
   await page.keyboard.press('ArrowDown');
  }
  // Explicit isolated putting fixture for visual coverage only, never main round.
  await page.evaluate(()=>{const e=__golf,h=e.game.config.hole;e.game.ball.position={x:h.x,y:e.game.terrain.heightAt(h.x,h.z-5)+e.game.config.ballRadius,z:h.z-5};e.game.ball.velocity={x:0,y:0,z:0};e.game.shot.state='IDLE';e.game.resetAim();e.game.shot.beginShot();e.presentation.reset(e.game.ball);e.camera.recover(e.game.ball);e.refreshPrediction(true);});
  await page.clock.runFor(1800);const pt=await page.evaluate(()=>({club:__golf.game.snapshot().clubId,kind:__golf.prediction.kind,marker:__golf.targetView.predictionPosition,pred:__golf.prediction.position}));assert.equal(pt.club,'PT');assert.equal(pt.kind,'roll');assert.deepEqual(pt.marker,pt.pred);evidence.push(pt);
  await page.screenshot({path:path.join(output,'PT-normal.png')});await page.keyboard.press('KeyV');await page.clock.runFor(1800);await page.screenshot({path:path.join(output,'PT-top.png')});return evidence;
 });
 await check('top right-drag pan, orbit and smooth return preserve authoritative state',async()=>{
  await reset(page);await page.locator('canvas').focus();await page.keyboard.press('KeyV');await page.clock.runFor(1800);const before=await state(page);
  await page.mouse.move(850,400);await page.mouse.down({button:'right'});await page.mouse.move(1020,490,{steps:12});await page.mouse.up({button:'right'});await page.clock.runFor(1800);const pan=await state(page);
  assert.deepEqual(stable(pan),stable(before));assert.notDeepEqual(pan.camera.target,before.camera.target);
  await page.clock.runFor(1000);const held=await state(page);report.panDiagnostic={before,pan,held,manual:await page.evaluate(()=>__golf.camera.overviewManual)};save();assert.ok(Math.abs(held.camera.target[0]-pan.camera.target[0])<.1);
  await page.mouse.move(850,350);await page.mouse.down();await page.mouse.move(920,380,{steps:8});await page.mouse.up();await page.clock.runFor(500);const orbit=await state(page);assert.deepEqual(stable(orbit),stable(before));assert.notEqual(orbit.camera.alpha,pan.camera.alpha);
  await page.keyboard.press('KeyV');await page.clock.runFor(16);const first=await state(page);assert.ok(Math.abs(first.camera.beta-orbit.camera.beta)<.15);await page.clock.runFor(1800);const returned=await state(page);assert.deepEqual(stable(returned),stable(before));assert.equal(returned.mode,'behind');assert.ok(Math.abs(returned.camera.target[2]-returned.game.ball.position.z)<.01);return {before,pan,orbit,first,returned};
 });
 await check('left/right aim and reproducible calm/head/tail/cross wind markers',async()=>{
  const evidence=[];for(const [name,x,z]of [['calm',0,0],['head',0,-6],['tail',0,6],['cross',6,0]]){
   await reset(page);await page.evaluate(({x,z})=>{const e=__golf;e.game.wind=Object.freeze({enabled:true,speed:Math.hypot(x,z),direction:Math.atan2(x,z),x,z});e.refreshPrediction(true);},{x,z});
   await page.clock.runFor(300);await page.locator('canvas').focus();await page.keyboard.down('KeyD');await page.clock.runFor(350);await page.keyboard.up('KeyD');await page.clock.runFor(1800);await page.screenshot({path:path.join(output,name+'-right.png')});
   await page.keyboard.down('KeyA');await page.clock.runFor(700);await page.keyboard.up('KeyA');await page.clock.runFor(1800);await page.screenshot({path:path.join(output,name+'-left.png')});
   const m=await page.evaluate(()=>({wind:__golf.game.wind,ref:__golf.targetView.referencePosition,marker:__golf.targetView.predictionPosition,prediction:__golf.prediction}));assert.deepEqual(m.marker,m.prediction.position);evidence.push({name,...m});
  }return evidence;
 });
 await check('visible green guide, left/right heading and landing inspection after aiming then return',async()=>{
  await reset(page);await page.locator('canvas').focus();await page.clock.runFor(1800);
  await page.keyboard.down('KeyD');await page.clock.runFor(400);await page.keyboard.up('KeyD');await page.clock.runFor(1800);const right=await state(page);
  assert.ok(Math.abs(right.camera.alpha+Math.PI/2+right.game.shot.aim)<.01);await page.screenshot({path:path.join(output,'aim-right.png')});
  await page.keyboard.down('KeyA');await page.clock.runFor(800);await page.keyboard.up('KeyA');await page.clock.runFor(1800);const left=await state(page);
  assert.ok(left.game.shot.aim<right.game.shot.aim);assert.ok(Math.abs(left.camera.alpha+Math.PI/2+left.game.shot.aim)<.01);await page.screenshot({path:path.join(output,'aim-left.png')});
  await page.keyboard.press('KeyV');await page.clock.runFor(1800);const top=await state(page);await page.screenshot({path:path.join(output,'landing-inspection.png')});
  assert.ok(top.camera.radius<49);assert.ok(Math.hypot(top.camera.target[0]-top.prediction.position.x,top.camera.target[2]-top.prediction.position.z)<16);
  await page.keyboard.down('KeyD');await page.clock.runFor(600);await page.keyboard.up('KeyD');await page.clock.runFor(1800);const aimed=await state(page);
  assert.notDeepEqual(aimed.prediction.position,top.prediction.position);assert.notDeepEqual(aimed.camera.target,top.camera.target);assert.ok(aimed.camera.radius<49);await page.screenshot({path:path.join(output,'top-after-aim.png')});
  await page.keyboard.press('KeyV');await page.clock.runFor(1800);const returned=await state(page);await page.screenshot({path:path.join(output,'return-normal.png')});
  const visual=await page.evaluate(()=>{const e=__golf,v=e.targetView,line=v.positions.slice(64*3*12,64*4*12);return {normalLabels:v.labels.items.length,caption:v.labels.items[0].text,guideOrigin:[(line[0]+line[3])/2,(line[2]+line[5])/2],guideEnd:line[line.length-1],width:v.guideWidth,colour:Array.from(v.colors.slice(64*3*16,64*3*16+4)),angleRect:document.querySelector('[aria-label="Shot aim angle"]').getBoundingClientRect().toJSON(),estimate:document.querySelector('[aria-label="Shot distance estimate"]').textContent};});
  assert.equal(visual.normalLabels,1);assert.match(visual.caption,/^Land ≈ [0-9.]+ m$/);assert.ok(Math.hypot(...visual.guideOrigin)<1e-6);assert.ok(visual.guideEnd>50);assert.ok(visual.colour[1]>.9);assert.ok(visual.angleRect.width<=1);assert.equal(returned.game.shot.aim,aimed.game.shot.aim);assert.equal(returned.game.shot.clubId,aimed.game.shot.clubId);return {right,left,top,aimed,returned,visual};
 });
 await check('classic arrow inspection and Shift zoom preserve club; aim tracks again after manual Top View',async()=>{
  await reset(page);await page.locator('canvas').focus();await page.keyboard.press('Digit0');await page.clock.runFor(1800);const before=await state(page);
  await page.keyboard.down('ArrowRight');await page.clock.runFor(400);await page.keyboard.up('ArrowRight');await page.clock.runFor(300);const pan=await state(page);
  assert.deepEqual(stable(pan),stable(before));assert.notDeepEqual(pan.camera.target,before.camera.target);
  await page.keyboard.down('Shift');await page.keyboard.down('ArrowUp');await page.clock.runFor(300);await page.keyboard.up('ArrowUp');await page.keyboard.up('Shift');const zoom=await state(page);
  assert.deepEqual(stable(zoom),stable(before));assert.ok(zoom.camera.radius<before.camera.radius-5);await page.screenshot({path:path.join(output,'inspection-zoom.png')});
  await page.keyboard.press('ArrowUp');await page.clock.runFor(100);assert.equal(await page.getByLabel('Selected club',{exact:true}).textContent(),'6I');
  await page.keyboard.press('KeyV');await page.clock.runFor(1800);await page.keyboard.down('KeyD');await page.clock.runFor(500);await page.keyboard.up('KeyD');await page.clock.runFor(1800);const aimed=await state(page);assert.ok(Math.abs(aimed.camera.alpha+Math.PI/2+aimed.game.shot.aim)<.01);
  await page.keyboard.press('KeyV');await page.clock.runFor(1800);const reentered=await page.evaluate(()=>({manual:__golf.camera.overviewManual,camera:__golf.camera.camera.target.asArray(),prediction:__golf.prediction.position}));assert.equal(reentered.manual,false);assert.ok(Math.hypot(reentered.camera[0]-reentered.prediction.x,reentered.camera[2]-reentered.prediction.z)<16);return {before,pan,zoom,aimed,reentered};
 });
 await ctx.close();assert.equal(report.pageErrors.length,0);assert.equal(report.consoleErrors.length,0);
 }finally{await browser.close();save();}if(report.results.some(r=>r.status==='FAIL')||report.pageErrors.length||report.consoleErrors.length)process.exitCode=1;
}
main().catch(error=>{report.fatal=error.stack;save();console.error(error);process.exitCode=1;});
