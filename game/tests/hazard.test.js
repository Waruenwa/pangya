import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { HAZARD_CONFIG as H } from '../config/hazardConfig.js';
import { HazardRegistry } from '../world/HazardRegistry.js';
import { HazardDetection, waterDistance } from '../rules/HazardDetection.js';
import { recoveryPosition } from '../rules/BallRecovery.js';
import { GolfGame } from '../core/GolfGame.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { buildHazardGeometry } from '../course/hazardGeometry.js';
import { GameEngine } from '../core/GameEngine.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { buildTerrainData } from '../course/courseGeometry.js';

const command = (overrides = {}) => ({ version: 1, clubId: 'iron', power: 0.35, accuracy: 0, aimAngle: 2.03, spin: { vertical: 0, horizontal: 0 }, ...overrides });
const game = (options = {}, obstacles) => new GolfGame({ ...C, wind: { ...C.wind, enabled: false }, ...options }, undefined, obstacles);
const close = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
function finish(g, fps = 120) {
  for (let i = 0; i < fps * 65 && (g.ball.moving || g.hazardRules.pending); i++) g.advance(1 / fps);
  assert.equal(g.ball.moving, false); assert.equal(g.hazardRules.pending, null); return g;
}
function forceWater(g) {
  Object.assign(g.ball.position, { x: 12, y: 0.6, z: -6 });
  Object.assign(g.ball.velocity, { x: 0, y: -20, z: 0 }); g.ball.motionState = 'AIRBORNE';
  for (let i = 0; i < 30 && !g.hazardRules.pending; i++) g.advance(C.fixedStep);
  assert.equal(g.snapshot().status, 'WATER_HAZARD');
}

test('hazard registry validates, freezes caller-independent data and uses stable IDs/order', () => {
  const source = structuredClone(H), registry = new HazardRegistry(source);
  source.waters[0].position.x = 999; assert.equal(registry.waters[0].position.x, 12);
  assert.deepEqual(JSON.parse(JSON.stringify(registry.data)), registry.data); assert.ok(Object.isFrozen(registry.waters[0]));
  for (const mutate of [d => d.waters.push(d.waters[0]), d => d.waters[0].radiusX = NaN,
    d => d.waters[0].ruleId = 'toString', d => d.rules.water_stroke_distance_v1.penalty = -1,
    d => d.boundary.minX = d.boundary.maxX, d => d.safety.maxX = 1, d => d.recoveryDelay = -1]) {
    const invalid = structuredClone(H); mutate(invalid); assert.throws(() => new HazardRegistry(invalid));
  }
  const waters = ['z_pond', 'a_pond'].map(id => ({ ...H.waters[0], id }));
  const detect = list => new HazardDetection(new HazardRegistry({ ...H, waters: list })).sweep({ x: 12, y: 1, z: -6 }, { x: 0, y: -10, z: 0 }, C.ballRadius, 1, false);
  assert.equal(detect(waters).hazardId, 'a_pond'); assert.deepEqual(detect(waters), detect([...waters].reverse()));
});

test('water sphere contact uses height and exact ellipse edge distance, not X/Z alone', () => {
  const detector = new HazardDetection(new HazardRegistry(H)), water = H.waters[0], r = C.ballRadius;
  const contact = p => detector.sweep(p, { x: 0, y: 0, z: 0 }, r, C.fixedStep, false);
  assert.equal(contact({ x: 12, y: 2, z: -6 }), null);
  assert.equal(contact({ x: 12, y: water.surfaceHeight + r, z: -6 }).type, 'WATER');
  assert.equal(contact({ x: 16 + r, y: water.surfaceHeight, z: -6 }).type, 'WATER');
  assert.equal(contact({ x: 16 + r + 0.001, y: water.surfaceHeight, z: -6 }), null);
  assert.equal(contact({ x: -11, y: 0.22, z: 48 }), null, 'bunker is not water');
  close(waterDistance({ x: 12, y: 1, z: -6 }, water), 1.12);
});

