import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/index.js';
import { readRuntimeAsset } from '../../../../scripts/lib/runtime-assets.mjs';

const bytes = readFileSync(new URL('aster_vale.candidate.glb', import.meta.url));
const reference = JSON.parse(readFileSync(new URL('validation.json', import.meta.url)));
assert.equal(createHash('sha256').update(bytes).digest('hex'), reference.candidate_sha256);
readRuntimeAsset('golfer');readRuntimeAsset('driver');
const engine = new NullEngine(), scene = new Scene(engine);
let result;
try {
  const asset = await LoadAssetContainerAsync(new Uint8Array(bytes), scene, { pluginExtension: '.glb' });
  asset.addAllToScene();
  const meshes = asset.meshes.filter(m => m.getTotalVertices() > 0);
  assert.equal(meshes.length, reference.export_meshes);
  assert.equal(asset.materials.length, reference.materials);
  assert.equal(meshes.reduce((sum, m) => sum + m.getTotalIndices() / 3, 0), reference.triangles);
  assert.equal(asset.skeletons.length, 0);assert.equal(asset.animationGroups.length, 0);
  for (const mesh of meshes) {
    assert.ok(mesh.getVerticesData('position').every(Number.isFinite));
    assert.ok(mesh.getVerticesData('normal').every(Number.isFinite));
    assert.equal(mesh.material.getClassName(), 'PBRMaterial');
  }
  result = { status: 'PASS', babylon: NullEngine.Version, candidate_sha256: reference.candidate_sha256,
    meshes: meshes.length, materials: asset.materials.length, triangles: reference.triangles,
    skeletons: 0, animations: 0, original_runtime_assets_unchanged: true };
} finally { scene.dispose();engine.dispose(); }
writeFileSync(new URL('babylon-validation.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
