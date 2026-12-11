import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { buildTerrainData } from '../course/courseGeometry.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { GolfGame } from '../core/GolfGame.js';
import { ShotPrediction } from '../systems/ShotPrediction.js';

const C = { ...GAME_CONFIG, terrain: FLAT_TERRAIN, hole: { x: 60, z: 100 },
  surfaceGeometry: { ...GAME_CONFIG.surfaceGeometry, green: { radiusX: 200, radiusZ: 200 } },
  obstacles: [], hazards: { ...GAME_CONFIG.hazards, enabled: false } };
const calm = { x: 0, z: 0 };

function chip(range, q, vertical = 0) {
  const game = new GolfGame(C), hits = [];
  const command = { version: 2, clubSetId: C.clubSet.id, clubId: 'SW', chipRange: range,
    power: q / 144, accuracy: 0, aimAngle: 0, spin: { vertical, horizontal: 0 } };
  game.setWindEnabled(false);
  const physics = game.physics, contact = physics.groundContact;
  physics.groundContact = ball => {
    const before = ball.velocity.z;
    contact(ball);
    hits.push({ before, after: ball.velocity.z, state: ball.motionState, position: { ...ball.position } });
  };
  const predicted = new ShotPrediction(C).predict(game.ball, command, calm, { includeRoll: true });
  assert.equal(game.executeShot(command), true);
  for (let i = 0; i < 2500 && game.ball.moving; i++) game.advance(C.fixedStep);
  assert.equal(game.snapshot().status, 'IDLE');
  assert.deepEqual(predicted.endPosition, game.ball.position);
  return { hits, end: game.ball.position.z, roll: game.ball.position.z - hits.at(-1).position.z };
}

test('one extra gauge tick across the chip bounce threshold does not kill the rollout', () => {
  for (const [range, q] of [[10, 89], [20, 63]]) {
    const soft = chip(range, q), firm = chip(range, q + 1);
    assert.equal(soft.hits[0].state, 'ROLLING');
    assert.equal(firm.hits[0].state, 'BOUNCING');
    assert.ok(firm.end > soft.end);
    assert.ok(firm.roll > soft.roll);
    assert.ok(firm.hits[1].after > firm.hits[1].before * .95);
  }
});

test('equivalent green chips still check with backspin and release with topspin', () => {
  const back = chip(20, 100, -.5), neutral = chip(20, 100), top = chip(20, 100, .5);
  assert.ok(back.roll < neutral.roll && neutral.roll < top.roll);
});

test('the cup patch is watertight outside the rim and follows the shared terrain height', () => {
  const terrain = new TerrainSystem(GAME_CONFIG), { position, radius } = terrain.cup;
  const { positions, indices } = buildTerrainData();
  const point = index => positions.slice(index * 3, index * 3 + 3);
  const radial = index => Math.hypot(positions[index * 3] - position.x, positions[index * 3 + 2] - position.z);
  const adjacent = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      if (Math.max(radial(from), radial(to)) > 8) continue;
      const key = from < to ? from + '/' + to : to + '/' + from;
      adjacent.set(key, (adjacent.get(key) ?? 0) + 1);
    }
  }
  let rim = 0;
  for (const [edge, count] of adjacent) {
    const [a, b] = edge.split('/').map(Number);
    if (count === 2) continue;
    assert.equal(count, 1);
    for (const index of [a, b]) {
      assert.ok(Math.abs(radial(index) - radius) < 1e-9);
      const [x, y, z] = point(index);
      assert.equal(y, terrain.heightAt(x, z));
    }
    rim++;
  }
  assert.equal(rim, 64);
});
