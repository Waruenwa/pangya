import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG } from './fixtures/clover-v1.js';
import { CLOVER_TERRAIN, FLAT_TERRAIN, sampleTerrain } from '../course/terrainData.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { PhysicsSystem, createBallState } from '../systems/PhysicsSystem.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { GolfGame } from '../core/GolfGame.js';
import { BallPresentation } from '../core/BallPresentation.js';
import { TerrainDebugView } from '../scenes/TerrainDebugView.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
const close = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
function plane(dx = 0, dz = 0, surface = 'fairway') {
  const l = Math.hypot(dx, 1, dz);
  return { heightAt: (x, z) => dx * x + dz * z,
    normalAt: () => ({ x: -dx / l, y: 1 / l, z: -dz / l }),
    propertiesAt: () => C.surfaces[surface], surfaceAt: () => surface };
}
function setup(terrain, velocity = {}, height = 0) {
  const config = { ...C, hole: { x: 10000, z: 10000 }, terrain: FLAT_TERRAIN };
  const physics = new PhysicsSystem(config, terrain, new CollisionSystem(new ObstacleRegistry([])));
  const ball = createBallState(config);
  ball.position.y = terrainContact(terrain, ball.position, C.ballRadius).centerHeight + height;
  Object.assign(ball.velocity, velocity); ball.moving = true;
  return { physics, ball };
}
function tick(fixture, count = 1) { for (let i = 0; i < count; i++) fixture.physics.step(fixture.ball, C.fixedStep); return fixture.ball; }

test('height data is versioned, serializable, pure and flat outside compact hills', () => {
  assert.deepEqual(sampleTerrain(4, 10, FLAT_TERRAIN), { height: 0, normal: { x: 0, y: 1, z: 0 }, slope: 0 });
  for (const p of [[-85, -55], [85, 155], [1e9, -1e9]]) close(sampleTerrain(...p).height, 0);
  assert.deepEqual(sampleTerrain(-2, 25), sampleTerrain(-2, 25, JSON.parse(JSON.stringify(CLOVER_TERRAIN))));
  assert.throws(() => sampleTerrain(NaN, 0)); assert.throws(() => sampleTerrain(0, Infinity));
  assert.throws(() => sampleTerrain(0, 0, { version: 99, hills: [] }));
});

test('course has uphill, downhill, side slopes, finite unit normals and continuous hill boundaries', () => {
  const terrain = new TerrainSystem();
  assert.ok(terrain.heightAt(-39, 140) > terrain.heightAt(-39, 113));
  assert.ok(terrain.heightAt(-39, 140) > terrain.heightAt(-39, 165));
  assert.ok(Math.abs(terrain.normalAt(-30, 140).x) > 0.01);
  const { minX, maxX, minZ, maxZ } = C.renderTerrain;
  for (let x = minX; x <= maxX; x += 3) for (let z = minZ; z <= maxZ; z += 3) {
    const s = terrain.sample(x, z), n = s.normal;
    assert.ok(Number.isFinite(s.height + s.slope + n.x + n.y + n.z)); close(Math.hypot(n.x, n.y, n.z), 1);
    const e = 1e-4, dx = (terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z)) / (2 * e);
    close(-n.x / n.y, dx, 1e-7);
  }
  close(terrain.heightAt(-5, 0), 0); close(terrain.slopeAt(-5, 2), 0);
});

test('sphere support uses displaced contact point and is exact on an inclined plane', () => {
  const terrain = plane(0.3, -0.2), p = { x: 2, y: 1, z: 3 };
  const c = terrainContact(terrain, p, C.ballRadius);
  close(c.centerHeight, terrain.heightAt(p.x, p.z) + C.ballRadius * Math.hypot(0.3, 1, -0.2));
  assert.notEqual(c.point.x, p.x); assert.notEqual(c.point.z, p.z);
  const center = { ...p, y: c.centerHeight };
  close(Math.hypot(center.x - c.point.x, center.y - c.point.y, center.z - c.point.z), C.ballRadius);
});

test('landing reflects along slope normal without adding energy, including high-speed sweeps', () => {
  for (const speed of [10, 300, 2000]) {
    const terrain = plane(0.2, 0.1), f = setup(terrain, { x: 2, y: -speed, z: 3 }, 0.5);
    const before = Math.hypot(...Object.values(f.ball.velocity));
    tick(f);
    assert.ok(terrainContact(terrain, f.ball.position, C.ballRadius).gap >= -1e-8);
    assert.ok(Math.hypot(...Object.values(f.ball.velocity)) < before + 0.1);
    if (speed > 100) { assert.equal(f.ball.motionState, 'BOUNCING'); assert.ok(f.ball.velocity.x < 0); }
    assert.equal(f.physics.collisions.limitHits, 0);
  }
});

test('CCD detects a rising hill even when sweep endpoints are above the ground', () => {
  const terrain = new TerrainSystem(LEGACY_CLOVER_CONFIG);
  const f = setup(terrain, { z: 10000 }, 0.8);
  // Across the entire compact hill in one tick, both endpoints are flat.
  tick(f);
  assert.notEqual(f.ball.motionState, 'AIRBORNE');
  assert.ok(terrainContact(terrain, f.ball.position, C.ballRadius).gap >= -1e-8);
});

