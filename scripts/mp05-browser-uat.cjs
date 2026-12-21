/* Real LAN Ready, Match Start and Loading UAT with two independent browser accounts. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright-core');

const origin = process.env.GOLF_TEST_ORIGIN || 'http://127.0.0.1:3000';
const backend = process.env.GOLF_BACKEND_ORIGIN || 'http://127.0.0.1:4000';
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/mp05-browser');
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
async function capture(page, name) {
  await page.bringToFront();
  await page.locator('.welcome-stage[data-scene-status="ready"]').waitFor({ timeout: 90000 });
  await page.waitForTimeout(600);
  const geometry = await page.evaluate(() => {
    const r = document.querySelector('.lobby-panel').getBoundingClientRect();
    const f = document.querySelector('.welcome-footer').getBoundingClientRect();
    return { viewport: [innerWidth, innerHeight], scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight, panel: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      footerTop: f.top };
  });
  const [width, height] = geometry.viewport;
  assert.ok(geometry.scrollWidth <= width + 1 && geometry.scrollHeight <= height + 1, JSON.stringify(geometry));
  assert.ok(geometry.panel.left >= -1 && geometry.panel.right <= width + 1 && geometry.panel.top >= -1 &&
    geometry.panel.bottom <= geometry.footerTop + 1, JSON.stringify(geometry));
  await page.screenshot({ path: path.join(output, name + '.png'), timeout: 60000 });
  report.screenshots.push({ name, geometry });
}
async function createRoom(page, name, privateRoom = false) {
  await page.getByRole('button', { name: /Create Room/ }).click();
  const form = page.getByRole('form', { name: 'Create room form' });
  await form.getByLabel('Room name').fill(name);
  await form.getByLabel('Players').selectOption('2');
  await form.getByLabel('Holes').selectOption('3');
  await form.getByLabel('Hole 1', { exact: true }).selectOption('azure_4');
  await form.getByLabel('Hole 2', { exact: true }).selectOption('hole_01');
  await form.getByLabel('Hole 3', { exact: true }).selectOption('practice_2');
  await form.getByLabel('Time (minutes)').fill('25');
  if (privateRoom) {
    await form.getByLabel('Visibility').selectOption('private');
    await form.getByLabel('Room password').fill('LANtest42');
  } else await capture(page, 'create-room-desktop');
  await form.getByRole('button', { name: 'Create Room' }).click();
  await page.getByRole('heading', { name: 'Waiting Room' }).waitFor({ timeout: 30000 });
  const room = (await state(page)).currentRoom;
  assert.deepEqual(room.orderedHoles.map(hole => hole.holeId), ['azure_4', 'hole_01', 'practice_2']);
  assert.equal(room.durationSeconds, 1500);
  return room.roomCode;
}
const row = (page, code) => page.locator('.lobby-room-row[data-room-code="' + code + '"]');
async function waitRoster(page, names) {
  await page.getByRole('heading', { name: 'Waiting Room' }).waitFor({ timeout: 90000 });
  const members = page.getByRole('list', { name: 'Room members' });
  for (const name of names) await members.getByText(name, { exact: true }).waitFor({ timeout: 30000 });
  await page.waitForFunction(expected => {
    const actual = [...document.querySelectorAll('.waiting-member-list li strong')].map(element => element.textContent.trim()).sort();
    return JSON.stringify(actual) === JSON.stringify([...expected].sort());
  }, names, { timeout: 30000 });
  assert.equal(await members.locator('li').count(), names.length);
}
async function leave(page) {
  await page.getByRole('button', { name: 'Leave Room' }).click();
  await page.getByRole('heading', { name: 'Lobby' }).waitFor({ timeout: 30000 });
}
async function readMatch(page, id) {
  return page.evaluate(async ({ backend, id }) => {
    const response = await fetch(backend + '/api/v1/matches/' + id, { credentials: 'include' });
    if (!response.ok) throw new Error('Match API status ' + response.status);
    return response.json();
  }, { backend, id });
}
async function waitReady(page, userId, ready) {
  await page.locator(`.waiting-member-list [data-user-id="${userId}"][data-ready="${ready}"]`).waitFor({ timeout: 45000 });
}
async function captureLoading(page, name) {
  await page.bringToFront();
  await page.locator('.match-loading-panel').waitFor({ timeout: 45000 });
  const geometry = await page.evaluate(() => {
    const r = document.querySelector('.match-loading-panel').getBoundingClientRect();
    return { width: innerWidth, height: innerHeight, documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight, panel: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } };
  });
  assert.ok(geometry.documentWidth <= geometry.width + 1 && geometry.documentHeight <= geometry.height + 1, JSON.stringify(geometry));
  assert.ok(geometry.panel.left >= -1 && geometry.panel.top >= -1 && geometry.panel.right <= geometry.width + 1 &&
    geometry.panel.bottom <= geometry.height + 1, JSON.stringify(geometry));
  await page.screenshot({ path: path.join(output, name + '.png'), timeout: 60000 });
  report.screenshots.push({ name, geometry });
}
async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const aContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const bContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const a = await aContext.newPage(), b = await bContext.newPage();
  observe(a, 'A'); observe(b, 'B');
  try {
    const aId = await login(a, 'MP05-GolferA');
    const bId = await login(b, 'MP05-GolferB');
    assert.notEqual(aId, bId);
    await Promise.all([online(a, 2), online(b, 2)]);
    const roomCode = await createRoom(a, 'MP05 Tournament');
    await row(b, roomCode).waitFor({ timeout: 45000 });
    await row(b, roomCode).getByRole('button', { name: 'Join' }).click();
    await Promise.all([waitRoster(a, ['MP05-GolferA', 'MP05-GolferB']), waitRoster(b, ['MP05-GolferA', 'MP05-GolferB'])]);
    const start = a.getByRole('button', { name: 'Start Game' });
    assert.equal(await start.isDisabled(), true);
    assert.equal(await b.getByRole('button', { name: 'Start Game' }).count(), 0);
    record('Two LAN guests share a room; Host Start disabled until members Ready');

    await b.getByRole('button', { name: 'Ready', exact: true }).click();
    await waitReady(a, bId, true);
    await a.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Start Game' && !button.disabled));
    await capture(a, 'waiting-ready-desktop');
    await capture(b, 'waiting-ready-mobile-portrait');
    await b.getByRole('button', { name: 'Cancel Ready' }).click();
    await waitReady(a, bId, false);
    assert.equal(await start.isDisabled(), true);
    record('Ready/Cancel Ready broadcasts and gates Host Start');

    await b.getByRole('button', { name: 'Ready', exact: true }).click();
    await waitReady(a, bId, true);
    await a.getByRole('button', { name: 'Room Settings' }).click();
    const settings = a.getByRole('form', { name: 'Room settings form' });
    await settings.getByLabel('Time (minutes)').fill('30');
    await settings.getByRole('button', { name: 'Save Settings' }).click();
    await waitReady(b, bId, false);
    await waitReady(a, bId, false);
    assert.equal((await state(a)).currentRoom.durationSeconds, 1800);
    assert.equal(await start.isDisabled(), true);
    record('Host edits tournament settings and Ready resets');

    await b.getByRole('button', { name: 'Ready', exact: true }).click();
    await waitReady(a, bId, true);
    await a.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Start Game' && !button.disabled));
    await start.click();
    await Promise.all([a.waitForURL(/\/multiplayer\/match\/[a-f0-9]{24}$/, { timeout: 90000 }),
      b.waitForURL(/\/multiplayer\/match\/[a-f0-9]{24}$/, { timeout: 90000 })]);
    const matchId = a.url().split('/').pop();
    assert.equal(b.url().split('/').pop(), matchId);
    await Promise.all([a.locator('[data-match-status="ready"]').waitFor({ timeout: 100000 }),
      b.locator('[data-match-status="ready"]').waitFor({ timeout: 100000 })]);
    const [matchA, matchB] = await Promise.all([readMatch(a, matchId), readMatch(b, matchId)]);
    assert.deepEqual(matchA, matchB);
    assert.equal(matchA.status, 'ready');
    assert.ok(matchA.participants.every(player => player.loaded && player.characterKey === 'roi' && player.clubSetId === 'full-size-flight-v1'));
    assert.deepEqual(matchA.orderedHoles.map(hole => hole.holeId), ['azure_4', 'hole_01', 'practice_2']);
    assert.equal(Date.parse(matchA.deadlineAt) - Date.parse(matchA.scheduledStartAt), 1800000);
    assert.equal(matchA.winds.length, 3);
    report.match = matchA;
    await captureLoading(a, 'match-loading-desktop');
    await captureLoading(b, 'match-loading-mobile-portrait');
    await a.setViewportSize({ width: 844, height: 390 });
    await captureLoading(a, 'match-loading-mobile-landscape');
    record('Both clients received identical Match ID, config, equipment, wind, deadline and server Loaded acknowledgements', { matchId });

    await b.reload({ waitUntil: 'domcontentloaded' });
    await b.locator('[data-match-status="ready"]').waitFor({ timeout: 90000 });
    assert.equal(b.url().split('/').pop(), matchId);
    assert.equal((await readMatch(b, matchId)).matchId, matchId);
    record('Loading route restores the same Match after refresh');

    await a.getByRole('button', { name: 'Leave Room' }).click();
    await a.waitForURL(url => url.pathname === '/', { timeout: 45000 });
    await b.locator('[data-match-status="cancelled"]').waitFor({ timeout: 45000 });
    assert.equal((await readMatch(b, matchId)).status, 'cancelled');
    await b.getByRole('link', { name: 'Return to Lobby' }).click();
    await waitRoster(b, ['MP05-GolferB']);
    assert.equal((await state(b)).currentRoom.ownerId, bId);
    await leave(b);
    record('Leaving Loading cancels and reopens shared room, transfers Host, then closes on final Leave');
    assert.deepEqual(report.pageErrors, []);
    assert.deepEqual(report.assetErrors, []);
  } catch (error) {
    report.failure = error.message;
    for (const [name,page] of [['A',a],['B',b]]) {
      if (page.isClosed()) continue;
      try {
        report.failurePages ??= {};
        report.failurePages[name] = await page.locator('main').innerText({ timeout: 3000 });
        await page.screenshot({ path: path.join(output, 'failure-' + name + '.png'), timeout: 10000 });
      } catch {}
    }
    throw error;
  } finally {
    save();
    await aContext.close(); await bContext.close(); await browser.close();
  }
}
main().catch(error => { report.error = error.stack; save(); console.error(error); process.exitCode = 1; });
