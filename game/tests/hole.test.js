import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_CLOVER_CONFIG as C } from './fixtures/clover-v1.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { createHoleData } from '../course/holeData.js';
import { buildTerrainData } from '../course/courseGeometry.js';
import { buildCupData } from '../course/cupGeometry.js';
import { PhysicsSystem, createBallState } from '../systems/PhysicsSystem.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { GolfGame } from '../core/GolfGame.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { createGolfScene } from '../scenes/GolfScene.js';
import { HoleDebugView } from '../scenes/HoleDebugView.js';

function fixture({ flag = false, x = 0, z = 69.1, y = 0.22, speed = 1.5, vy = 0, spin = 0 } = {}) {
  const config = { ...C, terrain: FLAT_TERRAIN, cup: { ...C.cup, flagstickEnabled: flag } };
  const physics = new PhysicsSystem(config, undefined, new CollisionSystem(new ObstacleRegistry([])));
  const ball = createBallState(config);
  Object.assign(ball.position, { x, y, z }); Object.assign(ball.velocity, { z: speed, y: vy });
  ball.spin.horizontal = spin; ball.moving = true;
  return { config, physics, ball, hits: [], samples: [] };
}
function run(f, ticks = 3600) {
  let lastCount = 0;
  for (let i = 0; i < ticks && f.ball.moving; i++) {
    f.physics.step(f.ball, C.fixedStep);
    if (f.physics.hole.count > lastCount) { f.hits.push(structuredClone(f.physics.hole.last)); lastCount = f.physics.hole.count; }
    f.samples.push(structuredClone(f.ball));
    assert.ok(Object.values(f.ball.position).every(Number.isFinite));
    if (Math.hypot(f.ball.position.x, f.ball.position.z - 70) < C.holeRadius - C.ballRadius + 1e-6)
      assert.ok(f.ball.position.y >= -0.73 - 1e-6, 'no bottom penetration at any tick');
  }
  assert.equal(f.physics.collisions.limitHits, 0);
  return f;
}

test('shared cup data is serializable, terrain anchored, stable and validates dimensions/materials', () => {
  const terrain = new TerrainSystem(C); const h = terrain.cup;
  assert.equal(h.radius, C.holeRadius); assert.equal(h.position.y, terrain.heightAt(0, 70));
  assert.deepEqual(JSON.parse(JSON.stringify(h)), h); assert.equal(h.id, 'hole_01');
  for (const options of [{ radius: -1 }, { depth: NaN }, { lipWidth: 0 }, { flagstickRadius: 0.4 }, { friction: 2 }, { flagstickEnabled: 'yes' }])
    assert.throws(() => createHoleData({ ...C, cup: { ...C.cup, ...options } }, terrain));
  assert.throws(() => createHoleData({ ...C, holeRadius: C.ballRadius }, terrain));
  assert.throws(() => createHoleData({ ...C, hole: { x: NaN, z: 0 } }, terrain));
  assert.equal(createHoleData({ ...C, holeNumber: 2, hole: { x: 3, z: 20 }, cup: {} }, terrain).id, 'hole_02');
});

test('terrain triangles leave a circular opening; cup wall and bottom use the same ring', () => {
  const data = buildTerrainData(C.renderTerrain, C), terrain = new TerrainSystem(C), h = terrain.cup;
  for (let i = 0; i < data.indices.length; i += 3) {
    let x = 0, z = 0;
    for (let j = 0; j < 3; j++) { const index = data.indices[i + j]; x += data.positions[index * 3] / 3; z += data.positions[index * 3 + 2] / 3; }
    assert.ok(Math.hypot(x - h.position.x, z - h.position.z) >= h.radius * Math.cos(Math.PI / 64) - 1e-7);
  }
  const cup = buildCupData(h, terrain);
  for (let i = 0; i < 64; i++) {
    const p = cup.positions.slice(i * 6, i * 6 + 3);
    assert.ok(Math.abs(Math.hypot(p[0] - h.position.x, p[2] - h.position.z) - h.radius) < 1e-10);
    assert.equal(p[1], terrain.heightAt(p[0], p[2])); assert.equal(cup.positions[i * 6 + 4], h.position.y - h.depth);
  }
  assert.equal(terrainContact(terrain, { x: 0, y: 0.22, z: 70 }, C.ballRadius).gap, Infinity);
});

