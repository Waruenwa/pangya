/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr3/final-gameplay-qa');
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


async function realAim(page,angle){
 await page.locator('canvas').focus();
 for(let i=0;i<3;i++) {const s=await state(page),d=Math.atan2(Math.sin(angle-s.aimAngle),Math.cos(angle-s.aimAngle));if(Math.abs(d)<.009)break;
 const key=d<0?'KeyA':'KeyD';await page.keyboard.down(key);await page.waitForTimeout(Math.max(1,Math.abs(d)/.8*1000-8));await page.keyboard.up(key);}
}
async function realShot(page,power,angle){
 await realAim(page,angle);await page.keyboard.press('Space');
 await page.waitForFunction(p=>window.__golfIntegrationEngine.game.shot.power>=p,power,{polling:'raf'});await page.keyboard.press('Space');
 await page.waitForFunction(()=>Math.abs(window.__golfIntegrationEngine.game.shot.accuracy)<.045,null,{polling:'raf'});await page.keyboard.press('Space');
 const launched=await state(page);assert.equal(launched.status,'BALL_MOVING');return launched;
}
async function realSettle(page){await page.waitForFunction(()=>!window.__golfIntegrationEngine.game.ball.moving,null,{timeout:70000,polling:100});return state(page);}
async function choose(page,id){await page.locator('canvas').focus();const ids=['1W','3W','5W','3I','4I','5I','6I','7I','8I','9I','PW','SW','PT'];
 for(let i=0;i<15;i++){const s=await state(page);if(s.clubId===id)return;await page.keyboard.press(ids.indexOf(s.clubId)>ids.indexOf(id)?'ArrowUp':'ArrowDown');}throw Error('Cannot select '+id);}
async function plan(page){return page.evaluate(()=>{
 const g=window.__golfIntegrationEngine.game,c=g.config,origin=structuredClone(g.ball),clone=new g.constructor(c),putt=g.snapshot().putting;
 const aim=Math.atan2(c.hole.x-origin.position.x,c.hole.z-origin.position.z);let best=null;
 for(const offset of (putt?[0,-.03,.03,-.07,.07,-.15,.15]:[0,-.1,.1,-.2,.2]))for(let i=1;i<=45;i++){
  const power=i/46;clone.reset();clone.ball=structuredClone(origin);clone.wind=g.wind;
  const angle=Math.atan2(Math.sin(aim+offset),Math.cos(aim+offset));clone.executeShot({...g.shot.command(origin),power,accuracy:0,aimAngle:angle});
  for(let j=0;j<7200&&clone.ball.moving;j++)clone.advance(c.fixedStep);
  const s=clone.snapshot(),score=clone.hazardRules.events.length||clone.ball.moving?1e6:clone.ball.holed?(putt?-100:1e5):s.surface==='green'?(putt?s.distance:Math.abs(s.distance-3)):100+s.distance;
  if(!best||score<best.score)best={power,angle,score,clubId:g.snapshot().clubId};if(clone.ball.holed)return best;
 }return best;
 });}
async function main(){
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();report.method='Real wall-clock RAF, actual keyboard/buttons; no virtual clock, no live ball/state injection/reset during main playthrough. Offline clone search for later shot choices only.';
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);const page=await context.newPage();page.setDefaultTimeout(20000);
 page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text())});page.on('pageerror',e=>report.pageErrors.push(e.stack));
 report.shots=[];
 try{await page.goto(report.target);await attachTelemetry(page);await page.waitForTimeout(1500);
 await check('real initial tee, default wind and automatic recommendation',async()=>{const s=await state(page);assert.deepEqual(s.ball.position,{x:0,y:.22,z:0});assert.ok(s.wind.enabled);assert.equal(s.clubSelection,'auto');await page.screenshot({path:path.join(output,'01-tee.png')});return s;});
 await check('UP/DOWN selects all 12 flight clubs, boundaries and prediction changes preserve aim/camera mode',async()=>{
  await choose(page,'1W');const rows=[];for(const id of ['1W','3W','5W','3I','4I','5I','6I','7I','8I','9I','PW','SW']){
   const before=await state(page);await choose(page,id);await page.waitForTimeout(120);const s=await state(page);assert.equal(s.clubId,id);assert.equal(s.aimAngle,before.aimAngle);
   const preview=await page.evaluate(()=>window.__golfIntegrationEngine.prediction);rows.push({id,prediction:preview});}
  assert.equal(new Set(rows.map(r=>JSON.stringify(r.prediction?.position))).size,12);await page.keyboard.press('ArrowDown');assert.equal((await state(page)).clubId,'SW');return rows;});
 await check('behind/target camera, orbit independence, zoom and Auto controls',async()=>{
  await page.getByRole('button',{name:'Recommend club',exact:true}).click();assert.equal((await state(page)).clubSelection,'auto');const before=await state(page);
  await page.keyboard.press('KeyV');await page.waitForTimeout(1500);await page.screenshot({path:path.join(output,'02-target-view.png')});await page.keyboard.press('KeyV');
  await page.mouse.move(950,350);await page.mouse.down();await page.mouse.move(1020,370,{steps:5});await page.mouse.up();await page.mouse.wheel(0,100);assert.equal((await state(page)).aimAngle,before.aimAngle);return state(page);});
 await check('uninterrupted no-fixture real-clock hole using Driver, Iron, Wedge and Putter',async()=>{
  for(const [id,power] of [['1W',.2],['7I',.2]]){await choose(page,id);const s=await state(page),aim=Math.atan2(-s.ball.position.x,70-s.ball.position.z)-.1;
   const launch=await realShot(page,power,aim),end=await realSettle(page);report.shots.push({club:id,launch,end});save();await page.screenshot({path:path.join(output,`shot-${report.shots.length}-${id}.png`)});}
  await choose(page,'SW');
  for(let i=0;i<14;i++){
   const before=await state(page);if(before.status==='HOLE_COMPLETE')break;
   const next=await plan(page);assert.ok(next.score<1e5,'No safe input plan');
   const launch=await realShot(page,next.power,next.angle),end=await realSettle(page);report.shots.push({plan:next,club:launch.command.clubId,launch,end});save();
   await page.screenshot({path:path.join(output,`shot-${report.shots.length}-${launch.command.clubId}.png`)});
   if(end.surface==='green'&&!end.ball.holed){assert.equal(end.clubId,'PT');
    if(!report.greenSelection){const rows=[];await choose(page,'1W');for(const id of ['1W','3W','5W','3I','4I','5I','6I','7I','8I','9I','PW','SW','PT']){await choose(page,id);rows.push((await state(page)).clubId);}report.greenSelection=rows;
     await page.getByRole('button',{name:'Recommend club',exact:true}).click();await page.screenshot({path:path.join(output,'03-auto-putter-green.png')});}
   }
  }
  const end=await state(page);assert.equal(end.status,'HOLE_COMPLETE');assert.ok(report.shots.some(s=>s.club==='PT'));assert.ok(report.greenSelection?.length===13);
  await page.screenshot({path:path.join(output,'04-hole-complete.png')});return {end,shots:report.shots.length,all13:report.greenSelection};
 });
 await check('console, scoring, render loop and compact HUD',async()=>{assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);const s=await state(page);assert.equal(s.loops,1);
 await page.setViewportSize({width:1280,height:720});await page.screenshot({path:path.join(output,'05-hud-1280.png')});return {strokes:s.strokes,shots:report.shots.length,loops:s.loops};});
 }finally{save();await context.close();await browser.close();}
 if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
