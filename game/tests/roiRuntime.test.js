import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GolferView } from '../scenes/GolferView.js';
import { GolfGame } from '../core/GolfGame.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';

test('ROI retains its VRM skin, plays four golf milestones and contacts the ball at every aim', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new GolferView(scene, game.terrain, null, {
    enabled: true, characterUrl: V.roiUrl, fallbackUrl: V.url,
    load: (url, s, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), s, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    assert.equal(view.warning, null);
    assert.equal(view.variant, 'animated');
    assert.ok(view.character.skeleton.bones.length > 100);
    assert.equal(view.socket.parent.name, 'J_Bip_R_Hand');
    assert.equal(view.character.groups.length, 9);
    const unchanged = game.exportState();
    for (const aim of [0, .5, -1, Math.PI]) {
      view.sync(game.ball, aim);
      for (const phase of ['Address', 'Backswing', 'Impact', 'FollowThrough']) {
        view.animation.seek(phase, phase === 'Impact' ? A.contactSeconds : A.durations[phase]);
        scene.incrementRenderId();
        for (const node of scene.transformNodes) node.computeWorldMatrix(true);
        view.character.skeleton.prepare(true);
        const grip = Vector3.TransformCoordinates(view.club.sockets.Socket_Grip_Center, view.attachment.computeWorldMatrix(true));
        assert.ok(Vector3.Distance(grip, view.socket.getAbsolutePosition()) < .0001);
        if (phase === 'Impact') {
          const face = Vector3.TransformCoordinates(view.club.sockets.Socket_Face_Center, view.attachment.computeWorldMatrix(true));
          const ball = new Vector3(game.ball.position.x, game.ball.position.y, game.ball.position.z);
          assert.ok(Vector3.Distance(face, ball.subtract(view.forward.scale(game.config.ballRadius))) < .002,
            'ROI club must hit the actual ball, aim=' + aim);
        }
      }
    }
    assert.deepEqual(game.exportState(), unchanged);
  } finally {
    view.dispose();
    assert.equal(scene.skeletons.length, 0);
    assert.equal(scene.animationGroups.length, 0);
    scene.dispose(); engine.dispose();
  }
});
