const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);

const variant = process.argv[2];
assert.ok(['before', 'after', 'landscape-before', 'landscape-after', 'distance-ux'].includes(variant), 'Pass before, after, landscape-before, landscape-after or distance-ux');
const distanceUx = variant === 'distance-ux';
const landscape = variant.startsWith('landscape-') || distanceUx;
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || (distanceUx ? 'artifacts/clover-pr04' : landscape ? 'artifacts/clover-pr03' : 'artifacts/clover-pr02'));
const origin = process.env.GOLF_TEST_ORIGIN || 'http://localhost:3000';
fs.mkdirSync(output, { recursive: true });
const report = { variant, viewport: { width: 1440, height: 900 }, target: origin + '/game',
  method: 'Three Space presses per shot on the real browser gauge with a controlled clock. Keyboard aim. Read-only telemetry, no ball placement or direct launch.',
  screenshots: {}, shots: {}, pageErrors: [] };
const save = () => fs.writeFileSync(path.join(output, variant + '.json'), JSON.stringify(report, null, 2));

// Discover the mounted engine through the same React ref as the existing browser QA.
async function attach(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return false;
    const key = Object.keys(canvas).find(name => name.startsWith('__reactFiber'));
    for (let fiber = canvas[key]; fiber; fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
        const engine = hook.memoizedState?.current;
        if (engine?.game?.shot && engine?.world?.scene) {
          window.__layoutQa = engine;
          return engine.golfer.status === 'ready';
        }
      }
    }
    return false;
  }, null, { timeout: 90000 });
  await page.evaluate(() => window.__layoutQa.world.scene.whenReadyAsync());
}

function state(page) {
  return page.evaluate(() => {
    const engine = window.__layoutQa;
    const { game } = engine;
    return { ...game.snapshot(), elapsed: game.shot.elapsed, command: game.shot.lastCommand,
      ball: { ...game.ball.position }, events: structuredClone(game.hazardRules.events) };
  });
}

async function aim(page, target) {
  for (let i = 0; i < 6; i++) {
    const delta = target - (await state(page)).aimAngle;
    if (Math.abs(delta) < .009) return;
    const key = delta < 0 ? 'KeyA' : 'KeyD';
    await page.keyboard.down(key);
    await page.clock.runFor(Math.max(16, Math.round(Math.abs(delta) / .8 * 1000 / 16) * 16));
    await page.keyboard.up(key);
  }
  assert.ok(Math.abs(target - (await state(page)).aimAngle) < .014, 'Aim input reached target');
}

async function shot(page, power, angle, lockedCapture) {
  await page.locator('canvas').focus();
  if (angle !== undefined) await aim(page, angle);
  const start = await state(page);
  assert.equal(start.status, 'IDLE');
  await page.evaluate(() => { window.__layoutFirstContact = null; });
  await page.keyboard.press('Space');
  assert.equal((await state(page)).status, 'POWER');
  await page.clock.runFor(Math.round(power * 1200 / 16) * 16);
  await page.keyboard.press('Space');
  const locked = await state(page);
  assert.equal(locked.status, 'ACCURACY');
  assert.ok(Math.abs(locked.power - power) < .015, 'Power gauge reached target');
  let remaining = Math.round(locked.power * 1200 / 16) * 16;
  let preview;
  if (distanceUx) {
    await page.clock.runFor(16);
    remaining -= 16;
    preview = await page.evaluate(() => {
      const { prediction, predictionGaugePower, targetView } = window.__layoutQa;
      return { forecast: prediction, gaugePower: predictionGaugePower, marker: targetView.predictionPosition };
    });
    assert.equal(preview.gaugePower, locked.power);
    assert.deepEqual(preview.marker, preview.forecast.position);
  }
  await page.clock.runFor(remaining);
  const impact = await state(page);
  assert.ok(Math.abs(impact.accuracy) <= .05, 'Perfect impact window is reachable from input');
  if (lockedCapture) {
    const estimate = page.getByLabel('Shot distance estimate', { exact: true });
    assert.match(await estimate.textContent(), /Locked.*Carry \/ first landing.*Est\. total/);
    assert.ok(Number.isFinite(preview.forecast.total));
    await capture(page, lockedCapture);
    report.approachPreview = preview;
  }
  await page.keyboard.press('Space');
  const launch = await state(page);
  assert.equal(launch.status, 'BALL_MOVING');
  assert.equal(launch.strokes, start.strokes + 1);
  for (let i = 0; i < 24 && ['BALL_MOVING', 'WATER_HAZARD', 'OUT_OF_BOUNDS'].includes((await state(page)).status); i++) {
    await page.clock.runFor(3000);
  }
  const finish = await state(page);
  assert.ok(['IDLE', 'HOLE_COMPLETE'].includes(finish.status), 'Shot settled');
  const contact = await page.evaluate(() => window.__layoutFirstContact);
  const distance = point => Math.hypot(point.x - start.ball.x, point.z - start.ball.z);
  if (preview && launch.command.accuracy === 0 && finish.events.length === 0) {
    if (preview.forecast.kind === 'landing') assert.deepEqual(preview.marker, contact);
    if (preview.forecast.endPosition) assert.deepEqual(preview.forecast.endPosition, finish.ball);
  }
  return { start: start.ball, lie: start.surface, wind: start.wind, command: launch.command,
    contact, carry: contact && distance(contact), stop: finish.ball, total: distance(finish.ball),
    surface: finish.surface, distanceToPin: finish.distance, nextClub: finish.clubId,
    automatic: finish.clubAutomatic, strokes: finish.strokes, hazards: finish.events };
}

