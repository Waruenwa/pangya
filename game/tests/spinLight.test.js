import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { PowerSpinVFX } from '../systems/PowerSpinVFX.js';
import { GolfGame } from '../core/GolfGame.js';
import { previewCommand } from '../systems/ShotPrediction.js';

function fixture(t) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.activeCamera = new FreeCamera('test', new Vector3(0, 4, -10), scene);
  const game = new GolfGame();
  const fx = new PowerSpinVFX(scene, game.terrain);
  t.after(() => {
    fx.dispose();
    engine.dispose();
  });
  return { scene, game, fx, light: fx.light };
}

for (const type of ['backspin', 'topspin']) {
  test(type + ' charges, flashes on contact, follows the real shot and fades without changing gameplay', (t) => {
    const { game, fx, light, scene } = fixture(t);
    const { ball, shot } = game;
    game.setShotType(type);
    const command = { ...previewCommand(game), power: 0.78, accuracy: 0 };
    game.press();
    light.update(ball, shot, ball.position, 0.016, false);
    const mesh = scene.getMeshByName('power-spin-cyan');
    assert.ok(mesh.isEnabled());
    shot.cancelGauge();
    light.update(ball, shot, ball.position, 0.016, false);
    assert.equal(mesh.isEnabled(), false);
    light.launch(ball.position);
    assert.ok(game.executeShot(command));
    const control = new GolfGame();
    control.executeShot(command);
    const phases = new Set();
    for (let i = 0; i < 1800 && ball.moving; i++) {
      game.advance(1 / 60);
      control.advance(1 / 60);
      fx.update(ball, 1 / 60);
      light.update(ball, shot, ball.position, 1 / 60, false);
      phases.add(ball.powerSpin.phase);
      if (ball.powerSpin.phase === 'active') {
        assert.equal(fx.activeMode, type);
        assert.ok(light.landed && mesh.isEnabled());
        assert.equal(fx.activeDecals, 0);
      }
      if (i === 10) {
        assert.ok(light.path.length > 1);
        assert.ok(mesh.getVerticesData('position').every(Number.isFinite));
        scene.render();
      }
    }
    assert.ok(phases.has('approach') && phases.has('waiting') && phases.has('active'));
    assert.equal(ball.moving, false);
    assert.deepEqual(game.exportState(), control.exportState());
    for (let i = 0; i < 30; i++) light.update(ball, shot, ball.position, 1 / 60, false);
    assert.equal(mesh.isEnabled(), false);
    assert.equal(fx.activeMode, null);
  });
}

test('no cyan beam for a regular shot, a missed spin or any Tomahawk variant', (t) => {
  const { light, scene } = fixture(t);
  for (const type of ['normal', 'backspin', 'topspin', 'tomahawk', 'tomahawk_backspin', 'tomahawk_topspin']) {
    const game = new GolfGame();
    game.setShotType(type);
    const accuracy = type === 'backspin' || type === 'topspin' ? 0.45 : 0;
    assert.ok(game.executeShot({ ...previewCommand(game), accuracy }));
    light.update(game.ball, game.shot, game.ball.position, 0.016, false);
    assert.equal(scene.getMeshByName('power-spin-cyan'), null);
  }
});