test('continuous water detection catches fast descending and low horizontal entries but allows overflight', () => {
  const d = new HazardDetection(new HazardRegistry(H));
  const fall = d.sweep({ x: 12, y: 2, z: -6 }, { x: 0, y: -2000, z: 0 }, C.ballRadius, C.fixedStep, false);
  assert.equal(fall.type, 'WATER'); close(fall.time, (2 - 0.1) / 2000);
  const roll = d.sweep({ x: 0, y: -0.12, z: -6 }, { x: 3000, y: 0, z: 0 }, C.ballRadius, C.fixedStep, true);
  const tangent = d.sweep({ x: 0, y: 0.1, z: -6 }, { x: 3000, y: 0, z: 0 }, C.ballRadius, C.fixedStep, false);
  assert.equal(tangent.type, 'WATER'); assert.ok(tangent.position.x <= 8.001);
  assert.equal(roll.type, 'WATER'); close(roll.position.x, 8 - C.ballRadius, 1e-6);
  assert.equal(d.sweep({ x: 0, y: 1, z: -6 }, { x: 3000, y: 0, z: 0 }, C.ballRadius, C.fixedStep, false), null);
});

test('disabled water and disabled arcade rules do not retain invisible hazard detection', () => {
  for (const config of [{ ...H, waters: H.waters.map(w => ({ ...w, enabled: false })) }, { ...H, enabled: false }]) {
    const d = new HazardDetection(new HazardRegistry(config));
    assert.equal(d.sweep({ x: 12, y: -0.1, z: -6 }, { x: 0, y: -10, z: 0 }, C.ballRadius, 1, false), null);
  }
});

test('actual tee shot falls into pond, adds one penalty and restores last shot with ready gauge', () => {
  const g = game(), initial = { ...g.ball.position };
  assert.equal(g.executeShot(command()), true); finish(g);
  assert.equal(g.shot.strokes, 2); assert.equal(g.hazardRules.lastEvent.type, 'WATER');
  assert.deepEqual(g.ball.position, initial); assert.equal(g.shot.state, 'IDLE'); assert.equal(g.shot.power, 0);
  assert.equal(g.shot.accuracy, 0); assert.equal(g.shot.elapsed, 0); assert.equal(g.shot.gaugePosition, C.gauge.perfectPosition);
  assert.deepEqual(g.ball.velocity, { x: 0, y: 0, z: 0 }); assert.deepEqual(g.ball.spin, { vertical: 0, horizontal: 0 });
  assert.equal(g.ball.motionState, 'RESTING'); assert.equal(g.ball.holeState, 'APPROACHING'); assert.equal(g.ball.cupRestTime, 0);
  assert.equal(g.physics.hole.last, null); assert.equal(g.physics.collisions.last, null); assert.equal(g.hazards.hit, null);
  assert.equal(g.snapshot().controlsLocked, false); close(terrainContact(g.terrain, g.ball.position, C.ballRadius).gap, 0);
  assert.equal(g.nudgeAim(0.1), true); assert.equal(g.press(), false); assert.equal(g.shot.state, 'POWER');
});

test('water hold blocks input; repeated ticks/events cannot duplicate penalty or recovery', () => {
  const g = game(); g.executeShot(command()); forceWater(g);
  assert.equal(g.shot.strokes, 2); assert.equal(g.press(), false); assert.equal(g.nudgeAim(1), false);
  const hit = { type: 'WATER', hazardId: 'water_01', ruleId: H.waters[0].ruleId };
  for (let i = 0; i < 20; i++) { assert.equal(g.hazardRules.begin(hit), false); g.advance(C.fixedStep); }
  finish(g); assert.equal(g.shot.strokes, 2); assert.equal(g.recoveryVersion, 1);
  assert.equal(g.hazardRules.begin(hit), false); assert.equal(g.hazardRules.events.length, 1);
  for (let i = 0; i < 600; i++) g.advance(C.fixedStep);
  assert.equal(g.recoveryVersion, 1); assert.equal(g.snapshot().hazard, null);
});

test('multiple water/OB shots preserve each shot and penalty, with unique shot/event IDs', () => {
  const g = game();
  for (const [angle, expected] of [[2.03, 'WATER'], [Math.PI / 2, 'OB'], [2.03, 'WATER'], [-Math.PI / 2, 'OB']]) {
    const previous = g.shot.strokes;
    g.executeShot(command({ aimAngle: angle, power: expected === 'WATER' ? 0.35 : 1 })); finish(g);
    assert.equal(g.shot.strokes, previous + 2); assert.equal(g.hazardRules.lastEvent.type, expected);
  }
  assert.equal(g.shot.strokes, 8); assert.equal(new Set(g.hazardRules.events.map(e => e.eventId)).size, 4);
  assert.deepEqual(g.hazardRules.events.map(e => e.shotId), [1, 2, 3, 4]);
});

