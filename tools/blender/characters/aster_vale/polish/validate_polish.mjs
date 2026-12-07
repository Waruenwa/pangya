import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {NullEngine} from '@babylonjs/core/Engines/nullEngine.js';
import {Scene} from '@babylonjs/core/scene.js';
import {LoadAssetContainerAsync} from '@babylonjs/core/Loading/sceneLoader.js';
import '@babylonjs/loaders/glTF/index.js';
const file=n=>new URL(n,import.meta.url);
const bytes=readFileSync(file('aster-polished.glb'));
const original=readFileSync(file('../address_v2/aster-address-v2.glb'));
const build=JSON.parse(readFileSync(file('polish-build.json')));
const engine=new NullEngine(),scene=new Scene(engine);
const report={candidate_sha256:createHash('sha256').update(bytes).digest('hex'),status:'PASS',maxBoneMatrixError:0,clips:[]};
try {
 const load=b=>LoadAssetContainerAsync(new Uint8Array(b),scene,{pluginExtension:'.glb',pluginOptions:{gltf:{animationStartMode:0}}});
 const a=await load(original), b=await load(bytes);a.addAllToScene();b.addAllToScene();
 assert.equal(b.skeletons.length,1);assert.equal(b.skeletons[0].bones.length,21);
 assert.equal(b.materials.length,1);assert.equal(b.animationGroups.length,6);
 assert.equal(report.candidate_sha256,build.candidate_sha256);
 const mesh=b.meshes.find(m=>m.getTotalVertices()>0);report.triangles=mesh.getTotalIndices()/3;
 assert.ok(report.triangles<=65000);
 for(const kind of ['position','normal','uv','matricesIndices','matricesWeights']) assert.ok(mesh.getVerticesData(kind).every(Number.isFinite),kind);
 const weights=mesh.getVerticesData('matricesWeights');
 for(let i=0;i<weights.length;i+=4)assert.ok(Math.abs(weights[i]+weights[i+1]+weights[i+2]+weights[i+3]-1)<1e-5);
 for(const ga of a.animationGroups){
  const gb=b.animationGroups.find(g=>g.name===ga.name);assert.ok(gb);assert.ok(Math.abs(ga.to-gb.to)<1e-4);
  for(const fraction of [0,.25,.5,.75,1]){
   ga.start(false);gb.start(false);ga.pause();gb.pause();ga.goToFrame(ga.from+(ga.to-ga.from)*fraction);gb.goToFrame(gb.from+(gb.to-gb.from)*fraction);
   for(const ba of a.skeletons[0].bones){
    const bb=b.skeletons[0].bones.find(v=>v.name===ba.name);assert.ok(bb);
    const x=ba.getTransformNode().computeWorldMatrix(true).asArray(),y=bb.getTransformNode().computeWorldMatrix(true).asArray();
    const error=Math.max(...x.map((v,i)=>Math.abs(v-y[i])));report.maxBoneMatrixError=Math.max(report.maxBoneMatrixError,error);assert.ok(error<1e-5,ga.name+' '+ba.name+' '+error);
   }
   ga.stop();gb.stop();
  }
  report.clips.push(ga.name);
 }
 assert.ok(Math.abs(mesh.material.bumpTexture.level-.04)<1e-6);
 writeFileSync(file('babylon-validation.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{scene.dispose();engine.dispose();}
