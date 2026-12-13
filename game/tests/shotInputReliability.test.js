import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfGame } from '../core/GolfGame.js';
import { GameEngine } from '../core/GameEngine.js';
import { preventRepeatShotKey } from '../core/ShotInput.js';
import { GAME_CONFIG as config } from '../config/gameConfig.js';
import { timeToPerfect } from '../systems/ShotGauge.js';

test('held shot keys suppress only repeated native activation', () => {
  for (const [key, code] of [['Enter', 'Enter'], [' ', 'Space'], ['a', 'KeyA']]) {
    for (const repeat of [false, true]) {
      let prevented = false;
      preventRepeatShotKey({ key, code, repeat, preventDefault() { prevented = true; } });
      assert.equal(prevented, repeat && code !== 'KeyA');
    }
  }
});

test('a launch callback cannot reenter shot input or replay to launch a second time', () => {
  const game = new GolfGame();
  const notify = game.shot.onLaunch;
  let launches = 0;
  game.shot.onLaunch = (...args) => {
    notify(...args);
    launches++;
    assert.equal(game.press(), false);
    assert.equal(game.executeShot(args[1]), false);
  };
  game.press();
  game.shot.update(config.powerPeriod / 4);
  game.press();
  game.shot.update(timeToPerfect(.5, config));
  assert.equal(game.press(), true);
  assert.equal(game.press(), false);
  assert.equal(launches, 1);
  assert.equal(game.shot.strokes, 1);
  assert.equal(game.hazardRules.shotId, 1);
});

test('wall-clock gauge stays aligned at uneven frame rates without stepping physics in the input handler', () => {
  for (const frameMs of [1000 / 144, 1000 / 60, 1000 / 30, 180]) {
    const game = new GolfGame(config, undefined, undefined, { wallClockGauge: true });
    const before = structuredClone(game.ball);
    const view = { game, shotClock: 0 };
    const sync = now => GameEngine.prototype.syncShotClock.call(view, now);
    game.press();
    const midpoint = config.powerPeriod * 250;
    for (let time = frameMs; time < midpoint; time += frameMs) {
      sync(time);
      game.advance(frameMs / 1000);
    }
    sync(midpoint);
    assert.ok(Math.abs(game.shot.power - .5) < 1e-9);
    game.press();
    sync(midpoint + timeToPerfect(.5, config) * 1000);
    assert.equal(game.snapshot().gauge.inPerfectWindow, true);
    assert.deepEqual(game.ball, before);
    assert.equal(game.press(), true);
    assert.equal(game.shot.strokes, 1);
  }
});
