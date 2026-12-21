/* Two real, independent browser accounts using the same LAN frontend and backend. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright-core');

const origin = process.env.GOLF_TEST_ORIGIN || 'http://127.0.0.1:3000';
const backend = process.env.GOLF_BACKEND_ORIGIN || 'http://127.0.0.1:4000';
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/mp04-browser');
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
async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const aContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const bContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const a = await aContext.newPage();
  let b = await bContext.newPage();
  observe(a, 'A'); observe(b, 'B');
  try {
    const aId = await login(a, 'LAN-GolferA');
    const bId = await login(b, 'LAN-GolferB');
    assert.notEqual(aId, bId);
    await Promise.all([online(a, 2), online(b, 2)]);
    record('Separate Guest sessions and live online count = 2');

    const code = await createRoom(a, 'LAN Tournament');
    await row(b, code).waitFor({ timeout: 30000 });
    assert.match(await row(b, code).innerText(), /1\/2/);
    await capture(b, 'lobby-mobile-portrait');
    record('A creates room and B sees it without refresh', { code });

    await row(b, code).getByRole('button', { name: 'Join' }).click();
    await Promise.all([waitRoster(a, ['LAN-GolferA', 'LAN-GolferB']), waitRoster(b, ['LAN-GolferA', 'LAN-GolferB'])]);
    assert.deepEqual((await state(a)).currentRoom, (await state(b)).currentRoom);
    await capture(a, 'waiting-room-desktop');
    await capture(b, 'waiting-room-mobile-portrait');
    record('B joins and both real client rosters match');

    await b.close();
    await a.getByRole('list', { name: 'Room members' }).getByText('Reconnecting', { exact: true }).waitFor({ timeout: 30000 });
    await online(a, 1);
    b = await bContext.newPage();
    await b.bringToFront();
    observe(b, 'B reconnected');
    await b.goto(origin, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await waitRoster(b, ['LAN-GolferA', 'LAN-GolferB']);
    await online(a, 2);
    assert.deepEqual((await state(a)).currentRoom, (await state(b)).currentRoom);
    record('B disconnects and rejoins same room and session');

    await leave(a);
    await waitRoster(b, ['LAN-GolferB']);
    assert.equal((await state(b)).currentRoom.ownerId, bId);
    await row(a, code).waitFor({ timeout: 30000 });
    await capture(a, 'lobby-desktop');
    await a.setViewportSize({ width: 844, height: 390 });
    await capture(a, 'lobby-mobile-landscape');
    record('A leaves, B becomes Host, both views update');

    await leave(b);
    await row(a, code).waitFor({ state: 'detached', timeout: 30000 });
    record('Last member leaves and room disappears');

    await a.setViewportSize({ width: 1440, height: 900 });
    const privateCode = await createRoom(a, 'Private Tournament', true);
    await row(b, privateCode).waitFor({ timeout: 30000 });
    await row(b, privateCode).getByRole('button', { name: 'Join' }).click();
    await b.getByLabel('Password for Private Tournament').fill('wrong');
    await b.getByRole('button', { name: 'Join Room' }).click();
    await b.getByRole('alert').filter({ hasText: 'Incorrect room password' }).waitFor({ timeout: 30000 });
    await b.getByLabel('Password for Private Tournament').fill('LANtest42');
    await b.getByRole('button', { name: 'Join Room' }).click();
    await Promise.all([waitRoster(a, ['LAN-GolferA', 'LAN-GolferB']), waitRoster(b, ['LAN-GolferA', 'LAN-GolferB'])]);
    await a.setViewportSize({ width: 844, height: 390 });
    await capture(a, 'waiting-room-mobile-landscape');
    record('Private room rejects wrong password, accepts correct password');
    await leave(b);
    await leave(a);
    assert.equal((await state(b)).rooms.length, 0);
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
