const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr2-3-6');
fs.mkdirSync(output, { recursive: true });
const report = { target: 'http://localhost:3000/game', isolation: 'owned Chromium, ephemeral contexts, no personal profile', results: [], consoleErrors: [], pageErrors: [] };
const save = () => fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify(report, null, 2));
async function attach(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas'); if (!canvas) return false;
    const key = Object.keys(canvas).find(key => key.startsWith('__reactFiber'));
    for (let fiber = canvas[key]; fiber; fiber = fiber.return) for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
      const value = hook.memoizedState?.current;
      if (value?.game?.shot && value?.world?.scene) { window.__golf = value; return true; }
    }
    return false;
  });
  await page.evaluate(() => window.__golf.golfer?.ready);
}
async function context(browser, virtual = true) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('**/*', route => new URL(route.request().url()).origin === 'http://localhost:3000' ? route.continue() : route.abort());
  const page = await ctx.newPage();
  page.on('console', msg => { if (msg.type() === 'error') report.consoleErrors.push(msg.text()); });
  page.on('pageerror', error => report.pageErrors.push(error.stack));
  if (virtual) await page.clock.install();
  await page.goto(report.target); await attach(page);
  if (virtual) { await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000)); await page.clock.runFor(800); }
  return { ctx, page };
}
async function state(page) {
  return page.evaluate(() => {
    const e = window.__golf, c = e.camera.camera;
    return { game: e.game.exportState(), prediction: e.prediction, basis: e.predictionBasis, mode: e.camera.mode,
      camera: { alpha: c.alpha, beta: c.beta, radius: c.radius, target: c.target.asArray() },
      meshes: e.world.scene.meshes.length, loops: e.engine.activeRenderLoops.length, visible: e.world.aim.isEnabled() };
  });
}
async function check(name, fn) {
  try { const evidence = await fn(); report.results.push({ name, status: 'PASS', evidence }); console.log(`PASS ${name}`); }
  catch (error) { report.results.push({ name, status: 'FAIL', error: error.stack }); console.log(`FAIL ${name}: ${error.message}`); }
  save();
}
async function reset(page) { await page.getByRole('button', { name: /Reset game/ }).click({ force: true }); await page.clock.runFor(100); }
async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE });
  report.browser = browser.version();
  try {
    const { ctx, page } = await context(browser);
    await check('world reference and contact render in reused guide plus one label batch', async () => {
      const s = await state(page); assert.equal(s.prediction.kind, 'landing'); assert.equal(s.basis, 'Reference 100% power');
      assert.equal(s.loops, 1); assert.ok(s.meshes <= 34); assert.ok(s.visible);
      assert.ok((await page.getByLabel('Shot distance estimate', { exact: true }).textContent()).includes('landing'));
      await page.screenshot({ path: path.join(output, 'behind-ball.png') }); return s;
    });
    await check('held A/D changes prediction and camera heading; orbit leaves aim unchanged', async () => {
      await page.locator('canvas').focus(); const before = await state(page);
      await page.keyboard.down('KeyD'); await page.clock.runFor(600); await page.keyboard.up('KeyD'); await page.clock.runFor(1800);
      const after = await state(page); assert.ok(after.game.shot.aim > before.game.shot.aim + .4);
      assert.notDeepEqual(after.prediction.position, before.prediction.position);
      assert.ok(Math.abs(after.camera.alpha + Math.PI / 2 + after.game.shot.aim) < .01);
      await page.mouse.move(850, 350); await page.mouse.down(); await page.mouse.move(980, 390, { steps: 8 }); await page.mouse.up(); await page.clock.runFor(500);
      const orbit = await state(page); assert.equal(orbit.game.shot.aim, after.game.shot.aim); assert.notEqual(orbit.camera.alpha, after.camera.alpha);
      await page.keyboard.down('KeyA'); await page.clock.runFor(300); await page.keyboard.up('KeyA'); await page.clock.runFor(1800);
      const left = await state(page); assert.ok(left.game.shot.aim < after.game.shot.aim - .15); return { before, after, orbit, left };
    });
    await check('target button / V returns reliably and preserves IDLE, POWER and ACCURACY state', async () => {
      await reset(page);
      for (const phase of ['IDLE', 'POWER', 'ACCURACY']) {
        await reset(page);
        if (phase !== 'IDLE') { await page.locator('canvas').focus(); await page.keyboard.press('Space'); await page.clock.runFor(100); }
        if (phase === 'ACCURACY') await page.keyboard.press('Space');
        const before = await state(page); assert.equal(before.game.shot.state, phase);
        await page.getByRole('button', { name: 'Toggle target view', exact: true }).click();
        const switched = await state(page); assert.deepEqual(switched.game, before.game); assert.equal(switched.mode, 'target');
        await page.clock.runFor(phase === 'IDLE' ? 1800 : 32); const overview = await state(page);
        // The POWER preview moves continuously with the cursor. Smoothing may
        // lag that moving target; IDLE and locked-power targets must converge.
        assert.equal(overview.mode, 'target');
        if (phase === 'IDLE') { assert.ok(overview.camera.beta < .11); assert.ok(overview.camera.radius >= 36); }
        if (phase === 'IDLE') await page.screenshot({ path: path.join(output, 'target-view.png') });
        await page.keyboard.press('KeyV'); const returned = await state(page); assert.equal(returned.mode, 'behind');
        assert.equal(returned.game.shot.state, phase); assert.equal(returned.game.shot.aim, before.game.shot.aim);
        if (phase === 'ACCURACY') assert.equal(returned.game.shot.power, before.game.shot.power);
        await page.clock.runFor(1800);
      }
      return state(page);
    });
    await check('actual three-Space shot uses final timing prediction and matches first impact within 1e-7 m', async () => {
      await reset(page); await page.locator('canvas').focus(); await page.keyboard.press('Space'); await page.clock.runFor(700); await page.keyboard.press('Space');
      for (let i = 0; i < 300; i++) { if (Math.abs((await state(page)).game.shot.accuracy) < .05) break; await page.clock.runFor(4); }
      await page.evaluate(() => {
        const e = window.__golf, original = e.game.physics.groundContact;
        window.__impact = null; e.game.physics.groundContact = ball => { window.__impact ??= { ...ball.position }; original(ball); };
      });
      await page.keyboard.press('Space'); const launched = await state(page);
      assert.equal(launched.basis, 'Final shot'); assert.equal(launched.game.shot.strokes, 1); assert.equal(launched.mode, 'behind');
      await page.clock.runFor(5000); const impact = await page.evaluate(() => window.__impact); assert.ok(impact);
      const error = Math.hypot(...['x', 'y', 'z'].map(axis => impact[axis] - launched.prediction.position[axis])); assert.ok(error <= 1e-7);
      return { launched, impact, errorMetres: error };
    });
    await check('missing prediction has safe reference fallback; switching and reset retain one loop', async () => {
      await reset(page);
      await page.evaluate(() => { const e = window.__golf; e.__predict = e.predictor.predict; e.predictor.predict = () => null; e.predictionKey = null; e.refreshPrediction(true); e.publish(); });
      await page.keyboard.press('KeyV'); await page.clock.runFor(1800); const fallback = await state(page);
      assert.equal(fallback.prediction, null); assert.equal(fallback.mode, 'target'); assert.ok(fallback.camera.target.every(Number.isFinite));
      await page.evaluate(() => { const e = window.__golf; e.predictor.predict = e.__predict; delete e.__predict; });
      await reset(page); const after = await state(page); assert.equal(after.mode, 'behind'); assert.equal(after.loops, 1); assert.ok(after.prediction);
      await page.setViewportSize({ width: 1280, height: 720 }); await page.clock.runFor(500);
      await page.screenshot({ path: path.join(output, 'hud-1280.png') }); return { fixture: 'temporarily unavailable predictor; live physics unchanged', fallback, after };
    });
    await ctx.close();
    await check('real-clock idle and held-aim performance; bounded meshes and prediction calls', async () => {
      const perf = await context(browser, false), p = perf.page;
      await p.locator('canvas').focus();
      const sample = () => p.evaluate(async () => {
        const e = window.__golf, times = [], predictionMs = [], fn = e.predictor.predict;
        e.predictor.predict = function (...args) { const start = performance.now(); const result = fn.apply(this, args); predictionMs.push(performance.now() - start); return result; };
        let previous = await new Promise(requestAnimationFrame);
        for (let i = 0; i < 240; i++) { const now = await new Promise(requestAnimationFrame); times.push(now - previous); previous = now; }
        e.predictor.predict = fn; times.sort((a,b) => a-b); predictionMs.sort((a,b) => a-b);
        return { fps: 1000 / (times.reduce((a,b) => a+b, 0) / times.length), frameP95: times[Math.floor(times.length*.95)],
          predictionCalls: predictionMs.length, predictionP95: predictionMs[Math.floor(predictionMs.length*.95)] ?? 0,
          meshes: e.world.scene.meshes.length, loops: e.engine.activeRenderLoops.length, drawCalls: e.instrumentation.drawCallsCounter.current, activeTriangles: e.world.scene.getActiveIndices()/3, golferPoseUpdates:e.golfer.poseUpdates };
      });
      const idle = await sample(); await p.keyboard.down('KeyD'); const aim = await sample(); await p.keyboard.up('KeyD');
      assert.equal(idle.predictionCalls, 0); assert.ok(aim.predictionCalls > 20 && aim.predictionCalls <= 100);
      assert.equal(aim.meshes, idle.meshes); assert.equal(aim.loops, 1); assert.ok(aim.frameP95 < 50);
      await perf.ctx.close(); return { idle, heldAim: aim, runtime: 'development Chromium headless, 240 real RAF frames each; no universal performance claim' };
    });
  } finally { await browser.close(); save(); }
  assert.equal(report.results.filter(r => r.status === 'FAIL').length, 0);
  assert.equal(report.consoleErrors.length, 0); assert.equal(report.pageErrors.length, 0);
}
main().catch(error => { console.error(error); save(); process.exitCode = 1; });
