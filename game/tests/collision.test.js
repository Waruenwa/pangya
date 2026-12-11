import { terrainContact } from '../physics/TerrainContact.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCollision } from '../physics/CollisionDetection.js';
import { resolveObstacle } from '../physics/CollisionResponse.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { COURSE_OBSTACLES } from '../world/obstacleMetadata.js';
import { createBallState, PhysicsSystem } from '../systems/PhysicsSystem.js';
import { GolfGame } from '../core/GolfGame.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG } from './fixtures/clover-v1.js';
import { COLLISION_CONFIG } from '../config/collisionConfig.js';

const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });
const material = { restitution: 0.6, friction: 0.3, collisionEnabled: true, rotation: 0 };
const sphere = { ...material, id: 'rock', type: 'rock', shape: 'sphere', position: vec(0, 2, 0), radius: 1 };
const capsule = { ...material, id: 'tree', type: 'tree', shape: 'capsule', position: vec(0, 2, 0), radius: 0.4, height: 4 };
const box = { ...material, id: 'wall', type: 'wall', shape: 'box', position: vec(0, 2, 0), dimensions: vec(4, 4, 0.1) };
const terrain = { heightAt: () => 0, surfaceAt: () => 'fairway', propertiesAt: () => C.surfaces.fairway };
const calm = { ...C, wind: { ...C.wind, enabled: false } };
function moving(position, velocity) {
  const ball = createBallState(); Object.assign(ball.position, position); Object.assign(ball.velocity, velocity); ball.moving = true; return ball;
}
const norm2 = v => v.x * v.x + v.y * v.y + v.z * v.z;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);

test('sphere TOI: direct, glancing, near-tangent, no hit and moving away', () => {
  const direct = detectCollision(vec(0, 2, -5), vec(0, 0, 10), 0.22, sphere, 1);
  near(direct.time, 0.378); near(direct.normal.z, -1);
  const glance = detectCollision(vec(0.9, 2, -5), vec(0, 0, 10), 0.22, sphere, 1);
  assert.ok(glance.normal.x > 0.5 && glance.normal.z < 0);
  assert.ok(detectCollision(vec(1.219, 2, -5), vec(0, 0, 10), 0.22, sphere, 1));
  assert.equal(detectCollision(vec(1.221, 2, -5), vec(0, 0, 10), 0.22, sphere, 1), null);
  assert.equal(detectCollision(vec(0, 2, -2), vec(0, 0, -100), 0.22, sphere, 1), null);
  assert.equal(detectCollision(vec(0, 2, -5), vec(0, 0, 10), 0.22, { ...sphere, collisionEnabled: false }, 1), null);
});

test('capsule cylinder side and rounded cap both use swept contacts', () => {
  const side = detectCollision(vec(0, 2, -5), vec(0, 0, 1000), 0.22, capsule, C.fixedStep);
  near(side.time, (5 - 0.62) / 1000);
  const cap = detectCollision(vec(0, 7, 0), vec(0, -20, 0), 0.22, capsule, 1);
  near(cap.time, (7 - 4.22) / 20); near(cap.normal.y, 1);
  assert.equal(detectCollision(vec(0, 4.23, -5), vec(0, 0, 10), 0.22, capsule, 1), null);
});

test('box CCD has exact rounded edges/corners rather than expanded-AABB false positives; yaw works', () => {
  const cube = { ...box, dimensions: vec(2, 2, 2), position: vec() };
  assert.equal(detectCollision(vec(1.2, 1.2, -5), vec(0, 0, 10), 0.22, cube, 1), null);
  const edge = detectCollision(vec(1.15, 1.1, -5), vec(0, 0, 10), 0.22, cube, 1);
  assert.ok(edge.normal.x > 0 && edge.normal.y > 0 && edge.normal.z < 0);
  const rotated = { ...box, rotation: Math.PI / 2 };
  const hit = detectCollision(vec(-5, 2, 0), vec(1000, 0, 0), 0.22, rotated, C.fixedStep);
  assert.ok(hit); near(hit.normal.x, -1);
});

