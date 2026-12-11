import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as config } from '../config/gameConfig.js';
import { buildTerrainData } from '../course/courseGeometry.js';
import { fairwayCenter, fairwayDistance } from '../course/surfaceMetadata.js';
import { GolfGame } from '../core/GolfGame.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { timeToPerfect } from '../systems/ShotGauge.js';

test('Clover Meadow has a continuous par-4 route with the intended widths and playable bounds', () => {
  const game = new GolfGame(config);
  const { tee, hole, surfaceGeometry, renderTerrain } = config;
  const bounds = game.hazardRegistry.data.boundary;
  assert.equal(game.snapshot().par, 4);
  assert.equal(game.snapshot().distance, 392);
  assert.equal(config.courseVersion, 3);
  assert.equal(game.terrain.surfaceAt(tee.x, tee.z), 'tee');
  assert.equal(game.terrain.surfaceAt(hole.x, hole.z), 'green');
  assert.equal(surfaceGeometry.green.radiusX * 2, 30);
  assert.ok(renderTerrain.minX <= bounds.minX && renderTerrain.maxX >= bounds.maxX);
  assert.ok(renderTerrain.minZ <= bounds.minZ && renderTerrain.maxZ >= bounds.maxZ);
  assert.ok(terrainContact(game.terrain, game.ball.position, config.ballRadius).gap < 1e-8);

  for (let z = surfaceGeometry.fairway.minZ; z <= surfaceGeometry.fairway.maxZ; z++) {
    const x = fairwayCenter(z, surfaceGeometry);
    assert.ok(['fairway', 'green'].includes(game.terrain.surfaceAt(x, z)));
    // Each side is linear at its edge in an X cross-section through the route.
    const left = 30 - fairwayDistance(x - 30, z, surfaceGeometry);
    const right = 30 - fairwayDistance(x + 30, z, surfaceGeometry);
    assert.ok(left + right >= 35 && left + right <= 50, `Fairway width at z=${z}`);
    assert.ok(left > 14 && right > 14, `Clear route at z=${z}`);
    assert.ok(!game.hazardRegistry.outside({ x, z }, config.ballRadius));
  }
  assert.ok(fairwayCenter(205) > 30, 'Landing zone follows the bend');
  assert.equal(game.terrain.surfaceAt(0, 205), 'rough');
  assert.equal(game.terrain.surfaceAt(0, hole.z - 17), 'fairway');
  for (const obstacle of config.obstacles) {
    const { x, z } = obstacle.position;
    assert.equal(game.terrain.surfaceAt(x, z), 'rough', obstacle.id);
  }
  for (const bunker of surfaceGeometry.bunkers) {
    assert.equal(game.terrain.surfaceAt(bunker.x, bunker.z), 'bunker');
  }
});

test('Expanded mesh keeps world-space texture scale and follows analytic ground through the playable area', () => {
  const { terrain, hazardRegistry } = new GolfGame(config);
  const mesh = buildTerrainData(config.renderTerrain, config);
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    assert.equal(mesh.uvs[i * 2], mesh.positions[i * 3] * .12);
    assert.equal(mesh.uvs[i * 2 + 1], mesh.positions[i * 3 + 2] * .12);
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i] * 3, b = mesh.indices[i + 1] * 3, c = mesh.indices[i + 2] * 3;
    const x = (mesh.positions[a] + mesh.positions[b] + mesh.positions[c]) / 3;
    const z = (mesh.positions[a + 2] + mesh.positions[b + 2] + mesh.positions[c + 2]) / 3;
    if (hazardRegistry.outside({ x, z })) continue;
    const y = (mesh.positions[a + 1] + mesh.positions[b + 1] + mesh.positions[c + 1]) / 3;
    const surface = terrain.surfaceAt(x, z);
    const tolerance = surface === 'bunker' ? .075 : surface === 'rough' ? .05 : .035;
    assert.ok(Math.abs(y - terrain.heightAt(x, z)) < tolerance, `Terrain mismatch at ${x}, ${z}`);
  }
});

function hit(game, power) {
  game.press();
  game.shot.update(power * config.powerPeriod / 2);
  game.press();
  game.shot.update(timeToPerfect(game.shot.power, config));
  assert.equal(game.press(), true);
  for (let i = 0; i < 7200 && game.ball.moving; i++) game.advance(config.fixedStep);
  assert.equal(game.snapshot().status, 'IDLE');
}

test('Two normal gauge shots reach the landing zone and then the green from the actual settled lie', () => {
  const game = new GolfGame(config);
  game.setWindEnabled(false);
  assert.ok(game.nudgeAim(.10));
  hit(game, 97 / 144);
  const landing = { ...game.ball.position };
  assert.ok(Math.hypot(landing.x - config.tee.x, landing.z - config.tee.z) >= 190);
  assert.ok(Math.hypot(landing.x - config.tee.x, landing.z - config.tee.z) <= 220);
  assert.equal(game.snapshot().surface, 'fairway');

  assert.ok(game.setClub('1W'));
  assert.ok(game.resetAim());
  hit(game, 117 / 144);
  assert.deepEqual(game.hazardRules.lastShot.position, landing);
  assert.equal(game.snapshot().surface, 'green');
  assert.equal(game.snapshot().clubId, 'PT');
  assert.equal(game.snapshot().clubAutomatic, true);
  assert.equal(game.snapshot().strokes, 2);
  assert.equal(game.hazardRules.events.length, 0);
});
