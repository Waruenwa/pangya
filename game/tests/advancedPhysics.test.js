import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_CLOVER_CONFIG as C } from './fixtures/clover-v1.js';
import { PhysicsSystem, createBallState } from '../systems/PhysicsSystem.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { createWind } from '../systems/WindSystem.js';
import { GolfGame } from '../core/GolfGame.js';
import { accuracyFeedback } from '../core/ShotCommand.js';
import { courseSurface } from '../course/courseGeometry.js';
import { terrainContact } from '../physics/TerrainContact.js';

const calm = { ...C, wind: { ...C.wind, enabled: false } };
const command = overrides => ({ version: 1, clubId: 'iron', power: 0.6, accuracy: 0,
  aimAngle: 0, spin: { vertical: 0, horizontal: 0 }, ...overrides });
function fixedTerrain(type) {
  return { surfaceAt: () => type, propertiesAt: () => C.surfaces[type], heightAt: () => 0 };
}
function simulate(game, fps = 60) {
  let frames = 0;
  while (game.ball.moving && frames++ < fps * 60) game.advance(1 / fps);
  assert.equal(game.ball.moving, false, 'ball must eventually stop');
  return game;
}
function airborne(wind) {
  const game = new GolfGame({ ...C, wind: { ...C.wind, ...wind } });
  game.executeShot(command());
  for (let i = 0; i < 120; i++) game.advance(C.fixedStep);
  assert.ok(game.ball.position.y > C.ballRadius);
  return game.ball;
}

test('headwind shortens, tailwind extends, crosswind bends, disabled wind preserves calm flight', () => {
  const baseline = airborne({ enabled: false });
  const head = airborne({ enabled: true, direction: Math.PI });
  const tail = airborne({ enabled: true, direction: 0 });
  const cross = airborne({ enabled: true, direction: Math.PI / 2 });
  assert.ok(head.position.z < baseline.position.z);
  assert.ok(tail.position.z > baseline.position.z);
  assert.ok(cross.position.x > baseline.position.x);
  assert.deepEqual(airborne({ enabled: false, speed: 8, direction: Math.PI / 2 }), baseline);
  const land = settings => {
    const game = new GolfGame({ ...C, wind: { ...C.wind, ...settings } });
    game.executeShot(command({ power: 0.4 })); simulate(game); return game.ball.position.z;
  };
  assert.ok(land({ direction: Math.PI }) < land({ enabled: false }));
  assert.ok(land({ direction: 0 }) > land({ enabled: false }));
});

test('seeded wind repeats and settings cannot change while a gauge or shot is active', () => {
  const settings = { ...C.wind, seeded: true, seed: 42 };
  assert.deepEqual(createWind(settings), createWind(settings));
  assert.notDeepEqual(createWind(settings), createWind({ ...settings, seed: 43 }));
  const game = new GolfGame(C);
  const wind = game.wind;
  game.press(); assert.equal(game.setWindEnabled(false), false);
  assert.strictEqual(game.wind, wind);
  game.reset(); game.executeShot(command());
  const locked = { ...game.ball.wind };
  assert.equal(game.setWindEnabled(false), false);
  game.wind = createWind({ ...C.wind, direction: 0 }); // even replacing ambient wind cannot change an active shot
  game.advance(0.1); assert.deepEqual(game.ball.wind, locked);
  assert.ok(Object.isFrozen(game.ball.wind));
});

test('wind has no force on a rolling ball or putt; ground spin decays at the configured rate', () => {
  const physics = new PhysicsSystem(calm, fixedTerrain('green'));
  const rolling = createBallState(); rolling.moving = true; rolling.velocity.z = 4;
  const windy = structuredClone(rolling); windy.wind = { x: 8, z: 8 };
  rolling.spin.horizontal = windy.spin.horizontal = 1;
  for (let i = 0; i < 120; i++) { physics.step(rolling, C.fixedStep); physics.step(windy, C.fixedStep); }
  assert.deepEqual(rolling.position, windy.position); assert.deepEqual(rolling.velocity, windy.velocity);
  assert.ok(rolling.spin.horizontal >= 0 && rolling.spin.horizontal <= Math.exp(-C.spin.groundDecay * C.surfaces.green.spinDecay));
  const putt = settings => {
    const game = new GolfGame(settings); game.ball.position.z = 65;
    game.executeShot(command({ clubId: 'putter', power: 0.15 })); simulate(game);
    return game.ball.position;
  };
  assert.deepEqual(putt(C), putt(calm));
});