for (const flag of [false, true]) test(`slow centre putt falls and settles before completing, flagstick ${flag}`, () => {
  const f = run(fixture({ flag }));
  assert.equal(f.ball.holed, true); assert.equal(f.ball.holeState, 'HOLE_COMPLETE');
  assert.ok(f.samples.some(b => b.holeState === 'FALLING_INTO_CUP' && !b.holed && b.moving));
  assert.ok(f.samples.some(b => b.holeState === 'CAPTURED' && !b.holed));
  assert.equal(f.ball.position.y, -0.73); assert.ok(f.hits.some(h => h.type === 'BOTTOM'));
  const completed = structuredClone(f.ball); for (let i = 0; i < 50; i++) f.physics.step(f.ball, C.fixedStep);
  assert.deepEqual(f.ball, completed); assert.equal(f.physics.hole.captureCount, 1);
});

test('very slow ball already at the opening falls without proximity capture', () => {
  const f = fixture({ z: 69.65, speed: 0.35 });
  f.physics.step(f.ball, C.fixedStep); assert.equal(f.ball.holed, false);
  run(f); assert.equal(f.ball.holed, true);
});

test('fast centre crossing overshoots and an airborne crossing is never captured by distance', () => {
  const fast = run(fixture({ speed: 8 })); assert.equal(fast.ball.holed, false); assert.ok(fast.ball.position.z > 70.55);
  const air = run(fixture({ y: 2, speed: 12 })); assert.equal(air.ball.holed, false);
});

test('slow edge contact captures; faster glancing contact curves around the lip and escapes', () => {
  const slow = run(fixture({ x: 0.48, speed: 1.5 })); assert.equal(slow.ball.holed, true);
  const fast = run(fixture({ x: 0.48, speed: 3 })); assert.equal(fast.ball.holed, false);
  assert.ok(fast.hits.some(h => h.type === 'LIP')); assert.ok(fast.ball.position.x < 0);
  const angles = fast.hits.filter(h => h.type === 'LIP').map(h => Math.atan2(h.point.z - 70, h.point.x));
  assert.ok(Math.max(...angles) - Math.min(...angles) > 0.3);
  assert.equal(fast.ball.moving, false);
});

test('spin affects actual lip contacts and passive contact cannot create kinetic energy', () => {
  const left = run(fixture({ x: 0.48, speed: 3, spin: -0.5 }));
  const right = run(fixture({ x: 0.48, speed: 3, spin: 0.5 }));
  assert.notDeepEqual(left.ball.position, right.ball.position);
  const f = fixture({ speed: 5, spin: 1 }), hit = { type: 'LIP', normal: { x: 0.6, y: 0.8, z: 0 }, depth: 0 };
  Object.assign(f.ball.velocity, { x: -3, y: -2, z: 5 });
  const energy = Object.values(f.ball.velocity).reduce((a, v) => a + v * v, 0);
  f.physics.hole.resolve(f.ball, hit);
  assert.ok(Object.values(f.ball.velocity).reduce((a, v) => a + v * v, 0) <= energy + 1e-10);
});

test('a weak edge shot rests on supported lip instead of moving forever', () => {
  const f = run(fixture({ speed: 0.7 }));
  assert.equal(f.ball.moving, false); assert.equal(f.ball.holed, false);
  assert.equal(f.ball.holeState, 'RESTING_AT_LIP');
  const p = { ...f.ball.position }; f.physics.step(f.ball, C.fixedStep); assert.deepEqual(f.ball.position, p);
});

