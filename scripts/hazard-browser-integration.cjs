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
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);
 let page=await context.newPage(),liveContext;page.setDefaultTimeout(10000);
 const errors=p=>{p.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});p.on('pageerror',e=>report.pageErrors.push(e.stack));};errors(page);
 try{
  await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
  await check('shared water surface, terrain shore and white playable-boundary stakes render',async()=>{
   const data=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {visual:e.world.course.hazardData,simulation:e.game.hazardRegistry.data,meshes:e.world.scene.meshes.length,loops:e.engine.activeRenderLoops.length};});
   assert.deepEqual(data.visual,data.simulation);assert.equal(data.loops,1);assert.ok(data.meshes<=16);
   await page.evaluate(()=>{const e=window.__golfIntegrationEngine,c=e.camera.camera;c.alpha=-2;c.beta=.8;c.radius=25;c.target.set(10,0,-6);e.world.scene.render();});
   await page.screenshot({path:path.join(output,'water-and-shore.png')});await reset(page);return {method:'actual Babylon scene; controlled overview camera',...data};
  });
  let waterStart;
  await check('actual tee shot enters water, shows penalty +1 and preserves shot stroke',async()=>{
   await calmAndSpin(page);await pointAim(page,2.03);waterStart=await state(page);const launch=await launchFeedback(page,'PERFECT',420);const hazard=await waitHazard(page,'WATER');
   assert.equal(hazard.strokes,2);assert.equal(hazard.status,'WATER_HAZARD');const text=await page.getByLabel('Hazard notification').textContent();assert.ok(text.includes('WATER HAZARD')&&text.includes('PENALTY +1'));
   await page.screenshot({path:path.join(output,'water-penalty.png')});await page.setViewportSize({width:1280,height:720});await page.clock.runFor(32);await page.screenshot({path:path.join(output,'water-penalty-1280.png')});await page.setViewportSize({width:1440,height:900});await page.clock.runFor(32);return {method:'actual A/D and three-Space gauge from unchanged tee',command:launch.command,hazard,text};
  });
  await check('water recovery restores previous lie, contact, camera and idle gauge exactly once',async()=>{
   const result=await recovered(page);assert.deepEqual(result.ball.position,waterStart.ball.position);assert.equal(result.strokes,2);assert.equal(result.recoveryVersion,1);
   assert.ok(Math.hypot(result.camera.target[0]-result.ball.position.x,result.camera.target[2]-result.ball.position.z)<.1);
   const text=await page.getByLabel('Hazard notification').textContent();assert.ok(text.includes('Ball recovered'));
   await page.screenshot({path:path.join(output,'ball-recovered.png')});await page.clock.runFor(300);assert.equal((await state(page)).strokes,2);return result;
  });
  await check('second real water shot adds only its shot and penalty, total four',async()=>{
   const launch=await launchFeedback(page,'PERFECT',420);await waitHazard(page,'WATER');const result=await recovered(page);assert.equal(result.strokes,4);assert.equal(result.shotId,2);assert.equal(result.recoveryVersion,2);
   return {method:'actual next shot after recovery, no reset/reposition',command:launch.command,result};
  });
  for(const [name,total] of [['first real OB shot after water',6],['second real OB shot',8]])await check(name,async()=>{
   await pointAim(page,Math.PI/2);const launch=await launchFeedback(page,'PERFECT',1184);const hazard=await waitHazard(page,'OB');
   assert.equal(hazard.status,'OUT_OF_BOUNDS');assert.equal(hazard.strokes,total);assert.ok((await page.getByLabel('Hazard notification').textContent()).includes('OUT OF BOUNDS'));
   await page.screenshot({path:path.join(output,`ob-${total}.png`)});const result=await recovered(page);assert.equal(result.strokes,total);return {method:'actual aim and full-power gauge input, no reset/reposition',command:launch.command,hazard,result};
  });
  await check('next gauge/aim input works after OB without clearing score',async()=>{
   await pointAim(page,0);const before=await state(page);assert.equal(before.strokes,8);await beginTiming(page,48);const s=await state(page);assert.equal(s.status,'ACCURACY');assert.equal(s.strokes,8);await reset(page);return s;
  });
  await check('actual iron shot flies over water and lands without penalty',async()=>{
   await calmAndSpin(page);await pointAim(page,2.03);const launch=await launchFeedback(page,'PERFECT',840);let over=false;const trace=[];
   for(let i=0;i<500;i++){await page.clock.runFor(32);const s=await state(page);trace.push({p:s.ball.position,status:s.status,strokes:s.strokes});const p=s.ball.position;if(((p.x-12)/4)**2+((p.z+6)/5)**2<1&&p.y>1)over=true;assert.equal(s.hazard,null);if(!s.ball.moving)break;}
   assert.equal(over,true);assert.equal((await state(page)).strokes,1);return {method:'actual tee input and uninterrupted overflight',command:launch.command,trace};
  });
  await check('controlled rolling entry descends shared shore and returns to that lie',async()=>{
   await lieFixture(page,7,-6);await calmAndSpin(page);const initial=await state(page);
   const fixture=await injectMoving(page,{position:initial.ball.position,velocity:{x:5,y:0,z:0},motion:'ROLLING'});
   const hazard=await waitHazard(page,'WATER');const result=await recovered(page);assert.equal(result.strokes,2);assert.deepEqual(result.ball.position,initial.ball.position);return {fixture,hazard,result};
  });
  await check('fourth-stroke hazard recovers to latest non-tee lie and keeps total five',async()=>{
   await lieFixture(page,7,-6);await calmAndSpin(page);await page.evaluate(()=>{const e=window.__golfIntegrationEngine;e.game.shot.strokes=3;e.publish();});
   await pointAim(page,Math.PI/2);const initial=await state(page);const launch=await launchFeedback(page,'PERFECT',240);await waitHazard(page,'WATER');const result=await recovered(page);
   assert.equal(result.strokes,5);assert.deepEqual(result.ball.position,initial.ball.position);
   assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.game.hazardRules.lastShot.shotNumber),4);
   return {method:'controlled starting lie and prior score=3; actual fourth-stroke gauge shot',command:launch.command,result};
  });
  await check('airborne OB warning clears when ball returns before landing, with no penalty',async()=>{
   await reset(page);await calmAndSpin(page);const fixture=await injectMoving(page,{position:{x:70.8,y:3,z:0},velocity:{x:-8,y:0,z:0}});
   assert.equal((await state(page)).obWarning,true);await page.clock.runFor(160);assert.equal((await state(page)).hazard,null);const result=await settle(page);assert.equal(result.strokes,1);assert.equal(result.hazard,null);return {fixture,result};
  });
  await check('high-speed descending sphere cannot tunnel through water',async()=>{
   await reset(page);await calmAndSpin(page);const fixture=await injectMoving(page,{position:{x:12,y:2,z:-6},velocity:{x:0,y:-2000,z:0}});
   await page.clock.runFor(16);const hazard=await waitHazard(page,'WATER');assert.equal(hazard.strokes,2);const result=await recovered(page);return {fixture,hazard,result};
  });
  await check('airborne world safety limit forces one OB recovery',async()=>{
   await reset(page);await calmAndSpin(page);const fixture=await injectMoving(page,{position:{x:249,y:20,z:0},velocity:{x:2000,y:0,z:0}});
   await page.clock.runFor(16);const hazard=await waitHazard(page,'OB');assert.equal(hazard.hazard.reason,'WORLD_SAFETY');const result=await recovered(page);assert.equal(result.strokes,2);return {fixture,hazard,result};
  });
  await check('actual wind and spin remain active, then recovery clears active motion',async()=>{
   await reset(page);await calmAndSpin(page,.2,.2);await settings(page);await page.getByRole('button',{name:'Wind OFF',exact:true}).click();await page.getByRole('button',{name:'Hide shot settings'}).click();await pointAim(page,2.03);
   const launch=await launchFeedback(page,'PERFECT',420);assert.ok(Math.abs(launch.ball.wind.x)>0);assert.ok(launch.ball.spin.vertical>0);await waitHazard(page,'WATER');const result=await recovered(page);assert.equal(result.wind.enabled,true);assert.equal(result.spin.vertical,.2);return {method:'actual settings/aim/gauge UI',command:launch.command,result};
  });
  await check('reset during hazard hold cancels old event, recovery and score',async()=>{
   await reset(page);await calmAndSpin(page);await pointAim(page,2.03);await launchFeedback(page,'PERFECT',420);await waitHazard(page,'WATER');await reset(page);await page.clock.runFor(1500);
   const s=await state(page);assert.equal(s.strokes,0);assert.equal(s.hazard,null);assert.equal(s.recoveryVersion,0);assert.equal(s.status,'IDLE');return s;
  });
  await check('notification expires without blocking the gauge or creating render loops',async()=>{
   await reset(page);await calmAndSpin(page);await pointAim(page,2.03);await launchFeedback(page,'PERFECT',420);await waitHazard(page,'WATER');await recovered(page);await page.clock.runFor(3200);
   assert.equal(await page.getByLabel('Hazard notification').count(),0);const s=await state(page);assert.equal(s.loops,1);assert.equal(s.strokes,2);return s;
  });
  await check('debug exposes measured hazard cost and shares existing debug lifecycle',async()=>{
   await reset(page);await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.clock.runFor(600);const text=await page.getByLabel('Rendering performance').textContent();assert.ok(text.includes('HAZARD CCD'));
   await page.screenshot({path:path.join(output,'hazard-debug.png')});await page.getByRole('button',{name:'FPS ON',exact:true}).click();return {text,loops:(await state(page)).loops};
  });
  await page.close();liveContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(liveContext);page=await liveContext.newPage();errors(page);
  await page.goto(report.target);await attachTelemetry(page);await page.bringToFront();await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await new Promise(r=>setTimeout(r,3000));
  await check('real-time performance, physics/hazard cost and console',async()=>{
   const samples=[];for(let run=0;run<3;run++){await page.bringToFront();samples.push(await page.evaluate(()=>new Promise(resolve=>{
    const frames=[];let last=performance.now();function frame(now){frames.push(now-last);last=now;if(frames.length<180)return requestAnimationFrame(frame);const e=window.__golfIntegrationEngine,sorted=[...frames].sort((a,b)=>a-b);resolve({fps:1000/(frames.reduce((a,b)=>a+b,0)/frames.length),p95:sorted[Math.floor(sorted.length*.95)],drawCalls:e.instrumentation.drawCallsCounter.current,loops:e.engine.activeRenderLoops.length,triangles:e.world.scene.getActiveIndices()/3,visible:document.visibilityState,focused:document.hasFocus()});}requestAnimationFrame(frame);
   })));}
   const costs=await page.evaluate(()=>{
    const e=window.__golfIntegrationEngine,g=e.game,c=g.config;g.reset();g.executeShot({version:1,clubId:'iron',power:.565,accuracy:0,aimAngle:.02,spin:{vertical:0,horizontal:0}});
    const ticks=[];for(let i=0;i<7200&&g.ball.moving;i++){const s=performance.now();g.physics.step(g.ball,c.fixedStep);ticks.push(performance.now()-s);}g.reset();g.setWindEnabled(false);
    g.executeShot({version:1,clubId:'iron',power:.35,accuracy:0,aimAngle:2.03,spin:{vertical:0,horizontal:0}});
    const detector=g.hazards,original=detector.sweep,hazard=[],authoritative=[];detector.sweep=function(...args){const t=performance.now();const r=original.apply(this,args);hazard.push(performance.now()-t);return r;};
    for(let i=0;i<7200&&g.ball.moving;i++){const t=performance.now();g.advance(c.fixedStep);authoritative.push(performance.now()-t);}detector.sweep=original;
    const stats=a=>{const sorted=[...a].sort((a,b)=>a-b);return {mean:a.reduce((a,b)=>a+b,0)/a.length,p95:sorted[Math.floor(sorted.length*.95)],count:a.length};};g.reset();e.presentation.reset(g.ball);
    return {physics:stats(ticks),hazard:stats(hazard),authoritative:stats(authoritative)};
   });
   assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);assert.ok(samples.every(s=>s.loops===1&&s.focused&&s.visible==='visible'));assert.ok(samples.reduce((sum,s)=>sum+s.fps,0)/samples.length>=50,'severe FPS regression');assert.ok(samples.every(s=>s.p95<40),'severe frame-time regression');await page.screenshot({path:path.join(output,'performance.png')});return {samples,costs};
  });
 }finally{save();await liveContext?.close();await context.close();await browser.close();}
 if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
