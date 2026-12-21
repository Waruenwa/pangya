// Drive the same controls as a match, including both guided gauge stops.
const assert = require('node:assert/strict');

module.exports = async function playTutorial(page, checkResume = false, capture = async () => {}) {
  await page.bringToFront();
  const step = async id => {
    await page.locator('[data-lesson="' + id + '"]').waitFor({ timeout: 45000 });
    await capture(id);
  };
  const click = selector => page.locator(selector + ':visible').first().click();
  const press = name => click('[aria-label="' + name + '"]');
  const shoot = async id => {
    if (id !== 'drive') {
      // Issue three normal button clicks in real time using the shared match timing.
      await page.evaluate(async id => {
        const button = [...document.querySelectorAll('[aria-label="Shoot ball"]')].find(el => el.getClientRects().length);
        const putt = id === 'putt';
        const power = putt ? parseFloat(document.querySelector('.fgHud-puttTargetLine').getAttribute('aria-label').match(/[0-9.]+/)[0]) / 100
          : ({backspin:.3, topspin:.8, tomahawk:1, tomahawk_backspin:.7, tomahawk_topspin:.35})[id];
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        button.click();
        const start = performance.now();
        await wait(2150 * power);
        const locked = Math.min(1, (performance.now() - start) / 2150);
        if (document.querySelector('.lesson[data-paused=true],.training-power-mark')) throw Error('Unexpected guidance');
        button.click();
        await wait(putt ? 220 + Math.max(380, locked * 840 / .4) : 180 + locked * 840 / .42);
        button.click();
      }, id);
      return;
    }
    await press('Shoot ball');
    for (const phase of ['POWER', 'ACCURACY']) {
      await page.locator('.lesson[data-phase="' + phase + '"][data-paused=true]').waitFor();
      if (checkResume && id === 'drive') await page.waitForTimeout(550);
      await capture(phase);
      if (phase === 'POWER') {
        const badge = await page.locator('.fgHud-powerBadge').textContent();
        assert.equal(parseInt(badge, 10), Math.round(chosen));
      }
      await press('Shoot ball');
    }
  };
  await step('aim');
  assert.equal(await page.locator('.lesson .fgHud-aimBtn').count(), 0);
  await click('.fgHud-aimBtn');
  for (const id of ['course','wind']) {
    await step(id);
    await click('.lesson-next');
  }
  await step('orbit');
  const {width, height} = page.viewportSize();
  await page.mouse.move(width*.4,height*.49);
  await page.mouse.down();
  await page.mouse.move(width*.4+90,height*.49+30,{steps:12});
  await page.mouse.up();
  for (const [id, name] of [
    ['map','Top-down zoom view'], ['pan','Pan forward toward pin'], ['zoom','Zoom in'],
    ['green','Focus green and pin'], ['return','Exit top-down view'],
    ['club','Shorter club'], ['auto','Recommend club'],
  ]) {
    await step(id);
    await press(name);
  }
  await step('chip');
  await click('[aria-label="SW chip distance scale"] button:first-child');
  await step('preview');
  const slider = page.locator('.fgHud-previewSlider:visible');
  const box = await slider.boundingBox();
  assert.equal(await page.locator('.lesson-next').isDisabled(), true);
  await page.mouse.move(box.x + box.width * .3, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(850);
  await page.mouse.move(box.x + box.width * .77, box.y + box.height / 2, {steps:5});
  await page.mouse.up();
  const chosen = Number(await slider.getAttribute('aria-valuenow'));
  assert.ok(chosen > 65);
  await capture('adjusted');
  await click('.lesson-next');
  await step('drive');
  if (checkResume) {
    await page.reload({waitUntil:'domcontentloaded'});
    await step('drive');
  }
  await page.locator('.training-power-mark').waitFor();
  assert.equal(Number(await slider.getAttribute('aria-valuenow')), chosen);
  await shoot('drive');
  for (const id of ['backspin','topspin','tomahawk','tomahawk_backspin','tomahawk_topspin']) {
    await step(id);
    await press('Shot mode and spin selector');
    if (id.startsWith('tomahawk')) {
      if (id === 'tomahawk') await capture('tabs');
      await click('.shotTabs [data-coach=true]');
    }
    if (id === 'tomahawk') await capture('special');
    await click('.shotCards [data-shot-type="' + id + '"][data-coach=true]');
    await page.locator('.lesson h2 small').waitFor();
    if (id === 'backspin') {
      await press('Shorter club');
      await click('.fgHud-aimBtn');
      await click('.fgHud-previewSlider');
    }
    if (id === 'backspin' && checkResume) {
      // An early impact must stay on this lesson and offer another attempt.
      await press('Shoot ball');
      await page.waitForTimeout(700);
      await press('Shoot ball');
      await press('Shoot ball');
      await page.locator('.lesson-next').filter({hasText:'ลองใหม่'}).click();
      await press('Shot mode and spin selector');
      await click('.shotCards [data-shot-type="backspin"]');
      await page.locator('.lesson h2 small').waitFor();
    }
    await shoot(id);
    await click('.lesson[data-success=true] .lesson-next');
  }
  await step('range');
  await click('[aria-label="Putter distance scale"] button:nth-child(2)');
  await step('putt');
  await shoot('putt');
  await step('menu');
  await press('Game menu');
  await capture('settings');
  await press('Close game menu');
  await step('score');
  await click('.lesson-next');
};
