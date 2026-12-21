import assert from 'node:assert/strict';
import test from 'node:test';
import { GolfGame } from '../core/GolfGame.js';
import { TEST_ROUND } from '../course/testRound.js';
import { ShotPrediction, previewCommand } from '../systems/ShotPrediction.js';
import { findCarryPower, planShot } from '../systems/ShotAssist.js';
import { timeToPerfect } from '../systems/ShotGauge.js';

function solve(game, predictor, searchFor = planShot) {
  const before = game.exportState();
  const search = searchFor(predictor, game.ball, previewCommand(game), game.wind, game.config.hole);
  let result, count = 0;
  do {
    assert.ok(++count <= 60);
    result = search.next();
  } while (!result.done);
  assert.deepEqual(game.exportState(), before);
  return result.value;
}

function settle(game) {
  for (let i = 0; game.ball.moving && i < 7200; i++) game.advance(game.config.fixedStep);
  assert.equal(game.ball.moving, false);
}

function approach() {
  const game = new GolfGame();
  game.executeShot(previewCommand(game));
  settle(game);
  assert.ok(Math.abs(game.snapshot().distance - 170.15) < .1);
  return game;
}

test('assisted approach reproduces carry and stop using all three gauge presses', () => {
  const game = approach(), predictor = new ShotPrediction(game.config);
  const plan = solve(game, predictor);
  assert.ok(plan.gap < .5 && plan.degrees < 0);
  game.nudgeAim(plan.aimAngle - game.shot.aim);
  const expected = predictor.predict(game.ball, { ...previewCommand(game), power:plan.power }, game.wind, {includeRoll:true});
  let landing;
  const contact = game.physics.groundContact;
  game.physics.groundContact = ball => { landing ??= { ...ball.position }; contact(ball); };
  const shot = game.shot;
  shot.setTimingProfile('touch');
  game.press();
  shot.advanceGauge(game.config.powerPeriod / 2 * plan.power);
  game.press();
  shot.advanceGauge(timeToPerfect(shot.power,game.config,shot.impactProfile));
  game.press();
  assert.equal(shot.feedback,'PERFECT');
  settle(game);
  const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
  assert.ok(gap(landing,expected.position) < .001);
  assert.ok(gap(game.ball.position,expected.endPosition) < .001);
});

test('flag follows first landing for each spin and Tomahawk variant', () => {
  const game = approach(), predictor = new ShotPrediction(game.config);
  const normal = solve(game, predictor, findCarryPower);
  for (const mode of ['backspin','topspin','tomahawk','tomahawk_topspin','tomahawk_backspin']) {
    assert.ok(game.setShotType(mode));
    const power = solve(game, predictor, findCarryPower);
    assert.ok(power > 0);
    const flight = predictor.predict(game.ball, { ...previewCommand(game), power }, game.wind);
    assert.ok(Math.abs(flight.distance - game.snapshot().distance) < .25);
    if (!mode.startsWith('tomahawk')) assert.equal(power, normal);
  }
});

test('long tees keep the layup preview without a pin flag', () => {
  for (const config of [TEST_ROUND[0], TEST_ROUND[2]]) {
    const plan = solve(new GolfGame(config), new ShotPrediction(config));
    assert.equal(plan.power, 1);
    assert.ok(plan.gap > 150);
    assert.equal(solve(new GolfGame(config), new ShotPrediction(config), findCarryPower), null);
  }
});

test('hazard crossings guide the search but never become targets', () => {
  assert.equal(solve(new GolfGame(), {predict:()=>({kind:'water'})}), null);
  const game = new GolfGame(TEST_ROUND[1]);
  assert.ok(game.setShotType('tomahawk_backspin'));
  const predictor = new ShotPrediction(game.config);
  const predict = power => predictor.predict(game.ball, { ...previewCommand(game), power }, game.wind, { includeRoll:true });
  assert.equal(predict(.52).kind, 'water');
  assert.equal(predict(1).kind, 'out-of-bounds');
  const plan = solve(game, predictor);
  assert.ok(plan.gap < 1 && plan.power > .52 && plan.power < .8);
});

test('the Tomahawk flag can recommend a short approach below 80%', () => {
  const game = new GolfGame();
  const distance = game.snapshot().distance;
  const predictor = {
    predict(ball, command) {
      return { kind: 'landing', distance: 2 * distance * command.power };
    },
  };
  for (const mode of ['tomahawk', 'tomahawk_backspin', 'tomahawk_topspin']) {
    assert.ok(game.setShotType(mode));
    assert.equal(solve(game, predictor, findCarryPower), .5);
  }
});

test('Clover Meadow 4I flag matches the 138.8 m first landing at live aim, independent of roll', () => {
  const game = new GolfGame(), predictor = new ShotPrediction(game.config);
  const x = 26.8, z = game.config.hole.z - Math.sqrt(138.8 ** 2 - x ** 2);
  Object.assign(game.ball.position, { x, z, y: game.terrain.heightAt(x,z) + game.config.ballRadius + .001 });
  game.resetAim();
  game.setClub('4I');
  const power = solve(game, predictor, findCarryPower);
  assert.equal(power, .965);
  const command = { ...previewCommand(game), power };
  const forecast = predictor.predict(game.ball, command, game.wind, { includeRoll: true });
  assert.ok(forecast.total > 150);
  const origin = { ...game.ball.position };
  let landing;
  const contact = game.physics.groundContact;
  game.physics.groundContact = ball => { landing ??= { ...ball.position }; contact(ball); };
  game.executeShot(command);
  settle(game);
  assert.ok(Math.abs(Math.hypot(landing.x - origin.x, landing.z - origin.z) - 138.8) < .1);
  assert.ok(Math.abs(landing.x - game.config.hole.x) > 5);
});

test('carry search never steers aim or treats a hazard crossing as a landing', () => {
  const game = new GolfGame();
  game.nudgeAim(.3);
  const aim = previewCommand(game).aimAngle;
  for (const kind of ['water', 'out-of-bounds']) {
    assert.equal(solve(game, { predict(ball, command, wind, options) {
      assert.equal(command.aimAngle, aim);
      assert.equal(options.includeRoll, false);
      return { kind, distance: 500 * command.power };
    } }, findCarryPower), null);
  }
});

test('calm 4I flag survives a direct flight through the cup opening', () => {
  const game = new GolfGame(), predictor = new ShotPrediction(game.config);
  const x = 84 * .26, z = game.config.hole.z - Math.sqrt(84 ** 2 - x ** 2);
  Object.assign(game.ball.position, { x, z, y: game.terrain.heightAt(x,z) + game.config.ballRadius + .001 });
  game.resetAim();
  game.setClub('4I');
  game.setWindEnabled(false);
  const power = solve(game, predictor, findCarryPower);
  assert.ok(power > .54 && power < .55);
  const flight = predictor.predict(game.ball, { ...previewCommand(game), power }, game.wind, { carryOnly: true });
  assert.equal(flight.kind, 'cup');
  assert.ok(Math.abs(flight.distance - 84) < .1);
  assert.equal(flight.position.y, game.terrain.cup.position.y + game.config.ballRadius);
});