test('response uses restitution/friction, deflects glancing shots, never adds kinetic energy including spin', () => {
  for (const friction of [0, 0.3, 1]) for (const restitution of [0, 0.6, 1]) {
    const ball = moving(vec(0, 2, -1.22), vec(3, 0, 10));
    ball.spin = { vertical: 1, horizontal: -1 };
    const before = norm2(ball.velocity);
    resolveObstacle(ball, { normal: vec(0, 0, -1), depth: 0, obstacle: { ...sphere, friction, restitution } });
    assert.ok(ball.velocity.z <= 0); assert.ok(norm2(ball.velocity) <= before + 1e-9);
  }
  const smooth = moving(vec(), vec(3, 0, 10)), rough = structuredClone(smooth);
  resolveObstacle(smooth, { normal: vec(0, 0, -1), depth: 0, obstacle: { ...sphere, friction: 0 } });
  resolveObstacle(rough, { normal: vec(0, 0, -1), depth: 0, obstacle: { ...sphere, friction: 0.5 } });
  near(smooth.velocity.z, -6); assert.ok(Math.abs(rough.velocity.x) < Math.abs(smooth.velocity.x));
  const glancing = moving(vec(0.9, 2, -5), vec(0, 0, 10));
  const system = new CollisionSystem(new ObstacleRegistry([sphere]));
  system.move(glancing, 0.5, 0.22, terrain);
  assert.ok(glancing.velocity.x > 0); assert.equal(system.count, 1);
});

test('high-speed ball cannot tunnel through a thin wall, sphere or trunk', () => {
  for (const obstacle of [sphere, capsule, box]) {
    const system = new CollisionSystem(new ObstacleRegistry([obstacle]));
    const ball = moving(vec(0, 2, -5), vec(0, 0, 2000));
    system.move(ball, C.fixedStep, 0.22, terrain);
    assert.equal(system.count, 1); assert.ok(ball.velocity.z < 0); assert.ok(ball.position.z < 0);
    assert.equal(system.limitHits, 0);
  }
});

test('initial penetration including zero-speed centre is corrected without NaN or energy gain', () => {
  for (const obstacle of [sphere, capsule, box]) for (const velocity of [vec(), vec(0, 0, 10)]) {
    const ball = moving({ ...obstacle.position }, velocity), system = new CollisionSystem(new ObstacleRegistry([obstacle]));
    system.move(ball, C.fixedStep, 0.22, terrain);
    assert.ok(Object.values(ball.position).every(Number.isFinite));
    assert.ok(norm2(ball.velocity) <= norm2(velocity) + 1e-9);
    assert.equal(detectCollision(ball.position, vec(), 0.22, obstacle, 0), null);
    assert.ok(system.count >= 1 && system.count <= COLLISION_CONFIG.maxIterations);
  }
});

test('multiple contacts in one tick select earliest TOI, then stable ID for exact ties', () => {
  const a = { ...box, id: 'a', position: vec(-1, 2, 0), dimensions: vec(0.1, 4, 4), restitution: 1, friction: 0 };
  const b = { ...a, id: 'b', position: vec(1, 2, 0) };
  const system = new CollisionSystem(new ObstacleRegistry([b, a])); system.setDebug(true);
  const ball = moving(vec(0, 2, 0), vec(600, 0, 0));
  system.move(ball, C.fixedStep, 0.22, terrain);
  assert.ok(system.count >= 3); assert.deepEqual(system.history.slice(0, 3).map(hit => hit.id), ['b', 'a', 'b']);
  assert.ok(ball.position.x > -1 && ball.position.x < 1);
  const tied = new CollisionSystem(new ObstacleRegistry([{ ...sphere, id: 'z' }, { ...sphere, id: 'a' }]));
  tied.move(moving(vec(0, 2, -5), vec(0, 0, 1000)), C.fixedStep, 0.22, terrain);
  assert.equal(tied.last.id, 'a');
});

test('iteration cap fails closed instead of tunnelling or looping indefinitely', () => {
  const walls = [-1, 1].map((x, i) => ({ ...box, id: `w${i}`, position: vec(x, 2, 0), dimensions: vec(0.1, 4, 4), restitution: 1, friction: 0 }));
  const system = new CollisionSystem(new ObstacleRegistry(walls));
  const ball = moving(vec(0, 2, 0), vec(1e6, 0, 0));
  system.move(ball, C.fixedStep, 0.22, terrain);
  assert.equal(system.count, COLLISION_CONFIG.maxIterations); assert.equal(system.limitHits, 1);
  assert.ok(Math.abs(ball.position.x) < 1); assert.equal(norm2(ball.velocity), 0);
});

test('registry validates shapes/unique IDs and is immutable, sorted, and independent of caller mutation', () => {
  assert.throws(() => new ObstacleRegistry([sphere, sphere]));
  assert.throws(() => new ObstacleRegistry([{ ...sphere, radius: -1 }]));
  assert.throws(() => new ObstacleRegistry([{ ...box, rotation: NaN }]));
  const source = structuredClone(sphere), registry = new ObstacleRegistry([source]);
  source.position.x = 999; assert.equal(registry.enabled[0].position.x, 0); assert.ok(Object.isFrozen(registry.enabled[0]));
  assert.deepEqual(new ObstacleRegistry().enabled.map(obstacle => obstacle.id).sort(),
    COURSE_OBSTACLES.map(obstacle => obstacle.id).sort());
});