test('positive/negative sidespin bend opposite ways; spin decays exponentially', () => {
  function spinShot(horizontal) {
    const game = new GolfGame(calm);
    game.executeShot(command({ spin: { vertical: 0, horizontal } }));
    for (let i = 0; i < 120; i++) game.advance(C.fixedStep);
    return game.ball;
  }
  const left = spinShot(-1), right = spinShot(1);
  assert.ok(left.position.x < 0); assert.ok(right.position.x > 0);
  assert.ok(Math.abs(left.position.x + right.position.x) < 1e-9);
  assert.ok(Math.abs(right.spin.horizontal - Math.exp(-C.spin.airDecay)) < 1e-9);
  assert.ok(Math.abs(left.spin.horizontal + Math.exp(-C.spin.airDecay)) < 1e-9);
});

test('topspin lowers flight, backspin adds lift; ground impacts transfer spin into roll', () => {
  function fly(vertical) {
    const game = new GolfGame(calm); game.executeShot(command({ spin: { vertical, horizontal: 0 } }));
    for (let i = 0; i < 120; i++) game.advance(C.fixedStep);
    return game.ball.position.y;
  }
  assert.ok(fly(1) < fly(0)); assert.ok(fly(-1) > fly(0));
  function impact(vertical, horizontal = 0) {
    const ball = createBallState();
    ball.position.y += 0.01; Object.assign(ball.velocity, { x: 0, y: -8, z: 1 });
    ball.spin = { vertical, horizontal }; ball.moving = true;
    new PhysicsSystem(calm, fixedTerrain('fairway')).step(ball, C.fixedStep);
    return ball;
  }
  assert.ok(impact(1).velocity.z > impact(0).velocity.z);
  assert.ok(impact(-1).velocity.z < 0, 'sufficient backspin can check/reverse a slow landing');
  assert.ok(impact(0, 1).velocity.x > 0); assert.ok(impact(0, -1).velocity.x < 0);
});

test('spin clamps before the gauge, locks during play, and putts have zero spin', () => {
  const game = new GolfGame(calm);
  assert.equal(game.setSpin('vertical', 5), true); assert.equal(game.snapshot().spin.vertical, 1);
  game.setSpin('horizontal', -5); assert.equal(game.snapshot().spin.horizontal, -1);
  assert.equal(game.setSpin('vertical', NaN), false);
  game.press(); assert.equal(game.setSpin('vertical', 0), false);
  game.reset(); game.ball.position.z = 65;
  game.setSpin('vertical', 1);
  game.press(); game.shot.update(0.5); game.press(); game.shot.update(0.45); game.press();
  assert.equal(game.shot.lastCommand.clubId, 'PT');
  assert.deepEqual(game.ball.spin, { vertical: 0, horizontal: 0 });
});

test('surface metadata matches visual height and lies on all surface types', () => {
  const terrain = new TerrainSystem(C);
  const positions = { tee: [0, 0], fairway: [0, 30], rough: [35, 30], green: [0, 65], bunker: [-11, 48] };
  for (const [type, [x, z]] of Object.entries(positions)) {
    assert.equal(terrain.surfaceAt(x, z), type);
    assert.equal(courseSurface(x, z, C).kind, type === 'bunker' ? 'sand' : type);
    assert.equal(terrain.heightAt(x, z), courseSurface(x, z, C).height);
  }
  // Sweep across blended visual boundaries; physics uses the same analytic regions.
  for (let x = -18; x <= 18; x += 0.5) {
    const visual = courseSurface(x, 48, C).kind;
    assert.equal(terrain.surfaceAt(x, 48), visual === 'sand' ? 'bunker' : visual);
  }
});