test('fourth-shot penalty returns to the fourth shot lie, not tee, and next shot is stroke six', () => {
  const g = game();
  for (let i = 0; i < 3; i++) { g.executeShot(command({ power: 0.04, aimAngle: 0 })); finish(g); }
  assert.equal(g.shot.strokes, 3); assert.ok(g.ball.position.z > 0.5);
  const lie = { ...g.ball.position };
  g.executeShot(command()); assert.equal(g.hazardRules.lastShot.shotNumber, 4); forceWater(g); finish(g);
  assert.equal(g.shot.strokes, 5); assert.deepEqual(g.ball.position, lie);
  g.executeShot(command({ power: 0.04, aimAngle: 0 })); assert.equal(g.shot.strokes, 6);
});

test('penalty value is configurable by stable rule ID without changing shot counting', () => {
  const g = game({ hazards: { ...H, rules: { ...H.rules, water_stroke_distance_v1: { penalty: 2, recovery: 'LAST_SHOT' } } } });
  g.executeShot(command()); finish(g); assert.equal(g.shot.strokes, 3); assert.equal(g.hazardRules.lastEvent.penalty, 2);
});

test('rolling ball descends the shared shore into water; near-bank valid lie recovers at support height', () => {
  const g = game(); Object.assign(g.ball.position, { x: 7, y: 0, z: -6 });
  g.ball.position.y = terrainContact(g.terrain, g.ball.position, C.ballRadius).centerHeight;
  const start = { ...g.ball.position };
  assert.equal(g.executeShot(command({ power: 0.08, aimAngle: Math.PI / 2 })), true);
  Object.assign(g.ball.velocity, { x: 5, y: 0, z: 0 }); g.ball.motionState = 'ROLLING';
  finish(g); assert.equal(g.hazardRules.lastEvent.type, 'WATER'); assert.deepEqual(g.ball.position, start);
});

test('airborne OB excursion can return before landing without a penalty', () => {
  const g = game(); g.executeShot(command({ aimAngle: 0, power: 0.1 }));
  Object.assign(g.ball.position, { x: 70.8, y: 3, z: 0 }); Object.assign(g.ball.velocity, { x: -8, y: 0, z: 0 });
  g.ball.motionState = 'AIRBORNE'; assert.equal(g.snapshot().obWarning, true);
  g.advance(0.1); assert.equal(g.hazardRules.lastEvent, null); finish(g);
  assert.equal(g.shot.strokes, 1); assert.equal(g.hazardRules.lastEvent, null); assert.ok(g.ball.position.x < 70);
});

test('playable boundary counts line contact in bounds and catches a fast rolling exit', () => {
  const registry = new HazardRegistry(H), d = new HazardDetection(registry);
  assert.equal(registry.outside({ x: 70 + C.ballRadius, z: 0 }, C.ballRadius), false);
  assert.equal(registry.outside({ x: 70 + C.ballRadius + 0.001, z: 0 }, C.ballRadius), true);
  const hit = d.sweep({ x: 69, y: 0.22, z: 0 }, { x: 2000, y: 0, z: 0 }, C.ballRadius, C.fixedStep, true);
  assert.equal(hit.type, 'OB'); assert.equal(hit.reason, 'ROLLING_EXIT'); close(hit.position.x, 70 + C.ballRadius, 1e-6);
});

test('real out-of-bounds landing applies OB once and restores the latest valid lie', () => {
  const g = game(); g.executeShot(command({ aimAngle: Math.PI / 2, power: 1 })); finish(g);
  assert.equal(g.shot.strokes, 2); assert.equal(g.hazardRules.lastEvent.type, 'OB'); assert.equal(g.hazardRules.lastEvent.reason, 'GROUND');
  assert.deepEqual(g.ball.position, { x: 0, y: 0.22, z: 0 });
});

test('world safety catches extreme airborne movement and fixed-tick timeout prevents endless shots', () => {
  const g = game(); g.executeShot(command()); Object.assign(g.ball.position, { x: 249, y: 20, z: 0 });
  Object.assign(g.ball.velocity, { x: 2000, y: 0, z: 0 }); g.ball.motionState = 'AIRBORNE'; g.advance(C.fixedStep);
  assert.equal(g.hazardRules.lastEvent.reason, 'WORLD_SAFETY'); finish(g); assert.equal(g.shot.strokes, 2);
  const timed = game({ hazards: { ...H, safety: { ...H.safety, maxShotSeconds: 0.03 } } });
  timed.executeShot(command()); timed.advance(0.1); assert.equal(timed.hazardRules.lastEvent.reason, 'SHOT_TIMEOUT'); finish(timed);
});

