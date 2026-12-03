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
const save = () => fs.writeFileSync(path.join(output, 'before-focus-results.json'), JSON.stringify(report, null, 2));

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

async function main(){
 const browser=await chromium.launch({headless:false,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});await restrictToGame(context);const page=await context.newPage();
 try{await page.clock.install();await page.goto(report.target);await attachTelemetry(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(800);
  await page.locator('canvas').focus();const start=await state(page);await page.keyboard.down('KeyD');await page.clock.runFor(1000);await page.keyboard.up('KeyD');const canvas=await state(page);
  await settings(page);const focused=await page.evaluate(()=>document.activeElement?.textContent);await page.keyboard.down('KeyD');await page.clock.runFor(1000);await page.keyboard.up('KeyD');const afterSettings=await state(page);
  await page.getByRole('button',{name:'Wind ON',exact:true}).click();const windFocus=await page.evaluate(()=>document.activeElement?.textContent);await page.keyboard.down('KeyA');await page.clock.runFor(1000);await page.keyboard.up('KeyA');const afterWind=await state(page);
  report.results.push({name:'before-change focus reproduction',status:'OBSERVED',evidence:{start:start.aimAngle,afterCanvasHold:canvas.aimAngle,settingsFocus:focused,afterSettingsHold:afterSettings.aimAngle,windFocus,afterWindHold:afterWind.aimAngle}});
  await page.screenshot({path:path.join(output,'before-focus.png')});save();
 }finally{await context.close();await browser.close();}
}
main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
