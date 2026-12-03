/* Browser integration harness. Uses an explicitly supplied, already installed
 * playwright-core module; does not connect to a personal browser/profile. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/integration');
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

async function fixture(page, position, aimAngle = 0) {
  // Controlled starting lies for integration coverage, not a claim that a human
  // played to these positions. All shots/capture use real UI input and physics.
  await reset(page);
  await page.evaluate(({ position, aimAngle }) => {
    const e = window.__golfIntegrationEngine;
    Object.assign(e.game.ball.position, position); e.game.shot.aim = aimAngle;
    e.presentation.reset(e.game.ball); e.publish();
  }, { position, aimAngle });
  await page.clock.runFor(64);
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

async function waitCollision(page) {
  for (let i = 0; i < 240; i++) {
    const sample = await state(page);
    if (sample.collision.count > 0) return sample;
    await page.clock.runFor(16);
  }
  throw new Error('No obstacle collision within 3.84 simulated seconds');
}

async function obstacleFixture(page, id, lateral = 0, height = 0.22) {
  const obstacle = await page.evaluate(id => window.__golfIntegrationEngine.game.registry.enabled.find(o => o.id === id), id);
  const yaw = obstacle.rotation;
  const start = { x: obstacle.position.x - Math.sin(yaw) * 5 + Math.cos(yaw) * lateral,
    y: height, z: obstacle.position.z - Math.cos(yaw) * 5 - Math.sin(yaw) * lateral };
  await fixture(page, start, yaw); await settings(page);
  await page.getByRole('button', { name: /^Wind ON$/ }).click({ force: true });
  return obstacle;
}

async function collisionChecks(page) {
  for (const [name, id, lateral] of [['rock-direct', 'rock_01', 0], ['rock-glancing', 'rock_01', 1.1], ['tree-trunk', 'tree_00', 0], ['wall', 'wall_01', 0]]) {
    await check(`collision-${name}-real-input`, async () => {
      const obstacle = await obstacleFixture(page, id, lateral);
      const launched = await launchFeedback(page, 'PERFECT', 350);
      const hit = await waitCollision(page);
      assert.equal(hit.collision.last.id, id);
      assert.ok(hit.collision.last.afterSpeed <= hit.collision.last.beforeSpeed + 1e-8);
      if (lateral) assert.ok(hit.ball.velocity.x > 0.1);
      await page.screenshot({ path: path.join(output, `${name}-collision.png`) });
      const stopped = await settle(page); assert.equal(stopped.ball.moving, false);
      assert.equal(stopped.collision.limitHits, 0);
      await page.getByRole('button', { name: /Reset game/ }).click({ force: true }); await page.clock.runFor(64);
      assert.equal((await state(page)).collision.count, 0);
      return { fixture: 'Starting lie five metres before actual shared-metadata obstacle; actual 3-Space shot', obstacle, launched, hit, stopped };
    });
  }
  await check('collision-high-speed-CCD-all-three-shapes-controlled-fixture', async () => {
    const samples = [];
    for (const id of ['rock_01', 'tree_00', 'wall_01']) {
      const obstacle = await obstacleFixture(page, id);
      await page.evaluate(obstacle => {
        const e = window.__golfIntegrationEngine;
        e.game.ball.position.y = obstacle.position.y;
        e.game.ball.velocity.x = Math.sin(obstacle.rotation) * 2000;
        e.game.ball.velocity.z = Math.cos(obstacle.rotation) * 2000;
        e.game.ball.velocity.y = 0; e.game.ball.moving = true; e.game.shot.state = 'BALL_MOVING';
        e.presentation.reset(e.game.ball);
      }, obstacle);
      await page.clock.runFor(16); const hit = await state(page);
      assert.equal(hit.collision.last.id, id); assert.ok(hit.collision.last.beforeSpeed > 1900);
      const side = (hit.ball.position.x - obstacle.position.x) * Math.sin(obstacle.rotation) +
        (hit.ball.position.z - obstacle.position.z) * Math.cos(obstacle.rotation);
      assert.ok(side < 0, 'must remain on incident side after reflecting, never tunnel');
      assert.ok(hit.collision.last.afterSpeed <= hit.collision.last.beforeSpeed + 1e-8);
      samples.push({ id, side, hit });
    }
    return { fixture: '2000 m/s stress velocity exceeds legal shot speed; uses real browser simulation, not a shot command', samples };
  });
  await check('collision-debug-toggle-contact-bounds-and-cleanup', async () => {
    await obstacleFixture(page, 'rock_01');
    const before = await state(page); assert.equal(before.collision.debugMeshes, 0);
    await page.getByRole('button', { name: 'Colliders OFF', exact: true }).click({ force: true });
    await page.clock.runFor(300); const enabled = await state(page); assert.equal(enabled.collision.debugMeshes, 5);
    await launchFeedback(page, 'PERFECT', 350); const hit = await waitCollision(page); await page.clock.runFor(300);
    const overlay = await page.getByLabel('Rendering performance').innerText();
    assert.ok(overlay.includes('rock_01') && overlay.includes('Normal:') && overlay.includes('Sphere: rock'));
    await page.screenshot({ path: path.join(output, 'collision-debug.png') });
    await page.getByRole('button', { name: 'Colliders ON', exact: true }).click({ force: true });
    await page.clock.runFor(64); assert.equal((await state(page)).collision.debugMeshes, 0);
    return { before, enabled, hit, overlay, after: await state(page) };
  });
  await check('collision-wind-and-spin-preserved-with-camera-follow', async () => {
    await obstacleFixture(page, 'rock_01');
    await page.getByRole('button', { name: /^Wind OFF$/ }).click({ force: true });
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Increase Sidespin', exact: true }).click({ force: true });
    const launched = await launchFeedback(page, 'PERFECT', 350); const hit = await waitCollision(page);
    assert.equal(hit.collision.last.id, 'rock_01'); assert.equal(launched.command.spin.horizontal, 0.2);
    assert.deepEqual(hit.ball.wind, launched.ball.wind);
    assert.ok(Math.abs(hit.activeSpin.horizontal) < 0.2 && Math.abs(hit.activeSpin.horizontal) > 0);
    const alpha = hit.camera.alpha; await page.clock.runFor(100);
    const after = await state(page); assert.ok(Math.abs(after.camera.alpha - alpha) < 1e-9);
    assert.ok(after.camera.position.every(Number.isFinite));
    return { launched, hit, after };
  });
  await check('collision-putting-against-green-rock-real-input', async () => {
    await fixture(page, { x: 7, y: 0.22, z: 62.5 });
    assert.equal((await state(page)).putting, true);
    const launched = await launchFeedback(page, 'PERFECT', 700);
    const hit = await waitCollision(page); assert.equal(hit.collision.last.id, 'rock_green');
    const stopped = await settle(page); assert.equal(stopped.ball.moving, false); assert.ok(stopped.ball.position.z < 65);
    return { fixture: 'Green lie before shared-metadata green rock', launched, hit, stopped };
  });
}

async function main() {
  const browser = await chromium.launch({ headless: process.env.GOLF_HEADLESS === '1',
    executablePath: process.env.GOLF_BROWSER_EXECUTABLE });
  report.browser = browser.version();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await restrictToGame(context);
  let liveContext;
  const page = await context.newPage();
  page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
  page.on('pageerror', error => report.pageErrors.push(error.stack));
  page.setDefaultTimeout(15000);
  try {
    await page.clock.install();
    await page.goto(report.target);
    await page.getByRole('button', { name: /Reset game/ }).waitFor();
    await page.waitForFunction(() => !document.querySelector('button[disabled]')?.textContent?.includes('Reset'));
    await attachTelemetry(page);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    for (let i = 0; i < 8; i++) {
      await page.clock.runFor(100);
      await new Promise(resolve => setTimeout(resolve, 80));
      if (await page.evaluate(() => window.__golfIntegrationEngine.world.scene.isReady())) break;
    }
    await check('bootstrap', async () => {
      const initial = await state(page);
      assert.equal(initial.status, 'IDLE'); assert.equal(initial.loops, 1);
      assert.ok(await page.evaluate(() => window.__golfIntegrationEngine.world.scene.getActiveMeshes().length > 5), 'course meshes must render');
      assert.equal(await page.getByRole('meter', { name: 'Unified shot gauge' }).count(), 1);
      await page.screenshot({ path: path.join(output, 'desktop-1440-initial.png') });
      return initial;
    });
    if (process.env.GOLF_SMOKE === '1') return;
    if (process.env.GOLF_COLLISION === '1') await collisionChecks(page);
    await check('unified-gauge-three-space-and-stroke', async () => {
      await reset(page); await beginTiming(page);
      const locked = await state(page);
      assert.equal(locked.strokes, 0);
      await page.clock.runFor(64); // allow the 30 Hz React HUD to publish its marker
      assert.equal(await page.getByLabel('Locked power marker').count(), 1);
      await page.clock.runFor(100);
      const returning = await state(page);
      assert.equal(returning.power, locked.power);
      assert.ok(returning.gauge.position < locked.gauge.position);
      await page.keyboard.press('Space'); const shot = await state(page);
      assert.equal(shot.strokes, 1); assert.equal(shot.status, 'BALL_MOVING');
      await page.keyboard.press('Space'); assert.equal((await state(page)).strokes, 1);
      return { locked, returning, command: shot.command };
    });
    for (const feedback of ['PERFECT', 'GREAT', 'GOOD', 'MISS']) {
      await check(`feedback-${feedback}`, async () => {
        await reset(page); const launched = await launchFeedback(page, feedback);
        await page.screenshot({ path: path.join(output, `feedback-${feedback.toLowerCase()}.png`) });
        return { feedback: launched.feedback, command: launched.command, strokes: launched.strokes };
      });
    }
    await check('aim-A-D-and-independent-camera-orbit', async () => {
      await reset(page); await page.locator('canvas').focus();
      const initial = await state(page);
      await page.keyboard.down('KeyD'); await page.clock.runFor(400); await page.keyboard.up('KeyD');
      const right = await state(page); assert.ok(right.aimAngle > initial.aimAngle);
      assert.ok(Math.abs(right.arrow.yaw - right.aimAngle) < 1e-9);
      await page.keyboard.down('KeyA'); await page.clock.runFor(200); await page.keyboard.up('KeyA');
      const left = await state(page); assert.ok(left.aimAngle < right.aimAngle);
      await page.mouse.move(720, 330); await page.mouse.down(); await page.mouse.move(930, 360, { steps: 12 }); await page.mouse.up();
      await page.clock.runFor(400); const orbit = await state(page);
      assert.equal(orbit.aimAngle, left.aimAngle);
      assert.ok(Math.abs(orbit.camera.alpha - left.camera.alpha) > 0.01);
      await page.screenshot({ path: path.join(output, 'aim-and-orbit.png') });
      return { initial: initial.aimAngle, right: right.aimAngle, left: left.aimAngle, orbit };
    });
    await check('wind-on-vs-off-real-flight', async () => {
      const samples = [];
      for (const enabled of [false, true]) {
        await reset(page); await settings(page);
        const current = await state(page);
        if (current.wind.enabled !== enabled) await page.getByRole('button', { name: /^Wind (ON|OFF)$/ }).click({ force: true });
        const launch = await launchFeedback(page);
        await page.clock.runFor(1000); const flight = await state(page);
        assert.ok(flight.ball.position.y > 0.22);
        assert.deepEqual(flight.ball.wind, launch.ball.wind);
        assert.equal(await page.getByRole('button', { name: /^Wind (ON|OFF)$/ }).isDisabled(), true);
        samples.push({ enabled, launch, flight });
      }
      assert.ok(samples[1].flight.ball.position.x > samples[0].flight.ball.position.x + 0.1);
      return samples;
    });
    await check('headwind-tailwind-crosswind-controlled-environment', async () => {
      const samples = [];
      for (const [kind, direction, enabled] of [['calm', 0, false], ['head', Math.PI, true], ['tail', 0, true], ['cross', Math.PI / 2, true]]) {
        await reset(page);
        await page.evaluate(({ direction, enabled }) => {
          const e = window.__golfIntegrationEngine;
          e.game.wind = Object.freeze({ enabled, direction, speed: 3,
            x: enabled ? Math.sin(direction) * 3 : 0, z: enabled ? Math.cos(direction) * 3 : 0 });
          e.publish();
        }, { direction, enabled });
        const launched = await launchFeedback(page); await page.clock.runFor(1000);
        const flight = await state(page);
        samples.push({ kind, launched, flight, normalizedForwardTravel: flight.ball.position.z / launched.ball.velocity.z });
      }
      assert.ok(samples[1].normalizedForwardTravel < samples[0].normalizedForwardTravel);
      assert.ok(samples[2].normalizedForwardTravel > samples[0].normalizedForwardTravel);
      assert.ok(samples[3].flight.ball.position.x > 0.2);
      return { fixture: 'Trusted starting wind varied before real keyboard shot; wind cannot be edited mid-shot', samples };
    });
    await check('spin-controls-command-and-physical-curvature', async () => {
      const samples = [];
      for (const side of ['Decrease Sidespin', 'Increase Sidespin']) {
        await reset(page); await settings(page);
        await page.getByRole('button', { name: /^Wind ON$/ }).click({ force: true });
        for (let i = 0; i < 5; i++) await page.getByRole('button', { name: side, exact: true }).click({ force: true });
        await page.getByRole('button', { name: 'Decrease Top / Back', exact: true }).click({ force: true });
        const launched = await launchFeedback(page);
        assert.equal(launched.command.spin.vertical, -0.1);
        assert.equal(launched.command.spin.horizontal, side.startsWith('Decrease') ? -0.5 : 0.5);
        await page.clock.runFor(1000); const flight = await state(page);
        assert.ok(Math.abs(flight.activeSpin.horizontal) < 0.5);
        samples.push({ launched, flight });
      }
      assert.ok(samples[0].flight.ball.position.x < 0);
      assert.ok(samples[1].flight.ball.position.x > 0);
      return samples;
    });
    await check('topspin-vs-backspin-real-flight', async () => {
      const samples = [];
      for (const direction of ['Increase Top / Back', 'Decrease Top / Back']) {
        await reset(page); await settings(page);
        await page.getByRole('button', { name: /^Wind ON$/ }).click({ force: true });
        for (let i = 0; i < 5; i++) await page.getByRole('button', { name: direction, exact: true }).click({ force: true });
        const launched = await launchFeedback(page);
        await page.clock.runFor(1000); samples.push({ launched, flight: await state(page) });
      }
      assert.equal(samples[0].launched.command.spin.vertical, 0.5);
      assert.equal(samples[1].launched.command.spin.vertical, -0.5);
      assert.ok(samples[1].flight.ball.position.y > samples[0].flight.ball.position.y);
      return samples;
    });
    await check('camera-follow-no-orbit-drift-and-smooth-return', async () => {
      await reset(page); await launchFeedback(page);
      const poses = [];
      for (let i = 0; i < 40; i++) { await page.clock.runFor(16); poses.push(await state(page)); }
      assert.ok(poses.at(-1).ball.position.z > poses[0].ball.position.z);
      for (const pose of poses) {
        assert.ok(Math.abs(pose.camera.alpha - poses[0].camera.alpha) < 1e-9);
        assert.ok(Math.abs(pose.camera.beta - poses[0].camera.beta) < 1e-9);
        assert.ok(Math.abs(pose.camera.radius - poses[0].camera.radius) < 1e-9);
        assert.ok(pose.camera.position[1] >= 0.9);
      }
      await page.mouse.move(720, 330); await page.mouse.down(); await page.mouse.move(900, 330, { steps: 10 }); await page.mouse.up();
      await page.clock.runFor(300);
      const orbit = await state(page); const stopped = await settle(page);
      await page.clock.runFor(1800); const returned = await state(page);
      const desired = -Math.PI / 2 - returned.aimAngle;
      assert.ok(Math.abs(Math.atan2(Math.sin(returned.camera.alpha - desired), Math.cos(returned.camera.alpha - desired))) < 0.02);
      return { poses, orbit, stopped, returned, note: 'Sampled orbit/follow invariants, not a human perceptual judgement on every GPU/display.' };
    });
    await check('terrain-lies-and-launch-penalties-controlled-fixtures', async () => {
      const samples = [];
      for (const [surface, x, z, multiplier] of [['tee', 0, 0, 1], ['fairway', 0, 30, 1], ['rough', 35, 30, 0.8], ['bunker', -11, 48, 0.6]]) {
        await fixture(page, { x, y: 0.22, z }, 0.35); await settings(page);
        await page.getByRole('button', { name: /^Wind ON$/ }).click({ force: true });
        assert.equal((await state(page)).surface, surface);
        const launched = await launchFeedback(page);
        const speed = Math.hypot(...Object.values(launched.ball.velocity));
        assert.ok(Math.abs(speed / (1 + launched.command.power * 29) - multiplier) < 1e-9);
        const stopped = await settle(page); assert.equal(stopped.status, 'IDLE');
        samples.push({ surface, launched, stopped });
      }
      return { fixture: 'Ball placed at each named lie before real three-Space shots', samples };
    });
    await check('green-putter-hole-capture-and-completion-controlled-fixture', async () => {
      await fixture(page, { x: 0, y: 0.22, z: 65 }); await settings(page);
      assert.equal((await state(page)).putting, true);
      await page.getByRole('button', { name: 'IRON', exact: true }).click({ force: true });
      assert.equal((await state(page)).putting, false);
      await page.getByRole('button', { name: 'PUTTER', exact: true }).click({ force: true });
      const launched = await launchFeedback(page, 'PERFECT', 516);
      assert.equal(launched.command.clubId, 'putter'); assert.equal(launched.ball.velocity.y, 0);
      const stopped = await settle(page);
      assert.equal(stopped.status, 'HOLE_COMPLETE'); assert.equal(stopped.strokes, 1);
      await page.clock.runFor(64);
      assert.ok((await page.getByText('Hole complete!', { exact: true }).count()) > 0);
      await page.locator('canvas').focus(); await page.keyboard.press('Space');
      assert.equal((await state(page)).strokes, 1);
      await page.screenshot({ path: path.join(output, 'hole-complete.png') });
      return { fixture: 'Green lie at (0, 0.22, 65)', launched, stopped };
    });
    await check('putter-overspeed-cup-rejection-controlled-fixture', async () => {
      await fixture(page, { x: 0, y: 0.22, z: 69 });
      const launched = await launchFeedback(page, 'PERFECT', 1184);
      assert.equal(launched.command.clubId, 'putter');
      await page.clock.runFor(250); const passed = await state(page);
      assert.ok(passed.ball.position.z > 70);
      assert.equal(passed.ball.holed, false); assert.equal(passed.status, 'BALL_MOVING');
      return { fixture: 'One metre short of cup; full-power real putt', launched, passed };
    });
    await check('reset-IDLE-POWER-ACCURACY-BALL_MOVING-HOLE_COMPLETE', async () => {
      const stages = [];
      for (const stage of ['IDLE', 'POWER', 'ACCURACY', 'BALL_MOVING']) {
        await reset(page);
        if (stage === 'POWER') { await page.keyboard.press('Space'); await page.clock.runFor(200); }
        if (stage === 'ACCURACY') await beginTiming(page);
        if (stage === 'BALL_MOVING') await launchFeedback(page);
        const before = await state(page); assert.equal(before.status, stage);
        await reset(page); const after = await state(page);
        assert.equal(after.strokes, 0); assert.equal(after.power, 0); assert.equal(after.accuracy, 0);
        assert.deepEqual(after.ball.position, { x: 0, y: 0.22, z: 0 });
        assert.deepEqual(after.spin, { vertical: 0, horizontal: 0 }); assert.equal(after.wind.enabled, true);
        stages.push({ stage, after });
      }
      await fixture(page, { x: 0, y: 0.22, z: 65 }); await launchFeedback(page, 'PERFECT', 516); await settle(page);
      assert.equal((await state(page)).status, 'HOLE_COMPLETE'); await reset(page);
      stages.push({ stage: 'HOLE_COMPLETE', after: await state(page) }); return stages;
    });
    await check('desktop-HUD-layout-and-settings', async () => {
      await reset(page); const layouts = [];
      for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height }); await page.clock.runFor(200);
        const meter = await page.getByRole('meter', { name: 'Unified shot gauge' }).boundingBox();
        assert.ok(Math.abs(meter.x + meter.width / 2 - width / 2) < 3);
        assert.ok(meter.y > height / 2 && meter.y + meter.height < height);
        assert.equal(await page.getByLabel('Shot gauge cursor').count(), 1);
        await settings(page);
        assert.equal(await page.getByRole('button', { name: 'Increase Sidespin', exact: true }).isVisible(), true);
        const screenshot = `desktop-${width}x${height}.png`;
        await page.screenshot({ path: path.join(output, screenshot) }); layouts.push({ width, height, meter, screenshot });
      }
      return layouts;
    });

    // Real-time performance: fresh page, no virtual clock. Do not interpret the
    // deterministic timing-page FPS as a hardware benchmark.
    await page.close();
    liveContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await restrictToGame(liveContext);
    const live = await liveContext.newPage();
    live.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
    live.on('pageerror', error => report.pageErrors.push(error.stack));
    await live.goto(report.target); await attachTelemetry(live);
    await live.getByRole('button', { name: 'FPS OFF', exact: true }).click();
    await check('real-time-FPS-stationary-camera-and-console', async () => {
      await live.waitForTimeout(1800);
      const initial = await state(live), positions = [];
      for (let i = 0; i < 12; i++) {
        await live.waitForTimeout(100); positions.push((await state(live)).camera);
      }
      assert.equal(initial.loops, 1);
      for (const c of positions) {
        assert.ok(Math.abs(c.alpha - initial.camera.alpha) < 1e-9);
        assert.ok(Math.abs(c.beta - initial.camera.beta) < 1e-9);
      }
      const overlay = await live.getByLabel('Rendering performance').innerText();
      report.realTimeOverlay = overlay; save();
      const fps = Number(overlay.match(/([\d.]+)\s*FPS/)?.[1]); assert.ok(fps > 0);
      const gpu = await live.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl2');
        const extension = gl.getExtension('WEBGL_debug_renderer_info');
        return extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : 'unavailable';
      });
      const sampleFrames = () => live.evaluate(() => new Promise(resolve => {
        const e = window.__golfIntegrationEngine, deltas = [];
        let previous = performance.now();
        const observer = e.engine.onEndFrameObservable.add(() => {
          const now = performance.now(); deltas.push(now - previous); previous = now;
          if (deltas.length === 180) {
            e.engine.onEndFrameObservable.remove(observer);
            const sorted = [...deltas].sort((a, b) => a - b);
            const meanMs = deltas.reduce((a, b) => a + b, 0) / deltas.length;
            resolve({ frames: deltas.length, meanMs, meanFps: 1000 / meanMs,
              p95Ms: sorted[Math.floor(sorted.length * 0.95)], p99Ms: sorted[Math.floor(sorted.length * 0.99)], maxMs: sorted.at(-1) });
          }
        });
      }));
      const frameSamples = [];
      for (let sample = 0; sample < 3; sample++) frameSamples.push(await sampleFrames());
      const frameSample = frameSamples[1];
      await live.screenshot({ path: path.join(output, 'real-time-fps.png') });
      assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.consoleErrors, []);
      return { fps, overlay, gpu, frameSample, frameSamples, initial, positions, note: 'Three consecutive 180-frame real-time samples; middle sample is reported alongside all samples. Moving-camera perceptual jitter and long GPU/memory sessions remain manual checks.' };
    });
    if (process.env.GOLF_COLLISION === '1') await check('real-time-collision-CPU-and-render-budget', async () => {
      // Real clock and real keyboard. Only the initial lie is controlled.
      await live.evaluate(() => {
        const e = window.__golfIntegrationEngine, obstacle = e.game.registry.enabled.find(o => o.id === 'rock_01');
        e.reset(); e.game.setWindEnabled(false);
        Object.assign(e.game.ball.position, { x: obstacle.position.x, y: 0.22, z: obstacle.position.z - 5 });
        e.presentation.reset(e.game.ball); e.publish();
        window.__collisionFrames = [];
        window.__collisionObserver = e.engine.onEndFrameObservable.add(() => {
          if (e.game.ball.moving) window.__collisionFrames.push({ milliseconds: e.collisionFrameMs,
            count: e.game.physics.collisions.count, loops: e.engine.activeRenderLoops.length });
        });
      });
      await live.locator('canvas').focus(); await live.keyboard.press('Space');
      await live.waitForTimeout(350); await live.keyboard.press('Space');
      await live.waitForFunction(() => window.__golfIntegrationEngine.game.snapshot().feedback === 'PERFECT', null, { polling: 'raf' });
      await live.keyboard.press('Space');
      await live.waitForFunction(() => window.__golfIntegrationEngine.game.physics.collisions.count > 0);
      await live.waitForTimeout(3000);
      const sample = await live.evaluate(() => {
        const e = window.__golfIntegrationEngine, frames = window.__collisionFrames;
        e.engine.onEndFrameObservable.remove(window.__collisionObserver);
        const sorted = frames.map(f => f.milliseconds).sort((a, b) => a - b);
        return { frames: frames.length, meanMs: sorted.reduce((a, b) => a + b, 0) / sorted.length,
          p95Ms: sorted[Math.floor(sorted.length * 0.95)], maxMs: sorted.at(-1),
          colliders: e.game.registry.enabled.length, collisions: e.game.physics.collisions.count,
          last: e.game.physics.collisions.last, debugMeshes: e.collisionView.meshes.length,
          loops: [...new Set(frames.map(f => f.loops))] };
      });
      assert.ok(sample.frames > 30); assert.ok(sample.collisions > 0); assert.deepEqual(sample.loops, [1]);
      assert.equal(sample.debugMeshes, 0);
      await live.screenshot({ path: path.join(output, 'real-time-collision-fps.png') });
      assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.consoleErrors, []);
      return { ...sample, note: 'CPU wall time for CCD move calls per moving render frame, including broad phase, response and cup segment callbacks; not GPU timing or all physics acceleration.' };
    });
  } finally {
    save(); await liveContext?.close(); await context.close(); await browser.close();
    if (report.results.some(result => result.status === 'FAIL')) process.exitCode = 1;
  }
}

main().catch(error => { report.fatal = error.stack; save(); console.error(error); process.exitCode = 1; });
