import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { armPowerSpin } from '../physics/PowerSpin.js';
import { createBallState, PhysicsSystem } from '../systems/PhysicsSystem.js';
import { ShotPrediction } from '../systems/ShotPrediction.js';

const dt = C.fixedStep;
const calm = { x: 0, z: 0 };
const speed = v => Math.hypot(v.x, v.y, v.z);

test('61% Rough releases under gravity, then settles and re-arms the gauge on the flat runout', () => {
  const grade = -.61;
  const length = Math.hypot(1, grade);
  const terrain = {
    surfaceAt: () => 'rough',
    propertiesAt: () => C.surfaces.rough,
    heightAt: (_x, z) => grade * Math.min(z, 20),
    normalAt: (_x, z) => z < 20
      ? { x: 0, y: 1 / length, z: -grade / length }
      : { x: 0, y: 1, z: 0 },
    sample(x, z) {
      return { height: this.heightAt(x, z), normal: this.normalAt(x, z),
        slope: z < 20 ? Math.atan(-grade) : 0 };
    },
  };
  const config = { ...C, obstacles: [] };
  const game = new GolfGame(config);
  Object.assign(game.terrain, terrain);
  const { ball } = game;
  ball.position.y = terrainContact(terrain, ball.position, C.ballRadius).centerHeight;
  Object.assign(ball, { moving: true, motionState: 'ROLLING', velocity: { x: 0, y: 0, z: 0 } });
  game.shot.state = 'BALL_MOVING';

  game.advance(dt);
  assert.ok(ball.velocity.z > 0, 'zero-speed ball starts rolling downhill');
  for (let tick = 0; tick < 2400 && ball.moving; tick++) game.advance(dt);
  assert.ok(ball.position.z >= 20);
  assert.equal(ball.motionState, 'RESTING');
  assert.equal(speed(ball.velocity), 0);
  assert.equal(game.hazardRules.events.length, 0);
  assert.equal(game.snapshot().status, 'IDLE');
  game.press();
  assert.equal(game.snapshot().status, 'POWER');
});

test('airborne force order applies drag, wind once, gravity and signed spin in a fixed tick', () => {
  const physics = new PhysicsSystem({ ...C, obstacles: [] });
  const ball = createBallState(C);
  Object.assign(ball.position, { y: 20 });
  Object.assign(ball, { moving: true, motionState: 'AIRBORNE', airDrag: .0065,
    velocity: { x: 5, y: 8, z: 31 }, spin: { horizontal: .3, vertical: -.4 }, wind: { x: 7, z: -3 } });
  const retention = 1 / (1 + ball.airDrag * speed(ball.velocity) * dt);
  const horizontal = Math.hypot(ball.velocity.x, ball.velocity.z) * retention;
  const x = ball.velocity.x * retention + ball.wind.x * C.wind.coefficient * dt;
  const z = ball.velocity.z * retention + ball.wind.z * C.wind.coefficient * dt;
  const side = ball.spin.horizontal * C.spin.sideAir;
  physics.step(ball, dt);
  assert.deepEqual(ball.velocity, {
    x: x + z * side * dt,
    y: 8 * retention - (C.gravity - .4 * C.spin.verticalAir * horizontal) * dt,
    z: z - x * side * dt,
  });
});

test('Power Spin reverses or advances from the active phase and stays on the Green in the native fixture', () => {
  for (const [specialLanding, direction] of [['backspin', -1], ['topspin', 1]]) {
    const game = new GolfGame();
    const { ball, physics } = game;
    Object.assign(ball.position, { x: 4, y: 1.7870981026991486, z: 385 });
    Object.assign(ball, { moving: true, motionState: 'AIRBORNE', specialLanding,
      velocity: { x: 0, y: -15, z: 15 } });
    armPowerSpin(ball, direction, 0, false);
    let firstOutbound, activation;
    const ground = physics.groundContact;
    physics.groundContact = ball => {
      ground(ball);
      firstOutbound ??= ball.velocity.z;
    };
    for (let tick = 0; tick < 2400 && ball.moving; tick++) {
      physics.step(ball, dt);
      if (ball.powerSpin.phase === 'active') activation ??= ball.position.z;
    }
    assert.ok(firstOutbound > 0);
    assert.ok(Number.isFinite(activation));
    assert.ok((ball.position.z - activation) * direction > 1);
    assert.equal(ball.motionState, 'RESTING');
    assert.equal(game.terrain.surfaceAt(ball.position.x, ball.position.z), 'green');
  }
});

