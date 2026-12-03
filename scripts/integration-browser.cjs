/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-5/e2e');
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
  await page.evaluate(() => window.__golfIntegrationEngine.golfer?.ready);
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
      (request.isNavigationRequest() ? ['/game','/'].includes(url.pathname) :
        url.pathname === '/game' || url.pathname === '/' || url.pathname.endsWith('.svg') || url.pathname.startsWith('/_next/') ||
        url.pathname.startsWith('/__nextjs_font/') || ['/assets/characters/golfer_male_01.glb','/assets/clubs/driver_01.glb'].includes(url.pathname) || url.pathname === '/favicon.ico');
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
async function pointAim(page,angle){const s=await state(page);await aimKey(page,Math.atan2(Math.sin(angle-s.aimAngle),Math.cos(angle-s.aimAngle)));}
async function play(page,power,angle){await pointAim(page,angle);return launchFeedback(page,'PERFECT',Math.max(8,power*1200-16));}
async function planNext(page,putting){
 return page.evaluate(putting=>{
  const e=window.__golfIntegrationEngine,g=e.game,c=g.config,origin=structuredClone(g.ball),clone=new g.constructor(c);
  const aim=Math.atan2(c.hole.x-origin.position.x,c.hole.z-origin.position.z),distance=g.snapshot().distance;
  const estimate=Math.max(.02,Math.min(1,(Math.sqrt(2*c.rollingFriction*c.surfaces.green.rolling*distance)-c.minPuttSpeed)/(c.maxPuttSpeed-c.minPuttSpeed)));
  const powers=putting?[...new Set([estimate,...Array.from({length:21},(_,i)=>Math.max(.01,Math.min(1,estimate+(i-10)*.025)))])]:Array.from({length:23},(_,i)=>.04+i*.035);
  const offsets=putting?[0,-.04,.04,-.08,.08,-.12,.12,-.2,.2]:[0,-.1,.1,-.2,.2,-.35,.35];let best=null,trials=0;
  for(const offset of offsets)for(const power of powers){clone.reset();clone.ball=structuredClone(origin);clone.wind=g.wind;
   const angle=Math.atan2(Math.sin(aim+offset),Math.cos(aim+offset)),command={...g.shot.command(origin),power,accuracy:0,aimAngle:angle,spin:{vertical:0,horizontal:0}};
   if(!clone.executeShot(command))continue;for(let i=0;i<7200&&clone.ball.moving;i++)clone.advance(c.fixedStep);trials++;
   const s=clone.snapshot(),bad=clone.hazardRules.events.length||clone.ball.moving;
   const score=bad?1e6:putting?(clone.ball.holed?-100:s.distance):clone.ball.holed?1e5:s.surface==='green'?Math.abs(s.distance-3):100+s.distance;
   if(!best||score<best.score)best={power,angle,putting,score,predicted:{position:structuredClone(clone.ball.position),surface:s.surface,holed:clone.ball.holed,distance:s.distance},trials};
   if(putting&&clone.ball.holed)return {...best,trials};
  }return {...best,trials};
 },putting);
}
async function finishHole(page){
 const shots=[];
 for(let i=0;i<10;i++){
  const before=await state(page);if(before.ball.holed)return shots;
  const plan=await planNext(page,before.surface==='green');assert.ok(plan.score<1e5,'offline test planner must find a safe shot');
  const launch=await play(page,plan.power,plan.angle);const after=await settle(page);
  shots.push({method:'test-only offline trajectory search, then actual A/D and three-Space input; live ball is never repositioned',plan,command:launch.command,before:before.ball,after:after.ball,strokes:after.strokes,surface:after.surface});
 }
 assert.equal((await state(page)).status,'HOLE_COMPLETE','hole must finish within ten further shots');return shots;
}
async function pump(page, predicate) {
 for(let i=0;i<150;i++){if(await page.evaluate(predicate))return;await page.clock.runFor(64);await new Promise(r=>setTimeout(r,40));}
 throw new Error('Local route transition did not finish while pumping the virtual clock');
}
async function attachAfterTransition(page){
 await pump(page,()=>{const canvas=document.querySelector('canvas');if(!canvas)return false;const key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber'));
 for(let fiber=canvas[key];fiber;fiber=fiber.return)for(let hook=fiber.memoizedState;hook&&typeof hook==='object';hook=hook.next){const value=hook.memoizedState?.current;if(value?.game?.shot&&value?.world?.scene&&!value.disposed){window.__golfIntegrationEngine=value;return true;}}
 return false;});
 await page.evaluate(() => window.__golfIntegrationEngine.golfer.ready);
}
async function main(){
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});page.on('pageerror',e=>report.pageErrors.push(e.stack));
 try{
  await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
  await check('course metadata and HUD load successfully with one loop',async()=>{const s=await state(page);assert.equal(s.courseId,'clover-meadow');assert.equal(s.loops,1);assert.equal(s.par,3);return s;});
  await check('Scenario A: uninterrupted tee to fairway, green, putting and completion',async()=>{
   await reset(page);await calmAndSpin(page);const first=await play(page,.45,-.15);const fairway=await settle(page);assert.equal(fairway.surface,'fairway');
   const continuation=await finishHole(page);const end=await state(page);assert.equal(end.status,'HOLE_COMPLETE');assert.ok(continuation.some(s=>['PT','putter'].includes(s.command.clubId)));
   assert.equal(end.strokes,1+continuation.length);await page.screenshot({path:path.join(output,'scenario-a-complete.png')});return {method:'all live shots use real input from the tee; no state injection/reset between shots',first:first.command,fairway:fairway.ball,continuation,end};
  });
  await check('Scenario B: actual tee rock hit, stop, subsequent shots and completion',async()=>{
   await reset(page);await calmAndSpin(page);const first=await play(page,.37,.28);const hit=await settle(page);assert.equal(hit.collision.last?.id,'rock_01');
   const continuation=await finishHole(page);const end=await state(page);assert.equal(end.status,'HOLE_COMPLETE');assert.equal(end.strokes,1+continuation.length);return {method:'all actual input from tee through rock hit and completion',first:first.command,hit,continuation,end};
  });
  await check('Scenario C: tee water, one penalty/recovery, play onward to completion',async()=>{
   await reset(page);await calmAndSpin(page);const failed=await play(page,.35,2.03);let hazard;
   for(let i=0;i<1200;i++){const s=await state(page);if(s.status==='WATER_HAZARD'){hazard=s;break;}await page.clock.runFor(16);}assert.ok(hazard);
   await page.clock.runFor(64);assert.equal(await page.getByRole('button',{name:'Aim right',exact:true}).isDisabled(),true);
   const recovered=await settle(page);assert.equal(recovered.strokes,2);assert.deepEqual(recovered.ball.position,{x:0,y:.22,z:0});
   const first=await play(page,.45,-.15);await settle(page);const continuation=await finishHole(page);const end=await state(page);
   assert.equal(end.status,'HOLE_COMPLETE');assert.equal(end.strokes,3+continuation.length);assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.game.hazardRules.events.length),1);
   await page.screenshot({path:path.join(output,'scenario-c-complete.png')});return {method:'actual input from tee, no live repositioning or reset after hazard',failed:failed.command,hazard,recovered,first:first.command,continuation,end};
  });
  await check('Scenario D: controlled initial sloping green, actual side putt/miss, subsequent putts and completion',async()=>{
   await lieFixture(page,-6,65);await calmAndSpin(page);const normal=await page.evaluate(()=>window.__golfIntegrationEngine.game.terrain.normalAt(-6,65));
   const angle=Math.atan2(normal.x,normal.z)+Math.PI/2,before=await state(page);const first=await play(page,.18,Math.atan2(Math.sin(angle),Math.cos(angle)));const miss=await settle(page);assert.equal(miss.ball.holed,false);
   const dx=miss.ball.position.x-before.ball.position.x,dz=miss.ball.position.z-before.ball.position.z,h=first.ball.heading,forward=dx*h.x+dz*h.z;
   const curve=Math.hypot(dx-forward*h.x,dz-forward*h.z);assert.ok(curve>.02);
   const continuation=await finishHole(page);const end=await state(page);assert.equal(end.status,'HOLE_COMPLETE');assert.equal(end.strokes,1+continuation.length);
   return {method:'one explicit starting lie fixture; all subsequent live gameplay is actual input without reset/reposition',before:before.ball,first:first.command,curve,miss:miss.ball,continuation,end};
  });
  for(const band of ['PERFECT','GREAT','GOOD','MISS'])await check(`actual unified gauge ${band} timing`,async()=>{await reset(page);await calmAndSpin(page);const launch=await launchFeedback(page,band,420);assert.equal(launch.feedback,band);await settle(page);return {command:launch.command,feedback:launch.feedback};});
  for(const lie of [{surface:'fairway',x:0,z:25},{surface:'rough',x:35,z:30},{surface:'bunker',x:-11,z:48}])await check(`actual shot from controlled ${lie.surface} lie`,async()=>{
   await lieFixture(page,lie.x,lie.z);await calmAndSpin(page);const before=await state(page);assert.equal(before.surface,lie.surface);const launch=await play(page,.3,0);const end=await settle(page);assert.equal(end.ball.moving,false);return {method:'controlled initial lie; actual gauge/aim shot',before:before.lie,command:launch.command,end:end.ball};
  });
  for(const spin of [{v:.8,h:0},{v:-.8,h:0},{v:0,h:-.8},{v:0,h:.8}])await check(`actual spin settings V=${spin.v} H=${spin.h}`,async()=>{
   await reset(page);await calmAndSpin(page,spin.v,spin.h);const launch=await play(page,.4,-.15);assert.equal(launch.command.spin.vertical,spin.v);assert.equal(launch.command.spin.horizontal,spin.h);const trace=await traceShot(page);return {method:'actual settings/aim/gauge input',command:launch.command,landing:trace.firstLanding,final:trace.final.ball};
  });
  await check('reset during active gauge, flight, recovery and completion retains one loop',async()=>{
   const states=[];for(const phase of ['POWER','ACCURACY','BALL_MOVING','WATER_HAZARD']){
    await reset(page);await calmAndSpin(page);if(phase==='POWER'){await page.locator('canvas').focus();await page.keyboard.press('Space');}
    else if(phase==='ACCURACY')await beginTiming(page,100);
    else if(phase==='BALL_MOVING')await play(page,.5,-.15);
    else{await play(page,.35,2.03);for(let i=0;i<1200&&(await state(page)).status!=='WATER_HAZARD';i++)await page.clock.runFor(16);}
    assert.equal((await state(page)).status,phase);await reset(page);const s=await state(page);assert.equal(s.status,'IDLE');assert.equal(s.strokes,0);assert.equal(s.loops,1);states.push(phase);
   }return states;
  });
  await check('debug toggles and viewport changes leave mesh/material counts bounded',async()=>{
   await reset(page);await settings(page);const counts=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {mesh:e.world.scene.meshes.length,material:e.world.scene.materials.length};});
   for(let i=0;i<4;i++){await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.getByRole('button',{name:'Colliders OFF',exact:true}).click();await page.clock.runFor(300);await page.getByRole('button',{name:'FPS ON',exact:true}).click();await page.getByRole('button',{name:'Colliders ON',exact:true}).click();}
   const after=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {mesh:e.world.scene.meshes.length,material:e.world.scene.materials.length};});assert.deepEqual(after,counts);
   await page.setViewportSize({width:1280,height:720});await page.clock.runFor(100);await page.screenshot({path:path.join(output,'hud-1280.png')});await page.setViewportSize({width:1440,height:900});return {counts,after};
  });
  // Actual App Router transitions unmount/remount GameCanvas, not DOM deletion
  // or page reload. Only the local app's own router context is inspected.
  await check('actual React Activity teardown/reconnect disposes old engine and restores debug preferences',async()=>{
   const evidence=[];await settings(page);
   await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.getByRole('button',{name:'Colliders OFF',exact:true}).click();
   for(let i=0;i<4;i++){
    await page.evaluate(()=>{const canvas=document.querySelector('canvas'),key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber'));let router;
     for(let fiber=canvas[key];fiber;fiber=fiber.return){const value=fiber.memoizedProps?.value;if(value&&typeof value.push==='function'&&typeof value.refresh==='function'){router=value;break;}}
     if(!router)throw new Error('Local App Router context unavailable');window.__integrationRouter=router;window.__oldIntegrationEngine=window.__golfIntegrationEngine;router.push('/');});
    await page.clock.runFor(200);await pump(page,()=>window.__oldIntegrationEngine.disposed&&location.pathname==='/');
    const disposed=await page.evaluate(()=>{const e=window.__oldIntegrationEngine;return {disposed:e.disposed,loops:e.engine.activeRenderLoops.length,sceneDisposed:e.world.scene.isDisposed,cachedCanvases:document.querySelectorAll('canvas').length,visibleCanvases:[...document.querySelectorAll('canvas')].filter(c=>c.getBoundingClientRect().width>0).length};});assert.equal(disposed.disposed,true);assert.equal(disposed.loops,0);assert.equal(disposed.sceneDisposed,true);assert.equal(disposed.visibleCanvases,0);
    await page.evaluate(()=>window.__integrationRouter.push('/game'));await page.clock.runFor(300);await attachAfterTransition(page);await page.clock.runFor(400);const current=await state(page);assert.equal(current.loops,1);assert.equal(current.strokes,0);const preferences=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {debug:e.debugEnabled,collision:e.collisionDebugEnabled,holeLines:e.holeView.lines.length};});assert.equal(preferences.debug,true);assert.equal(preferences.collision,true);assert.ok(preferences.holeLines>0);evidence.push({...disposed,preferences});await page.evaluate(()=>{window.__oldIntegrationEngine=null;});
   }await page.getByRole('button',{name:'FPS ON',exact:true}).click();await page.getByRole('button',{name:'Colliders ON',exact:true}).click();return {method:'four actual App Router round trips; Next Activity retains hidden DOM but disconnects/reconnects React effects; GPU cleanup and preference restore observed',evidence};
  });
  await check('owned-page retained JS heap after repeated reset/debug cycles',async()=>{
   const cdp=await context.newCDPSession(page),samples=[];
   for(let run=0;run<4;run++){for(let i=0;i<8;i++)await reset(page);await cdp.send('HeapProfiler.collectGarbage');samples.push(await cdp.send('Runtime.getHeapUsage'));}
   await cdp.detach();const spread=Math.max(...samples.slice(1).map(s=>s.usedSize))-Math.min(...samples.slice(1).map(s=>s.usedSize));assert.ok(spread<10*1024*1024,'retained heap should remain bounded after warmup');
   return {method:'CDP session only to this newly-created test page; forced GC, four samples after eight actual resets each',samples,postWarmupSpreadBytes:spread,nativeGpuMemory:'NOT TESTED'};
  });
  await check('console and final active loop',async()=>{assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);assert.equal((await state(page)).loops,1);return {consoleErrors:report.consoleErrors,pageErrors:report.pageErrors};});
 }finally{save();await context.close();await browser.close();}
 if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
