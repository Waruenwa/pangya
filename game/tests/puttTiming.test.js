import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as config } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { accuracyStartPosition, timeToPerfect } from '../systems/ShotGauge.js';
import { gaugePowerPeriod, gaugeReturnSpeed, gaugeSettleSeconds } from '../systems/ShotTiming.js';

function lockPutt(power, profile = 'classic') {
  const game = new GolfGame();
  const { position } = game.ball;
  position.x = config.hole.x;
  position.z = config.hole.z - 1.5;
  position.y = terrainContact(game.terrain, position, config.ballRadius).centerHeight;
  game.resetAim();
  assert.equal(game.setPuttRange(10), true);
  game.shot.setTimingProfile(profile);
  game.press();
  game.shot.update(power * gaugePowerPeriod(config, profile) / 2);
  game.press();
  assert.equal(game.shot.state, 'ACCURACY');
  assert.ok(Math.abs(game.shot.power - power) < 1e-9);
  return game;
}

test('keyboard putting gives low and full power time to prepare without changing the committed power', () => {
  for (const power of [0, .03, .15, .5, .9, 1]) {
    const game = lockPutt(power);
    assert.equal(game.snapshot().gauge.impactProfile, 'putt');
    assert.equal(game.snapshot().gauge.settling, true);
    const start = game.shot.gaugePosition;
    game.shot.update(.2);
    assert.equal(game.shot.gaugePosition, start);
    const expected = game.shot.command(game.ball).power;
    const center = timeToPerfect(power, config, 'putt');
    assert.ok(center >= .6 - 1e-9);
    game.shot.update(center - .2);
    assert.equal(game.snapshot().feedback, 'PERFECT');
    assert.equal(game.press(), true);
    assert.equal(game.shot.lastCommand.power, expected);
    assert.equal(game.shot.lastCommand.accuracy, 0);
    assert.equal(game.shot.strokes, 1);
  }
});

test('short putt has useful PERFECT, GOOD and MISS windows and fires only once', () => {
  for (const [offset, feedback] of [[-.09, 'PERFECT'], [.09, 'PERFECT'], [.22, 'GOOD'], [-.32, 'MISS'], [.32, 'MISS']]) {
    const game = lockPutt(.15);
    game.shot.update(timeToPerfect(.15, config, 'putt') + offset);
    assert.equal(game.press(), true);
    assert.equal(game.shot.feedback, feedback);
    assert.equal(game.press(), false);
    assert.equal(game.shot.strokes, 1);
  }
});

test('an unattended keyboard putt cancels once, leaves the ball and score intact, and allows a retry', () => {
  const game = lockPutt(.15);
  const ball = structuredClone(game.ball);
  const end = gaugeSettleSeconds(config, 'putt') + accuracyStartPosition(.15, config, 'putt') / gaugeReturnSpeed(config, 'putt');
  game.shot.update(end - config.fixedStep);
  assert.equal(game.shot.state, 'ACCURACY');
  game.shot.update(config.fixedStep);
  assert.equal(game.shot.state, 'IDLE');
  assert.equal(game.shot.feedback, 'IMPACT CANCELED');
  assert.equal(game.shot.strokes, 0);
  assert.equal(game.shot.lastCommand, null);
  assert.deepEqual(game.ball, ball);
  assert.equal(game.snapshot().puttRange, 10);
  game.press();
  assert.equal(game.shot.state, 'POWER');
});

test('touch and keyboard putts share the minimum travel and center timing', () => {
  for (const power of [.03, .15, .5, 1]) {
    const game = lockPutt(power, 'touch');
    assert.equal(game.snapshot().gauge.impactProfile, 'putt');
    assert.equal(game.shot.gaugePosition, lockPutt(power).shot.gaugePosition);
    game.shot.update(timeToPerfect(power, config, 'putt'));
    assert.equal(game.snapshot().feedback, 'TAP NOW');
    game.press();
    assert.equal(game.shot.feedback, 'PERFECT');
  }
});
