// Run against a local Next server with the same Playwright settings as the multiplayer UAT.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright-core');
const origin = process.env.GOLF_TEST_ORIGIN || 'http://localhost:3000';

const touchSizes = [
  '320x480', '320x533', '320x540', '320x541', '320x568', '360x560', '360x640',
  '375x600', '375x667', '390x844', '412x915', '430x932', '480x320', '540x720',
  '568x320', '600x360', '600x960', '640x360', '667x375', '720x360', '740x360',
  '768x1024', '812x375', '820x1180', '844x390', '853x393', '896x414', '915x412',
  '932x430', '1024x600', '1024x768', '1024x1366', '1180x820', '1366x1024',
];
const mouseSizes = [
  '640x480', '700x540', '720x540', '768x540', '800x540', '800x560', '800x600',
  '820x580', '900x580', '900x600', '901x540', '901x600', '1024x540', '1024x600',
  '1024x768', '1280x600', '1280x720', '1280x800', '1366x768', '1440x900',
  '1536x864', '1600x900', '1920x1080', '2560x1440', '3440x1440', '3840x2160',
];

function inspectControls() {
  const issues = [];
  const buttons = [...document.querySelectorAll('.fgHud-hud button')].filter(b => b.getClientRects().length);
  const name = b => b.getAttribute('aria-label') || b.innerText;
  for (const button of buttons) {
    const r = button.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!button.disabled && !button.contains(hit)) issues.push('Blocked: ' + name(button));
    if (!button.closest('.shotRail')) continue;
    for (const other of buttons) {
      if (other === button) continue;
      const o = other.getBoundingClientRect();
      if (r.left < o.right && o.left < r.right && r.top < o.bottom && o.top < r.bottom) {
        issues.push(name(button) + ' overlaps ' + name(other));
      }
    }
  }
  if (innerWidth >= 1920 && !matchMedia('(any-pointer: coarse)').matches) {
    const meter = document.querySelector('.fgHud-previewSlider').getBoundingClientRect();
    const shot = buttons.find(b => name(b) === 'Shoot ball');
    if (shot && shot.getBoundingClientRect().left - meter.right > 64) issues.push('Shot too far from gauge');
  }
  return issues;
}

async function check(browser, touch, sizes) {
  const page = await browser.newPage({ hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(60000);
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto(origin + '/game?practice=1', { waitUntil: 'domcontentloaded' });
  await page.locator('.golferChoices button').first().click();
  // Enable the longer-club arrow so it participates in hit testing.
  await button('Shorter club').click();
  for (const map of [false, true]) {
    if (map) await button('Top-down zoom view').click();
    await button(map ? 'Exit top-down view' : 'Top-down zoom view').waitFor();
    for (const size of sizes) {
      const [width, height] = size.split('x').map(Number);
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const issues = await page.evaluate(inspectControls);
      assert.deepEqual(issues, [], [touch ? 'touch' : 'mouse', size, map ? 'map' : 'ready', ...issues].join(' '));
    }
  }
  await page.close();
  console.log('PASS', touch ? 'touch' : 'mouse', sizes.length, 'sizes in both camera views');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--enable-unsafe-swiftshader'] });
  try {
    await check(browser, true, touchSizes);
    await check(browser, false, mouseSizes);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
