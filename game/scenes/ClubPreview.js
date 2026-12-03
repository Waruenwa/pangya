import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/index.js';

// Static equipment preview: no additional RAF loop. One container serves every
// club sharing this mapping. Frame through the camera; never distort the model.
export function createClubPreview(canvas, visual, {
  engineFactory = c => new Engine(c, true), load = LoadAssetContainerAsync,
} = {}) {
  const engine = engineFactory(canvas), scene = new Scene(engine);
  scene.clearColor = new Color4(0.9, 0.95, 0.93, 1);
  new HemisphericLight('club-preview-fill', new Vector3(0, 1, 0), scene).intensity = 1;
  const sun = new DirectionalLight('club-preview-key', new Vector3(-1, -1, 1), scene); sun.intensity = 2;
  const camera = new ArcRotateCamera('club-preview-camera', -Math.PI / 3, 1.2, 2, Vector3.Zero(), scene);
  camera.minZ = 0.01;
  let disposed = false, container = null;
  const render = () => { if (!disposed && container) { engine.resize(); scene.render(); } };
  const ready = Promise.resolve().then(() => disposed ? null : load(visual.url, scene, { pluginExtension: '.glb' })).then(async assets => {
    if (!assets) return 'disposed';
    if (disposed) { assets.dispose(); return 'disposed'; }
    container = assets; container.addAllToScene();
    const meshes = container.meshes.filter(m => m.getTotalVertices() > 0);
    if (!meshes.length) throw new Error('Empty club asset');
    let min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const mesh of meshes) {
      mesh.computeWorldMatrix(true); const bounds = mesh.getBoundingInfo().boundingBox;
      min = Vector3.Minimize(min, bounds.minimumWorld); max = Vector3.Maximize(max, bounds.maximumWorld);
    }
    camera.target.copyFrom(min.add(max).scale(0.5));
    const extent = max.subtract(min);
    camera.radius = Math.max(extent.y, extent.x / (canvas.clientWidth / Math.max(1, canvas.clientHeight)), extent.z) * 1.75;
    render(); // Begin material/shader compilation before waiting for readiness.
    await scene.whenReadyAsync();
    if (disposed) return 'disposed';
    render(); return 'ready';
  }).catch(() => {
    container?.dispose(); container = null;
    return disposed ? 'disposed' : 'unavailable';
  });
  return { ready, scene, engine, resize: render,
    dispose() { if (disposed) return; disposed = true; container?.dispose(); scene.dispose(); engine.dispose(); } };
}
