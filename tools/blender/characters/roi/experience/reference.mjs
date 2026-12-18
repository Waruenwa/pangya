// Read the actual v6 endpoint transforms after game-side fitting, with no keys edited on disk.
import { readFileSync, writeFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { FullSwingGolferView } from '../../../../../game/scenes/FullSwingGolferView.js';
import { GolfGame } from '../../../../../game/core/GolfGame.js';
import { GOLFER_VISUAL as V } from '../../../../../game/config/golferVisual.js';

const engine = new NullEngine(),
  scene = new Scene(engine);
const view = new FullSwingGolferView(scene, new GolfGame().terrain, null, {
  enabled: true,
  characterUrl: V.roiUrl,
  load: (url, s, o) => LoadAssetContainerAsync(new Uint8Array(readFileSync('public' + url)), s, o),
});
try {
  await view.ready;
  if (!view.swingAxis) throw Error('v6 unavailable');
  const snapshot = () =>
    Object.fromEntries(
      view.animation.groups
        .get('FullSwing')
        .targetedAnimations.filter(({ target }) => target.rotationQuaternion)
        .map(({ target: n }) => [
          n.name,
          [n.position.asArray(), n.rotationQuaternion.asArray(), n.scaling.asArray()],
        ]),
    );
  const ready = snapshot();
  view.captureLaunch(new GolfGame().ball, 0, 1);
  view.updateAnimation(0, { state: 'BALL_MOVING' });
  view.updateAnimation(1.6, { state: 'BALL_MOVING' });
  writeFileSync(new URL('endpoints.json', import.meta.url), JSON.stringify({ ready, finish: snapshot() }));
} finally {
  view.dispose();
  scene.dispose();
  engine.dispose();
}
