/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-2');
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
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);let page=await context.newPage(),liveContext;
 page.setDefaultTimeout(10000);
 page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});page.on('pageerror',e=>report.pageErrors.push(e.stack));
 try{
  await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
  for(const lie of [{surface:'fairway',x:0,z:25},{surface:'rough',x:35,z:30},{surface:'bunker',x:-11,z:48}]){
   await check(`UI iron shot from controlled ${lie.surface} lie`,async()=>{
    await lieFixture(page,lie.x,lie.z);await calmAndSpin(page);await page.getByRole('button',{name:'Aim at hole',exact:true}).click();
    const initial=await state(page);assert.equal(initial.lie.surface,lie.surface);
    const launch=await launchFeedback(page,'PERFECT',480);const speed=Math.hypot(...Object.values(launch.ball.velocity));
    assert.ok(Math.abs(speed-(1+29*launch.command.power)*initial.lie.powerModifier)<1e-8);
    const trace=await traceShot(page);assert.equal(trace.final.ball.motionState,'RESTING');assert.ok(trace.final.ball.position.y>-10);
    if(lie.surface==='bunker')assert.ok(initial.lie.accuracyModifier>1&&initial.lie.powerModifier<1);
    return {method:'controlled initial lie; actual mouse settings, aim-reset and three-Space shot',initial:initial.lie,command:launch.command,speed,landing:trace.firstLanding?.lie,final:trace.final.ball};
   });
  }
  await check('real-input iron escape from controlled bunker lie',async()=>{
   await lieFixture(page,-11,48);await calmAndSpin(page);await page.getByRole('button',{name:'Aim at hole',exact:true}).click();
   const initial=await state(page);assert.equal(initial.lie.surface,'bunker');const launch=await launchFeedback(page,'PERFECT',660);const trace=await traceShot(page);
   assert.ok(trace.samples.some(s=>s.surface!=='bunker'&&s.motion==='ROLLING'));assert.notEqual(trace.final.surface,'bunker');
   return {method:'controlled initial bunker lie; actual aim reset and three-Space shot, no later relocation',initial:initial.lie,command:launch.command,landing:trace.firstLanding?.lie,finalLie:trace.final.lie,final:trace.final.ball};
  });
  await check('actual iron shot lands on shared green material',async()=>{
   await lieFixture(page,0,55);await calmAndSpin(page);const launch=await launchFeedback(page,'PERFECT',360);const trace=await traceShot(page);
   assert.equal(trace.firstLanding?.surface,'green');return {method:'controlled fairway lie; actual three-Space input',launch:launch.command,landing:trace.firstLanding,final:trace.final.ball};
  });
  for(const spin of [{name:'topspin',v:.8,h:0},{name:'backspin',v:-.8,h:0},{name:'left sidespin',v:0,h:-.8},{name:'right sidespin',v:0,h:.8}])await check(`UI ${spin.name} and ground contact`,async()=>{
   await lieFixture(page,0,25);await calmAndSpin(page,spin.v,spin.h);const launch=await launchFeedback(page,'PERFECT',480);assert.equal(launch.command.spin.vertical,spin.v);assert.equal(launch.command.spin.horizontal,spin.h);
   const trace=await traceShot(page);assert.ok(trace.firstLanding);assert.ok(trace.samples.some(s=>s.motion==='ROLLING'));assert.equal(trace.final.ball.motionState,'RESTING');
   return {method:'controlled fairway lie, real spin buttons and three-Space input',command:launch.command,firstLanding:trace.firstLanding.ball,rollSamples:trace.samples.filter(s=>s.motion==='ROLLING').slice(0,10),final:trace.final.ball};
  });
  for(const transition of [{name:'fairway to rough',x:7,z:30,v:8,expected:'rough'},{name:'fairway to bunker',x:-5,z:48,v:-5,expected:'bunker'}])await check(`controlled rolling ${transition.name}`,async()=>{
   await lieFixture(page,transition.x,transition.z);
   const evidence=await page.evaluate(({v,expected})=>{
    const e=window.__golfIntegrationEngine,g=e.game,c=g.config,t=g.terrain,n=t.normalAt(g.ball.position.x,g.ball.position.z);Object.assign(g.ball.velocity,{x:v,y:-v*n.x/n.y,z:0});g.ball.moving=true;g.ball.motionState='ROLLING';
    const samples=[];let transitionDelta=null,lastSurface=g.snapshot().lie.surface,lastVelocity={...g.ball.velocity};
    for(let i=0;i<7200&&g.ball.moving;i++){g.physics.step(g.ball,c.fixedStep);const lie=g.snapshot().lie;
     if(lie.surface!==lastSurface){transitionDelta=Math.hypot(g.ball.velocity.x-lastVelocity.x,g.ball.velocity.y-lastVelocity.y,g.ball.velocity.z-lastVelocity.z);samples.push({from:lastSurface,to:lie.surface,velocity:{...g.ball.velocity},transitionDelta,point:lie.contactPoint});}
     lastSurface=lie.surface;lastVelocity={...g.ball.velocity};
    }
    const out={method:'controlled rolling velocity; browser runs actual physics/surface metadata',samples,final:structuredClone(g.ball),expected};e.presentation.reset(g.ball);e.publish();return out;
   },transition);assert.ok(evidence.samples.some(s=>s.to===transition.expected));assert.ok(evidence.samples.every(s=>s.transitionDelta<.2));assert.equal(evidence.final.motionState,'RESTING');return evidence;
  });
  for(const mode of ['uphill','downhill','side'])await check(`UI ${mode} putt on actual sloped green`,async()=>{
   await lieFixture(page,-6,65);await calmAndSpin(page);const n=await page.evaluate(()=>window.__golfIntegrationEngine.game.terrain.normalAt(-6,65));const down=Math.atan2(n.x,n.z);
   const angle=mode==='uphill'?Math.atan2(-n.x,-n.z):mode==='side'?down+Math.PI/2:down;
   await aimKey(page,angle>Math.PI?angle-2*Math.PI:angle);const initial=await state(page);assert.equal(initial.clubId,'putter');assert.ok(initial.lie.slope>.06);
   const launch=await launchFeedback(page,'PERFECT',216);const initialSpeed=Math.hypot(...Object.values(launch.ball.velocity));
   const speedTrace=[];
   if(mode==='downhill')for(let i=0;i<24;i++){
    await page.clock.runFor(16);const sample=await state(page);assert.equal(sample.ball.motionState,'ROLLING');
    speedTrace.push({seconds:(i+1)*.016,speed:Math.hypot(...Object.values(sample.ball.velocity)),slope:sample.lie.slope,position:sample.ball.position});
   }
   else await page.clock.runFor(mode==='side'?400:240);
   const rolling=await state(page);assert.equal(rolling.ball.motionState,'ROLLING');
   const speed=Math.hypot(...Object.values(rolling.ball.velocity));if(mode==='uphill')assert.ok(speed<initialSpeed);
   // The compact hill flattens during the putt: first accelerate downhill, then
   // rolling resistance can win. Do not require acceleration after the hill.
   if(mode==='downhill')assert.ok(Math.max(...speedTrace.map(s=>s.speed))>initialSpeed+.0001);
   if(mode==='side'){
    const p=rolling.ball.position,origin=initial.ball.position,heading=launch.ball.heading;const delta={x:p.x-origin.x,z:p.z-origin.z};const forward=delta.x*heading.x+delta.z*heading.z;
    const lateral=Math.hypot(delta.x-heading.x*forward,delta.z-heading.z*forward);assert.ok(lateral>.02);
   }
   await page.screenshot({path:path.join(output,`putt-${mode}.png`)});const final=await settle(page);return {method:'controlled lie on original shared green, actual keyboard aim and three-Space putt',initial:initial.lie,command:launch.command,initialSpeed,speed,speedTrace,rolling:rolling.ball,final:final.ball};
  });
  await check('overshoot with a real full-power putt',async()=>{
   await lieFixture(page,0,69);await calmAndSpin(page);const launch=await launchFeedback(page,'PERFECT',1184);await page.clock.runFor(400);const after=await state(page);assert.ok(after.ball.position.z>70);assert.equal(after.ball.holed,false);return {method:'controlled green lie, actual input',command:launch.command,after:after.ball};
  });
  await check('multiple real-input putts until existing hole completion',async()=>{
   await lieFixture(page,0,65);await calmAndSpin(page);const first=await launchFeedback(page,'PERFECT',180);const short=await settle(page);assert.equal(short.ball.holed,false);assert.ok(short.ball.position.z<69);
   await page.getByRole('button',{name:'Aim at hole',exact:true}).click();const second=await launchFeedback(page,'PERFECT',516);const complete=await settle(page);assert.equal(complete.status,'HOLE_COMPLETE');assert.equal(complete.strokes,2);
   await page.screenshot({path:path.join(output,'multi-putt-complete.png')});return {method:'one initial green fixture; all subsequent play uses real input with no ball repositioning',first:first.command,short:short.ball,second:second.command,complete};
  });
  await check('reset during moving spun shot restores lie, controls, spin and interpolation',async()=>{
   await lieFixture(page,-11,48);await calmAndSpin(page,-.8,.6);await launchFeedback(page,'PERFECT',600);await page.clock.runFor(200);assert.equal((await state(page)).ball.moving,true);await reset(page);const s=await state(page);
   assert.equal(s.surface,'tee');assert.equal(s.lie.powerModifier,1);assert.equal(s.ball.moving,false);assert.deepEqual(s.ball.spin,{vertical:0,horizontal:0});assert.equal(s.strokes,0);assert.equal(s.loops,1);return {method:'controlled bunker start, actual spin/shot/reset buttons',after:s};
  });
  await check('lie penalty HUD and physics debug remain collapsible',async()=>{
   await lieFixture(page,-11,48);await settings(page);await page.clock.runFor(64);assert.ok((await page.getByLabel('Ball lie details').textContent()).includes('60%'));
   await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.clock.runFor(600);assert.ok((await page.getByLabel('Rendering performance').textContent()).includes('Spin energy'));
   await page.screenshot({path:path.join(output,'surface-physics-debug.png')});await page.getByRole('button',{name:'FPS ON',exact:true}).click();await reset(page);return {method:'actual HUD interaction',lie:await page.getByLabel('Lie penalty').textContent()};
  });
  // Real clock frames in the same isolated context, no build or unit tests running.
  await page.close();
  liveContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await restrictToGame(liveContext); page = await liveContext.newPage();
  page.on('console', m => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
  page.on('pageerror', e => report.pageErrors.push(e.stack));
  await page.goto(report.target); await attachTelemetry(page);
  await page.getByRole('button',{name:'FPS OFF',exact:true}).click();
  await new Promise(r=>setTimeout(r,1500));
  await check('real-time performance and console',async()=>{
   const samples=[];for(let run=0;run<3;run++)samples.push(await page.evaluate(()=>new Promise(resolve=>{
    const frames=[];let last=performance.now();function frame(now){frames.push(now-last);last=now;if(frames.length<180)return requestAnimationFrame(frame);
     const e=window.__golfIntegrationEngine,sorted=[...frames].sort((a,b)=>a-b);resolve({fps:1000/(frames.reduce((a,b)=>a+b,0)/frames.length),p95:sorted[Math.floor(sorted.length*.95)],drawCalls:e.instrumentation.drawCallsCounter.current,loops:e.engine.activeRenderLoops.length,triangles:e.world.scene.getActiveIndices()/3});}requestAnimationFrame(frame);
   })));
   const costs=await page.evaluate(()=>{
    const e=window.__golfIntegrationEngine,g=e.game,c=g.config,t=g.terrain;let sum=0;const start=performance.now();
    for(let i=0;i<20000;i++)sum+=t.heightAt((i%100)-50,(i%150)-20);const samplingMs=(performance.now()-start)/20000;
    g.reset();g.executeShot({version:1,clubId:'iron',power:.565,accuracy:0,aimAngle:.02,spin:{vertical:0,horizontal:0}});
    const ticks=[];for(let i=0;i<7200&&g.ball.moving;i++){const s=performance.now();g.physics.step(g.ball,c.fixedStep);ticks.push(performance.now()-s);}g.reset();e.presentation.reset(g.ball);
    const sorted=[...ticks].sort((a,b)=>a-b);return {samplingMs,sampleChecksum:sum,physicsTickMeanMs:ticks.reduce((a,b)=>a+b,0)/ticks.length,physicsTickP95Ms:sorted[Math.floor(sorted.length*.95)],ticks:ticks.length};
   });
   assert.equal(report.pageErrors.length,0);assert.equal(report.consoleErrors.length,0);await page.screenshot({path:path.join(output,'performance.png')});return {samples,costs};
  });

 }finally{save();await liveContext?.close();await context.close();await browser.close();}
 if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