async function reset(page, wind) {
  // Reset and wind use existing engine commands. All launch actions use the gauge.
  await page.evaluate(enabled => {
    window.__layoutQa.reset();
    window.__layoutQa.setWindEnabled(enabled);
  }, wind);
  await page.clock.runFor(1500);
}

async function capture(page, name) {
  const file = variant + '-' + name + '.png';
  report.screenshots[name] = file;
  await page.screenshot({ path: path.join(output, file) });
}

async function topDown(page) {
  // QA-only camera. Fit tee-to-pin along the horizontal axis at the same relative zoom.
  await page.evaluate(() => {
    const { camera: { camera }, game, world } = window.__layoutQa;
    const { tee, hole } = game.config;
    const clouds = world.scene.getMeshByName('batched-clouds');
    const initial = {
      target: camera.target.clone(), alpha: camera.alpha, beta: camera.beta, radius: camera.radius,
      lowerBetaLimit: camera.lowerBetaLimit, upperRadiusLimit: camera.upperRadiusLimit,
    };
    const fogStart = world.scene.fogStart, fogEnd = world.scene.fogEnd;
    const cloudsEnabled = clouds?.isEnabled();
    window.__layoutRestore = () => {
      const { target, ...orbit } = initial;
      Object.assign(camera, orbit);
      camera.target.copyFrom(target);
      world.scene.fogStart = fogStart;
      world.scene.fogEnd = fogEnd;
      clouds?.setEnabled(cloudsEnabled);
    };
    const length = Math.hypot(hole.x - tee.x, hole.z - tee.z);
    camera.lowerBetaLimit = .001;
    camera.upperRadiusLimit = 600;
    camera.target.set((tee.x + hole.x) / 2, 0, (tee.z + hole.z) / 2);
    camera.alpha = Math.atan2(hole.z - tee.z, hole.x - tee.x) - Math.PI / 2;
    camera.beta = .002;
    const aspect = window.innerWidth / window.innerHeight;
    const paddedLength = length + 2 * game.config.surfaceGeometry.green.radiusZ;
    camera.radius = paddedLength * 1.18 / (2 * Math.tan(camera.fov / 2) * aspect);
    world.scene.fogStart = 1000;
    world.scene.fogEnd = 1400;
    clouds?.setEnabled(false);
    world.scene.render();
  });
  await capture(page, 'top-down');
  await page.evaluate(() => window.__layoutRestore());
}

async function checkDistanceHud(page, { portrait = false } = {}) {
  const estimate = page.getByLabel('Shot distance estimate', { exact: true });
  assert.equal(await estimate.isVisible(), !portrait);
  assert.match(await estimate.textContent(), /Preview 100%.*Carry \/ first landing.*Est\. total/);
  assert.equal(await page.getByLabel('Distance to pin', { exact: true }).textContent(), '392.0 m');
  assert.equal(await page.getByLabel('Club reference distance', { exact: true }).textContent(), 'Ref 140 m');
}

