import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { branch } from '../course/CourseAppearance.js';
import { detectCollision } from '../physics/CollisionDetection.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { integrateVegetation } from '../physics/VegetationDrag.js';
import { ShotPrediction } from '../systems/ShotPrediction.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('Clover branch matches the axis of its rendered capsule and stops a high-speed sweep', () => {
  const game = new GolfGame();
  const geometry = game.registry.branches.find(part => part.id === 'tree_05/branch_2');
  const axis = new Vector3(geometry.axis.x, geometry.axis.y, geometry.axis.z);
  const center = new Vector3(geometry.position.x, geometry.position.y, geometry.position.z);
  const lateral = Vector3.Cross(axis, Vector3.Up()).normalize();
  const start = center.add(lateral.scale(4));
  const velocity = lateral.scale(-1000);
  const hit = detectCollision(start, velocity, game.config.ballRadius, geometry, .008);
  near(hit.time, (4 - geometry.radius - game.config.ballRadius) / 1000);
  assert.equal(detectCollision(start.add(axis.scale(geometry.height)), velocity, game.config.ballRadius, geometry, .008), null);

  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const mesh = branch(scene, geometry, true);
    const tip = Vector3.TransformCoordinates(new Vector3(0, geometry.height / 2, 0), mesh.computeWorldMatrix(true));
    assert.ok(Vector3.Distance(tip, center.add(axis.scale(geometry.height / 2))) < 1e-6);
  } finally { scene.dispose(); engine.dispose(); }
});

test('soft drag charges covered distance once, with a time budget and an open tangent', () => {
  const volume = { id: 'leaf', type: 'leaves', position: { x: 0, y: 0, z: 0 }, radii: { x: 1, y: 1, z: 1 }, density: .2 };
  const start = { x: -2, y: 0, z: 0 }, velocity = { x: 10, y: 0, z: 0 };
  const overlapping = [volume, { ...volume, id: 'weak', density: .1 }];
  const pass = integrateVegetation(start, velocity, .4, 1, overlapping);
  assert.deepEqual(pass.exposure, [{ id: 'leaf', type: 'leaves', meters: 2 }]);
  near(pass.travelled, 4);
  near(pass.outgoing, 10 * Math.exp(-.4));
  near(pass.elapsed, .1 + Math.expm1(.4) / 2 + .1 * Math.exp(.4));
  assert.equal(pass.reached, true);
  const partial = integrateVegetation(start, velocity, .4, .25, overlapping);
  assert.equal(partial.reached, false);
  near(partial.elapsed, .25);
  near(partial.travelled, 1 + Math.log1p(.3) / .2);
  assert.equal(integrateVegetation({ ...start, z: 1 }, velocity, .4, 1, overlapping), null);
});

function replay({ x, z, clubId, power, wind = false, spin = 0, vertical = 0, vegetationPhysics = true }) {
  const game = new GolfGame({ ...GAME_CONFIG, vegetationPhysics });
  const { ball, config, terrain, physics } = game;
  const hard = [], soft = [];
  physics.collisions.onObstacleContact = hit => hard.push(hit);
  physics.collisions.onVegetationDrag = hit => soft.push(hit);
  game.setWindEnabled(wind);
  Object.assign(ball.position, { x, z });
  ball.position.y = terrainContact(terrain, ball.position, config.ballRadius).centerHeight;
  const command = { version: 2, clubSetId: config.clubSet.id, clubId, power, accuracy: 0,
    aimAngle: 0, spin: { vertical, horizontal: spin } };
  const prediction = new ShotPrediction(config).predict(ball, command, game.wind, { includeRoll: true });
  assert.ok(game.executeShot(command));
  for (let tick = 0; tick < 1800 && ball.moving; tick++) game.advance(config.fixedStep);
  assert.equal(game.snapshot().status, 'IDLE');
  assert.equal(physics.collisions.limitHits, 0);
  assert.deepEqual(prediction.endPosition, ball.position);
  return { hard, soft, prediction, game, command };
}

test('wind and spin share the real high-speed branch collision with the predictor and allow another shot', () => {
  const input = { x: 32, z: 2, clubId: '1W', power: 136 / 144, wind: true, spin: .1 };
  const { hard, prediction, game, command } = replay(input);
  assert.equal(hard[0].id, 'tree_05/branch_2');
  assert.ok(hard[0].beforeSpeed > 60 && hard[0].beforeSpeed > hard[0].afterSpeed);
  assert.equal(prediction.contacts.obstacle.id, hard[0].id);
  assert.equal(game.executeShot({ ...command, power: .12 }), true);
  assert.equal(game.snapshot().strokes, 2);
  const legacy = replay({ ...input, vegetationPhysics: false });
  assert.ok(legacy.hard.every(hit => hit.type !== 'branch'));
  assert.deepEqual(legacy.game.registry.enabled, game.registry.enabled);
  const backspin = replay({ ...input, spin: 0, vertical: -.4 });
  const topspin = replay({ ...input, spin: 0, vertical: .4 });
  for (const result of [backspin, topspin]) {
    assert.equal(result.hard[0].type, 'branch');
    assert.equal(result.prediction.contacts.obstacle.id, result.hard[0].id);
  }
  assert.notDeepEqual(backspin.prediction.endPosition, topspin.prediction.endPosition);
});

test('Clover foliage permits flight, shrubs slow flight and roll, and branch gaps stay clear', () => {
  for (const [input, type, motion] of [
    [{ x: 33, z: 5, clubId: 'SW', power: 48 / 144 }, 'leaves', 'AIRBORNE'],
    [{ x: 33.7, z: 5, clubId: '1W', power: 6 / 144 }, 'shrub', 'AIRBORNE'],
    [{ x: 33.7, z: 4, clubId: '1W', power: 6 / 144 }, 'shrub', 'ROLLING'],
  ]) {
    const { hard, soft } = replay(input);
    assert.equal(hard.length, 0);
    const sample = soft.find(hit => hit.motion === motion && hit.exposure.some(volume => volume.type === type));
    assert.ok(sample);
    assert.ok(sample.beforeSpeed > sample.afterSpeed);
  }
  const gap = replay({ x: 30.78, z: 5, clubId: 'SW', power: 48 / 144 });
  assert.equal(gap.hard.length + gap.soft.length, 0);
});
