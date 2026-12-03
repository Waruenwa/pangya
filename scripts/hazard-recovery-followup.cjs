/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-4');
fs.mkdirSync(output, { recursive: true });
const report = { target: 'http://localhost:3000/game', browser: '',
  isolation: 'new Chromium process and ephemeral context; no personal profile or CDP connection',
  results: [], consoleErrors: [], pageErrors: [], blockedRequests: [] };
const save = () => fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify(report, null, 2));

async function attachTelemetry(page) {
  // Read the existing React ref for this game's engine. This adds no production
  // hook and does not replace input handlers, rendering or physics.
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return false;
    const key = Object.keys(canvas).find(key => key.startsWith('__reactFiber'));
    for (let fiber = canvas[key]; fiber; fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
        const value = hook.memoizedState?.current;
        if (value?.game?.shot && value?.world?.scene) { window.__golfIntegrationEngine = value; return true; }
      }
    }
    return false;
  });
}

async function state(page) {
  return page.evaluate(() => {
    const e = window.__golfIntegrationEngine;
    return { ...e.game.snapshot(), elapsed: e.game.shot.elapsed,
      command: e.game.shot.lastCommand, ball: JSON.parse(JSON.stringify(e.game.ball)),
      camera: { alpha: e.camera.camera.alpha, beta: e.camera.camera.beta, radius: e.camera.camera.radius,
        target: e.camera.camera.target.asArray(), position: e.camera.camera.position.asArray() },
      arrow: { position: e.world.aim.position.asArray(), yaw: e.world.aim.rotation.y },
      loops: e.engine.activeRenderLoops.length,
      collision: e.game.physics.collisions ? { count: e.game.physics.collisions.count, last: e.game.physics.collisions.last,
        limitHits: e.game.physics.collisions.limitHits, colliders: e.game.registry.enabled.length,
        debugMeshes: e.world.scene.meshes.filter(mesh => mesh.name.startsWith('collision-debug-')).length } : null };
  });
}

async function check(name, action) {
  try {
    const evidence = await action(); report.results.push({ name, status: 'PASS', evidence });
    console.log(`PASS ${name}`);
  } catch (error) {
    report.results.push({ name, status: 'FAIL', error: error.stack });
    console.log(`FAIL ${name}: ${error.message}`);
  }
  save();
}

async function reset(page) {
  await page.getByRole('button', { name: /Reset game/ }).click({ force: true });
  await page.clock.runFor(64);
  assert.equal((await state(page)).status, 'IDLE');
}

async function settings(page) {
  const show = page.getByRole('button', { name: 'Show shot settings' });
  if (await show.count()) await show.click({ force: true });
}

async function beginTiming(page, milliseconds = 600) {
  await page.locator('canvas').focus();
  await page.keyboard.press('Space'); await page.clock.runFor(milliseconds);
  assert.equal((await state(page)).status, 'POWER');
  await page.keyboard.press('Space');
  assert.equal((await state(page)).status, 'ACCURACY');
}

async function launchFeedback(page, feedback = 'PERFECT', milliseconds = 600) {
  await beginTiming(page, milliseconds);
  let timing;
  for (let i = 0; i < 240; i++) {
    timing = await state(page);
    if (timing.feedback === feedback) break;
    await page.clock.runFor(16);
  }
  assert.equal(timing.feedback, feedback, 'cursor must reach the requested feedback band');
  await page.keyboard.press('Space');
  const launched = await state(page);
  assert.equal(launched.status, 'BALL_MOVING');
  assert.equal(launched.feedback, feedback);
  await page.clock.runFor(64);
  assert.equal(await page.getByLabel('Accuracy feedback').textContent(), feedback);
  return launched;
}

async function settle(page) {
  let result;
  for (let i = 0; i < 60; i++) {
    result = await state(page);
    if (!result.ball.moving) return result;
    await page.clock.runFor(1000);
  }
  throw new Error('Ball did not settle in 60 simulated seconds');
}

