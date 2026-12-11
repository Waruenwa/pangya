// Local GPU verification for the ROI prototype; uses an existing Playwright install.
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE);
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve(process.env.GOLF_ARTIFACT_DIR || 'artifacts/roi');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.GOLF_BROWSER_EXECUTABLE,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', e => errors.push(e.message));
    await page.goto((process.env.GOLF_TEST_ORIGIN || 'http://localhost:3000') + '/game');
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas');
      if (!c) return false;
      const key = Object.keys(c).find(k => k.startsWith('__reactFiber'));
      for (let f = c[key]; f; f = f.return)
        for (let h = f.memoizedState; h && typeof h === 'object'; h = h.next) {
          const e = h.memoizedState?.current;
          if (e?.game?.shot && e.golfer) { window.__golf = e; return e.golfer.status === 'ready'; }
        }
      return false;
    }, null, { timeout: 90000 });
    await page.evaluate(() => __golf.world.scene.whenReadyAsync());
    const report = await page.evaluate(() => ({
      status: __golf.golfer.status, warning: __golf.golfer.warning,
      variant: __golf.golfer.variant, assets: [...__golf.golfer.assets.keys()],
      bones: __golf.golfer.character.skeleton.bones.length,
      clips: __golf.golfer.character.groups.map(g => g.name),
      socketParent: __golf.golfer.socket.parent.name,
    }));
    assert.equal(report.warning, null);
    assert.ok(report.assets.includes('/assets/characters/roi_golf.glb'));
    assert.equal(report.socketParent, 'J_Bip_R_Hand');
    assert.equal(report.clips.length, 9);
    await page.evaluate(() => {
      const e = __golf;
      e.engine.stopRenderLoop(e.renderFrame);
      e.reset();
      for (let i = 0; i < 180; i++) e.camera.update(e.game.ball, e.game.shot.aim, 1/60);
      e.golfer.sync(e.game.ball, e.game.shot.aim, 'behind');
    });
    report.poses = [];
    const previews = [];
    for (const [phase, seconds] of [['Address', .8], ['Backswing', 1.2], ['Impact', 1/30], ['FollowThrough', 1.0]]) {
      const evidence = await page.evaluate(({ phase, seconds }) => {
        const e = __golf, v = e.golfer;
        v.animation.seek(phase, seconds);
        e.world.scene.render();
        const Vector = v.root.position.constructor;
        const held = Vector.TransformCoordinates(v.club.sockets.Socket_Grip_Center, v.attachment.computeWorldMatrix(true));
        const socket = v.socket.getAbsolutePosition();
        const face = Vector.TransformCoordinates(v.club.sockets.Socket_Face_Center, v.attachment.computeWorldMatrix(true));
        const contact = new Vector(e.game.ball.position.x, e.game.ball.position.y, e.game.ball.position.z).subtract(v.forward.scale(e.game.config.ballRadius));
        return { phase, gripError: Vector.Distance(held, socket), contactError: Vector.Distance(face, contact) };
      }, { phase, seconds });
      assert.ok(evidence.gripError < .0001);
      if (phase === 'Impact') assert.ok(evidence.contactError < .002, JSON.stringify(evidence));
      report.poses.push(evidence);
      await page.screenshot({ path: path.join(out, 'roi-' + phase + '.png') });
      const preview = await page.screenshot({ clip: { x: 0, y: 250, width: 270, height: 400 } });
      previews.push({ phase, image: preview.toString('base64') });
    }
    const review = await browser.newPage({ viewport: { width: 1080, height: 450 }, deviceScaleFactor: 1 });
    const titles = { Address: '1. เตรียมตี', Backswing: '2. ง้างไม้', Impact: '3. กระทบลูก', FollowThrough: '4. เหวี่ยงจบ' };
    await review.setContent('<html><style>body{margin:0;display:flex;background:#0b253b;color:white;font:20px system-ui}section{width:270px}h3{margin:0;height:50px;display:grid;place-items:center;font-size:19px}img{display:block;width:270px;height:400px}</style>' + previews.map(p => '<section><h3>' + titles[p.phase] + '</h3><img src="data:image/png;base64,' + p.image + '"></section>').join('') + '</html>');
    await review.screenshot({ path: path.join(out, 'roi-four-poses.png') });
    await review.close();
    await page.evaluate(() => { __golf.reset(); __golf.engine.runRenderLoop(__golf.renderFrame); });
    const shoot = page.getByRole('button', { name: 'Shoot ball', exact: true });
    await shoot.tap();
    await page.waitForTimeout(500);
    await shoot.tap();
    await page.waitForTimeout(250);
    await shoot.tap();
    assert.equal(await page.evaluate(() => __golf.game.shot.strokes), 1);
    report.shot = 'PASS';
    report.errors = errors;
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, 'browser-results.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
