/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-3');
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
async function cupFixture(page, options = {}) {
 await page.evaluate(options => {
  const e=window.__golfIntegrationEngine, old=e.game;
  e.game=new old.constructor({...old.config,wind:{...old.config.wind,enabled:false},cup:{...old.config.cup,flagstickEnabled:options.flag??true}},ball=>e.presentation.capture(ball));
  const g=e.game,b=g.ball;
  Object.assign(b.position,{x:options.x??0,y:options.y??.22,z:options.z??69.1});
  if(options.speed!==undefined){b.velocity.z=options.speed;b.spin.horizontal=options.spin??0;b.moving=true;}
  g.resetAim(); e.world.pole.setEnabled(g.config.cup.flagstickEnabled); e.world.flag.setEnabled(g.config.cup.flagstickEnabled);
  e.presentation.reset(b);e.camera.reset();e.publish();
 }, options);
}
async function cupTrace(page, seconds=30) {
 const trace=[],hits=[];let count=0;
 for(let i=0;i<seconds*1000/16;i++){
  await page.clock.runFor(16);
  const sample=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {ball:structuredClone(e.game.ball),count:e.game.physics.hole.count,last:e.game.physics.hole.last,strokes:e.game.shot.strokes,camera:e.camera.camera.target.asArray()};});
  trace.push(sample.ball);if(sample.count>count){hits.push(sample.last);count=sample.count;}
  if(!sample.ball.moving)return {trace,hits,final:sample};
 }
 throw new Error('Cup fixture did not settle');
}
async function main(){
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);
 let page=await context.newPage();page.setDefaultTimeout(10000);let liveContext;
 const errors=p=>{p.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});p.on('pageerror',e=>report.pageErrors.push(e.stack));};errors(page);
 try{
  await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
  await check('3D circular opening, shared wall/bottom and flagstick geometry',async()=>{
   const geometry=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {hole:e.world.hole,physics:e.game.physics.hole.data,cupVertices:e.world.cup.getTotalVertices(),terrainTriangles:e.world.course.terrain.getTotalIndices()/3,loops:e.engine.activeRenderLoops.length};});
   assert.deepEqual(geometry.hole,geometry.physics);assert.ok(geometry.cupVertices>200);assert.equal(geometry.loops,1);
   await cupFixture(page,{x:1,z:70});
   await page.evaluate(()=>{const e=window.__golfIntegrationEngine,c=e.camera.camera;c.lowerRadiusLimit=1;c.radius=3.2;c.beta=.35;c.alpha=-Math.PI/3;c.target.set(0,-.5,70);e.world.scene.render();});
   await page.screenshot({path:path.join(output,'cup-closeup.png')});return {method:'real rendered Babylon scene, controlled close camera',...geometry};
  });
  await check('real input centre putt falls, hits flagstick, settles and completes once',async()=>{
   await cupFixture(page);await calmAndSpin(page);const launch=await launchFeedback(page,'PERFECT',270);const result=await cupTrace(page);
   assert.equal(result.final.ball.holed,true);assert.ok(result.trace.some(b=>b.holeState==='FALLING_INTO_CUP'&&!b.holed));
   assert.ok(result.hits.some(h=>h.type==='FLAGSTICK'));assert.ok(result.hits.some(h=>h.type==='BOTTOM'));assert.equal(result.final.strokes,1);
   await page.locator('canvas').focus();await page.keyboard.press('Space');await page.clock.runFor(160);
   const complete=await state(page);assert.equal(complete.status,'HOLE_COMPLETE');assert.equal(complete.strokes,1);
   assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.game.physics.hole.captureCount),1);
   await page.screenshot({path:path.join(output,'hole-complete.png')});return {method:'controlled initial green lie; actual three-Space gauge and real browser frames',command:launch.command,...result};
  });
  await check('reset button after completion clears score, capture and input lock',async()=>{
   await reset(page);const s=await state(page);assert.equal(s.strokes,0);assert.equal(s.holeState,'APPROACHING');assert.equal(s.controlsLocked,false);return s;
  });
  await check('very slow ball drops through opening before completion',async()=>{
   await cupFixture(page,{z:69.65,speed:.35,flag:false});const r=await cupTrace(page);assert.equal(r.final.ball.holed,true);return {method:'controlled rolling velocity fixture',...r};
  });
  await check('overspeed real-input glancing putt passes open cup with flagstick disabled',async()=>{
   await cupFixture(page,{x:.28,z:69,flag:false});await calmAndSpin(page);await aimKey(page,Math.atan2(.28,1));const launch=await launchFeedback(page,'PERFECT',1184);const r=await cupTrace(page);
   assert.equal(r.final.ball.holed,false);assert.ok(r.trace.some(b=>b.position.z>70.55));assert.ok(!r.hits.some(h=>h.type==='FLAGSTICK'));
   assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.world.pole.isEnabled()),false);return {method:'controlled config/lie, actual gauge input',command:launch.command,...r};
  });
  await check('overspeed centre ball crosses without false capture',async()=>{
   await cupFixture(page,{speed:8,flag:false});const r=await cupTrace(page);assert.equal(r.final.ball.holed,false);assert.ok(r.final.ball.position.z>70.55);return {method:'controlled centre roll faster than maximum putter launch speed',...r};
  });
  for(const [name,x,speed,expected] of [['slow edge capture',.48,1.5,true],['glancing lip-out',.48,3,false],['high speed lip deflection',.34,8,false]])await check(name,async()=>{
   await cupFixture(page,{x,speed,flag:false});const r=await cupTrace(page);assert.equal(r.final.ball.holed,expected);assert.ok(r.hits.some(h=>h.type==='LIP'));
   if(name==='glancing lip-out')assert.ok(r.final.ball.position.x<0);
   return {method:'controlled position/velocity; real browser physics and rendering',...r};
  });
  await check('sidespin changes lip contact trajectory',async()=>{
   const results=[];for(const spin of [-.5,.5]){await cupFixture(page,{x:.48,speed:3,spin,flag:false});results.push(await cupTrace(page));}
   assert.notDeepEqual(results[0].final.ball.position,results[1].final.ball.position);assert.ok(results.some(r=>r.hits.some(h=>h.type==='LIP')));return {method:'controlled arcade spin fixture; putter input continues to enforce zero spin',results};
  });
  await check('flagstick fast centre hit rebounds out of cup',async()=>{
   await cupFixture(page,{speed:8});const r=await cupTrace(page);assert.equal(r.final.ball.holed,false);assert.ok(r.hits.some(h=>h.type==='FLAGSTICK'));assert.ok(r.final.ball.position.z<69.45);return {method:'controlled high speed centre hit',...r};
  });
  await check('flagstick glancing hit deflects sideways',async()=>{
   await cupFixture(page,{x:.15,y:1,z:69,speed:12});const r=await cupTrace(page);assert.ok(r.hits.some(h=>h.type==='FLAGSTICK'&&Math.abs(h.normal.x)>.1));return {method:'controlled airborne fixture',...r};
  });
  await check('wall and bottom retain ball without penetration or suspended capture',async()=>{
   await cupFixture(page,{x:.28,speed:3,flag:false});const r=await cupTrace(page);assert.equal(r.final.ball.holed,true);assert.ok(r.hits.some(h=>h.type==='WALL'));assert.ok(r.hits.some(h=>h.type==='BOTTOM'));
   assert.ok(r.trace.every(b=>b.position.y>=-.730001));return {method:'controlled edge roll',...r};
  });
  for(const mode of ['uphill','downhill','side'])await check(`real-input ${mode} putting on original green slope`,async()=>{
   await lieFixture(page,-6,65);await calmAndSpin(page);const n=await page.evaluate(()=>window.__golfIntegrationEngine.game.terrain.normalAt(-6,65));const down=Math.atan2(n.x,n.z);
   const angle=mode==='uphill'?Math.atan2(-n.x,-n.z):mode==='side'?down+Math.PI/2:down;
   await aimKey(page,angle>Math.PI?angle-2*Math.PI:angle);const launch=await launchFeedback(page,'PERFECT',216);const r=await traceShot(page);assert.equal(r.final.ball.moving,false);
   return {method:'controlled sloped lie; actual A/D, gauge input and uninterrupted roll',command:launch.command,final:r.final.ball,initialSpeed:Math.hypot(...Object.values(launch.ball.velocity)),samples:r.samples.slice(0,20)};
  });
  await check('weak lip contact settles with support and accepts next shot',async()=>{
   await cupFixture(page,{speed:.7,flag:false});const r=await cupTrace(page);assert.equal(r.final.ball.holeState,'RESTING_AT_LIP');assert.equal(r.final.ball.holed,false);
   await page.locator('canvas').focus();await page.keyboard.press('Space');assert.equal((await state(page)).status,'POWER');return r;
  });
  await check('debug shows cup/contact data, reuses meshes and cleans up',async()=>{
   await reset(page);await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.clock.runFor(600);
   assert.ok((await page.getByLabel('Rendering performance').textContent()).includes('CUP |'));
   const enabled=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {count:e.holeView.lines.length,meshes:e.world.scene.meshes.length};});assert.ok(enabled.count>0);
   await page.clock.runFor(600);assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.world.scene.meshes.length),enabled.meshes);
   await page.screenshot({path:path.join(output,'hole-debug.png')});await page.getByRole('button',{name:'FPS ON',exact:true}).click();assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.holeView.lines.length),0);return enabled;
  });
  await check('camera follows falling ball and reset retains one render loop',async()=>{
   await cupFixture(page,{speed:1.5});const r=await cupTrace(page);assert.ok(Math.abs(r.final.camera[2]-r.final.ball.position.z)<.2);await reset(page);assert.equal((await state(page)).loops,1);return {camera:r.final.camera,ball:r.final.ball};
  });
  await page.close();
  liveContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(liveContext);page=await liveContext.newPage();errors(page);
  await page.goto(report.target);await attachTelemetry(page);await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await new Promise(r=>setTimeout(r,1500));
  await check('real clock performance, tick/cup cost and console errors',async()=>{
   const samples=[];for(let run=0;run<3;run++)samples.push(await page.evaluate(()=>new Promise(resolve=>{
    const frames=[];let last=performance.now();function frame(now){frames.push(now-last);last=now;if(frames.length<180)return requestAnimationFrame(frame);const e=window.__golfIntegrationEngine,sorted=[...frames].sort((a,b)=>a-b);resolve({fps:1000/(frames.reduce((a,b)=>a+b,0)/frames.length),p95:sorted[Math.floor(sorted.length*.95)],drawCalls:e.instrumentation.drawCallsCounter.current,loops:e.engine.activeRenderLoops.length,triangles:e.world.scene.getActiveIndices()/3});}requestAnimationFrame(frame);
   })));
   const costs=await page.evaluate(()=>{
    const e=window.__golfIntegrationEngine,g=e.game,c=g.config;g.reset();g.executeShot({version:1,clubId:'iron',power:.565,accuracy:0,aimAngle:.02,spin:{vertical:0,horizontal:0}});
    const ticks=[];for(let i=0;i<7200&&g.ball.moving;i++){const s=performance.now();g.physics.step(g.ball,c.fixedStep);ticks.push(performance.now()-s);}
    g.reset();Object.assign(g.ball.position,{x:.48,y:.22,z:69.1});g.ball.velocity.z=3;g.ball.moving=true;let holeMs=0,holeCalls=0;
    const h=g.physics.hole,original=h.sweep;h.sweep=function(...args){const start=performance.now();const r=original.apply(this,args);holeMs+=performance.now()-start;holeCalls++;return r;};
    for(let i=0;i<7200&&g.ball.moving;i++)g.physics.step(g.ball,c.fixedStep);h.sweep=original;g.reset();e.presentation.reset(g.ball);
    const sorted=[...ticks].sort((a,b)=>a-b);return {physicsTickMeanMs:ticks.reduce((a,b)=>a+b,0)/ticks.length,physicsTickP95Ms:sorted[Math.floor(sorted.length*.95)],ticks:ticks.length,holeMeanMs:holeMs/holeCalls,holeCalls};
   });
   assert.equal(report.pageErrors.length,0);assert.equal(report.consoleErrors.length,0);assert.ok(samples.every(s=>s.loops===1));await page.screenshot({path:path.join(output,'performance.png')});
   return {method:'fresh real clock context; three 180-frame samples; historical PR2.3.2 baseline in artifacts',samples,costs};
  });
 }finally{save();await liveContext?.close();await context.close();await browser.close();}
 if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