test('green rolls farther than fairway, rough rolls less, bunker rolls least; landing restitution differs', () => {
  function roll(type) {
    const physics = new PhysicsSystem(calm, fixedTerrain(type));
    const ball = createBallState(); ball.moving = true; ball.velocity.z = 5;
    for (let i = 0; i < 120 * 40 && ball.moving; i++) physics.step(ball, C.fixedStep);
    assert.equal(ball.moving, false); return ball.position.z;
  }
  assert.ok(roll('green') > roll('fairway'));
  assert.ok(roll('fairway') > roll('rough'));
  assert.ok(roll('rough') > roll('bunker'));
  function bounce(type) {
    const ball = createBallState(); ball.position.y += 0.01; ball.velocity.y = -8; ball.velocity.z = 5; ball.moving = true;
    new PhysicsSystem(calm, fixedTerrain(type)).step(ball, C.fixedStep); return ball.velocity;
  }
  assert.ok(bounce('fairway').y > bounce('rough').y);
  assert.ok(bounce('rough').y > bounce('bunker').y);
  assert.ok(bounce('fairway').z > bounce('rough').z);
  assert.ok(bounce('rough').z > bounce('bunker').z);
});

test('rolling resistance switches at surface transitions, and rough/bunker reduce subsequent shots', () => {
  const terrain = new TerrainSystem(C);
  const ball = createBallState(); ball.position.x = 8; ball.position.z = 30;
  ball.velocity.x = 6; ball.moving = true;
  const physics = new PhysicsSystem(calm, terrain);
  let fairwayLoss = 0, roughLoss = 0;
  for (let i = 0; i < 200 && ball.moving; i++) {
    const before = ball.velocity.x; physics.step(ball, C.fixedStep);
    const type = terrain.surfaceAt(ball.position.x, ball.position.z);
    if (type === 'fairway') fairwayLoss = before - ball.velocity.x;
    if (type === 'rough') roughLoss = before - ball.velocity.x;
  }
  assert.ok(fairwayLoss > 0); assert.ok(roughLoss > fairwayLoss * 2);
  const speedAt = (x, z) => {
    const game = new GolfGame(calm); Object.assign(game.ball.position, { x, z });
    game.ball.position.y = terrainContact(game.terrain, game.ball.position, C.ballRadius).centerHeight;
    assert.ok(game.executeShot(command())); return Math.hypot(...Object.values(game.ball.velocity));
  };
  assert.ok(speedAt(0, 30) > speedAt(35, 30));
  assert.ok(speedAt(35, 30) > speedAt(-11, 48));
});

test('putter is selected from green surface, can be overridden, rolls and captures or rejects the cup by speed', () => {
  const game = new GolfGame(calm);
  assert.equal(game.setClub('putter'), false);
  game.ball.position.z = 65;
  assert.equal(game.snapshot().clubId, 'PT');
  assert.equal(game.setClub('iron'), true); assert.equal(game.snapshot().putting, false);
  assert.equal(game.setClub('putter'), true);
  game.executeShot(command({ clubId: 'putter', power: 0.43 }));
  assert.ok(Math.abs(game.ball.velocity.x * game.snapshot().lie.normal.x + game.ball.velocity.y * game.snapshot().lie.normal.y + game.ball.velocity.z * game.snapshot().lie.normal.z) < 1e-9);
  simulate(game); assert.equal(game.ball.holed, true);
  assert.equal(game.setSpin('vertical', 1), false); assert.equal(game.setClub('iron'), false);
  assert.equal(game.executeShot(command()), false);
  const fast = new GolfGame({ ...calm, cup: { ...C.cup, flagstickEnabled: false } }); fast.ball.position.z = 69;
  fast.executeShot(command({ clubId: 'putter', power: 1 }));
  for (let i = 0; i < 30; i++) fast.advance(C.fixedStep);
  assert.ok(fast.ball.position.z > 70); assert.equal(fast.ball.holed, false);
  const short = new GolfGame(calm); short.ball.position.z = 65;
  short.executeShot(command({ clubId: 'putter', power: 0.15 })); simulate(short);
  assert.equal(short.ball.holed, false); assert.equal(short.snapshot().status, 'IDLE');
  short.executeShot(command({ clubId: 'putter', power: 0.5 }));
  assert.equal(short.shot.strokes, 2);
});

