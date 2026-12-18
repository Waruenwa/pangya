/* Real guest login and responsive UAT against a backend using a dedicated MongoDB. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright-core');

const origin = process.env.GOLF_TEST_ORIGIN || 'http://127.0.0.1:3000';
const backend = process.env.GOLF_BACKEND_ORIGIN || 'http://127.0.0.1:4000';
const output = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/mp02-browser');
const viewports = [
  { name: 'desktop', width: 1440, height: 900, mobile: false, nickname: 'Golfer01' },
  { name: 'mobile-portrait', width: 390, height: 844, mobile: true, nickname: 'กอล์ฟ02' },
  { name: 'mobile-landscape', width: 844, height: 390, mobile: true, nickname: 'Golfer03' },
];
fs.mkdirSync(output, { recursive: true });
const report = { origin, backend, cases: [], pageErrors: [], assetErrors: [] };
const save = () => fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify(report, null, 2));

async function readProfile(page) {
  return page.evaluate(async url => {
    const response = await fetch(url + '/api/v1/players/me', { credentials: 'include' });
    return { status: response.status, body: await response.json() };
  }, backend);
}

async function capture(page, name) {
  await page.locator('.welcome-stage[data-scene-status="ready"]').waitFor({ timeout: 90000 });
  // Allow the approved card transition and Babylon idle pose to settle.
  await page.waitForTimeout(650);
  const geometry = await page.evaluate(() => {
    const box = selector => {
      const element = document.querySelector(selector);
      const rect = element.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
      card: box('.welcome-card'), primary: box('.welcome-primary'), footer: box('.welcome-footer'),
      controls: Array.from(document.querySelectorAll('.welcome-card button,.welcome-card input,.welcome-card a'), control => {
        const rect = control.getBoundingClientRect();
        return { name: control.textContent, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      }),
    };
  });
  const { viewport, card, primary, footer, controls } = geometry;
  assert.ok(geometry.scrollWidth <= viewport.width + 1, JSON.stringify(geometry));
  assert.ok(geometry.scrollHeight <= viewport.height + 1, JSON.stringify(geometry));
  for (const rect of [card, primary, footer]) {
    assert.ok(rect.left >= -1 && rect.top >= -1 && rect.right <= viewport.width + 1 && rect.bottom <= viewport.height + 1, JSON.stringify(geometry));
  }
  assert.ok(card.bottom <= footer.top + 1, 'Card overlaps footer: ' + JSON.stringify(geometry));
  for (const [index, control] of controls.entries()) {
    assert.ok(control.left >= card.left - 1 && control.right <= card.right + 1 &&
      control.top >= card.top - 1 && control.bottom <= card.bottom + 1, 'Control overflows card: ' + JSON.stringify(geometry));
    for (const other of controls.slice(index + 1)) {
      assert.ok(control.right <= other.left + 1 || other.right <= control.left + 1 ||
        control.bottom <= other.top + 1 || other.bottom <= control.top + 1, 'Controls overlap: ' + JSON.stringify(geometry));
    }
  }
  await page.screenshot({ path: path.join(output, name + '.png'), timeout: 60000 });
  return geometry;
}

async function authenticated(page) {
  await page.locator('.welcome-shell[data-socket-status="authenticated"]').waitFor({ timeout: 20000 });
  const result = await readProfile(page);
  assert.equal(result.status, 200);
  return result.body.player;
}

async function main() {
  const launchOptions = {
    headless: true, executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  };
  const browser = await chromium.launch(launchOptions);
  report.browser = browser.version();
  const ids = new Set();
  try {
    for (const viewport of viewports) {
      const test = { viewport: viewport.name };
      const contextOptions = {
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1, isMobile: viewport.mobile, hasTouch: viewport.mobile,
      };
      const profileDirectory = viewport.name === 'desktop' ? fs.mkdtempSync(path.join(os.tmpdir(), 'fairway-mp02-profile-')) : null;
      let context = profileDirectory
        ? await chromium.launchPersistentContext(profileDirectory, { ...launchOptions, ...contextOptions })
        : await browser.newContext(contextOptions);
      const page = context.pages()[0] || await context.newPage();
      page.on('pageerror', error => report.pageErrors.push({ viewport: viewport.name, error: error.message }));
      page.on('response', response => {
        if (response.status() >= 400 && response.url().includes('/assets/')) report.assetErrors.push(response.url());
      });
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 90000 });
        const guestButton = page.getByRole('button', { name: 'Play as Guest' });
        await guestButton.waitFor({ timeout: 30000 });
        test.login = await capture(page, 'login-' + viewport.name);
        assert.equal((await readProfile(page)).status, 401);
        await page.getByRole('button', { name: 'Mute sound' }).click();
        assert.equal(await page.evaluate(() => localStorage.getItem('clover.muted')), 'true');
        await page.getByRole('button', { name: 'Turn sound on' }).click();
        assert.equal(await page.evaluate(() => localStorage.getItem('clover.muted')), 'false');

        await guestButton.evaluate(button => { button.click(); button.click(); });
        await page.getByRole('heading', { name: 'Choose your nickname' }).waitFor({ timeout: 30000 });
        const player = await authenticated(page);
        assert.equal(player.kind, 'guest');
        assert.equal(player.nickname, null);
        assert.ok(!ids.has(player.id), 'Independent browser contexts must create distinct players');
        ids.add(player.id);
        const session = (await context.cookies(backend)).find(cookie => cookie.name === 'fairway_session');
        assert.ok(session?.httpOnly && session.sameSite === 'Lax' && session.expires > Date.now() / 1000);
        assert.equal(await page.evaluate(() => document.cookie.includes('fairway_session')), false);

        const input = page.locator('#guest-nickname');
        const next = page.getByRole('button', { name: 'Continue' });
        await input.fill('!');
        await next.click();
        assert.match(await page.locator('#nickname-help').innerText(), /2 and 16/);
        if (viewport.name === 'mobile-portrait') {
          await input.fill('gOLFER01');
          await next.click();
          await page.waitForFunction(() => /already|taken|in use/i.test(document.querySelector('#nickname-help').textContent));
          await capture(page, 'duplicate-nickname-' + viewport.name);
        }
        await input.fill(viewport.nickname);
        test.nickname = await capture(page, 'nickname-' + viewport.name);
        await next.click();
        await page.getByRole('heading', { name: 'Welcome, ' + viewport.nickname + '!' }).waitFor({ timeout: 30000 });
        assert.equal((await authenticated(page)).id, player.id);
        assert.equal((await readProfile(page)).body.player.nickname, viewport.nickname);
        test.profile = await capture(page, 'profile-' + viewport.name);
        assert.equal(await page.getByRole('link', { name: 'Single-player practice' }).getAttribute('href'), '/game');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'Welcome, ' + viewport.nickname + '!' }).waitFor({ timeout: 30000 });
        assert.equal((await authenticated(page)).id, player.id);

        // Close and reopen Chromium with its original on-disk profile.
        if (viewport.name === 'desktop') {
          await context.close();
          context = await chromium.launchPersistentContext(profileDirectory, { ...launchOptions, ...contextOptions });
          const reopened = context.pages()[0] || await context.newPage();
          await reopened.goto(origin, { waitUntil: 'domcontentloaded' });
          await reopened.getByRole('heading', { name: 'Welcome, ' + viewport.nickname + '!' }).waitFor({ timeout: 30000 });
          assert.equal((await authenticated(reopened)).id, player.id);
          test.browserRestart = true;
        } else if (viewport.name === 'mobile-landscape') {
          await page.getByRole('button', { name: 'Log out' }).click();
          await page.getByRole('heading', { name: 'Welcome to the fairway' }).waitFor({ timeout: 30000 });
          assert.equal((await readProfile(page)).status, 401);
          assert.equal((await context.cookies(backend)).some(cookie => cookie.name === 'fairway_session'), false);
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Play as Guest' }).waitFor();
          test.logout = true;
        }
        test.status = 'PASS';
        console.log('PASS', viewport.name, 'real session, profile, Socket.IO, persistence and layout');
      } catch (error) {
        test.status = 'FAIL';
        test.error = error.stack;
        console.error('FAIL', viewport.name, error.message);
      } finally {
        report.cases.push(test);
        save();
        await context.close();
        if (profileDirectory) fs.rmSync(profileDirectory, { recursive: true, force: true });
      }
    }
  } finally {
    save();
    await browser.close();
  }
  assert.equal(ids.size, 3);
  assert.ok(report.cases.every(test => test.status === 'PASS'));
  assert.deepEqual(report.pageErrors, []);
  assert.deepEqual(report.assetErrors, []);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