test('a cup lip before terrain is kept separate from the first landing', () => {
  const game = new GolfGame();
  Object.assign(game.ball.position, { x: 17.0890706003352, y: .22, z: 351.16394892323547 });
  const input = { version: 2, clubSetId: C.clubSet.id, clubId: '7I', power: .3888888888888894,
    accuracy: -.04166666666666703, aimAngle: -.3963352120310376, spin: { vertical: 0, horizontal: 0 } };
  const predictor = new ShotPrediction(C);
  const prediction = predictor.predict(game.ball, input, calm);
  const full = predictor.predict(game.ball, input, calm, { includeRoll: true });
  assert.equal(prediction.kind, 'landing');
  assert.equal(prediction.contacts.cup.type, 'LIP');
  assert.deepEqual(prediction.position, prediction.contacts.ground.position);
  assert.ok(Math.hypot(prediction.position.x - prediction.contacts.cup.position.x,
    prediction.position.z - prediction.contacts.cup.position.z) > 4);
  assert.deepEqual(full.position, prediction.position);
  game.wind = calm;
  assert.ok(game.executeShot(input));
  for (let tick = 0; tick < 2400 && game.ball.moving; tick++) game.advance(dt);
  assert.deepEqual(full.endPosition, game.ball.position);
});

test('a shot captured by the cup before ground contact has no carry marker', () => {
  const config = { ...C, terrain: FLAT_TERRAIN, hole: { x: 0, z: .9300321560520444 },
    cup: { ...C.cup, flagstickEnabled: false }, obstacles: [],
    hazards: { ...C.hazards, enabled: false } };
  const game = new GolfGame(config);
  const input = { version: 2, clubSetId: C.clubSet.id, clubId: 'SW', chipRange: 10, power: .31,
    accuracy: 0, aimAngle: 0, spin: { vertical: 0, horizontal: 0 } };
  const prediction = new ShotPrediction(config).predict(game.ball, input, calm, { includeRoll: true });
  assert.equal(prediction.kind, 'cup');
  assert.ok(prediction.contacts.cup);
  assert.equal(prediction.contacts.ground, undefined);
  assert.equal(prediction.carry, undefined);
  game.wind = calm;
  assert.ok(game.executeShot(input));
  for (let tick = 0; tick < 2400 && game.ball.moving; tick++) game.advance(dt);
  assert.ok(game.ball.holed);
  assert.deepEqual(prediction.endPosition, game.ball.position);
});

test('obstacle impact is exposed without replacing the wind-displaced ground contact', () => {
  const game = new GolfGame();
  Object.assign(game.ball.position, { x: 32, y: .22, z: 5 });
  const input = { version: 2, clubSetId: C.clubSet.id, clubId: '1W', power: .94444444444444,
    accuracy: 0, aimAngle: 0, spin: { vertical: 0, horizontal: 0 } };
  const predictor = new ShotPrediction(C);
  const wind = { x: 9, z: 0 };
  const prediction = predictor.predict(game.ball, input, wind);
  assert.equal(prediction.contacts.obstacle.id, 'tree_05');
  game.wind = wind;
  assert.ok(game.executeShot(input));
  let contact;
  const ground = game.physics.groundContact;
  game.physics.groundContact = ball => { contact ??= { ...ball.position }; ground(ball); };
  for (let tick = 0; tick < 2400 && game.ball.moving; tick++) game.advance(dt);
  assert.deepEqual(prediction.position, contact);
});