async function restrictToGame(context) {
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    const allowed = url.origin === 'http://localhost:3000' &&
      (request.isNavigationRequest() ? url.pathname === '/game' :
        url.pathname === '/game' || url.pathname.startsWith('/_next/') ||
        url.pathname.startsWith('/__nextjs_font/') || url.pathname === '/favicon.ico');
    if (allowed) return route.continue();
    report.blockedRequests.push(request.url()); return route.abort();
  });
}

async function lieFixture(page,x,z){
 await reset(page);
 await page.evaluate(({x,z})=>{const e=window.__golfIntegrationEngine,g=e.game,r=g.config.ballRadius,t=g.terrain;let qx=x,qz=z;
  for(let i=0;i<4;i++){const n=t.normalAt(qx,qz);qx=x-r*n.x;qz=z-r*n.z;}
  Object.assign(g.ball.position,{x,y:t.heightAt(qx,qz)+r*t.normalAt(qx,qz).y,z});e.presentation.reset(g.ball);e.publish();
 },{x,z});await page.clock.runFor(32);
}
async function calmAndSpin(page,vertical=0,horizontal=0){
 await settings(page);const wind=page.getByRole('button',{name:'Wind ON',exact:true});if(await wind.count())await wind.click();
 for(const [axis,value] of [['Top / Back',vertical],['Sidespin',horizontal]]){
  const button=page.getByRole('button',{name:`${value<0?'Decrease':'Increase'} ${axis}`,exact:true});
  for(let i=0;i<Math.round(Math.abs(value)*10);i++)await button.click();
 }
 const hide=page.getByRole('button',{name:'Hide shot settings'});if(await hide.count())await hide.click();
 await page.clock.runFor(32);
}
async function traceShot(page,max=1000){
 const samples=[];let firstLanding=null;
 for(let i=0;i<max;i++){await page.clock.runFor(32);const s=await state(page);
  samples.push({p:s.ball.position,v:s.ball.velocity,spin:s.ball.spin,surface:s.surface,motion:s.ball.motionState});
  if(!firstLanding&&['BOUNCING','ROLLING'].includes(s.ball.motionState))firstLanding=s;
  if(!s.ball.moving)return {firstLanding,final:s,samples};
 }
 throw new Error('Shot did not settle in 32 simulated seconds');
}
async function aimKey(page,angle){await page.locator('canvas').focus();await page.keyboard.down(angle<0?'KeyA':'KeyD');await page.clock.runFor(Math.abs(angle)/.8*1000);await page.keyboard.up(angle<0?'KeyA':'KeyD');await page.clock.runFor(32);}
async function waitHazard(page, type) {
 for(let i=0;i<1200;i++){
  const s=await state(page);if(s.hazard&&!s.hazard.recovered){assert.equal(s.hazard.type,type);await page.clock.runFor(64);return state(page);}
  if(!s.ball.moving)throw new Error('Shot settled without requested hazard');
  await page.clock.runFor(16);
 }
 throw new Error('No hazard within 19 simulated seconds');
}
async function recovered(page) {
 const s=await settle(page);assert.equal(s.status,'IDLE');assert.equal(s.hazard?.phase,'RECOVERED');
 assert.deepEqual(s.ball.velocity,{x:0,y:0,z:0});assert.deepEqual(s.ball.spin,{vertical:0,horizontal:0});
 assert.equal(s.controlsLocked,false);assert.equal(s.power,0);assert.equal(s.accuracy,0);
 const support=await page.evaluate(()=>{
  const e=window.__golfIntegrationEngine,g=e.game,t=g.terrain,r=g.config.ballRadius,p=g.ball.position;let x=p.x,z=p.z;
  for(let i=0;i<4;i++){const n=t.normalAt(x,z);x=p.x-r*n.x;z=p.z-r*n.z;}
  return Math.abs(p.y-t.heightAt(x,z)-r*t.normalAt(x,z).y);
 });assert.ok(support<1e-7);return {...s,supportError:support};
}
async function pointAim(page, angle) { const current=(await state(page)).aimAngle;let delta=Math.atan2(Math.sin(angle-current),Math.cos(angle-current));await aimKey(page,delta); }
async function injectMoving(page, options) {
 return page.evaluate(options=>{
  const e=window.__golfIntegrationEngine,g=e.game;g.executeShot({version:1,clubId:'iron',power:.1,accuracy:0,aimAngle:0,spin:{vertical:0,horizontal:0}});
  Object.assign(g.ball.position,options.position);Object.assign(g.ball.velocity,options.velocity);g.ball.motionState=options.motion??'AIRBORNE';g.ball.moving=true;e.presentation.reset(g.ball);e.publish();
  return {saved:structuredClone(g.hazardRules.lastShot),method:'legal launch followed by explicitly controlled moving-state fixture'};
 },options);
}
async function main(){
const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);const page=await context.newPage();page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});page.on('pageerror',e=>report.pageErrors.push(e.stack));
try{
await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
await check('supported lip lie is restored after hazard and accepts real aim/gauge input',async()=>{
 await lieFixture(page,0,69.1);await calmAndSpin(page);const weak=await launchFeedback(page,'PERFECT',112);const lip=await settle(page);assert.equal(lip.ball.holeState,'RESTING_AT_LIP');assert.ok(Math.hypot(lip.ball.position.x,lip.ball.position.z-70)<.55,'fixture must rest on inner lip support');
 await pointAim(page,Math.PI/2);const next=await launchFeedback(page,'PERFECT',240);
 const saved=await page.evaluate(()=>{const e=window.__golfIntegrationEngine,g=e.game;const saved=structuredClone(g.hazardRules.lastShot);Object.assign(g.ball.position,{x:12,y:.6,z:-6});Object.assign(g.ball.velocity,{x:0,y:-20,z:0});g.ball.motionState='AIRBORNE';e.presentation.reset(g.ball);return saved;});
 await waitHazard(page,'WATER');const after=await settle(page);assert.equal(after.strokes,3);assert.deepEqual(after.ball.position,lip.ball.position);assert.equal(after.ball.holeState,'RESTING_AT_LIP');assert.equal(after.controlsLocked,false);
 await page.clock.runFor(1000);assert.deepEqual((await state(page)).ball.position,lip.ball.position);
 await page.getByRole('button',{name:'Aim right',exact:true}).click();assert.ok((await state(page)).aimAngle>after.aimAngle);await page.locator('canvas').focus();await page.keyboard.press('Space');assert.equal((await state(page)).status,'POWER');
 await page.screenshot({path:path.join(output,'lip-recovered.png')});return {method:'controlled initial green lie; actual weak putt, next shot and post-recovery UI; explicit injected water entry after second legal launch',weak:weak.command,lip:lip.ball,next:next.command,saved,after};
});
await check('corrupt saved lie falls back to tee while preserving score',async()=>{
 await reset(page);await calmAndSpin(page);await pointAim(page,2.03);const launch=await launchFeedback(page,'PERFECT',420);await page.evaluate(()=>{window.__golfIntegrationEngine.game.hazardRules.lastShot.position={x:NaN,y:Infinity,z:0};});await waitHazard(page,'WATER');const result=await recovered(page);assert.deepEqual(result.ball.position,{x:0,y:.22,z:0});assert.equal(result.strokes,2);return {method:'actual tee shot plus explicit saved-snapshot corruption fixture',command:launch.command,result};
});
await check('normal tee recovery still restores contact and gauge after lip support extension',async()=>{
 await reset(page);await calmAndSpin(page);await pointAim(page,2.03);const launch=await launchFeedback(page,'PERFECT',420);await waitHazard(page,'WATER');const result=await recovered(page);assert.equal(result.strokes,2);assert.deepEqual(result.ball.position,{x:0,y:.22,z:0});assert.equal(result.loops,1);return {method:'actual tee aim and three-Space input',command:launch.command,result};
});
assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);
}finally{save();await context.close();await browser.close();}if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