test('inner wall and bottom CCD prevent penetration even at extreme speed', () => {
  const wall = fixture({ x: 0, z: 70, y: -0.4, speed: 2000 });
  wall.physics.step(wall.ball, C.fixedStep);
  assert.ok(Math.hypot(wall.ball.position.x, wall.ball.position.z - 70) <= C.holeRadius - C.ballRadius + 1e-6);
  assert.equal(wall.physics.hole.last.type, 'WALL');
  const bottom = fixture({ z: 70, y: 1, speed: 0, vy: -2000 });
  bottom.physics.step(bottom.ball, C.fixedStep);
  assert.ok(bottom.ball.position.y >= -0.73 - 1e-6); assert.ok(bottom.physics.hole.count > 0);
});

test('flagstick direct/glancing CCD rebounds and disabling removes its collision', () => {
  for (const x of [0, 0.15]) {
    const f = fixture({ flag: true, x, y: 1, z: 69, speed: 2000 });
    const hit = f.physics.hole.sweep(f.ball.position, f.ball.velocity, C.ballRadius, C.fixedStep);
    assert.equal(hit.type, 'FLAGSTICK'); f.physics.hole.resolve(f.ball, hit);
    if (x === 0) assert.ok(f.ball.velocity.z < 0); else assert.ok(f.ball.velocity.x > 0);
  }
  const noFlag = fixture({ y: 1, z: 69, speed: 2000 });
  assert.equal(noFlag.physics.hole.sweep(noFlag.ball.position, noFlag.ball.velocity, C.ballRadius, C.fixedStep), null);
  const bounce = run(fixture({ flag: true, speed: 8 }));
  assert.ok(bounce.hits.some(h => h.type === 'FLAGSTICK')); assert.equal(bounce.ball.holed, false); assert.ok(bounce.ball.position.z < 69.45);
});

test('cup replay is identical across FPS and blocks shots through fall/completion; reset clears cup', () => {
  const random = Math.random, now = Date.now;
  const replay = fps => {
    const game = new GolfGame({ ...C, wind: { ...C.wind, enabled: false } });
    Object.assign(game.ball.position, { x: 0, z: 69.1, y: 0.22 });
    assert.equal(game.executeShot({ version: 1, clubId: 'putter', power: 0.225, accuracy: 0, aimAngle: 0, spin: { vertical: 0, horizontal: 0 } }), true);
    for (let i = 0; i < fps * 30 && game.ball.moving; i++) {
      assert.equal(game.press(), false); game.advance(1 / fps);
    }
    assert.equal(game.ball.holed, true); assert.equal(game.shot.strokes, 1); assert.equal(game.press(), false);
    const result = structuredClone(game.ball); game.reset(); assert.equal(game.physics.hole.captureCount, 0);
    assert.equal(game.physics.hole.last, null); assert.equal(game.ball.holeState, 'APPROACHING'); return result;
  };
  try {
    Math.random = Date.now = () => { throw new Error('nondeterministic source'); };
    assert.deepEqual(replay(30), replay(60)); assert.deepEqual(replay(60), replay(144));
  } finally { Math.random = random; Date.now = now; }
});

test('Babylon cup/flagstick align with shared data; debug allocates only when enabled and reuses lines', () => {
  const engine = new NullEngine(), world = createGolfScene(engine, C), terrain = new TerrainSystem(C);
  const view = new HoleDebugView(world.scene, terrain.cup, terrain);
  try {
    assert.deepEqual(world.hole, terrain.cup);
    assert.equal(world.pole.position.x, world.hole.position.x); assert.equal(world.pole.position.z, world.hole.position.z);
    const extents = world.pole.getBoundingInfo().boundingBox.extendSize;
    assert.ok(Math.abs(extents.x - world.hole.flagstickRadius) < 1e-6);
    const base = world.scene.meshes.length;
    for (let i = 0; i < 3; i++) {
      assert.equal(view.lines.length, 0); view.setEnabled(true); const count = world.scene.meshes.length;
      view.update({ last: { point: { x: 0, y: 0, z: 70 }, normal: { x: 0, y: 1, z: 0 } } });
      assert.equal(world.scene.meshes.length, count); view.setEnabled(false); assert.equal(world.scene.meshes.length, base);
    }
  } finally { view.dispose(); world.scene.dispose(); engine.dispose(); }
});
