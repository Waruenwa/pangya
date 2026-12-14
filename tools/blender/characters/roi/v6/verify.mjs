import fs from 'node:fs';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/index.js';

const [file, reference] = process.argv.slice(2);
const ref = JSON.parse(fs.readFileSync(reference));
const engine = new NullEngine();
const scene = new Scene(engine);
const asset = await LoadAssetContainerAsync(new Uint8Array(fs.readFileSync(file)), scene,
  {pluginExtension: '.glb', pluginOptions: {gltf: {animationStartMode: 0}}});
asset.addAllToScene();
const [group] = asset.animationGroups;
assert.equal(group.name, 'FullSwing');
const nodes = new Map(asset.transformNodes.map(n => [n.name,n]));
const absolute = (node) => node.computeWorldMatrix(true).getTranslation();
const worst = {distance:0};
for (const [name,parent] of Object.entries(ref.bones)) {
  assert.ok(nodes.has(name),name);
  if (parent) assert.equal(nodes.get(name).parent.name,parent);
}
group.start(false); group.pause();
for (const [index, frame] of ref.frames.entries()) {
  group.goToFrame(group.from + (group.to-group.from)*index/89);
  for (const [name,[x,y,z]] of Object.entries(frame)) {
    const p = absolute(nodes.get(name));
    const distance = Math.hypot(p.x+x,p.y-z,p.z+y);
    if (distance>worst.distance) Object.assign(worst,{distance,frame:index+1,name,actual:p.asArray(),expected:[-x,z,-y]});
  }
}
console.log(JSON.stringify({worst,group:group.name,bones:Object.keys(ref.bones).length,frames:ref.frames.length}));
assert.ok(worst.distance < .001,'Baked joint or club face deviates from Blender');
scene.dispose(); engine.dispose();
