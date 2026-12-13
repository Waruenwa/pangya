import { terrainContact } from '../physics/TerrainContact.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG } from './fixtures/clover-v1.js';
import { PhysicsSystem, FixedStepRunner, createBallState } from '../systems/PhysicsSystem.js';
import { ShotSystem } from '../systems/ShotSystem.js';
import { GolfGame } from '../core/GolfGame.js';
import { mountGame } from '../core/mountGame.js';
import { timeToPerfect } from '../systems/ShotGauge.js';

test('gravity produces flight, ground collision bounces, rolling eventually stops', () => {
  const physics = new PhysicsSystem(), ball = createBallState();
  ball.moving = true; Object.assign(ball.velocity, { x: 2, y: 10, z: 12 });
  let peak = 0, bounced = false, descending = false;
  for (let i = 0; i < 120 * 40 && ball.moving; i++) {
    const before = ball.velocity.y;
    physics.step(ball, C.fixedStep);
    peak = Math.max(peak, ball.position.y);
    if (before < 0) descending = true;
    if (descending && before < 0 && ball.velocity.y > 0) bounced = true;
    assert.ok(terrainContact(physics.terrain, ball.position, C.ballRadius).gap >= -1e-8);
  }
  assert.ok(peak > 4); assert.ok(bounced); assert.equal(ball.moving, false);
  assert.deepEqual(ball.velocity, { x: 0, y: 0, z: 0 });
});

test('fixed timestep gives equal simulation across frame rates and caps long frames', () => {
  function simulate(fps) {
    const ball = createBallState(); ball.moving = true; ball.velocity.z = 8;
    const physics = new PhysicsSystem(); const runner = new FixedStepRunner(dt => physics.step(ball, dt));
    for (let i = 0; i < fps * 2; i++) runner.advance(1 / fps);
    return ball.position.z;
  }
  assert.ok(Math.abs(simulate(30) - simulate(144)) < 1e-9);
  let steps = 0; new FixedStepRunner(() => steps++).advance(5);
  assert.equal(steps, 12);
});

test('cup captures a slow ground ball after falling, rejects fast and airborne crossings', () => {
  const config = { ...C, cup: { ...C.cup, flagstickEnabled: false } };
  for (const [speed, height, expected] of [[1, C.ballRadius, true], [8, C.ballRadius, false], [8, 2, false]]) {
    const physics = new PhysicsSystem(config), ball = createBallState(config);
    Object.assign(ball.position, { x: 0, z: C.hole.z - 0.8, y: height });
    ball.moving = true; ball.velocity.z = speed;
    physics.step(ball, C.fixedStep);
    assert.equal(ball.holed, false, 'proximity never completes the hole');
    for (let i = 0; i < 120 * 10 && ball.moving; i++) physics.step(ball, C.fixedStep);
    assert.equal(ball.holed, expected);
    if (expected) assert.ok(ball.position.y < physics.hole.data.position.y - C.ballRadius);
  }
});

test('swept cup test catches a slow ball crossing a narrow opening between samples', () => {
  const config = { ...C, holeRadius: 0.225, rollingFriction: 0, cup: { ...C.cup, flagstickEnabled: false } };
  const physics = new PhysicsSystem(config), ball = createBallState(config);
  // Finite ball radius blocks an almost ball-width aperture at this speed;
  // crossing the old capture circle must not teleport it to the bottom.
  Object.assign(ball.position, { x: 0, z: C.hole.z - 0.01, y: C.ballRadius });
  ball.velocity.z = 3; ball.moving = true; physics.step(ball, C.fixedStep);
  assert.equal(ball.holed, false);
  assert.ok(ball.position.y > physics.hole.data.position.y - physics.hole.data.depth);
});

test('three presses launch once; gauges are predictable; settling allows another shot; reset clears score', () => {
  const shot = new ShotSystem(), ball = createBallState();
  shot.press(ball); assert.equal(shot.state, 'POWER');
  shot.update(C.powerPeriod / 4); assert.equal(shot.power, 0.5);
  shot.press(ball); assert.equal(shot.state, 'ACCURACY');
  shot.update(timeToPerfect(shot.power, C)); assert.equal(shot.accuracy, 0);
  assert.equal(shot.press(ball), true); assert.equal(shot.strokes, 1);
  assert.equal(shot.press(ball), false); assert.equal(shot.strokes, 1);
  const physics = new PhysicsSystem();
  for (let i = 0; i < 10000 && ball.moving; i++) physics.step(ball, C.fixedStep);
  shot.settle(ball); assert.equal(shot.state, 'IDLE');
  shot.press(ball); assert.equal(shot.state, 'POWER');
  shot.reset(); assert.equal(shot.strokes, 0); assert.equal(shot.aim, 0);
});

