import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { ShotSystem } from '../systems/ShotSystem.js';
import { createBallState } from '../systems/PhysicsSystem.js';
import { powerGaugePosition, accuracyGaugePosition, gaugeAccuracy, timeToPerfect } from '../systems/ShotGauge.js';
import { clubReferenceDistance } from '../systems/ClubRange.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { TOUCH_TIMING } from '../systems/ShotTiming.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
const ticks = (game, count) => { for (let i = 0; i < count; i++) game.advance(C.fixedStep); };
const halfPowerTicks = Math.round(C.powerPeriod / 4 / C.fixedStep);
const centerImpact = game => game.shot.update(timeToPerfect(game.shot.power, C, game.shot.impactProfile));

test('one gauge follows IDLE → POWER → ACCURACY → BALL_MOVING; power lock and cursor are continuous', () => {
  const game = new GolfGame();
  assert.equal(game.snapshot().status, 'IDLE');
  assert.equal(game.snapshot().gauge.position, C.gauge.perfectPosition);
  assert.equal(game.snapshot().gauge.locked, false);
  game.press(); ticks(game, halfPowerTicks);
  assert.equal(game.snapshot().status, 'POWER'); near(game.shot.power, 0.5);
  const cursor = game.snapshot().gauge.position, power = game.shot.power;
  game.press();
  assert.equal(game.snapshot().status, 'ACCURACY'); assert.equal(game.snapshot().strokes, 0);
  assert.equal(game.snapshot().gauge.position, cursor); assert.equal(game.snapshot().gauge.locked, true);
  centerImpact(game);
  assert.equal(game.shot.power, power); assert.equal(game.shot.accuracy, 0);
  near(game.snapshot().gauge.position, C.gauge.perfectPosition);
  assert.equal(game.snapshot().feedback, 'PERFECT');
  assert.equal(game.press(), true);
  assert.equal(game.snapshot().status, 'BALL_MOVING'); assert.equal(game.snapshot().strokes, 1);
  const lockedPosition = game.snapshot().gauge.position;
  assert.equal(game.press(), false); ticks(game, 4);
  assert.equal(game.snapshot().strokes, 1); assert.equal(game.snapshot().gauge.position, lockedPosition);
});

test('returning cursor stops at the endpoint and never reflects; unattended locked attempt cancels', () => {
  for (const power of [0, 0.01, 0.5, 1]) {
    assert.equal(accuracyGaugePosition(power, 0, C), powerGaugePosition(power, C));
    const zeroTime = C.gauge.settleSeconds + powerGaugePosition(power, C) / C.gauge.returnSpeed;
    near(accuracyGaugePosition(power, zeroTime, C), 0);
    near(accuracyGaugePosition(power, zeroTime + 1 / C.gauge.returnSpeed, C), 0);
    near(gaugeAccuracy(accuracyGaugePosition(power, timeToPerfect(power, C), C), C), 0);
    for (let t = 0; t < 8; t += 0.01) {
      const position = accuracyGaugePosition(power, t, C);
      assert.ok(position >= 0 && position <= 1);
      assert.ok(Math.abs(gaugeAccuracy(position, C)) <= 1);
    }
  }
  const shot = new ShotSystem(), ball = createBallState();
  shot.press(ball); shot.update(0.9); shot.press(ball);
  const power = shot.power;
  for (let i = 0; i < 1200; i++) shot.update(C.fixedStep);
  assert.ok(power > 0);
  assert.equal(shot.state, 'IDLE'); assert.equal(shot.power, 0); assert.equal(shot.strokes, 0);
  assert.equal(shot.feedback, 'IMPACT CANCELED'); assert.equal(ball.moving, false);
});

test('PangYa timing gives configured feedback and signed early/late shot deviations', () => {
  const { perfectWindow, greatWindow, goodWindow, accuracyWindow, returnSpeed } = C.gauge;
  const bands = [
    [perfectWindow / 2, .025, 'PERFECT'],
    [(perfectWindow + greatWindow) / 2, .125, 'GREAT'],
    [(greatWindow + goodWindow) / 2, .35, 'GOOD'],
    [(goodWindow + accuracyWindow) / 2, .75, 'MISS'],
  ];
  for (const [distance, score, feedback] of bands) for (const direction of [-1, 1]) {
    const game = new GolfGame();
    game.press(); game.shot.update(C.powerPeriod / 4); game.press();
    game.shot.update(timeToPerfect(game.shot.power, C) + direction * distance / returnSpeed);
    const error = direction * score;
    assert.equal(game.snapshot().gauge.inPerfectWindow, feedback === 'PERFECT');
    near(game.shot.accuracy, error);
    assert.equal(game.snapshot().feedback, feedback === 'MISS' ? 'TIMING' : feedback);
    game.press();
    near(game.shot.lastCommand.accuracy, error);
    near(Math.atan2(game.ball.velocity.x, game.ball.velocity.z), error * C.accuracySpread);
    assert.equal(game.shot.feedback, feedback);
  }
});

