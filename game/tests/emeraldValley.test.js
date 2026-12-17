import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';
import { scoreLabel } from '../core/Round.js';

const config = TEST_ROUND[2];
function hit(game, power, shotType = 'normal', aimAngle = 0) {
  const { clubId, puttRange } = game.snapshot();
  assert.ok(
    game.executeShot({
      version: 2,
      clubSetId: config.clubSet.id,
      clubId,
      power,
      accuracy: 0,
      aimAngle,
      shotType,
      spin: { horizontal: 0, vertical: 0 },
      ...(clubId === 'PT' ? { puttRange } : {}),
    }),
  );
  if (shotType === 'tomahawk') assert.equal(game.shot.specialOutcome, 'TOMAHAWK');
  for (let i = 0; i < 1800 && (game.ball.moving || game.hazardRules.pending); i++) game.advance(1 / 60);
  assert.equal(game.ball.moving, false);
  assert.equal(game.recoveryVersion, 0);
  return game.snapshot();
}

test('Emerald Valley has a 430 m par five and a 5 m downhill drive', () => {
  const game = new GolfGame(config);
  const tee = game.snapshot();
  assert.equal(tee.distance, 430);
  assert.equal(tee.par, 5);
  assert.equal(tee.clubId, '1W');
  assert.equal(tee.elevationDelta, -5);
  assert.equal(config.hazards.waters.length, 0);
  assert.equal(config.terrain.basins.length, 0);
  assert.equal(config.surfaceGeometry.bunkers.length, 3);
  for (const b of config.surfaceGeometry.bunkers) assert.equal(game.terrain.surfaceAt(b.x, b.z), 'bunker');
  for (let z = 45; z < 410; z += 5) {
    for (const x of [-25, -13, 0, 13, 22]) assert.equal(game.terrain.surfaceAt(x, z), 'fairway');
  }
  assert.equal(game.terrain.surfaceAt(32, 214), 'bunker');
  assert.equal(game.terrain.surfaceAt(42, 214), 'rough');
});

test('both sides tolerate imperfect drives and leave a playable second shot', () => {
  for (const angle of [-0.2, -0.1, 0.1, 0.2]) {
    const game = new GolfGame(config);
    const first = hit(game, 1, 'normal', angle);
    assert.equal(first.lie.surface, Math.abs(angle) === 0.1 ? 'fairway' : 'rough');
    assert.equal(first.strokes, 1);
    assert.equal(first.controlsLocked, false);
    assert.equal(hit(game, 0.75).strokes, 2);
  }
});

test('a straight full drive leaves a fairway approach to the green', () => {
  const game = new GolfGame(config);
  const first = hit(game, 1);
  assert.equal(first.lie.surface, 'fairway');
  assert.ok(first.distance < 220);
  assert.equal(hit(game, 1).lie.surface, 'green');
});

test('a drive toward the right edge finds sand but incurs no penalty stroke', () => {
  const game = new GolfGame(config);
  const first = hit(game, 1, 'normal', 0.15);
  assert.equal(first.lie.surface, 'bunker');
  assert.equal(first.lie.powerModifier, 0.6);
  assert.equal(first.strokes, 1);
  assert.equal(first.controlsLocked, false);
  const { x, z } = game.ball.position;
  const second = hit(game, 1, 'normal', Math.atan2(config.hole.x - x, config.hole.z - z));
  assert.equal(second.strokes, 2);
  assert.equal(second.lie.surface, 'fairway');
  assert.ok(second.distance > 80 && second.distance < 95);
});

test('laying up or steering around either side keeps the ball on short grass', () => {
  const safe = hit(new GolfGame(config), 0.8);
  assert.equal(safe.lie.surface, 'fairway');
  assert.ok(430 - safe.distance > 185 && 430 - safe.distance < 191);
  for (const angle of [-0.07, 0.07]) {
    const game = new GolfGame(config);
    assert.equal(hit(game, 1, 'normal', angle).lie.surface, 'fairway');
    const { x, z } = game.ball.position;
    const aim = Math.atan2(config.hole.x - x, config.hole.z - z);
    assert.equal(hit(game, 1, 'normal', aim).lie.surface, 'green');
  }
});

test('a full Tomahawk stays on the fairway and leaves an eagle opportunity', () => {
  const special = new GolfGame(config);
  const drive = hit(special, 1, 'tomahawk');
  assert.equal(drive.lie.surface, 'fairway');
  assert.ok(430 - drive.distance > 216);
  const approach = hit(special, 0.95);
  assert.equal(approach.clubId, 'PT');
  assert.ok(approach.distance < 3);
  const finish = hit(special, 0.5);
  assert.equal(finish.status, 'HOLE_COMPLETE');
  assert.equal(scoreLabel(finish.strokes, config.par), 'EAGLE!');
});