test('putting is a ground shot; holed balls cannot be hit', () => {
  const shot = new ShotSystem(), ball = createBallState(); ball.position.z = C.hole.z - 5;
  shot.press(ball); shot.update(0.5); shot.press(ball); shot.update(0.3); shot.press(ball);
  assert.ok(Math.abs(Object.values(ball.velocity).reduce((sum, value, i) => sum + value * Object.values(terrainContact(shot.terrain, ball.position, C.ballRadius).normal)[i], 0)) < 1e-9);
  ball.holed = true; ball.moving = false; assert.equal(shot.press(ball), false);
});

function hit(game, power) {
  game.press();
  game.shot.update(power * C.powerPeriod / 2);
  game.press();
  game.shot.update(timeToPerfect(game.shot.power, game.config, game.shot.impactProfile));
  assert.equal(game.press(), true);
}

function finishShot(game) {
  for (let i = 0; i < 120 * 60 && game.ball.moving; i++) game.advance(C.fixedStep);
  assert.equal(game.ball.moving, false, 'shot should settle within 60 simulated seconds');
}

test('play the original 70 m layout from tee to cup and reset', () => {
  const calm = { ...LEGACY_CLOVER_CONFIG, wind: { ...C.wind, enabled: false } };
  // Calibrated deterministic approach through the actual elevated course and
  // its obstacles. Flat-course distance calibration is no longer applicable.
  const game = new GolfGame(calm);
  game.shot.aim = 0.02;
  hit(game, 0.565);
  assert.equal(game.snapshot().status, 'BALL_MOVING');
  game.press(); assert.equal(game.snapshot().strokes, 1);
  finishShot(game);
  assert.equal(game.snapshot().status, 'IDLE');
  assert.ok(game.snapshot().distance > 2.8 && game.snapshot().distance < 3.3);
  assert.equal(game.snapshot().putting, true);
  const puttSpeed = Math.sqrt(2 * C.rollingFriction * C.surfaces.green.rolling * game.snapshot().distance);
  hit(game, (puttSpeed - C.minPuttSpeed) / (C.maxPuttSpeed - C.minPuttSpeed));
  finishShot(game);
  assert.equal(game.snapshot().status, 'HOLE_COMPLETE');
  assert.equal(game.snapshot().strokes, 2);
  assert.equal(game.snapshot().distance, 0);
  assert.equal(game.press(), false);
  game.reset();
  assert.deepEqual(game.ball, createBallState(calm));
  assert.deepEqual(game.snapshot(), new GolfGame(calm).snapshot());
});

test('A/D aim is time based; movement blocks aim; reset during flight clears pending physics', () => {
  const game = new GolfGame();
  for (let i = 0; i < 120; i++) game.advance(C.fixedStep, 1);
  assert.ok(Math.abs(game.shot.aim - C.aimSpeed) < 1e-9);
  for (let i = 0; i < 120; i++) game.advance(C.fixedStep, -1);
  assert.ok(Math.abs(game.shot.aim) < 1e-9);
  hit(game, 0.6);
  const aim = game.shot.aim;
  game.advance(0.1, 1);
  assert.equal(game.shot.aim, aim);
  game.reset(); game.advance(C.fixedStep);
  assert.deepEqual(game.ball, createBallState());
  assert.equal(game.snapshot().strokes, 0);
});

const flushAsync = () => new Promise(resolve => setImmediate(resolve));

test('Strict Mode mount/unmount/remount creates only the current engine and disposes once', async () => {
  let resolveLoad;
  const loading = new Promise(resolve => { resolveLoad = resolve; });
  let created = 0, active = 0, disposed = 0, ready = 0;
  const options = {
    load: () => loading,
    create: () => {
      created++; active++;
      return { dispose: () => { active--; disposed++; } };
    },
    onReady: () => ready++,
    onError: error => { throw error; },
  };
  const staleCleanup = mountGame(options);
  staleCleanup();
  const currentCleanup = mountGame(options);
  resolveLoad({}); await flushAsync();
  assert.equal(created, 1); assert.equal(active, 1); assert.equal(ready, 1);
  currentCleanup(); currentCleanup();
  assert.equal(active, 0); assert.equal(disposed, 1);
  const nextCleanup = mountGame(options); await flushAsync();
  assert.equal(created, 2); assert.equal(active, 1);
  nextCleanup(); assert.equal(active, 0);
});

test('unmounted loader failures do not update React; initialization failures are reported', async () => {
  let errors = 0;
  const options = { load: () => Promise.reject(new Error('load failed')),
    create: () => assert.fail('must not create'), onReady: () => assert.fail('must not become ready'),
    onError: () => errors++ };
  const cleanup = mountGame(options); cleanup(); await flushAsync();
  assert.equal(errors, 0);
  mountGame({ ...options, load: async () => ({}), create: () => { throw new Error('WebGL failed'); } });
  await flushAsync(); assert.equal(errors, 1);
});