test('uphill slows, downhill accelerates, side slopes bend rolling velocity', () => {
  const flat = setup(plane(), { z: 5 }), up = setup(plane(0, 0.1), { y: 0.5, z: 5 });
  const down = setup(plane(0, -0.3), { y: -1.5, z: 5 });
  tick(flat, 60); tick(up, 60); tick(down, 60);
  assert.ok(up.ball.velocity.z < flat.ball.velocity.z); assert.ok(down.ball.velocity.z > 5);
  const side = setup(plane(0.3, 0), { z: 5 }); tick(side, 60);
  assert.ok(side.ball.velocity.x < -0.5); assert.ok(side.ball.position.x < 0);
});

test('flat and gentle slopes rest stably; a steep stationary ball starts rolling', () => {
  for (const terrain of [plane(), plane(0.03, 0.02)]) {
    const f = setup(terrain, { z: 1 }); tick(f, 1000);
    assert.equal(f.ball.motionState, 'RESTING'); assert.equal(f.ball.moving, false);
    const before = structuredClone(f.ball); tick(f, 2000); assert.deepEqual(f.ball, before);
  }
  const f = setup(plane(0.4, 0)); f.ball.moving = false; tick(f, 120);
  assert.equal(f.ball.motionState, 'ROLLING'); assert.ok(f.ball.velocity.x < -1);
});

test('rolling resistance retains green/fairway/rough/bunker ordering on slopes', () => {
  const speeds = ['green', 'fairway', 'rough', 'bunker'].map(surface => {
    const f = setup(plane(0, -0.04, surface), { y: -0.2, z: 5 }); tick(f, 60); return f.ball.velocity.z;
  });
  for (let i = 1; i < speeds.length; i++) assert.ok(speeds[i - 1] > speeds[i]);
});

test('wind and spin combine with slope; replay across frame rates is exact and reset clears state', () => {
  const replay = fps => {
    const game = new GolfGame();
    game.executeShot({ version: 1, clubId: 'iron', power: 0.55, accuracy: 0, aimAngle: 0.07,
      spin: { vertical: -0.5, horizontal: 0.3 } });
    for (let i = 0; i < fps * 60 && game.ball.moving; i++) game.advance(1 / fps);
    assert.equal(game.ball.moving, false); assert.equal(game.ball.motionState, 'RESTING');
    assert.ok(Math.abs(terrainContact(game.terrain, game.ball.position, C.ballRadius).gap) < 1e-8);
    const result = structuredClone(game.ball); game.reset(); assert.deepEqual(game.ball, createBallState());
    return result;
  };
  assert.deepEqual(replay(30), replay(60)); assert.deepEqual(replay(60), replay(144));
});

test('slope contact and elevated obstacle resolution stay ordered without stuck motion states', () => {
  const terrain = plane(0, 0.08);
  const obstacle = { id: 'slope-rock', type: 'rock', shape: 'sphere', position: { x: 0, y: 1.24, z: 3 },
    radius: 1, restitution: 0.4, friction: 0.2, collisionEnabled: true };
  const f = setup(terrain, { y: 0.4, z: 5 });
  f.physics.collisions = new CollisionSystem(new ObstacleRegistry([obstacle]));
  tick(f, 1500); assert.ok(f.physics.collisions.count > 0);
  assert.equal(f.physics.collisions.limitHits, 0); assert.equal(f.ball.motionState, 'RESTING');
  assert.ok(terrainContact(terrain, f.ball.position, C.ballRadius).gap >= -1e-8);
});

test('interpolation across elevated contact ticks reads state without modifying it', () => {
  const f = setup(plane(0, 0.1), { y: 0.5, z: 5 }), view = new BallPresentation(f.ball);
  view.capture(f.ball); tick(f); const before = structuredClone(f.ball);
  const p = view.sample(f.ball, 0.5);
  close(p.y, (view.previous.y + f.ball.position.y) / 2); assert.deepEqual(f.ball, before);
});

test('terrain debug allocates only while enabled and reuses its lines', () => {
  const engine = new NullEngine(), scene = new Scene(engine), view = new TerrainDebugView(scene);
  try {
    assert.equal(scene.meshes.length, 0);
    for (let i = 0; i < 3; i++) {
      view.setEnabled(true); assert.equal(scene.meshes.length, 2);
      view.update(createBallState(), new TerrainSystem(), C.ballRadius); assert.equal(scene.meshes.length, 2);
      view.setEnabled(false); assert.equal(scene.meshes.length, 0);
    }
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});


test('a landing exactly at the end of a tick still resolves its bounce', () => {
  const f = setup(plane(), { y: -10 }, (10 + C.gravity * C.fixedStep) * C.fixedStep);
  tick(f);
  assert.equal(f.ball.motionState, 'BOUNCING'); assert.ok(f.ball.velocity.y > 0);
});


test('reset at an elevated tee restores support, spin, contact state and interpolation', () => {
  const config = { ...C, tee: { x: -31, z: 91 } }, game = new GolfGame(config);
  const initial = structuredClone(game.ball), view = new BallPresentation(game.ball);
  assert.ok(initial.position.y > 2);
  game.executeShot({ version: 1, clubId: 'iron', power: 0.5, accuracy: 0, aimAngle: 0,
    spin: { vertical: 0.5, horizontal: -0.5 } });
  game.advance(0.1); game.reset(); view.reset(game.ball);
  assert.deepEqual(game.ball, initial); assert.deepEqual(view.sample(game.ball, 0.5), initial.position);
  close(terrainContact(game.terrain, game.ball.position, C.ballRadius).gap, 0);
});
