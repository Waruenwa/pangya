// Local GPU verification for the Tomahawk effects; uses an existing Playwright install.
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/pr11.10');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => {
      console.error(e.message);
      errors.push(e.message);
    });
    await page.goto((process.env.GOLF_TEST_ORIGIN || 'http://localhost:3000') + '/game');
    await page.waitForFunction(
      () => {
        const c = document.querySelector('canvas');
        if (!c) return false;
        const key = Object.keys(c).find((k) => k.startsWith('__reactFiber'));
        for (let f = c[key]; f; f = f.return)
          for (let h = f.memoizedState; h && typeof h === 'object'; h = h.next) {
            const e = h.memoizedState?.current;
            if (e?.game?.shot && e.golfer) {
              window.__golf = e;
              return e.golfer.status === 'ready';
            }
          }
        return false;
      },
      null,
      { timeout: 90000 },
    );
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.evaluate(() => __golf.golfer.ready);
    await page.evaluate(() => __golf.world.scene.whenReadyAsync());
    await page.evaluate(() => {
      const e = __golf;
      e.engine.stopRenderLoop(e.renderFrame);
      e.engine.getDeltaTime = () => 33.333;
    });
    const { timeToPerfect } = await import(process.cwd() + '/game/systems/ShotGauge.js');
    const { GAME_CONFIG } = await import(process.cwd() + '/game/config/gameConfig.js');
    for (const [id, width, height] of [
      ['desk', 1280, 800],
      ['phone', 412, 892],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(240);
      const capture = async (phase) => page.screenshot({ path: path.join(out, id + '-' + phase + '.png') });
      for (const grade of ['PERFECT', 'GREAT']) {
        await page.evaluate(() => {
          let e = __golf;
          e.resize();
          e.reset();
          e.frame();
          for (let i = 0; i < 140; i++) e.camera.update(e.game.ball, 0, 1 / 60);
          e.frame();
          e.syncShotClock = () => {};
          e.setShotType('tomahawk');
          e.publish();
        });
        const button = page.locator(id === 'desk' ? '.fgHud-desktopShot' : '.fgHud-shotButton').first();
        const advance = async (secs) =>
          page.evaluate((t) => {
            let e = __golf;
            e.game.shot.advanceGauge(t);
            e.frame();
            e.publish();
          }, secs);
        const profile = id === 'desk' ? 'classic' : 'touch';
        await button.click();
        await advance((id === 'desk' ? 2.15 : 2.85) * 0.9);
        await advance(0);
        if (grade === 'PERFECT') await capture('charge');
        await button.click();
        await advance(
          timeToPerfect(0.9, GAME_CONFIG, profile) - (grade === 'PERFECT' ? 0 : id === 'desk' ? 0.11 : 0.2),
        );
        await button.click();
        const seen = new Set();
        for (let i = 1; i <= 240; i++) {
          const data = await page.evaluate(() => {
            let e = __golf;
            const s = e.world.scene,
              render = s.render;
            s.render = () => {};
            try {
              e.frame();
            } finally {
              s.render = render;
            }
            let v = e.tomahawkVfx;
            return [
              e.game.shot.feedback,
              v.phase,
              v.burst?.age,
              v.flight?.age,
              e.audio.tomahawk?.phase,
              v.art?.count,
            ];
          });
          const [feedback, phase, burst, age] = data;
          if (i === 1) console.log(id, grade, data);
          assert.equal(feedback, grade);
          if (grade === 'GREAT') {
            assert.equal(phase, null);
            break;
          }
          if (!phase && seen.has('landing')) break;
          if (
            !phase ||
            (phase === 'descent' && age < 6.3) ||
            seen.has(phase) ||
            (phase === 'landing' && burst < 0.09) ||
            (phase === 'flight' && age < 1.2) ||
            (phase === 'launch' && burst < 0.055)
          )
            continue;
          seen.add(phase);
          assert.equal(data[4], phase);
          console.log(id, i, data);
          await page.evaluate(() => __golf.world.scene.render());
          await capture(phase);
        }
        if (grade === 'PERFECT') assert.deepEqual([...seen], ['launch', 'flight', 'descent', 'landing']);
        assert.equal(
          await page.evaluate(() => {
            let e = __golf;
            e.reset();
            e.frame();
            return e.world.scene.meshes.some((m) => m.name.startsWith('tomahawk-'));
          }),
          false,
        );
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
