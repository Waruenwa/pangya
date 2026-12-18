/* Multiplayer foundation regression using a fresh Chromium profile and the existing game engine. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright-core');

const origin = process.env.GOLF_TEST_ORIGIN || 'http://127.0.0.1:3000';
const backend = process.env.GOLF_BACKEND_ORIGIN || 'http://127.0.0.1:4000';
const expected = process.env.GOLF_BACKEND_EXPECTED || 'off';
const fullRound = process.env.GOLF_UAT_FULL_ROUND === '1';
const filter = process.env.GOLF_UAT_MATCH || '';

const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/mp01-browser');
fs.mkdirSync(output, { recursive: true });
const results = { expectedBackend: expected, origin, results: [], pageErrors: [], assetErrors: [], backendRequests: [] };
const expectedCourses = ['Clover Meadow', 'Crystal Lake', 'Emerald Valley', 'Lighthouse Bend', 'Crosswind Bay', 'Tidepool',
  'Blossom Pass', 'Twin Terraces', 'Sunset Arch', 'Cloud Step', 'Split Horizon', 'Starfall Summit'];
const writeReport = () => fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));

async function openGame(context, route, golfer = 'ROI', controlClock = false) {
  const page = await context.newPage();
  if (controlClock) await page.clock.install();
  page.on('pageerror', error => results.pageErrors.push(error.message));
  page.on('request', request => {
    if (new URL(request.url()).port === new URL(backend).port) results.backendRequests.push(request.url());
  });
  page.on('response', response => {
    if (response.status() >= 400 && response.url().includes('/assets/')) results.assetErrors.push({ url: response.url(), status: response.status() });
  });
  await page.goto(origin + route, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /ROI/ }).waitFor({ timeout: 45000 });
  await page.getByRole('button', { name: /RED/ }).waitFor();
  await page.getByRole('button', { name: new RegExp(golfer) }).click();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return false;
    const key = Object.keys(canvas).find(k => k.startsWith('__reactFiber'));
    for (let fiber = canvas[key]; fiber; fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
        const value = hook.memoizedState?.current;
        if (value?.game?.shot && value?.world?.scene) {
          window.__mp01Golf = value;
          return value.golfer?.status === 'ready' && Boolean(value.roi?.clips && value.bogie?.parts);
        }
      }
    }
    return false;
  }, null, { timeout: 90000, polling: 100 });
  await page.getByLabel('Golf gameplay HUD').waitFor();
  assert.equal(await page.evaluate(() => window.__mp01Golf.golfer.warning), null);
  return page;
}

async function state(page) {
  return page.evaluate(() => {
    const engine = window.__mp01Golf;
    const snapshot = engine.game.snapshot();
    return {
      hole: snapshot.holeNumber, course: snapshot.courseName, club: snapshot.clubId, strokes: snapshot.strokes,
      camera: engine.camera.mode, shotState: engine.game.shot.state, holed: engine.game.ball.holed,
      golfer: engine.golfer.status, roiActions: engine.roi.clips.size, bogie: Boolean(engine.bogie.parts),
    };
  });
}

async function check(name, action) {
  if (filter && !name.includes(filter)) return;
  try {
    const evidence = await action();
    results.results.push({ name, status: 'PASS', evidence });
    console.log('PASS', name);
  } catch (error) {
    results.results.push({ name, status: 'FAIL', error: error.stack });
    console.error('FAIL', name, error.message);
  } finally { writeReport(); }
}

// Start at a deterministic green position, then use the game's guide and actual shot command.
// Completion, score, Pang and animation are published by the unmodified simulation and React UI.
async function puttFromFixture(page) {
  return page.evaluate(() => {
    const engine = window.__mp01Golf, game = engine.game, config = game.config;
    const x = config.hole.x + 4 * .26, z = config.hole.z - 4 * Math.sqrt(1 - .26 ** 2);
    Object.assign(game.ball.position, { x, z, y: game.terrain.heightAt(x, z) + config.ballRadius + .001 });
    game.resetAim();
    if (!game.setClub('PT') || !game.setPuttRange(10)) throw new Error('Putt fixture is not on the green');
    engine.refreshPrediction(true);
    const guide = engine.puttGuide;
    if (!guide?.forecast.holed) throw new Error('Putt guide did not find a cup capture');
    const command = { ...game.shot.command(game.ball, guide.power), accuracy: 0 };
    if (!game.executeShot(command)) throw new Error('Putt launch rejected');
    return { gaugePower: guide.power, command, expectedHole: config.holeNumber };
  });
}

async function main() {
  let backendReachable = false;
  try { backendReachable = (await fetch(backend + '/api/v1/health', { signal: AbortSignal.timeout(2000) })).ok; } catch { /* off expected */ }
  assert.equal(backendReachable, expected === 'on');
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  results.browser = browser.version();
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
  try {
    await check('single-player picker, ROI, HUD, camera, club and live keyboard swing', async () => {
      const page = await openGame(context, '/game', 'ROI', true);
      try {
        const before = await state(page);
        assert.equal(before.hole, 1);
        assert.equal(before.golfer, 'ready');
        assert.equal(before.roiActions, 15);
        assert.ok(before.bogie);
        await page.screenshot({ path: path.join(output, 'roi-address.png') });
        await page.locator('canvas[tabindex]').focus();
        await page.keyboard.press('KeyV');
        await page.waitForFunction(() => window.__mp01Golf.camera.mode !== 'behind');
        const targetCamera = (await state(page)).camera;
        await page.keyboard.press('KeyV');
        await page.waitForFunction(() => window.__mp01Golf.camera.mode === 'behind');
        await page.keyboard.press('ArrowDown');
        await page.waitForFunction(club => window.__mp01Golf.game.snapshot().clubId !== club, before.club);
        const selected = (await state(page)).club;
        // Control gauge timing so slow software-rendered frames cannot skip the impact window.
        // Space is still dispatched as real browser keyboard input to GameEngine.
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
        await page.keyboard.press('Space');
        assert.equal((await state(page)).shotState, 'POWER');
        await page.clock.fastForward(650);
        await page.keyboard.press('Space');
        assert.equal((await state(page)).shotState, 'ACCURACY');
        await page.clock.fastForward(300);
        await page.keyboard.press('Space');
        const after = await state(page);
        assert.equal(after.strokes, 1);
        await page.clock.fastForward(120);
        await page.screenshot({ path: path.join(output, 'roi-swing.png') });
        return { before, targetCamera, selected, after, gaugeClock: 'controlled Playwright clock; actual keyboard events' };
      } finally { await page.close(); }
    });

    await check('actual putt, celebration, persisted Pang and progression without backend dependency', async () => {
      const page = await openGame(context, '/game');
      try {
        const putt = await puttFromFixture(page);
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('clover.practice.pang.v1') || 'null')?.rows?.length === 1,
          null, { timeout: 45000, polling: 100 });
        const save = await page.evaluate(() => JSON.parse(localStorage.getItem('clover.practice.pang.v1')));
        assert.equal(save.rows[0].number, 1);
        assert.equal(save.rows[0].strokes, 1);
        assert.ok(save.balance >= 100);
        await page.locator('.holeCelebration').waitFor({ timeout: 10000 });
        await page.screenshot({ path: path.join(output, 'hole-celebration.png') });
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('clover.practice.pang.v1')).index === 1,
          null, { timeout: 30000 });
        const progressed = await page.evaluate(() => JSON.parse(localStorage.getItem('clover.practice.pang.v1')));
        assert.equal(progressed.balance, save.balance);
        return { putt, reward: save.rows[0], balance: save.balance, nextHoleIndex: progressed.index };
      } finally { await page.close(); }
    });

    const holes = fullRound ? expectedCourses.map((_, index) => index + 1) : [2, 12];
    for (const hole of holes) {
      await check(`practice hole ${hole} course and character`, async () => {
        const page = await openGame(context, `/game?practice=${hole}`, hole === 2 ? 'RED' : 'ROI');
        try {
          const snapshot = await state(page);
          assert.equal(snapshot.hole, hole);
          assert.equal(snapshot.course, expectedCourses[hole - 1]);
          assert.equal(snapshot.roiActions, hole === 2 ? 14 : 15);
          if (hole === 2 || hole === 12) await page.screenshot({ path: path.join(output, `practice-${hole}.png`) });
          if (hole === 12) {
            const saved = await page.evaluate(() => localStorage.getItem('clover.practice.pang.v1'));
            await puttFromFixture(page);
            await page.getByLabel('Round scorecard').waitFor({ timeout: 45000 });
            assert.match(await page.getByLabel('Round scorecard').innerText(), /Round Pang/);
            assert.equal(await page.evaluate(() => localStorage.getItem('clover.practice.pang.v1')), saved);
            await page.screenshot({ path: path.join(output, 'practice-scorecard.png') });
          }
          return snapshot;
        } finally { await page.close(); }
      });
    }
    assert.ok(results.results.length, 'At least one UAT check must match');
    assert.deepEqual(results.pageErrors, []);
    assert.deepEqual(results.assetErrors, []);
    assert.deepEqual(results.backendRequests, []);
  } finally {
    writeReport();
    await browser.close();
  }
  if (results.results.some(result => result.status === 'FAIL')) process.exitCode = 1;
}

main().catch(error => { console.error(error); writeReport(); process.exitCode = 1; });