test('corrupt or unsafe saved lies fall back to a validated tee, never water or a collider', () => {
  for (const position of [{ x: NaN, y: 1, z: 0 }, { x: 12, y: 0.22, z: -6 }, { x: 80, y: 0.22, z: 0 }, { x: 4, y: 0, z: 14 }]) {
    const g = game(); g.executeShot(command()); g.hazardRules.lastShot.position = position; forceWater(g); finish(g);
    assert.deepEqual(g.ball.position, { x: 0, y: 0.22, z: 0 }); assert.equal(g.shot.strokes, 2);
  }
  assert.equal(recoveryPosition({ x: 0, y: Infinity, z: 0 }, game()), null);
});

test('reset during hazard hold clears pending event, score, recovery, saved lie and notice', () => {
  const g = game(); g.executeShot(command()); forceWater(g); g.reset();
  for (let i = 0; i < 120; i++) g.advance(C.fixedStep);
  assert.deepEqual(g.snapshot(), game().snapshot()); assert.equal(g.hazardRules.lastShot, null); assert.equal(g.hazardRules.events.length, 0);
});

test('wind and spin remain active on water-bound shots and clear only active motion on recovery', () => {
  const g = game({ wind: { ...C.wind, enabled: true } }); g.setSpin('vertical', 0.2); g.setSpin('horizontal', -0.1);
  g.executeShot(command({ spin: { vertical: 0.2, horizontal: -0.1 } }));
  assert.notEqual(g.ball.wind.x, 0); assert.notEqual(g.ball.spin.vertical, 0); forceWater(g); finish(g);
  assert.deepEqual(g.ball.spin, { vertical: 0, horizontal: 0 }); assert.equal(g.shot.spinSettings.vertical, 0.2); assert.equal(g.wind.enabled, true);
});

test('putter uses normal hazard rules and returns to its green lie with a ready unified gauge', () => {
  const g = game({ terrain: FLAT_TERRAIN, hazards: { ...H, waters: [{ ...H.waters[0], position: { x: 0, z: 67 }, surfaceHeight: 0 }] } });
  Object.assign(g.ball.position, { x: 0, y: 0.22, z: 60 });
  assert.equal(g.executeShot(command({ clubId: 'putter', power: 0.6, aimAngle: 0 })), true); finish(g);
  assert.equal(g.shot.strokes, 2); assert.equal(g.hazardRules.lastEvent.type, 'WATER'); assert.equal(g.snapshot().putting, true);
  assert.deepEqual(g.ball.position, { x: 0, y: 0.22, z: 60 }); assert.equal(g.shot.state, 'IDLE');
});

test('solid obstacle before water wins TOI ordering; reflected path cannot trigger water behind it', () => {
  const wall = { id: 'wall_fixture', type: 'wall', shape: 'box', collisionEnabled: true, position: { x: 0, y: 1, z: 5 },
    dimensions: { x: 8, y: 2, z: 0.1 }, rotation: 0, restitution: 0.4, friction: 0.2 };
  const g = game({ terrain: FLAT_TERRAIN, hazards: { ...H, waters: [{ ...H.waters[0], position: { x: 0, z: 10 }, radiusZ: 3, surfaceHeight: 0.1 }] } }, new ObstacleRegistry([wall]));
  g.executeShot(command({ aimAngle: 0 })); Object.assign(g.ball.velocity, { x: 0, y: 0, z: 20 }); g.ball.motionState = 'ROLLING';
  finish(g); assert.ok(g.physics.collisions.count > 0); assert.equal(g.hazardRules.lastEvent, null); assert.equal(g.shot.strokes, 1);
});

test('hole completion and later stale hazard input cannot both score on the same ball', () => {
  const g = game(); Object.assign(g.ball.position, { x: 0, y: 0.22, z: 69.1 });
  g.executeShot(command({ clubId: 'putter', power: 0.225, aimAngle: 0 })); finish(g);
  assert.equal(g.ball.holed, true); assert.equal(g.hazardRules.begin({ type: 'WATER', hazardId: 'water_01', ruleId: H.waters[0].ruleId }), false);
  assert.equal(g.shot.strokes, 1); assert.equal(g.snapshot().status, 'HOLE_COMPLETE'); assert.equal(g.hazardRules.events.length, 0);
});