test('accuracy errors produce bounded opposite deviations and configured feedback', () => {
  const heading = accuracy => {
    const game = new GolfGame(calm); game.executeShot(command({ accuracy })); return game.ball.heading;
  };
  assert.equal(heading(0).x, 0);
  assert.ok(heading(-0.5).x < 0); assert.ok(heading(0.5).x > 0);
  assert.ok(heading(0.9).x > heading(0.5).x);
  assert.ok(Math.abs(Math.atan2(heading(1).x, heading(1).z) - C.accuracySpread) < 1e-9);
  assert.equal(accuracyFeedback(0), 'PERFECT'); assert.equal(accuracyFeedback(0.1), 'GREAT');
  assert.equal(accuracyFeedback(-0.4), 'GOOD'); assert.equal(accuracyFeedback(1), 'MISS');
});

test('shot commands validate finite ranges and are copied without trusting client positions or wind', () => {
  const game = new GolfGame(calm);
  for (const input of [command({ power: 2 }), command({ accuracy: NaN }), command({ aimAngle: Infinity }),
    command({ clubId: 'driver' }), command({ spin: { vertical: 2, horizontal: 0 } })]) {
    assert.throws(() => game.executeShot(input));
    assert.equal(game.shot.strokes, 0);
  }
  const input = command({ position: { x: 999, y: 999, z: 999 }, wind: { x: 999, z: 999 } });
  game.executeShot(input); input.spin.vertical = 1;
  assert.equal(game.ball.position.z, C.tee.z);
  assert.equal(game.ball.spin.vertical, 0);
  assert.deepEqual(game.ball.wind, { x: 0, z: 0 });
  assert.ok(Object.isFrozen(game.shot.lastCommand));
});

test('same seed, initial state and shot command replay exactly; 30/60/144 Hz reach the same result', () => {
  const settings = { ...C, wind: { ...C.wind, seeded: true, seed: 78 } };
  const input = command({ accuracy: -0.13, aimAngle: 0.2, spin: { vertical: -0.4, horizontal: 0.3 } });
  const replay = fps => {
    const game = new GolfGame(settings); game.executeShot(JSON.parse(JSON.stringify(input))); simulate(game, fps);
    return { ball: game.ball, snapshot: game.snapshot(), command: game.shot.lastCommand };
  };
  assert.deepEqual(replay(60), replay(60));
  assert.deepEqual(replay(30), replay(144));
  const game = new GolfGame(settings);
  const initial = game.snapshot(); game.setWindEnabled(false); game.setSpin('vertical', 1);
  game.executeShot(input); game.advance(0.1); game.reset();
  assert.deepEqual(game.snapshot(), initial); assert.deepEqual(game.ball, createBallState(settings));
});

test('simulation ticks and seeded setup do not use random or wall-clock APIs', () => {
  const random = Math.random, now = Date.now;
  try {
    Math.random = () => assert.fail('unseeded random must not affect simulation');
    Date.now = () => assert.fail('wall-clock time must not affect simulation');
    const game = new GolfGame({ ...C, wind: { ...C.wind, seeded: true } });
    game.executeShot(command({ spin: { vertical: 0.2, horizontal: -0.3 } }));
    for (let i = 0; i < 240; i++) game.advance(C.fixedStep);
    assert.ok(game.ball.position.z > 0);
  } finally { Math.random = random; Date.now = now; }
});
