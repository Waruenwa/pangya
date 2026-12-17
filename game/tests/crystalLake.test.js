import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';

const lake = TEST_ROUND[1];

function drive(power, aimAngle, shotType = 'normal') {
  const game = new GolfGame(lake);
  const tee = game.snapshot();
  assert.equal(tee.clubId, '1W');
  assert.equal(tee.clubAutomatic, true);
  assert.ok(
    game.executeShot({
      version: 2,
      clubSetId: lake.clubSet.id,
      clubId: tee.clubId,
      power,
      accuracy: 0,
      aimAngle,
      shotType,
      spin: { horizontal: 0, vertical: 0 },
    }),
  );
  if (shotType === 'tomahawk') assert.equal(game.shot.specialOutcome, 'TOMAHAWK');
  for (let i = 0; i < 1800 && (game.ball.moving || game.hazardRules.pending); i++) game.advance(1 / 60);
  return game;
}

test('Crystal Lake is a 205 m par 3 with clear tee, water carry and two greenside bunkers', () => {
  const game = new GolfGame(lake);
  assert.equal(lake.par, 3);
  assert.equal(game.snapshot().distance, 205);
  assert.equal(game.snapshot().lie.surface, 'tee');
  assert.equal(game.terrain.surfaceAt(0, 213), 'green');
  assert.deepEqual(lake.hazards.waters, lake.terrain.basins);
  assert.equal(lake.surfaceGeometry.bunkers.length, 2);
  for (const b of lake.surfaceGeometry.bunkers) assert.equal(game.terrain.surfaceAt(b.x, b.z), 'bunker');
  const full = drive(1, 0);
  assert.equal(full.shot.strokes, 1);
  assert.ok(full.ball.position.z > lake.hole.z);
});

test('a short 1W lands in the lake and returns to the tee with one penalty', () => {
  const game = drive(0.65, 0);
  assert.equal(game.hazardRules.lastEvent.type, 'WATER');
  assert.equal(game.shot.strokes, 2);
  assert.equal(game.ball.position.x, lake.tee.x);
  assert.equal(game.ball.position.z, lake.tee.z);
  assert.equal(game.snapshot().status, 'IDLE');
});

test('a wind-adjusted normal drive and a perfect Tomahawk can both ace Crystal Lake', () => {
  for (const game of [drive(0.88, -0.041), drive(0.82, -0.025, 'tomahawk')]) {
    assert.equal(game.snapshot().status, 'HOLE_COMPLETE');
    assert.equal(game.shot.strokes, 1);
    assert.equal(game.physics.hole.captureCount, 1);
  }
});