test('CCD segments do not capture a cup hidden behind a reflecting wall', () => {
  const config = { ...calm, hole: { x: 0, z: 1 } };
  const wall = { ...box, position: vec(0, 2, 0.5), dimensions: vec(4, 4, 0.05), restitution: 0.5 };
  const system = new CollisionSystem(new ObstacleRegistry([wall]));
  const physics = new PhysicsSystem(config, terrain, system);
  const ball = moving(vec(0, 0.22, 0), vec(0, 0, 2));
  for (let i = 0; i < 120 && !system.last && ball.moving; i++) physics.step(ball, config.fixedStep);
  assert.equal(ball.holed, false); assert.equal(system.last.id, 'wall'); assert.ok(ball.position.z < 0.5);
});

test('ground/obstacle contacts are ordered; putting collides without getting stuck', () => {
  const obstacle = { ...box, position: vec(0, 1, 67), dimensions: vec(4, 2, 0.1) };
  const game = new GolfGame({ ...LEGACY_CLOVER_CONFIG, wind: calm.wind }, undefined, new ObstacleRegistry([obstacle]));
  game.ball.position.z = 65;
  assert.equal(game.executeShot({ version: 1, clubId: 'putter', power: 0.8, accuracy: 0, aimAngle: 0, spin: { vertical: 0, horizontal: 0 } }), true);
  for (let i = 0; i < 120 * 30 && game.ball.moving; i++) game.advance(C.fixedStep);
  assert.equal(game.ball.moving, false); assert.ok(game.ball.position.z < 67);
  assert.ok(game.physics.collisions.count >= 1); assert.ok(Math.abs(terrainContact(game.terrain, game.ball.position, C.ballRadius).gap) < 1e-8);
});

for (const shape of ['sphere', 'capsule', 'box']) test(`deterministic ${shape} replay with wind + spin at 30/60/144 FPS, debug parity and reset`, () => {
  const obstacle = shape === 'sphere' ? sphere : shape === 'capsule' ? capsule : box;
  const config = { ...C, tee: { x: 0, z: -5 }, hole: { x: 0, z: 70 } };
  const replay = (fps, debug, reverseOrder) => {
    const obstacles = [{ ...obstacle }, { ...sphere, id: 'distant', position: vec(100, 2, 100) }];
    const game = new GolfGame(config, undefined, new ObstacleRegistry(reverseOrder ? obstacles.reverse() : obstacles));
    game.physics.collisions.setDebug(debug);
    game.executeShot({ version: 1, clubId: 'iron', power: 0.35, accuracy: 0, aimAngle: 0, spin: { vertical: 0.2, horizontal: 0.1 } });
    for (let i = 0; i < fps * 60 && game.ball.moving; i++) game.advance(1 / fps);
    assert.equal(game.ball.moving, false); assert.ok(game.physics.collisions.count > 0);
    const result = { ball: structuredClone(game.ball), count: game.physics.collisions.count, last: structuredClone(game.physics.collisions.last) };
    game.reset(); assert.equal(game.physics.collisions.count, 0); assert.equal(game.physics.collisions.last, null);
    return result;
  };
  assert.deepEqual(replay(30, false, false), replay(144, true, true));
  assert.deepEqual(replay(60, false, true), replay(60, false, true));
});

test('course metadata keeps all colliders clear of the default straight tee-to-pin line', () => {
  for (const obstacle of COURSE_OBSTACLES) assert.ok(Math.abs(obstacle.position.x) > 2);
});

test('collision replay uses no random source or wall clock', () => {
  const random = Math.random, now = Date.now;
  const forbidden = () => { throw new Error('Nondeterministic source used by collision simulation'); };
  try {
    Math.random = forbidden; Date.now = forbidden;
    const game = new GolfGame({ ...C, tee: { x: 0, z: -5 } }, undefined, new ObstacleRegistry([sphere]));
    game.executeShot({ version: 1, clubId: 'iron', power: 0.35, accuracy: 0, aimAngle: 0,
      spin: { vertical: 0.2, horizontal: 0.1 } });
    for (let i = 0; i < 120 * 60 && game.ball.moving; i++) game.advance(C.fixedStep);
    assert.ok(game.physics.collisions.count > 0); assert.equal(game.ball.moving, false);
  } finally { Math.random = random; Date.now = now; }
});
