import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfGame } from '../core/GolfGame.js';
import { GameEngine } from '../core/GameEngine.js';
import { TEST_ROUND } from '../course/testRound.js';
import { automaticPuttRange, puttGuide } from '../systems/PuttGuide.js';
import { ShotPrediction } from '../systems/ShotPrediction.js';
import { timeToPerfect } from '../systems/ShotGauge.js';
import { gaugePowerPeriod } from '../systems/ShotTiming.js';

function setup(distance, range, angle = Math.asin(.26), config = TEST_ROUND[0]) {
  const game = new GolfGame(config);
  const x = config.hole.x + distance * Math.sin(angle), z = config.hole.z - distance * Math.cos(angle);
  Object.assign(game.ball.position, { x, z, y: game.terrain.heightAt(x,z) + config.ballRadius + .001 });
  game.resetAim();
  assert.ok(game.setClub('PT'));
  game.setPuttRange(range);
  return Object.assign(Object.create(GameEngine.prototype), {
    game, config, predictor: new ShotPrediction(config), keys: new Set(), pointerAim: 0, camera: { putting:true, mode:'behind' },
  });
}

for (const profile of ['classic','touch']) {
  test(profile + ' PT guide, preview and actual three-press putts agree on all three scales', () => {
    for (const range of [10,20,30]) {
      const engine = setup(.4 * range, range);
      const {game,config} = engine, {shot} = game;
      const before = game.exportState();
      engine.refreshPrediction(true);
      assert.deepEqual(game.exportState(), before);
      const power = engine.puttGuide.power;
      assert.equal(power, engine.predictionGaugePower);
      assert.ok(engine.puttPath.holed);
      const expected = engine.prediction.position;
      shot.setTimingProfile(profile);
      game.press();
      shot.advanceGauge(power * gaugePowerPeriod(config,profile) / 2);
      game.press();
      engine.refreshPrediction(true);
      assert.ok(Math.abs(engine.predictionGaugePower - power) < 1e-8);
      shot.advanceGauge(timeToPerfect(power,config,shot.impactProfile));
      game.press();
      for (let i = 0; i < 3000 && game.ball.moving; i++) game.advance(config.fixedStep);
      assert.equal(shot.feedback,'PERFECT');
      assert.ok(game.ball.holed);
      assert.ok(Math.hypot(game.ball.position.x-expected.x, game.ball.position.z-expected.z) < .001);
    }
  });
}

test('an uphill putt needs a longer scale, and a locked manual choice overrides the guide', () => {
  const e = setup(8,10);
  const g = e.game;
  e.refreshPrediction(true);
  assert.equal(e.puttGuide,null);
  assert.equal(automaticPuttRange(e.config,8,g.snapshot().elevationDelta),20);
  g.setPuttRange(20);
  e.refreshPrediction(true);
  assert.ok(e.puttGuide.power > .5);
  const guide = e.puttGuide;
  g.press();
  g.shot.advanceGauge(e.config.powerPeriod / 8);
  g.press();
  e.refreshPrediction(true);
  assert.equal(e.puttGuide,guide);
  assert.equal(e.predictionGaugePower,.25);
  assert.ok(!e.prediction.holed);
});

test('downhill cross-slope guide preserves manual aim and recalculates after aiming', () => {
  const e = setup(8,10,Math.PI/4,TEST_ROUND[5]);
  const g = e.game, angle = g.shot.aim;
  assert.ok(g.snapshot().elevationDelta < 0);
  const plan = puttGuide(g,e.predictor);
  assert.ok(plan.power < .8 && plan.error <= .25);
  assert.equal(g.shot.aim,angle);
  e.refreshPrediction(true);
  const first = e.puttGuide;
  g.nudgeAim(.12);
  e.refreshPrediction(true);
  assert.notEqual(e.puttGuide,first);
  assert.equal(e.predictionGaugePower,e.puttGuide.power);
});
