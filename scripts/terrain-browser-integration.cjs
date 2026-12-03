/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-1');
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

async function main() {
 const browser = await chromium.launch({ headless: false, executablePath: process.env.GOLF_BROWSER_EXECUTABLE });
 report.browser = browser.version();
 const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
 await restrictToGame(context);
 let page = await context.newPage();
 let liveContext;
 page.on('console', m => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
 page.on('pageerror', e => report.pageErrors.push(e.stack));
 try {
  await page.clock.install(); await page.goto(report.target); await attachTelemetry(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  for(let i=0;i<8;i++){await page.clock.runFor(100);await new Promise(r=>setTimeout(r,80));}
  await check('bootstrap and elevated visual geometry', async()=>{
   const result = await page.evaluate(()=>{
    const e=window.__golfIntegrationEngine, mesh=e.world.course.terrain;
    const positions=mesh.getVerticesData('position');let maxError=0,min=Infinity,max=-Infinity;
    for(let i=0;i<positions.length;i+=3){maxError=Math.max(maxError,Math.abs(positions[i+1]-e.game.terrain.heightAt(positions[i],positions[i+2])));min=Math.min(min,positions[i+1]);max=Math.max(max,positions[i+1]);}
    return {maxError,min,max,loops:e.engine.activeRenderLoops.length,state:e.game.snapshot()};
   });
   assert.ok(result.maxError<1e-6); assert.ok(result.max-result.min>2);assert.equal(result.loops,1);
   await page.screenshot({path:path.join(output,'elevated-course.png')});return result;
  });
  await check('real three-Space gauge, A/D aim, wind, spin and movement lock',async()=>{
   await settings(page);
   await page.evaluate(()=>{const e=window.__golfIntegrationEngine;e.setSpin('vertical',-.5);e.setSpin('horizontal',.3);});
   await page.locator('canvas').focus();await page.keyboard.down('KeyD');await page.clock.runFor(300);await page.keyboard.up('KeyD');
   const aimed=await state(page);assert.ok(aimed.aimAngle>0);assert.equal(aimed.arrow.yaw,aimed.aimAngle);
   const launch=await launchFeedback(page,'PERFECT',450);assert.equal(launch.command.spin.vertical,-.5);
   await page.keyboard.press('Space');await page.clock.runFor(1000);const flight=await state(page);
   assert.equal(flight.strokes,1);assert.equal(flight.ball.motionState,'AIRBORNE');assert.ok(flight.ball.position.y>1);
   assert.deepEqual(flight.ball.wind,launch.ball.wind);assert.ok(flight.ball.spin.horizontal>0);
   const camera=[];
   for(let i=0;i<30;i++){await page.clock.runFor(16);camera.push((await state(page)).camera);}
   let maxCameraStep=0;
   for(let i=1;i<camera.length;i++){
    const d=Math.hypot(...camera[i].target.map((v,j)=>v-camera[i-1].target[j]));
    maxCameraStep=Math.max(maxCameraStep,d);assert.ok(Number.isFinite(d)&&d<1,'bounded continuous follow');
   }
   const stopped=await settle(page);assert.equal(stopped.ball.motionState,'RESTING');return {aimed,launch,flight,stopped,maxCameraStep};
  });
  // Browser-executed deterministic fixtures use the real shared terrain and physics.
  // No mocked equations or production test hooks. UI input is checked separately above.
  await check('uphill downhill side slope resting landing and transition fixtures',async()=>{
   const result=await page.evaluate(()=>{
    const e=window.__golfIntegrationEngine, g=e.game, t=g.terrain,c=g.config;
    function support(x,z){let qx=x,qz=z;for(let i=0;i<4;i++){const n=t.normalAt(qx,qz);qx=x-c.ballRadius*n.x;qz=z-c.ballRadius*n.z;}return t.heightAt(qx,qz)+c.ballRadius*t.normalAt(qx,qz).y;}
    function run(name,x,z,v,height=0,ticks=120){g.reset();Object.assign(g.ball.position,{x,y:support(x,z)+height,z});Object.assign(g.ball.velocity,v);g.ball.moving=true;
     const initial=structuredClone(g.ball), surfaces=new Set();let minGap=Infinity,bounced=false;
     for(let i=0;i<ticks;i++){g.physics.step(g.ball,c.fixedStep);surfaces.add(t.surfaceAt(g.ball.position.x,g.ball.position.z));minGap=Math.min(minGap,g.ball.position.y-support(g.ball.position.x,g.ball.position.z));bounced ||=g.ball.motionState==='BOUNCING';}
     return {name,initial,final:structuredClone(g.ball),minGap,bounced,surfaces:[...surfaces]};}
    const n=t.normalAt(0,14);const downhill={x:n.x,y:0,z:n.z};const l=Math.hypot(n.x,n.z);downhill.x=downhill.x/l*5;downhill.z=downhill.z/l*5;downhill.y=-(downhill.x*n.x+downhill.z*n.z)/n.y;
    const uphill={x:-downhill.x,y:-downhill.y,z:-downhill.z};
    const out=[run('uphill',0,14,uphill,0,60),run('downhill',0,14,downhill,0,60),run('side',5,24,{x:0,y:0,z:4},0,120),
      run('gentle rest',0,65,{x:0,y:0,z:0},0,2000),run('slope landing',0,14,{x:0,y:-80,z:4},3,120),
      run('fairway rough',7,30,{x:8,y:0,z:0},0,200)];
    g.reset();e.presentation.reset(g.ball);return out;
   });
   for(const r of result)assert.ok(r.minGap>-.00001,`${r.name}: no penetration`);
   const speed=b=>Math.hypot(...Object.values(b.velocity));
   assert.ok(speed(result[0].final)<speed(result[1].final));assert.ok(Math.abs(result[2].final.position.x-5)>.1);
   assert.equal(result[3].final.motionState,'RESTING');assert.equal(result[4].bounced,true);
   assert.ok(result[5].surfaces.includes('fairway')&&result[5].surfaces.includes('rough'));return result;
  });
  for(const id of ['tree_10','rock_01']) await check(`${id} collision on elevated terrain`,async()=>{
   const result=await page.evaluate(id=>{
    const e=window.__golfIntegrationEngine,g=e.game,o=g.registry.enabled.find(o=>o.id===id),c=g.config;g.reset();
    const x=o.position.x,z=o.position.z-4;Object.assign(g.ball.position,{x,y:o.position.y,z});Object.assign(g.ball.velocity,{x:0,y:0,z:25});g.ball.moving=true;g.ball.motionState='AIRBORNE';
    for(let i=0;i<120&&!g.physics.collisions.count;i++)g.physics.step(g.ball,c.fixedStep);
    const hit=structuredClone(g.physics.collisions.last);
    for(let i=0;i<7200&&g.ball.moving;i++)g.physics.step(g.ball,c.fixedStep);
    const stopped=structuredClone(g.ball),limit=g.physics.collisions.limitHits;
    g.reset();e.presentation.reset(g.ball);return {o,hit,stopped,limit};
   },id);assert.equal(result.hit.id,id);assert.equal(result.stopped.motionState,'RESTING');assert.equal(result.limit,0);return result;
  });
  await check('debug toggle reuses terrain lines and exposes contact data',async()=>{
   await page.getByRole('button',{name:'FPS OFF',exact:true}).click();await page.clock.runFor(600);
   const before=await page.evaluate(()=>{const e=window.__golfIntegrationEngine;return {lines:e.terrainView.lines.length,meshes:e.world.scene.meshes.length};});assert.equal(before.lines,2);
   assert.ok((await page.getByLabel('Rendering performance').textContent()).includes('TERRAIN'));
   await page.screenshot({path:path.join(output,'terrain-debug.png')});
   await page.clock.runFor(1000);assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.world.scene.meshes.length),before.meshes);
   await page.getByRole('button',{name:'FPS ON',exact:true}).click();assert.equal(await page.evaluate(()=>window.__golfIntegrationEngine.terrainView.lines.length),0);return before;
  });
  await check('hole completion and reset on actual course',async()=>{
   await reset(page);await page.evaluate(()=>window.__golfIntegrationEngine.setWindEnabled(false));
   await page.evaluate(()=>{const e=window.__golfIntegrationEngine;e.game.shot.aim=.02;e.game.executeShot({version:1,clubId:'iron',power:.565,accuracy:0,aimAngle:.02,spin:{vertical:0,horizontal:0}});});
   const approach=await settle(page);assert.equal(approach.surface,'green');
   const command=await page.evaluate(()=>{const e=window.__golfIntegrationEngine,g=e.game,c=g.config,d=g.snapshot().distance;const speed=Math.sqrt(2*c.rollingFriction*c.surfaces.green.rolling*d);
    const command={version:1,clubId:'putter',power:(speed-c.minPuttSpeed)/(c.maxPuttSpeed-c.minPuttSpeed),accuracy:0,aimAngle:g.shot.aim,spin:{vertical:0,horizontal:0}};g.executeShot(command);return command;});
   const complete=await settle(page);assert.equal(complete.status,'HOLE_COMPLETE');await page.screenshot({path:path.join(output,'hole-complete.png')});
   await reset(page);const initial=await state(page);assert.equal(initial.ball.motionState,'RESTING');assert.equal(initial.ball.position.y,.22);return {approach,command,complete,initial};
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
