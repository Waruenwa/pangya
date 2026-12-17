import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';
import { createGolfScene } from '../scenes/GolfScene.js';
import { armPowerSpin } from '../physics/PowerSpin.js';

function approach(x, z) {
  const game = new GolfGame();
  const y = game.terrain.heightAt(x, z) + game.config.ballRadius;
  Object.assign(game.ball.position, { x, y, z });
  return game;
}

function putt(speed, fps, offset = .48) {
  const game = approach(offset, 388);
  const { ball, config } = game;
  const power = (speed - config.minPuttSpeed) / (config.maxPuttSpeed - config.minPuttSpeed);
  assert.ok(game.executeShot({ version: 1, clubId: 'putter', power, accuracy: 0, aimAngle: 0,
    spin: { vertical: 0, horizontal: 0 } }));
  let turn = 0, previous;
  for (let frame = 0; frame < 20 * fps && ball.moving; frame++) {
    game.advance(1 / fps);
    if (!ball.rimRoll) continue;
    assert.equal(ball.holeState, 'LIP_CONTACT');
    assert.equal(ball.holed, false);
    const angle = Math.atan2(ball.position.z - config.hole.z, ball.position.x);
    if (previous !== undefined) turn += Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    previous = angle;
  }
  assert.ok(!ball.moving);
  assert.equal(game.shot.strokes, 1);
  assert.equal(game.physics.hole.captureCount, Number(ball.holed));
  assert.equal(ball.rimRoll, undefined);
  return { ball, turn };
}

test('same line, different pace: orbit into the cup or lip out at any frame rate', () => {
  for (const speed of [3, 3.5]) {
    const { ball, turn } = putt(speed, 30);
    assert.ok(turn > Math.PI);
    assert.equal(ball.holed, speed === 3);
    for (const fps of [60, 144]) assert.deepEqual(putt(speed, fps).ball, ball);
  }
  assert.ok(putt(3, 60, -.48).turn < -Math.PI);
  assert.equal(putt(3, 60, 0).turn, 0);
  assert.equal(putt(3, 60, .7).turn, 0);
});

test('all playable cups capture the opening stroke only and allow later shots through', () => {
  for (const config of TEST_ROUND) {
    const { physics, ball } = new GolfGame(config);
    const hole = physics.hole;
    assert.equal(hole.data.flagstickEnabled, false);
    assert.equal(hole.data.beam.mode, 'CAPTURE');
    Object.assign(ball.position, hole.data.position);
    ball.position.y += 2;
    ball.position.z -= 1;
    ball.beamOffGreen = true;
    ball.beamStroke = 2;
    Object.assign(ball.velocity, { y: -1, z: 30 });
    assert.equal(hole.sweep(ball.position, ball.velocity, config.ballRadius, .08, ball), null);
    ball.beamStroke = 1;
    assert.equal(hole.sweep(ball.position, ball.velocity, config.ballRadius, .08, ball)?.type, 'BEAM');
  }
});

test('powered forward and reverse rolls retain drive across the lip and on escape', () => {
  for (const direction of [-1, 1]) {
    const { ball, physics, config } = approach(.48, 391.3);
    ball.moving = true;
    ball.velocity.z = 3;
    ball.heading.z = direction;
    armPowerSpin(ball, direction, 1, true);
    Object.assign(ball.powerSpin, { phase: 'active', activeFor: .2, speed: 3, duration: .95 });
    let contact = false, escaped = false;
    for (let i = 0; i < 1200 && ball.moving; i++) {
      physics.step(ball, config.fixedStep);
      if (ball.rimRoll) {
        contact = true;
        assert.equal(ball.powerSpin.phase, 'active');
      } else if (contact && !escaped) {
        escaped = true;
        assert.equal(ball.powerSpin.phase, 'active');
      }
    }
    assert.ok(escaped && !ball.holed && !ball.moving);
    assert.equal(ball.powerSpin.endReason, 'spent');
  }
});

test('only a completed hole raises the flag, reset restores the floating pin', () => {
  const engine = new NullEngine();
  const { scene, beamView, flag, pole, hole } = createGolfScene(engine, TEST_ROUND[0]);
  try {
    const ball = { position: hole.position, holed: false, moving: false };
    for (const [moving, holed] of [[false,false], [true,false], [false,true], [false,false]]) {
      Object.assign(ball, { moving, holed });
      beamView.update(ball, true, .05);
      assert.equal(pole.isEnabled(), holed);
      assert.equal(flag.isEnabled(), holed);
      assert.equal(beamView.marker.isEnabled(), !moving && !holed);
      assert.equal(beamView.mesh.isEnabled(), !moving && !holed);
    }
  } finally { scene.dispose(); engine.dispose(); }
});
