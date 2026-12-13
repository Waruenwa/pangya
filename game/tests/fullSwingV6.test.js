import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { FullSwingGolferView } from '../scenes/FullSwingGolferView.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { GolfGame } from '../core/GolfGame.js';

test('v6 plays the authored contact and finish frames and hands putting back to the existing rig', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled: true, characterUrl: V.roiUrl,
    load: (url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    assert.equal(view.warning, null);
    assert.equal(view.animation.group.name, 'FullSwing');
    view.captureLaunch(game.ball, 0, 1);
    const group = view.animation.group;
    const frame = () => 1 + Math.round(89 * (group.getCurrentFrame() - group.from) / (group.to - group.from));
    assert.equal(frame(), 46);
    view.updateAnimation(0, {state:'BALL_MOVING'});
    view.updateAnimation(1.6, {state:'BALL_MOVING'});
    assert.equal(frame(), 90);
    view.updateAnimation(.016, {state:'IDLE'});
    view.updateAnimation(.016, {state:'IDLE', putting:true});
    assert.equal(view.swingAxis.isEnabled(), false);
    assert.equal(view.animation.group.name, 'PuttImpact');
    view.updateAnimation(.016, {state:'IDLE', putting:false});
    assert.equal(view.swingAxis.isEnabled(), true);
    assert.equal(frame(), 1);
  } finally {
    view.dispose();
    assert.equal(scene.animationGroups.length, 0);
    assert.equal(scene.skeletons.length, 0);
    scene.dispose(); engine.dispose();
  }
});
