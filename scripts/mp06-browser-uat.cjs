/* Real LAN gameplay UAT with two independent browser accounts. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright-core');

const origin = process.env.GOLF_TEST_ORIGIN || 'http://127.0.0.1:3000';
const backend = process.env.GOLF_BACKEND_ORIGIN || 'http://127.0.0.1:4000';
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/mp06-browser');
fs.mkdirSync(output, { recursive: true });
const report = { origin, backend, checks: [], pageErrors: [], assetErrors: [], screenshots: [] };
const record = (check, evidence = {}) => { report.checks.push({ check, status: 'PASS', ...evidence }); console.log('PASS', check); };
const save = () => fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify(report, null, 2));

function observe(page, name) {
  page.on('pageerror', error => report.pageErrors.push({ name, error: error.message }));
  page.on('response', response => {
    if (response.url().includes('/assets/') && response.status() >= 400) report.assetErrors.push(response.url());
  });
}
async function state(page) {
  return page.evaluate(async url => {
    const response = await fetch(url + '/api/v1/lobby', { credentials: 'include' });
    if (!response.ok) throw new Error('Lobby API status ' + response.status);
    return response.json();
  }, backend);
}
async function online(page, count) {
  await page.waitForFunction(expected => document.querySelector('[data-online-count]')?.textContent === String(expected), count, { timeout: 90000 });
}
async function login(page, nickname) {
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByRole('button', { name: 'Play as Guest' }).click({ timeout: 30000 });
  await page.getByRole('heading', { name: 'Choose your nickname' }).waitFor({ timeout: 30000 });
  await page.locator('#guest-nickname').fill(nickname);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('heading', { name: 'Your Starter Pack' }).waitFor({ timeout: 30000 });
  await page.locator('.starter-rewards').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: /เริ่มบทฝึก/ }).click();
  await require('./tutorial-uat.cjs')(page);
  await page.getByRole('heading', { name: 'Lobby' }).waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: /Create Room/ }).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-online-count]') !== null, null, { timeout: 30000 });
  const player = await page.evaluate(async url => (await (await fetch(url + '/api/v1/players/me', { credentials: 'include' })).json()).player, backend);
  assert.equal(player.nickname, nickname);
  assert.equal(player.onboardingComplete, true);
  return player.id;
}
async function createRoom(page, name, privateRoom = false) {
  await page.getByRole('button', { name: /Create Room/ }).click();
  const form = page.getByRole('form', { name: 'Create room form' });
  await form.getByLabel('Room name').fill(name);
  await form.getByLabel('Players').selectOption('2');
  await form.getByLabel('Holes').selectOption('3');
  await form.getByLabel('Hole 1', { exact: true }).selectOption('practice_2');
  await form.getByLabel('Hole 2', { exact: true }).selectOption('azure_6');
  await form.getByLabel('Hole 3', { exact: true }).selectOption('celestial_10');
  await form.getByLabel('Time (minutes)').fill('25');
  if (privateRoom) {
    await form.getByLabel('Visibility').selectOption('private');
    await form.getByLabel('Room password').fill('LANtest42');
  }
  await form.getByRole('button', { name: 'Create Room' }).click();
  await page.getByRole('heading', { name: 'Waiting Room' }).waitFor({ timeout: 30000 });
  const room = (await state(page)).currentRoom;
  assert.deepEqual(room.orderedHoles.map(hole => hole.holeId), ['practice_2', 'azure_6', 'celestial_10']);
  assert.equal(room.durationSeconds, 1500);
  return room.roomCode;
}
const row = (page, code) => page.locator('.lobby-room-row[data-room-code="' + code + '"]');
async function gameState(page, id) {
  return page.evaluate(async ({ backend, id }) => {
    const response = await fetch(backend + '/api/v1/matches/' + id + '/game', { credentials: 'include' });
    if (!response.ok) throw new Error('Game API status ' + response.status);
    return response.json();
  }, { backend, id });
}
async function engine(page, index) {
  await page.bringToFront();
  await page.locator(`[data-hole-index="${index}"]`).waitFor({ timeout: 90000 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('.tournament-game canvas[tabindex="0"]');
    if (!canvas) return false;
    const key = Object.keys(canvas).find(k => k.startsWith('__reactFiber'));
    for (let fiber = canvas[key]; fiber; fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
        const value = hook.memoizedState?.current;
        if (value?.game?.shot && value?.world?.scene && value.onlineActions && !value.disposed) {
          window.__mp06Golf = value;
          return value.golfer?.status === 'ready' && Boolean(value.roi?.clips && value.bogie?.parts);
        }
      }
    }
    return false;
  }, null, { timeout: 120000, polling: 200 });
  await page.getByLabel('Golf gameplay HUD').waitFor();
  await page.locator('.tournament-top [data-connected=true]').waitFor({timeout:45000});
}
async function capture(page, name) {
  await page.bringToFront();
  await page.screenshot({ path: path.join(output, name + '.png'), timeout: 60000 });
  report.screenshots.push({ name });
}
async function main() {
  const { chooseShot } = await import('../backend/tests/helpers/play-hole.mjs');
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const aContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const bContext = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const a = await aContext.newPage(), b = await bContext.newPage();
  observe(a, 'A'); observe(b, 'B');
  try {
    const aId = await login(a, 'MP06-GolferA'), bId = await login(b, 'MP06-GolferB');
    assert.notEqual(aId, bId);
    const roomCode = await createRoom(a, 'MP06 Tournament');
    await row(b, roomCode).waitFor({ timeout: 45000 });
    await row(b, roomCode).getByRole('button', { name: 'Join' }).click();
    await b.getByRole('button', { name: 'Ready', exact: true }).click();
    await a.getByRole('button', { name: 'Start Game' }).click({ timeout: 45000 });
    await Promise.all([a.waitForURL(/\/multiplayer\/play\/[a-f0-9]{24}$/, { timeout: 120000 }), b.waitForURL(/\/multiplayer\/play\/[a-f0-9]{24}$/, { timeout: 120000 })]);
    const id = a.url().split('/').pop();
    assert.equal(b.url().split('/').pop(), id);
    await engine(a, 0); await engine(b, 0);
    let aa = await gameState(a, id), bb = await gameState(b, id);
    assert.equal(aa.self.revision, 0); assert.equal(bb.self.revision, 0);
    assert.deepEqual(aa.match.winds, bb.match.winds);
    record('Two LAN browser contexts reached actual tournament gameplay with identical match and wind', { matchId: id, playerIds: [aId, bId] });
    await capture(a, 'tournament-desktop'); await capture(b, 'tournament-mobile-landscape');
    await b.setViewportSize({ width: 390, height: 844 }); await capture(b, 'tournament-mobile-portrait');
    await b.setViewportSize({ width: 844, height: 390 });
    if (process.env.GOLF_SMOKE_ONLY === '1') {
      // Final-build keyboard check. A controlled wall clock makes the three
      // genuine Space presses reproducible even with software-rendered frames.
      await a.bringToFront();
      const intended = chooseShot(aa.match.orderedHoles[0], aa.match.winds[0], aa.self.checkpoint);
      const timing = await a.evaluate(command => {
        const engine = window.__mp06Golf;
        engine.game.setClub(command.clubId);
        engine.game.shot.aim = command.aimAngle;
        return { powerPeriod: engine.config.powerPeriod, gauge: engine.config.gauge };
      }, intended);
      await a.locator('.tournament-game canvas[tabindex="0"]').focus();
      assert.ok(await a.evaluate(() => document.activeElement === window.__mp06Golf.canvas));
      await a.clock.pauseAt(await a.evaluate(() => Date.now() + 1000));
      try {
        await a.keyboard.press('Space');
        assert.equal(await a.evaluate(() => window.__mp06Golf.game.shot.state), 'POWER');
        await a.clock.fastForward(Math.round(timing.powerPeriod * intended.power * 500));
        await a.keyboard.press('Space');
        assert.equal(await a.evaluate(() => window.__mp06Golf.game.shot.state), 'ACCURACY');
        const power = await a.evaluate(() => window.__mp06Golf.game.shot.power);
        const impact = timing.gauge.settleSeconds + power * (1 - timing.gauge.perfectPosition) / timing.gauge.returnSpeed;
        await a.clock.fastForward(Math.round(impact * 1000));
        await a.keyboard.press('Space');
        assert.equal(await a.evaluate(() => window.__mp06Golf.game.shot.strokes), 1);
      } finally { await a.clock.resume(); }
      await a.waitForFunction(() => Number(document.querySelector('.tournament-game')?.dataset.revision) > 0, null, { timeout: 45000 });
      await a.waitForFunction(() => !document.querySelector('.tournament-notice'), null, { timeout: 120000 });
      aa = await gameState(a, id); bb = await gameState(b, id);
      assert.equal(aa.self.revision, 1);
      assert.ok(aa.self.checkpoint.shot.strokes >= 1);
      assert.equal(bb.self.revision, 0);
      assert.equal(bb.self.checkpoint.shot.strokes, 0);
      await a.getByRole('button', { name: /Leaderboard/ }).click();
      await capture(a, 'tournament-leaderboard-desktop');
      record('Final build: real keyboard gauge shot committed once while second player stayed at the tee', { matchId: id, revision: aa.self.revision });
      report.match = aa.match;
      report.leaderboard = aa.leaderboard;
      assert.deepEqual(report.pageErrors, []);
      assert.deepEqual(report.assetErrors, []);
      return;
    }
    async function playHole(page, current) {
      while (!current.self.checkpoint.ball.holed) {
        assert.ok(current.self.checkpoint.shot.strokes < 12, 'real shots must finish hole');
        const i = current.self.currentHoleIndex;
        await engine(page, i);
        const command = chooseShot(current.match.orderedHoles[i], current.match.winds[i], current.self.checkpoint);
        const before = current.self.revision;
        // Exercise the actual visual game launch callback; no direct API shot, teleport or DB fixture.
        const accepted = await page.evaluate(command => window.__mp06Golf.onlineActions.canAct() && window.__mp06Golf.game.executeShot(command), command);
        assert.equal(accepted, true);
        await page.waitForFunction(revision => Number(document.querySelector('.tournament-game')?.dataset.revision) > revision, before, { timeout: 45000 });
        await page.waitForFunction(() => !document.querySelector('.tournament-notice'), null, { timeout: 120000 });
        current = await gameState(page, id);
        const local = await page.evaluate(() => ({ ball: window.__mp06Golf.game.ball.position, strokes: window.__mp06Golf.game.shot.strokes, holed: window.__mp06Golf.game.ball.holed }));
        assert.equal(local.strokes, current.self.checkpoint.shot.strokes);
        assert.equal(local.holed, current.self.checkpoint.ball.holed);
        assert.ok(Math.hypot(...['x','y','z'].map(axis => local.ball[axis]-current.self.checkpoint.ball.position[axis])) < .002);
        console.log('SHOT', page===a?'A':'B', i+1, local.strokes, local.holed, command.clubId);
      }
      return current;
    }
    async function advance(page, current) {
      await page.getByRole('button', { name: 'Next hole' }).click();
      await engine(page, current.self.currentHoleIndex + 1);
      return gameState(page, id);
    }
    aa = await playHole(a, aa); aa = await advance(a, aa);
    assert.equal((await gameState(b,id)).self.currentHoleIndex, 0);
    record('A completes hole using real GameEngine launch and advances independently of B');
    await b.reload({ waitUntil: 'domcontentloaded' }); await engine(b,0);
    assert.equal((await gameState(b,id)).self.revision, bb.self.revision);
    record('Refresh restores same match, same private ball and strokes');
    bb = await playHole(b, bb); bb = await advance(b, bb);
    for (let index=1; index<3; index++) {
      aa=await playHole(a,aa); bb=await playHole(b,bb);
      if (index<2) { aa=await advance(a,aa); bb=await advance(b,bb); }
    }
    await Promise.all([a.getByRole('heading',{name:'Tournament results'}).waitFor({timeout:45000}), b.getByRole('heading',{name:'Tournament results'}).waitFor({timeout:45000})]);
    aa=await gameState(a,id); bb=await gameState(b,id);
    assert.equal(aa.match.status,'completed'); assert.deepEqual(aa.leaderboard,bb.leaderboard);
    assert.ok(aa.leaderboard.every(player=>player.holesCompleted===3 && player.status==='completed'));
    report.match = aa.match; report.leaderboard = aa.leaderboard;
    await capture(a,'tournament-results-desktop'); await capture(b,'tournament-results-mobile');
    record('Both players completed 3 holes with identical server results and persisted scorecards', { matchId:id, leaderboard:aa.leaderboard });
    assert.deepEqual(report.pageErrors, []); assert.deepEqual(report.assetErrors, []);
  } catch(error) {
    report.failure=error.stack;
    for (const [label,page] of [['A',a],['B',b]]) { try { await capture(page,'failure-'+label); } catch {} }
    throw error;
  } finally { save(); await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode=1; });