test('hazard, penalty and recovery replay exactly at 30/60/144 FPS without random or wall clock', () => {
  const random = Math.random, now = Date.now;
  const replay = fps => {
    const g = game(); g.executeShot(command()); finish(g, fps);
    return { ball: g.ball, strokes: g.shot.strokes, events: g.hazardRules.events, lastShot: g.hazardRules.lastShot, revision: g.recoveryVersion };
  };
  try { Math.random = Date.now = () => { throw new Error('nondeterministic hazard decision'); };
    assert.deepEqual(replay(30), replay(60)); assert.deepEqual(replay(60), replay(144));
  } finally { Math.random = random; Date.now = now; }
});

test('water visuals and bank cutout share metadata, match surface height and preserve mesh budgets', () => {
  const g = game(), data = buildHazardGeometry(g.hazardRegistry, g.terrain), water = H.waters[0];
  const ground = buildTerrainData();
  for (let i = 0; i < 66; i++) close(data.positions[i * 3 + 1], water.surfaceHeight + 0.003);
  close(g.terrain.heightAt(12, -6), water.surfaceHeight - water.depth);
  assert.ok(data.positions.length / 3 < 1000); assert.ok(ground.positions.length / 3 < 25000);
  assert.ok(ground.indices.length / 3 < 50000);
});


test('real iron trajectory flies over the pond and settles without penalty', () => {
  const g = game(); g.executeShot(command({ power: 0.7 })); let overWater = false;
  for (let i = 0; i < 7200 && g.ball.moving; i++) {
    g.advance(C.fixedStep); const p = g.ball.position;
    if (((p.x - 12) / 4) ** 2 + ((p.z + 6) / 5) ** 2 < 1 && p.y > 1) overWater = true;
  }
  assert.equal(overWater, true); assert.equal(g.hazardRules.lastEvent, null); assert.equal(g.shot.strokes, 1);
});

test('adapter resets interpolation and camera target when recovery revision changes, without adding a loop', () => {
  const originalWindow = globalThis.window, originalDocument = globalThis.document, originalResize = globalThis.ResizeObserver;
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget(); globalThis.document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const canvas = new EventTarget(); canvas.width = canvas.clientWidth = 800; canvas.height = canvas.clientHeight = 600; canvas.focus = () => {};
  const engine = new NullEngine(); engine.getDeltaTime = () => 1000 / 60;
  let adapter;
  try {
    adapter = new GameEngine(canvas, () => {}, () => {}, () => engine);
    adapter.game.setWindEnabled(false); adapter.game.executeShot(command()); forceWater(adapter.game);
    for (let i = 0; i < 80 && adapter.game.recoveryVersion === 0; i++) adapter.frame();
    assert.equal(adapter.game.recoveryVersion, 1);
    assert.deepEqual(adapter.presentation.previous, adapter.game.ball.position);
    close(adapter.camera.camera.target.x, adapter.game.ball.position.x); close(adapter.camera.camera.target.z, adapter.game.ball.position.z);
    assert.equal(engine.activeRenderLoops.length, 1); assert.equal(adapter.game.shot.strokes, 2);
  } finally {
    adapter?.dispose(); globalThis.window = originalWindow; globalThis.document = originalDocument; globalThis.ResizeObserver = originalResize;
  }
});


test('a supported lip is a valid latest lie and is recovered there after a hazard', () => {
  const g = game(); Object.assign(g.ball.position, { x: 0, y: 0.22, z: 69.1 });
  g.executeShot(command({ clubId: 'putter', power: (0.7 - C.minPuttSpeed) / (C.maxPuttSpeed - C.minPuttSpeed), aimAngle: 0 })); finish(g);
  assert.equal(g.ball.holeState, 'RESTING_AT_LIP'); const lie = { ...g.ball.position };
  g.executeShot(command({ clubId: 'putter', power: 0.2, aimAngle: Math.PI / 2 }));
  assert.deepEqual(g.hazardRules.lastShot.position, lie); forceWater(g); finish(g);
  assert.deepEqual(g.ball.position, lie); assert.equal(g.ball.holeState, 'RESTING_AT_LIP'); assert.equal(g.shot.strokes, 3);
  for (let i = 0; i < 120; i++) g.advance(C.fixedStep);
  assert.deepEqual(g.ball.position, lie); assert.equal(g.snapshot().controlsLocked, false); assert.equal(g.nudgeAim(0.1), true);
});
