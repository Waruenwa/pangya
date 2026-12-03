/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-5/profile-before');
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
async function main(){
const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);const page=await context.newPage();page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});page.on('pageerror',e=>report.pageErrors.push(e.stack));
try{await page.goto(report.target);await attachTelemetry(page);await page.bringToFront();await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.waitForTimeout(3000);
for(const mode of ['idle','orbit','flight','slope','obstacle','lip','flagstick','water','continuous','reset'])await check(mode,async()=>{
await page.bringToFront();return page.evaluate(mode=>new Promise(resolve=>{
const e=window.__golfIntegrationEngine,g=e.game,c=g.config;
const command=(power=.565,aimAngle=.02,clubId='iron')=>({version:1,clubId,power,accuracy:0,aimAngle,spin:{vertical:0,horizontal:0}});
const setup=()=>{g.reset();g.setWindEnabled(false);if(['flight','continuous'].includes(mode))g.executeShot(command());if(mode==='water')g.executeShot(command(.35,2.03));if(mode==='obstacle')g.executeShot(command(.37,.28));
if(['lip','flagstick','slope'].includes(mode)){Object.assign(g.ball.position,{x:mode==='lip'?.48:mode==='slope'?-6:0,y:.22,z:mode==='slope'?65:69.1});if(mode==='slope'){let x=-6,z=65;for(let i=0;i<4;i++){const n=g.terrain.normalAt(x,z);x=-6-c.ballRadius*n.x;z=65-c.ballRadius*n.z;}g.ball.position.y=g.terrain.heightAt(x,z)+c.ballRadius*g.terrain.normalAt(x,z).y;}g.executeShot(command(.3,0,'putter'));if(mode!=='slope'){Object.assign(g.ball.velocity,{x:0,y:0,z:mode==='lip'?3:8});g.ball.motionState='ROLLING';}}
e.presentation.reset(g.ball);};setup();
const metrics={ticks:[],collision:[],hole:[],hazard:[],terrain:[],render:[]}, wrap=(object,key,list)=>{const old=object[key];object[key]=function(...args){const start=performance.now();try{return old.apply(this,args);}finally{list.push(performance.now()-start);}};return()=>{object[key]=old;};};
const restore=[wrap(g.runner,'step',metrics.ticks),wrap(g.physics.collisions,'move',metrics.collision),wrap(g.physics.hole,'sweep',metrics.hole),wrap(g.hazards,'sweep',metrics.hazard)];
let sum=0,start=performance.now();for(let i=0;i<5000;i++)sum+=g.terrain.heightAt((i%100)-50,(i%150)-20);const terrainMean=(performance.now()-start)/5000;
const frames=[];let last=performance.now(),frameIndex=0,restarts=0;const stats=a=>{const sorted=[...a].sort((a,b)=>a-b);return {mean:a.length?a.reduce((a,b)=>a+b,0)/a.length:0,p95:sorted[Math.floor(sorted.length*.95)]??0,p99:sorted[Math.floor(sorted.length*.99)]??0,count:a.length};};
function frame(now){metrics.render.push(e.instrumentation.frameTimeCounter.current);frames.push(now-last);last=now;frameIndex++;if(mode==='orbit')e.camera.camera.alpha+=.025;if(mode==='reset'&&frameIndex%30===0){setup();restarts++;}else if(!['idle','orbit','reset'].includes(mode)&&!g.ball.moving){if(mode==='continuous'&&!g.ball.holed&&g.snapshot().surface==='green'){g.resetAim();const speed=Math.sqrt(2*c.rollingFriction*c.surfaces.green.rolling*g.snapshot().distance);g.executeShot(command(Math.max(0,Math.min(1,(speed-c.minPuttSpeed)/(c.maxPuttSpeed-c.minPuttSpeed))),g.shot.aim,'putter'));}else{setup();restarts++;}}
if(frameIndex<180)return requestAnimationFrame(frame);restore.forEach(fn=>fn());const timing=stats(frames);resolve({method:'real clock, 180 frames, controlled workload fixture; no physics fast-forward',fps:1000/timing.mean,frameMs:timing,physics:stats(metrics.ticks),collision:stats(metrics.collision),hole:stats(metrics.hole),hazard:stats(metrics.hazard),renderCPU:stats(metrics.render),gpu:e.engine.getGlInfo(),terrainMeanMs:terrainMean,checksum:sum,drawCalls:e.instrumentation.drawCallsCounter.current,triangles:e.world.scene.getActiveIndices()/3,loops:e.engine.activeRenderLoops.length,meshes:e.world.scene.meshes.length,materials:e.world.scene.materials.length,restarts,visible:document.visibilityState,focused:document.hasFocus(),heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null});}requestAnimationFrame(frame);
}),mode);});
await check('scheduler-control-with-rendering-paused',async()=>{
 await page.bringToFront();return page.evaluate(()=>new Promise(resolve=>{const e=window.__golfIntegrationEngine;e.engine.stopRenderLoop(e.renderFrame);const times=[];let last=performance.now();function frame(now){times.push(now-last);last=now;if(times.length<180)return requestAnimationFrame(frame);e.engine.runRenderLoop(e.renderFrame);const sorted=[...times].sort((a,b)=>a-b);resolve({method:'diagnostic only: owned renderer paused, then original single loop restored; not a gameplay FPS result',fps:1000/(times.reduce((a,b)=>a+b,0)/times.length),p95:sorted[Math.floor(sorted.length*.95)],p99:sorted[Math.floor(sorted.length*.99)],loopsAfter:e.engine.activeRenderLoops.length,focused:document.hasFocus()});}requestAnimationFrame(frame);}));
});
await page.screenshot({path:path.join(output,'profile.png')});
}finally{save();await context.close();await browser.close();}if(report.results.some(r=>r.status==='FAIL')||report.pageErrors.length||report.consoleErrors.length)process.exitCode=1;}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
