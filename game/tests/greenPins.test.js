import test from 'node:test';
import assert from 'node:assert/strict';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';
import { courseSurface } from '../course/courseGeometry.js';
import { greenDistance } from '../course/surfaceMetadata.js';

test('the opening five pins stay centered and only Cloud Step and Starfall Summit reach four stars', () => {
  assert.deepEqual(TEST_ROUND.map(c => c.difficultyStars), [1, 1, 1, 2, 2, 2, 3, 2, 3, 4, 3, 4]);
  for (const c of TEST_ROUND.slice(0, 5)) {
    assert.equal(c.courseVersion, 3);
    assert.equal(c.hole.x, 0);
    assert.equal(greenDistance(c.hole.x, c.hole.z, c.hole, c.surfaceGeometry), 0);
  }
});

test('pins move inside the original green while the cup, aim and distance follow the flag', () => {
  const offsets = [[-3, 0], [5, 0], [0, 3], [-4.8, -3.6], [6.4, 4.8], [-5, 0], [6.4, -4.8]];
  for (const [i, c] of TEST_ROUND.slice(5).entries()) {
    const [dx, dz] = offsets[i];
    const { center, radiusX, radiusZ } = c.surfaceGeometry.green;
    assert.equal(c.courseVersion, 4);
    assert.deepEqual(c.hole, { x: center.x + dx, z: center.z + dz });
    assert.deepEqual([radiusX, radiusZ], [15, 16]);
    const game = new GolfGame(c);
    const cup = game.terrain.cup.position;
    assert.deepEqual([cup.x, cup.z], [c.hole.x, c.hole.z]);
    assert.equal(game.shot.aim, Math.atan2(dx, c.hole.z - c.tee.z));
    assert.ok(Math.abs(game.snapshot().distance - Math.hypot(dx, c.hole.z - c.tee.z)) < 1e-8);
    const original = { ...c, hole: center };
    for (let angle = 0; angle < 2 * Math.PI; angle += Math.PI / 24) {
      const u = Math.cos(angle), v = Math.sin(angle);
      assert.equal(game.terrain.surfaceAt(cup.x + 3 * u, cup.z + 3 * v), 'green', c.courseName);
      for (const scale of [.95, 1.05, 1.2]) {
        const x = center.x + scale * radiusX * u, z = center.z + scale * radiusZ * v;
        assert.deepEqual(courseSurface(x, z, c), courseSurface(x, z, original));
      }
    }
  }
});
