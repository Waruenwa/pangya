import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ROUND } from '../course/testRound.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { progressRound, scoreLabel, startRound } from '../core/Round.js';

test('practice itinerary preserves production and initializes each hole independently', () => {
  assert.equal(TEST_ROUND[0], GAME_CONFIG);
  assert.deepEqual(TEST_ROUND.map(h => h.par), [4, 3, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]);
  for (const h of TEST_ROUND) {
    const game = new GolfGame(h), s = game.snapshot();
    assert.equal(s.status, 'IDLE');
    assert.equal(s.strokes, 0);
    assert.equal(s.shotId, 0);
    assert.equal(s.beamMode, h.cup.beam.mode);
    assert.equal(game.wind.speed, h.wind.speed);
    assert.equal(s.surface, 'tee');
    assert.equal(game.terrain.surfaceAt(h.hole.x, h.hole.z), 'green');
  }
});

test('18-hole itinerary counts each finish once and rejects stale transitions after restart', () => {
  let round = startRound();
  for (let i = 0; i < 18; i++) {
    const generation = round.generation;
    const next = { type: 'next', generation, count: 18 };
    assert.equal(progressRound(round, next), round);
    const finish = { type: 'finish', generation, row: { number: i + 1, par: 4, strokes: 5, penalty: 1 } };
    round = progressRound(round, finish);
    assert.equal(progressRound(round, finish), round);
    if (i === 17) break;
    round = progressRound(round, next);
    assert.equal(progressRound(round, next), round);
  }
  assert.equal(round.rows.reduce((sum, row) => sum + row.strokes, 0), 90);
  const restart = { type: 'restart', generation: round.generation, count: 18 };
  round = progressRound(round, restart);
  assert.equal(round.index, 0);
  assert.deepEqual(round.rows, []);
  assert.equal(progressRound(round, restart), round);
});

test('score names prioritize an ace and distinguish every requested relative score', () => {
  assert.deepEqual([1,2,3,4,5,6].map(strokes => scoreLabel(strokes,5)),
    ['HOLE IN ONE!', 'ALBATROSS!', 'EAGLE!', 'BIRDIE!', 'PAR', 'BOGEY']);
});