test('gauge creates the same version 1 shot command, locks settings, and replays the same physics', () => {
  const game = new GolfGame();
  game.setClub('iron'); // Exercise the retained v1 command/replay path explicitly.
  game.setSpin('vertical', -0.3); game.setSpin('horizontal', 0.2);
  game.shot.aim = 0.2;
  game.press(); ticks(game, halfPowerTicks); game.press();
  assert.equal(game.setSpin('vertical', 1), false);
  assert.equal(game.setClub('putter'), false); assert.equal(game.setWindEnabled(false), false);
  centerImpact(game); game.press();
  const command = game.shot.lastCommand;
  assert.deepEqual(Object.keys(command).sort(), ['version', 'clubId', 'power', 'accuracy', 'aimAngle', 'spin'].sort());
  near(command.power, 0.5); assert.equal(command.accuracy, 0); near(command.aimAngle, 0.2);
  assert.deepEqual(command.spin, { vertical: -0.3, horizontal: 0.2 });
  const replay = new GolfGame(); replay.executeShot(JSON.parse(JSON.stringify(command)));
  assert.deepEqual(replay.ball, game.ball);
  for (let i = 0; i < 120 * 60 && game.ball.moving; i++) {
    game.advance(C.fixedStep); replay.advance(C.fixedStep);
  }
  assert.equal(game.ball.moving, false); assert.deepEqual(replay.ball, game.ball);
});

test('gauge state is independent of display FPS, reset clears every phase, and completion blocks input', () => {
  const phaseAt = fps => {
    const game = new GolfGame(); game.press();
    for (let i = 0; i < fps; i++) game.advance(1 / fps);
    game.press();
    for (let i = 0; i < fps / 2; i++) game.advance(1 / fps);
    return { power: game.shot.power, accuracy: game.shot.accuracy, gauge: game.snapshot().gauge };
  };
  assert.deepEqual(phaseAt(30), phaseAt(144));
  for (const presses of [1, 2, 3]) {
    const game = new GolfGame();
    for (let i = 0; i < presses; i++) { game.press(); ticks(game, 12); }
    game.reset(); assert.deepEqual(game.snapshot(), new GolfGame().snapshot());
  }
  const game = new GolfGame(); game.ball.holed = true;
  assert.equal(game.press(), false); assert.equal(game.snapshot().status, 'HOLE_COMPLETE');
});

test('putter uses the same three presses and zero loft/spin with its own club range', () => {
  const game = new GolfGame(); game.ball.position.z = C.hole.z - 5;
  game.ball.position.y = terrainContact(game.terrain, game.ball.position, C.ballRadius).centerHeight;
  assert.equal(game.snapshot().putting, true);
  game.setSpin('vertical', 0.8);
  game.press(); ticks(game, halfPowerTicks); game.press(); ticks(game, halfPowerTicks); game.press();
  assert.equal(game.shot.lastCommand.clubId, 'PT'); assert.ok(Math.abs(game.ball.velocity.x * game.snapshot().lie.normal.x + game.ball.velocity.y * game.snapshot().lie.normal.y + game.ball.velocity.z * game.snapshot().lie.normal.z) < 1e-9);
  assert.deepEqual(game.shot.lastCommand.spin, { vertical: 0, horizontal: 0 });
  assert.ok(game.snapshot().clubMaxDistance < new GolfGame().snapshot().clubMaxDistance);
});

test('club reference ranges are positive, use physics, and ignore live wind/spin/lie settings', () => {
  const game = new GolfGame(); game.setClub('iron'); const ironRange = game.snapshot().clubMaxDistance;
  assert.ok(ironRange > 0); assert.equal(ironRange, clubReferenceDistance('iron', C));
  const puttRange = clubReferenceDistance('putter', C);
  const analyticPuttRange = C.maxPuttSpeed ** 2 / (2 * C.rollingFriction * C.surfaces.green.rolling);
  assert.ok(Math.abs(puttRange - analyticPuttRange) < 0.05, '120 Hz roll should agree with analytic distance within 5 cm');
  game.setWindEnabled(false); game.setSpin('vertical', 1); game.ball.position.x = 35;
  assert.equal(game.snapshot().clubMaxDistance, ironRange);
  const stronger = { ...C, maxShotSpeed: 35 };
  assert.ok(clubReferenceDistance('iron', stronger) > ironRange);
});

test('both gauges hold exact maximum before returning and still cancel at the original endpoint', () => {
  for (const [profile, period] of [['classic', C.powerPeriod], ['touch', TOUCH_TIMING.powerPeriod]]) {
    const game = new GolfGame();
    game.shot.setTimingProfile(profile);
    game.press();
    game.shot.update(period / 2);
    assert.equal(game.shot.power, 1);
    game.shot.update(C.maxPowerHoldSeconds - C.fixedStep);
    assert.equal(game.shot.power, 1);
    game.shot.update(C.fixedStep * 2);
    assert.ok(game.shot.power < 1);
    game.shot.update(period / 2 - C.maxPowerHoldSeconds - C.fixedStep);
    assert.equal(game.shot.state, 'IDLE');
    assert.equal(game.shot.strokes, 0);
  }
});

test('all Tomahawk variants depend on PangYa timing alone across power levels', () => {
  for (const profile of ['classic', 'touch']) {
    const period = profile === 'touch' ? TOUCH_TIMING.powerPeriod : C.powerPeriod;
    for (const type of ['tomahawk', 'tomahawk_backspin', 'tomahawk_topspin']) {
      for (const power of [.1, .3, .5, .79, .8, 1]) {
        for (const hit of [true, false]) {
          const game = new GolfGame();
          const shot = game.shot;
          shot.setTimingProfile(profile);
          assert.ok(game.setShotType(type));
          game.press();
          shot.advanceGauge(period * power / 2);
          game.press();
          near(shot.power, power);
          shot.advanceGauge(timeToPerfect(power, C, profile) + (hit ? .04 : .2));
          assert.equal(game.snapshot().gauge.inPerfectWindow, hit);
          assert.ok(game.press());
          assert.equal(game.ball.shotType, hit ? type : 'normal');
          assert.equal(shot.specialOutcome, hit ? 'TOMAHAWK' : 'MISSED_PANGYA');
        }
      }
    }
  }
});
