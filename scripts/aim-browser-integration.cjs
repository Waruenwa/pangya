/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-1-1');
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

const angularDistance=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
async function holdKey(page,key,ms){await page.keyboard.down(key);await page.clock.runFor(ms);await page.keyboard.up(key);await page.clock.runFor(32);}
async function centeredShot(page,ms){
 await beginTiming(page,ms);
 for(let i=0;i<800;i++){
  const s=await state(page);if(Math.abs(s.accuracy)<=0.05){const arrow=s.arrow;await page.keyboard.press('Space');const launched=await state(page);return {arrow,launched};}
  await page.clock.runFor(4);
 }
 throw new Error('Did not reach the PERFECT PangYa band');
}
async function main(){
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);const page=await context.newPage();
 page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});page.on('pageerror',e=>report.pageErrors.push(e.stack));
 try{
  await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
  await check('held A/D is continuous and completes a 360-degree turn',async()=>{
   await reset(page);await page.locator('canvas').click({position:{x:800,y:350}});
   const samples=[];await page.keyboard.down('KeyD');for(let i=0;i<18;i++){await page.clock.runFor(500);samples.push((await state(page)).aimAngle);}await page.keyboard.up('KeyD');
   assert.ok(samples.at(-1)>Math.PI*2);for(let i=1;i<samples.length;i++)assert.ok(samples[i]>samples[i-1]);
   await page.clock.runFor(64);const before=await state(page);await holdKey(page,'KeyA',1000);const after=await state(page);assert.ok(after.aimAngle<before.aimAngle-.75);
   const hud=await page.getByLabel('Shot aim angle',{exact:true}).textContent();assert.ok(hud.includes((((after.aimAngle*180/Math.PI)%360+360)%360).toFixed(1)));
   return {samples,after:after.aimAngle,hud};
  });
  await check('A/D works after Chakra settings, wind, club and spin controls',async()=>{
   await reset(page);await settings(page);const controls=[page.getByRole('button',{name:'Wind ON',exact:true}),page.getByRole('button',{name:'IRON',exact:true}),page.getByRole('button',{name:'Increase Sidespin',exact:true})];const evidence=[];
   // The settings toggle itself retains focus, reproducing the original failure path.
   for(const control of [null,...controls]){
    if(control)await control.click();const focus=await page.evaluate(()=>document.activeElement?.textContent);const before=await state(page);
    await holdKey(page,'KeyD',400);const after=await state(page);assert.ok(after.aimAngle>before.aimAngle+.25);evidence.push({focus,before:before.aimAngle,after:after.aimAngle});
   }
   await page.getByRole('button',{name:'Aim at hole',exact:true}).click();await page.clock.runFor(64);assert.ok(Math.abs((await state(page)).aimAngle)<1e-9);return evidence;
  });
  await check('HUD click and hold rotate aim, release stops, reset points to hole',async()=>{
   await reset(page);const right=page.getByRole('button',{name:'Aim right',exact:true});await right.click();await page.clock.runFor(64);const clicked=await state(page);assert.ok(Math.abs(clicked.aimAngle-Math.PI/36)<1e-8);
   const box=await right.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.clock.runFor(800);const held=await state(page);await page.mouse.up();await page.clock.runFor(400);const released=await state(page);
   assert.ok(held.aimAngle>clicked.aimAngle+.6);assert.equal(released.aimAngle,held.aimAngle);
   await page.getByRole('button',{name:'Aim left',exact:true}).click();const left=await state(page);assert.ok(left.aimAngle<released.aimAngle);
   await page.getByRole('button',{name:'Aim at hole',exact:true}).click();await page.clock.runFor(64);const resetAim=await state(page);assert.ok(Math.abs(resetAim.aimAngle)<1e-9);assert.equal(resetAim.strokes,0);
   return {clicked:clicked.aimAngle,held:held.aimAngle,released:released.aimAngle,left:left.aimAngle,resetAim:resetAim.aimAngle};
  });
  await check('camera mouse orbit leaves shot aim and arrow fixed',async()=>{
   await reset(page);await holdKey(page,'KeyD',600);const before=await state(page);
   await page.mouse.move(850,350);await page.mouse.down();await page.mouse.move(1100,430,{steps:12});await page.mouse.up();await page.clock.runFor(500);const after=await state(page);
   assert.ok(Math.abs(after.camera.alpha-before.camera.alpha)>.1);assert.equal(after.aimAngle,before.aimAngle);assert.equal(after.arrow.yaw,before.arrow.yaw);
   await page.screenshot({path:path.join(output,'camera-independent-aim.png')});return {before:before.camera,after:after.camera,aim:after.aimAngle,arrow:after.arrow};
  });
  for(const target of [{id:'rock_01',angle:.28,powerMs:444,method:'HUD'}, {id:'tree_12',angle:-.68,powerMs:720,method:'keyboard'}, {id:'wall_01',angle:-.393333333333,powerMs:660,method:'keyboard'}]){
   await check(`real aimed tee shot collides with ${target.id}`,async()=>{
    await reset(page);await settings(page);await page.getByRole('button',{name:'Wind ON',exact:true}).click();
    const hide=page.getByRole('button',{name:'Hide shot settings'});if(await hide.count())await hide.click();
    if(target.method==='HUD'){
     const right=page.getByRole('button',{name:'Aim right',exact:true});for(let i=0;i<3;i++)await right.click();await page.clock.runFor(64);
    }else await holdKey(page,target.angle<0?'KeyA':'KeyD',Math.abs(target.angle)/.8*1000);
    const aimed=await state(page);assert.equal(aimed.ball.position.x,0);assert.equal(aimed.ball.position.z,0);
    const {arrow,launched}=await centeredShot(page,target.powerMs);
    assert.equal(launched.feedback,'PERFECT');const heading=Math.atan2(launched.ball.heading.x,launched.ball.heading.z);
    assert.ok(Math.abs(angularDistance(heading,arrow.yaw))<=.00900001);
    assert.ok(Math.abs(angularDistance(heading,arrow.yaw+launched.command.accuracy*.18))<1e-8);
    let hit;for(let i=0;i<300;i++){await page.clock.runFor(16);const s=await state(page);if(s.collision.last?.id===target.id){hit=s;break;}if(!s.ball.moving)break;}
    assert.ok(hit,`No actual collision with ${target.id}`);assert.equal(hit.collision.last.id,target.id);assert.ok(hit.collision.last.beforeSpeed>0);
    const terrain=await page.evaluate(()=>{const e=window.__golfIntegrationEngine,p=e.game.ball.position;return {height:e.game.terrain.heightAt(p.x,p.z),normal:e.game.terrain.normalAt(p.x,p.z)};});
    await page.screenshot({path:path.join(output,`${target.id}-actual-hit.png`)});
    await page.locator('canvas').focus();await holdKey(page,'KeyD',200);assert.equal((await state(page)).aimAngle,hit.aimAngle);
    assert.equal(await page.getByRole('button',{name:'Aim right',exact:true}).isDisabled(),true);
    const stopped=await settle(page);assert.equal(stopped.ball.motionState,'RESTING');assert.equal(stopped.collision.limitHits,0);
    return {start:'actual tee; no position, velocity or aim injection',method:target.method,aimed:aimed.aimAngle,arrow,command:launched.command,heading,collision:hit.collision,terrain,stopped:stopped.ball};
   });
  }
  await check('elevated lie reset aim, pointer cancellation and single-loop presentation',async()=>{
   await reset(page);
   // Only this control-focused fixture changes the lie; obstacle checks above all use the actual tee.
   const expected=await page.evaluate(()=>{const e=window.__golfIntegrationEngine,g=e.game;Object.assign(g.ball.position,{x:-5,y:g.terrain.heightAt(-5,24)+g.config.ballRadius,z:24});e.presentation.reset(g.ball);return Math.atan2(5,46);});
   await page.getByRole('button',{name:'Aim at hole',exact:true}).click();await page.clock.runFor(64);const s=await state(page);assert.ok(Math.abs(s.aimAngle-expected)<1e-8);assert.ok(s.ball.position.y>2);assert.equal(s.arrow.yaw,s.aimAngle);assert.equal(s.loops,1);
   const button=page.getByRole('button',{name:'Aim right',exact:true}),box=await button.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await button.dispatchEvent('pointercancel',{pointerId:1});await page.mouse.up();
   const stopped=await state(page);await page.clock.runFor(200);assert.equal((await state(page)).aimAngle,stopped.aimAngle);
   return {expected,angle:s.aimAngle,position:s.ball.position,arrow:s.arrow,loops:s.loops};
  });
  await check('desktop HUD layout and console remain usable',async()=>{
   await reset(page);for(const size of [{width:1440,height:900},{width:1280,height:720}]){
    await page.setViewportSize(size);await page.clock.runFor(64);
    for(const name of ['Aim left','Aim right','Aim at hole']){const b=await page.getByRole('button',{name,exact:true}).boundingBox();assert.ok(b&&b.y>=0&&b.y+b.height<=size.height);}
    await page.screenshot({path:path.join(output,`aim-hud-${size.width}x${size.height}.png`)});
   }assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);return {consoleErrors:report.consoleErrors,pageErrors:report.pageErrors};
  });
 }finally{save();await context.close();await browser.close();}
 if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
