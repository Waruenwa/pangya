import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { ShotSystem } from '../systems/ShotSystem.js';
import { PhysicsSystem, createBallState } from '../systems/PhysicsSystem.js';

const config = { ...GAME_CONFIG, hole: { x: 1000, z: 1000 }, obstacles: [], vegetationPhysics: false };

function drive(surface, powerTick, shotType = 'normal', club = '1W', vertical = 0) {
  const terrain = {
    heightAt: () => 0,
    normalAt: () => ({ x: 0, y: 1, z: 0 }),
    surfaceAt: () => surface,
    propertiesAt: () => config.surfaces[surface],
  };
  const shot = new ShotSystem(config, terrain);
  const physics = new PhysicsSystem(config, terrain);
  const ball = createBallState(config);
  const resolveGround = physics.groundContact;
  let carry;
  physics.groundContact = state => {
    carry ??= state.position.z;
    resolveGround(state);
  };
  assert.ok(shot.setClub(club, ball));
  assert.ok(shot.setSpin('vertical', vertical, ball));
  assert.ok(shot.setShotType(shotType, ball));
  shot.power = powerTick / 144;
  assert.ok(shot.launch(ball, shot.command(ball), { x: 0, z: 0 }));
  for (let tick = 0; ball.moving && tick < 2400; tick++) physics.step(ball, config.fixedStep);
  assert.equal(ball.motionState, 'RESTING');
  return { carry, total: ball.position.z };
}

test('a stronger drive travels farther across the measured tee and fairway skip thresholds', () => {
  for (const [surface, tick] of [['tee', 24], ['fairway', 95], ['fairway', 97]]) {
    const before = drive(surface, tick - 1);
    const after = drive(surface, tick);
    assert.ok(after.total > before.total, surface + ' at tick ' + tick);
    assert.ok(after.total - before.total < 4, surface + ' at tick ' + tick);
  }
});

test('a full-range drive retains its carry and bounds fairway rollout', () => {
  const fairway = drive('fairway', 144);
  const rough = drive('rough', 144);
  assert.ok(Math.abs(fairway.carry - 210) < 0.2);
  assert.ok(fairway.total - fairway.carry < 36);
  assert.ok(rough.total - rough.carry < 10);
});

test('Power Topspin gains fairway distance without adding roughly half a drive after impact', () => {
  const normal = drive('fairway', 108);
  const powered = drive('fairway', 108, 'topspin');
  assert.equal(powered.carry, normal.carry);
  assert.ok(powered.total - normal.total > 10 && powered.total - normal.total < 30);
  assert.ok(powered.total - powered.carry < 90);
});

test('non-Tomahawk spin shares carry across flight clubs and changes rollout on each lie', () => {
  for (const { id, mode } of config.clubSet.clubs) {
    if (mode !== 'flight') continue;
    for (const surface of ['tee', 'fairway', 'rough', 'green', 'bunker']) {
      for (const tick of [45, 108, 144]) {
        const label = [id, surface, tick].join(' ');
        const normal = drive(surface, tick, 'normal', id);
        const back = drive(surface, tick, 'backspin', id);
        const top = drive(surface, tick, 'topspin', id);
        assert.ok(Number.isFinite(normal.carry), label);
        assert.equal(back.carry, normal.carry, label);
        assert.equal(top.carry, normal.carry, label);
        assert.ok(back.total < normal.total && top.total > normal.total, label);
      }
    }
  }
});

test('manual vertical pad input takes effect only after landing', () => {
  const normal = drive('fairway', 108);
  for (const vertical of [-1, 1]) {
    const manual = drive('fairway', 108, 'normal', '1W', vertical);
    assert.equal(manual.carry, normal.carry);
    assert.ok((manual.total - normal.total) * vertical > 0);
  }
});