async function capturePortrait(browser) {
  const viewport = { width: 430, height: 932 };
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  try {
    page.on('pageerror', error => report.pageErrors.push(error.message));
    await page.clock.install();
    await page.goto(report.target);
    await attach(page);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
    await page.clock.runFor(1800);
    assert.equal((await state(page)).distance, 392);
    await page.getByRole('button', { name: 'Shoot ball', exact: true }).waitFor({ state: 'visible' });
    if (distanceUx) await checkDistanceHud(page, { portrait: true });
    report.portraitViewport = viewport;
    await capture(page, 'mobile-portrait');
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE });
  report.browser = browser.version();
  try {
    if (landscape) await capturePortrait(browser);
    const page = await browser.newPage({ viewport: report.viewport, deviceScaleFactor: 1 });
    page.on('pageerror', error => report.pageErrors.push(error.message));
    await page.clock.install();
    await page.goto(report.target);
    await attach(page);
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
    await page.clock.runFor(1800);
    const initial = await state(page);
    const after = variant !== 'before';
    report.course = { version: initial.courseVersion, par: initial.par, distance: initial.distance };
    assert.equal(initial.distance, after ? 392 : 70);
    assert.equal(initial.par, after ? 4 : 3);
    if (landscape) assert.equal(initial.courseVersion, variant === 'landscape-before' ? 2 : 3);
    if (distanceUx) await checkDistanceHud(page);
    await capture(page, 'tee-box');
    if (!distanceUx) await topDown(page);
    await page.evaluate(() => {
      const { physics } = window.__layoutQa.game;
      const ground = physics.groundContact;
      physics.groundContact = ball => {
        window.__layoutFirstContact ??= { ...ball.position };
        ground(ball);
      };
    });
    await reset(page, false);

    if (!after) {
      report.shots.legacyDrive = await shot(page, .34);
      await page.clock.runFor(1800);
      await capture(page, 'landing-zone');
      return;
    }

    await verifyCourse(page, { fullMatrix: variant !== 'landscape-before' });
    assert.deepEqual(report.pageErrors, []);
  } finally {
    try { await browser.close(); } finally { save(); }
  }
}

function assertLanding(shot) {
  assert.equal(shot.surface, 'fairway');
  assert.ok(shot.total >= 190 && shot.total <= 220, 'Drive stopped in the 190–220 m zone');
  assert.equal(shot.hazards.length, 0);
}

function assertApproach(drive, approach) {
  assert.deepEqual(approach.start, drive.stop, 'Approach starts at the settled drive');
  assert.equal(approach.strokes, 2);
  assert.equal(approach.hazards.length, 0);
  assert.equal(approach.surface, 'green');
  assert.equal(approach.nextClub, 'PT');
  assert.equal(approach.automatic, true);
}

async function verifyCourse(page, { fullMatrix }) {
  const drive = Math.atan2(36, 205);
  report.shots.calmDrive = await shot(page, .59, drive);
  assertLanding(report.shots.calmDrive);
  await page.clock.runFor(1800);
  if (!distanceUx) await capture(page, 'landing-zone');
  report.shots.calmApproach = await shot(page, .522, undefined, distanceUx ? 'landing-zone' : undefined);
  assertApproach(report.shots.calmDrive, report.shots.calmApproach);
  save();
  if (!fullMatrix) return;

  for (const [label, power] of [['short', .49], ['long', .55]]) {
    await reset(page, false);
    const first = await shot(page, .59, drive);
    const second = await shot(page, power);
    report.shots[label + 'Approach'] = { first, second };
    assert.deepEqual(second.start, first.stop);
    save();
  }

  for (const compensation of [false, true]) {
    await reset(page, true);
    const windDrive = await shot(page, .549, .1);
    const pinAim = (await state(page)).aimAngle;
    const approach = await shot(page, .517, compensation ? pinAim - .08 : pinAim);
    report.shots[compensation ? 'windCompensated' : 'windStraight'] = { first: windDrive, second: approach };
    assertLanding(windDrive);
    assert.deepEqual(approach.start, windDrive.stop);
    if (compensation) assertApproach(windDrive, approach);
    save();
  }
  const { windStraight, windCompensated } = report.shots;
  assert.ok(windCompensated.second.distanceToPin < windStraight.second.distanceToPin);
  if (distanceUx) {
    const baseline = require('../artifacts/clover-pr03/landscape-after.json');
    assert.deepEqual(report.shots, baseline.shots, 'Shot outcomes match PR 03');
  }
}

main().catch(error => {
  report.error = error.stack;
  save();
  console.error(error);
  process.exitCode = 1;
});
