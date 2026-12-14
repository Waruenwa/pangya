import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { TomahawkVFX } from '../systems/TomahawkVFX.js';

function fixture(t) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ball = MeshBuilder.CreateSphere('golf-ball', { diameter: .44 }, scene);
  const material = new StandardMaterial('golf-ball-mat', scene);
  ball.material = material;
  ball.position.set(2, .22, 7);
  const visual = new TomahawkVFX(scene);
  t.after(() => { visual.dispose(); engine.dispose(); });
  return { visual, scene, ball, material };
}

test('confirmed Tomahawk variants attach a tapered 3D trail to the original ball', t => {
  const { visual, ball, scene, material } = fixture(t);
  visual.start(ball, ball.position, 'normal');
  assert.equal(scene.meshes.length, 1);

  for (const type of ['tomahawk', 'tomahawk_backspin', 'tomahawk_topspin']) {
    visual.start(ball, ball.position, type);
    assert.equal(scene.meshes.length, 5);
    assert.equal(scene.particleSystems.length, 1);
    assert.equal(scene.particleSystems[0].emitter, ball);
    assert.equal(visual.texture, scene.particleSystems[0].particleTexture);
    assert.equal(ball.material, material);
    assert.equal(ball.parent, null);
    assert.equal(ball.isVisible, true);
    const trail = scene.getMeshByName('tomahawk-trail-core');
    const alpha = trail.getVerticesData(VertexBuffer.ColorKind);
    assert.equal(alpha[3], 0, 'tail starts transparent');
    assert.equal(alpha.at(-1), 1, 'head stays visible');
    const oldPositions = [...trail.getVerticesData(VertexBuffer.PositionKind)];
    ball.position.z += 2;
    visual.update({ moving: true, specialLanding: type, position: ball.position }, 1 / 60);
    assert.notDeepEqual([...trail.getVerticesData(VertexBuffer.PositionKind)], oldPositions);
    visual.clear();
    assert.equal(scene.meshes.length, 1);
    assert.equal(scene.particleSystems.length, 0);
    assert.equal(ball.isDisposed(), false);
    assert.equal(scene.textures.length, 1, 'the ember texture is shared across shots');
  }
});

test('powered ground contact emits one expanding ring pair and releases flight resources', t => {
  const { visual, scene, ball } = fixture(t);
  visual.start(ball, ball.position, 'tomahawk');
  visual.update({ moving: true, specialLanding: 'tomahawk', position: ball.position }, .6);
  assert.equal(visual.burst, null);
  assert.equal(scene.meshes.length, 4);
  assert.ok(scene.getMeshByName("tomahawk-art"));
  const landing = { moving: true, motionState: 'BOUNCING', specialLanding: null, position: ball.position };
  visual.update(landing, .1);
  const ring = scene.getMeshByName('tomahawk-landing-ring-0');
  assert.ok(ring.scaling.x > 1);
  visual.update(landing, .25);
  assert.equal(scene.getMeshByName(ring.name), ring);
  assert.equal(scene.particleSystems.length, 0);
  assert.equal(visual.flight, null);
  visual.update(landing, .4);
  assert.equal(scene.meshes.length, 1);
  visual.update(landing, 1);
  assert.equal(scene.getMeshByName(ring.name), null);
});

test('hazard and teardown remove Tomahawk visuals without discarding the original ball', t => {
  const { visual, scene, ball } = fixture(t);
  visual.start(ball, ball.position, 'tomahawk');
  visual.update({ moving: true, specialLanding: 'tomahawk', position: ball.position }, .1, true);
  assert.equal(visual.burst, null);
  assert.equal(visual.flight, null);
  assert.equal(scene.meshes.length, 1);
  visual.start(ball, ball.position, 'tomahawk');
  visual.dispose();
  assert.equal(scene.meshes.length, 1);
  assert.equal(scene.particleSystems.length, 0);
  assert.equal(scene.textures.length, 0);
  assert.equal(ball.isDisposed(), false);
});

test('charge tracks gauge eligibility and cancels without a launch', t => {
  const { visual, scene, ball } = fixture(t);
  const shot = { shotType: 'tomahawk', state: 'POWER', power: .4, pangyaGauge: 1 };
  visual.update(ball, .02, false, shot);
  assert.equal(visual.phase, 'charge');
  assert.ok(visual.art.count > 0);
  shot.state = 'ACCURACY';
  visual.update(ball, .02, false, shot);
  assert.equal(visual.phase, null);
  assert.equal(scene.meshes.length, 1);
  shot.power = .9;
  visual.update(ball, .02, false, shot);
  assert.equal(visual.phase, 'charge');
  shot.state = 'BALL_MOVING';
  visual.update(ball, .02, false, shot);
  assert.equal(visual.phase, null);
  assert.equal(scene.meshes.length, 1);
});

test('dive follows vertical velocity and impact stays at first contact during spin', t => {
  const { visual, ball } = fixture(t);
  const state = { position: ball.position, moving: true, velocity: { y: 15 }, specialLanding: 'tomahawk_backspin' };
  visual.start(ball, ball.position, state.specialLanding);
  for (const [dt, phase] of [[.04,'launch'], [.32,'flight'], [.15,'descent'], [.06,'landing']]) {
    if (phase === 'descent') state.velocity.y = -10;
    if (phase === 'landing') state.specialLanding = null;
    ball.position.z += 3;
    visual.update(state, dt);
    assert.equal(visual.phase, phase);
    assert.ok(visual.art.count > 0 && visual.art.count <= visual.art.xyz.length / 3);
  }
  const contact = ball.position.clone();
  ball.position.z -= 1;
  visual.update(state, .2);
  assert.deepEqual(visual.burst.position, contact);
  visual.update(state, .5);
  assert.equal(visual.phase, null);
  assert.equal(visual.art, null);
});
