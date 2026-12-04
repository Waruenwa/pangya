import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/index.js';
const file=n=>new URL(n,import.meta.url);
const bytes=readFileSync(file('aster-reference.candidate.glb'));
const build=JSON.parse(readFileSync(file('aster-reference-build.json')));
assert.equal(createHash('sha256').update(bytes).digest('hex'),build.candidate_sha256);
const jsonLength=bytes.readUInt32LE(12);const gltf=JSON.parse(bytes.subarray(20,20+jsonLength));
assert.equal(gltf.images.length,2);for(const im of gltf.images){assert.ok(Number.isInteger(im.bufferView));assert.ok(['image/png','image/jpeg'].includes(im.mimeType));}assert.ok(!gltf.animations?.length&&!gltf.skins?.length);
const engine=new NullEngine(),scene=new Scene(engine);
try {
 const asset=await LoadAssetContainerAsync(new Uint8Array(bytes),scene,{pluginExtension:'.glb'});asset.addAllToScene();
 const meshes=asset.meshes.filter(m=>m.getTotalVertices()>0);assert.equal(meshes.length,1);
 const mesh=meshes[0];assert.equal(mesh.getTotalIndices()/3,build.triangles);
 for(const key of ['position','normal','uv']){const data=mesh.getVerticesData(key);assert.ok(data?.length&&data.every(Number.isFinite));}
 const mat=mesh.material;assert.equal(mat.getClassName(),'PBRMaterial');assert.ok(mat.albedoTexture&&mat.bumpTexture);assert.ok(Math.abs(mat.bumpTexture.level-.12)<1e-6);assert.equal(asset.skeletons.length,0);assert.equal(asset.animationGroups.length,0);
 const report={status:'PASS',candidate_sha256:build.candidate_sha256,babylon:NullEngine.Version,meshes:meshes.length,vertices:mesh.getTotalVertices(),triangles:mesh.getTotalIndices()/3,materials:asset.materials.length,embedded_images:gltf.images.length,albedo_texture_assigned:true,normal_texture_assigned:true,normal_scale:mat.bumpTexture.level,skeletons:0,animation_groups:0,limitation:'NullEngine validates loading, geometry and material bindings; image decoding and rendered appearance are verified separately in Blender.'};
 writeFileSync(file('aster-reference-babylon-validation.json'),JSON.stringify(report,null,2)+'\n');console.log(report);
}finally{scene.dispose();engine.dispose();}
