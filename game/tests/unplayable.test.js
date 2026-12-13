import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { recoveryPosition } from '../rules/BallRecovery.js';
import { dropPosition, pinDistance } from '../rules/UnplayableBall.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';

const shot = { version: 2, clubSetId: C.clubSet.id, clubId: '1W', power: .07, accuracy: 0, aimAngle: 0,
  spin: { vertical: 0, horizontal: 0 } };
const place = (game, x, z) => {
  Object.assign(game.ball.position, { x, z });
  game.ball.position.y = terrainContact(game.physics.terrain, game.ball.position, C.ballRadius).centerHeight;
};

test('request, cancel, then confirm a configured penalty exactly once and unlock the next shot', () => {
  const game = new GolfGame({ ...C, unplayable: { penalty: 2 } });
  assert.ok(game.executeShot(shot));
  for (let i = 0; i < 2400 && game.ball.moving; i++) game.advance(C.fixedStep);
  const rules = game.hazardRules, position = { ...game.ball.position };
  assert.ok(rules.requestRelief());
  const canceled = rules.relief.id;
  assert.ok(game.snapshot().controlsLocked);
  assert.equal(game.press(), false);
  assert.equal(game.executeShot(shot), false);
  assert.ok(rules.cancelRelief(canceled));
  assert.deepEqual(game.ball.position, position);
  assert.equal(game.snapshot().strokes, 1);
  assert.ok(rules.requestRelief());
  const preview = game.snapshot().relief;
  assert.equal(rules.confirmRelief(canceled), false);
  assert.ok(pinDistance(preview.position, C.hole) >= pinDistance(position, C.hole));
  assert.ok(rules.confirmRelief(preview.id));
  assert.equal(rules.confirmRelief(preview.id), false);
  assert.equal(game.snapshot().strokes, 3);
  assert.deepEqual(game.ball.position, preview.position);
  assert.equal(rules.events.length, 1);
  assert.equal(rules.events[0].type, 'UNPLAYABLE');
  assert.equal(game.snapshot().surface, preview.surface);
  assert.ok(game.executeShot(shot));
  assert.equal(game.snapshot().strokes, 4);
});

test('embedded stationary ball stays in place while a playable shrub lie stays ready to hit', () => {
  const game = new GolfGame();
  for (const obstacle of [game.registry.enabled.find(o => o.type === 'tree'),
    game.registry.enabled.find(o => o.type === 'wall'), game.registry.branches[0]]) {
    Object.assign(game.ball.position, obstacle.position);
    const before = { ...game.ball.position };
    assert.ok(game.snapshot().lieIssue);
    assert.equal(game.press(), false);
    assert.deepEqual(game.ball.position, before);
    assert.equal(game.snapshot().strokes, 0);
  }
  place(game, 14, 47); game.ball.position.y -= .1;
  assert.equal(game.snapshot().lieIssue, 'GROUND_PENETRATION');
  assert.ok(game.hazardRules.requestRelief());
  assert.equal(game.snapshot().strokes, 0);
  assert.ok(game.hazardRules.cancelRelief(game.hazardRules.relief.id));
  place(game, 33.7, 9.7);
  assert.equal(game.snapshot().lieIssue, null);
  assert.ok(game.executeShot(shot));
});

test('local drop rejects water, OB, cup, closer lies, and embedded solids', () => {
  const game = new GolfGame();
  const origin = { ...C.hole, y: 0 };
  const water = game.hazardRegistry.waters[0];
  assert.equal(dropPosition(game, { ...water.position, y: 0 }, origin), null);
  assert.equal(dropPosition(game, { x: 200, y: 0, z: 100 }, origin), null);
  assert.equal(dropPosition(game, origin, origin), null);
  assert.equal(dropPosition(game, { x: 0, y: 0, z: 20 }, game.ball.position), null);
  const tree = game.registry.enabled.find(o => o.id === 'tree_05');
  assert.equal(recoveryPosition(tree.position, game), null);
});

test('fall back to the last shot only if it is safe and no closer than the current ball', () => {
  const obstacle = { id: 'trap', type: 'wall', shape: 'box', dimensions: { x: 8, y: 4, z: 8 },
    position: { x: 0, y: 0, z: 20 }, restitution: 0, friction: 0, collisionEnabled: true };
  const game = new GolfGame({ ...C, terrain: FLAT_TERRAIN, obstacles: [obstacle],
    unplayable: { maxDistance: 1 } });
  place(game, 0, 20);
  const rules = game.hazardRules;
  rules.lastShot = { position: { x: 0, y: .22, z: 7 }, aimAngle: 0 };
  rules.requestRelief();
  assert.equal(rules.relief.method, 'LAST_SHOT');
  rules.cancelRelief(rules.relief.id);
  rules.lastShot.position.z = 30;
  rules.requestRelief();
  assert.equal(rules.relief.position, undefined);
  assert.equal(rules.confirmRelief(rules.relief.id), false);
  assert.equal(game.snapshot().strokes, 0);
});

test('an unresolved physical pinch releases the gauge without an OB timeout or free drop', () => {
  const wall = (id, x) => ({ id, type: 'wall', shape: 'box', dimensions: { x: 2, y: 6, z: 6 },
    position: { x, y: 1, z: 20 }, restitution: 0, friction: 0, collisionEnabled: true });
  const game = new GolfGame({ ...C, terrain: FLAT_TERRAIN, obstacles: [wall('left', -1.1), wall('right', 1.1)] });
  place(game, 0, 20);
  game.ball.moving = true; game.ball.motionState = 'ROLLING'; game.shot.state = 'BALL_MOVING';
  game.advance(C.fixedStep);
  assert.equal(game.physics.collisions.limitHits, 1);
  assert.equal(game.ball.motionState, 'UNPLAYABLE');
  assert.equal(game.snapshot().status, 'IDLE');
  assert.equal(game.hazardRules.events.length, 0);
  assert.equal(game.ball.position.z, 20);
  assert.ok(game.hazardRules.requestRelief());
});
