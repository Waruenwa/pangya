// Candidate-only playback validation; no runtime changes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {NullEngine} from '@babylonjs/core/Engines/nullEngine.js';
import {Scene} from '@babylonjs/core/scene.js';
import {LoadAssetContainerAsync} from '@babylonjs/core/Loading/sceneLoader.js';
import {Vector3,Quaternion} from '@babylonjs/core/Maths/math.vector.js';
import '@babylonjs/loaders/glTF/index.js';
import {readRuntimeAsset} from '../../../../../scripts/lib/runtime-assets.mjs';
const dir=new URL('./',import.meta.url),file=n=>new URL(n,dir);
const source=JSON.parse(readFileSync(file('animation-build.json'))),bytes=readFileSync(file('aster-rebuilt.glb'));
const hash=createHash('sha256').update(bytes).digest('hex');assert.equal(hash,source.candidate_sha256);
readRuntimeAsset('golfer');readRuntimeAsset('driver');
const engine=new NullEngine(),scene=new Scene(engine),report={candidate_sha256:hash,babylon:NullEngine.Version,clips:[]};
const pos=m=>new Vector3(m.m[12],m.m[13],m.m[14]);
const matrixError=(a,b)=>Math.max(...a.asArray().map((v,i)=>Math.abs(v-b.asArray()[i])));
const angle=(a,b)=>{const q=Quaternion.FromRotationMatrix(a.clone().invert().multiply(b)).normalize();return 2*Math.acos(Math.min(1,Math.abs(q.w)));};
try{
 const asset=await LoadAssetContainerAsync(new Uint8Array(bytes),scene,{pluginExtension:'.glb',pluginOptions:{gltf:{animationStartMode:0}}});asset.addAllToScene();
 assert.equal(asset.skeletons.length,1);const skeleton=asset.skeletons[0];assert.equal(skeleton.bones.length,21);assert.equal(asset.materials.length,1);
 assert.deepEqual(asset.animationGroups.map(g=>g.name).sort(),source.clips.map(c=>c.name).sort());
 const meshes=asset.meshes.filter(m=>m.getTotalVertices()>0);assert.equal(meshes.length,1);assert.equal(meshes[0].getTotalIndices()/3,source.triangles);const mesh=meshes[0];assert.equal(mesh.skeleton,skeleton);
 for(const kind of ['position','normal','uv','matricesIndices','matricesWeights']){const d=mesh.getVerticesData(kind);assert.ok(d?.length&&d.every(Number.isFinite),kind);}
 const mat=mesh.material;assert.equal(mat.getClassName(),'PBRMaterial');assert.ok(mat.albedoTexture);assert.equal(mat.bumpTexture,null);
 const nodes=new Map(skeleton.bones.map(b=>[b.name,b.getTransformNode()]));
 const rest=new Map([...nodes].map(([n,o])=>[n,{position:o.position.clone(),rotation:o.rotationQuaternion.clone(),scale:o.scaling.clone(),matrix:o.computeWorldMatrix(true).clone()}]));
 const root=asset.meshes.find(m=>m.name==='__root__').computeWorldMatrix(true).clone();
 const blender=v=>Vector3.TransformCoordinates(new Vector3(v[0],v[2],-v[1]),root);
 const faceRest=blender(source.face_rest),contactTarget=blender([.86,-.1566666667,.0733333333]);
 const base=mesh.getVerticesData('position'),indices=mesh.getVerticesData('matricesIndices'),weights=mesh.getVerticesData('matricesWeights');const meshworld=mesh.computeWorldMatrix(true).clone();
 const sole=[],gloves=[];let maxWeightError=0,maxInfluences=0;
 for(let i=0;i<base.length/3;i++){
  const p=Vector3.TransformCoordinates(Vector3.FromArray(base,i*3),meshworld);let total=0,count=0;for(let k=0;k<4;k++){const w=weights[i*4+k];total+=w;if(w>1e-6)count++;}maxWeightError=Math.max(maxWeightError,Math.abs(total-1));maxInfluences=Math.max(maxInfluences,count);
  if(p.y<.23){const first=skeleton.bones[indices[i*4]].name;assert.ok(first==='foot.R'||first==='foot.L');sole.push({index:i*3,point:p,right:first==='foot.R'});}
  if(weights[i*4]>.999999&&weights[i*4+1]<1e-7){const bone=skeleton.bones[indices[i*4]].name;if(bone==='hand.R'||bone==='hand.L')gloves.push({index:i*3,point:p,bone});}
 }
 assert.ok(sole.length>100&&gloves.length>20);assert.ok(maxWeightError<1e-6&&maxInfluences<=4);
 const toeRest=blender(source.toe_rest.R),toeLocal=Vector3.TransformCoordinates(toeRest,rest.get('foot.R').matrix.clone().invert());
 const update=()=>{scene.incrementRenderId();for(const o of nodes.values())o.computeWorldMatrix(true);skeleton.prepare(true);};
 // Capture the actual closed-grip offsets in the baked Idle first pose, then
 // independently require the same two hand frames throughout the flight and putting clips.
 const idle=asset.animationGroups.find(g=>g.name==='Idle');idle.start(false,1);idle.pause();idle.goToFrame(idle.from);update();
 const firstSocket=nodes.get('ClubSocket.R').computeWorldMatrix(true).clone();const gripOffsets=new Map(['R','L'].map(side=>[side,nodes.get('hand.'+side).computeWorldMatrix(true).multiply(firstSocket.clone().invert())]));idle.stop();
 const endpoints=new Map();let contactError=null;let poseCount=0;
 for(const clip of source.clips){
  for(const[n,o]of nodes){const t=rest.get(n);o.position.copyFrom(t.position);o.rotationQuaternion.copyFrom(t.rotation);o.scaling.copyFrom(t.scale);}
  const group=asset.animationGroups.find(g=>g.name===clip.name),duration=(group.to-group.from)/group.targetedAnimations[0].animation.framePerSecond;assert.ok(Math.abs(duration-clip.seconds)<1e-5);
  group.start(false,1);group.pause();const steps=Math.round(clip.seconds*source.fps*2);let handError=0,handAngle=0,gloveError=0,plantedError=0,toeError=0,minSole=Infinity,footSkinError=0;
  for(let i=0;i<=steps;i++){
   const t=i/steps;group.goToFrame(group.from+(group.to-group.from)*t);update();poseCount++;
   const socket=nodes.get('ClubSocket.R').computeWorldMatrix(true);const delta=rest.get('ClubSocket.R').matrix.clone().invert().multiply(socket);
   for(const side of ['R','L']){const expected=gripOffsets.get(side).multiply(socket),actual=nodes.get('hand.'+side).computeWorldMatrix(true);handError=Math.max(handError,Vector3.Distance(pos(expected),pos(actual)));handAngle=Math.max(handAngle,angle(expected,actual));}
   const deltas=new Map(['hand.R','hand.L','foot.R','foot.L'].map(n=>[n,rest.get(n).matrix.clone().invert().multiply(nodes.get(n).computeWorldMatrix(true))]));
   const data=mesh.getPositionData(true),mw=mesh.computeWorldMatrix(true);
   for(const v of gloves){const actual=Vector3.TransformCoordinates(Vector3.FromArray(data,v.index),mw),expected=Vector3.TransformCoordinates(v.point,deltas.get(v.bone));gloveError=Math.max(gloveError,Vector3.Distance(actual,expected));}
   for(const v of sole){const actual=Vector3.TransformCoordinates(Vector3.FromArray(data,v.index),mw),expected=Vector3.TransformCoordinates(v.point,deltas.get(v.right?'foot.R':'foot.L'));minSole=Math.min(minSole,actual.y);footSkinError=Math.max(footSkinError,Vector3.Distance(actual,expected));if(!v.right||clip.name!=='FollowThrough'||t<=.12)plantedError=Math.max(plantedError,Vector3.Distance(actual,v.point));}
   toeError=Math.max(toeError,Vector3.Distance(Vector3.TransformCoordinates(toeLocal,nodes.get('foot.R').computeWorldMatrix(true)),toeRest));
   if(clip.name==='Impact'&&i===steps/2)contactError=Vector3.Distance(Vector3.TransformCoordinates(faceRest,delta),contactTarget);
   if(i===0||i===steps)endpoints.set(clip.name+':'+(i===0?'start':'end'),new Map([...nodes].map(([n,o])=>[n,o.computeWorldMatrix(true).clone()])));
  }
  assert.ok(handError<.003,clip.name+': grip '+handError);assert.ok(handAngle<.025,clip.name+': angle '+handAngle);assert.ok(gloveError<.00002,clip.name+': glove '+gloveError);assert.ok(plantedError<.003&&toeError<.003&&minSole>-.002,clip.name+': feet');assert.ok(footSkinError<.00002);
  report.clips.push({name:clip.name,duration_seconds:duration,poses:steps+1,max_hand_frame_position_error_m:handError,max_hand_frame_angle_error_rad:handAngle,max_rigid_glove_skin_error_m:gloveError,max_planted_sole_drift_m:plantedError,max_trailing_toe_drift_m:toeError,max_foot_skin_error_m:footSkinError,min_sole_height_m:minSole});group.stop();
 }
 assert.ok(contactError!==null&&contactError<.00002,'Impact '+contactError);
 const flightClips=source.clips.filter(c=>!c.name.startsWith('Putt'));
 report.transitions=flightClips.slice(1).map((clip,i)=>{const previous=flightClips[i].name,a=endpoints.get(previous+':end'),b=endpoints.get(clip.name+':start');const e=Math.max(...[...a].map(([n,m])=>matrixError(m,b.get(n))));assert.ok(e<.00002);return{from:previous,to:clip.name,max_bone_matrix_error:e};});
 const a=endpoints.get('Idle:start'),b=endpoints.get('Idle:end');report.idle_loop_matrix_error=Math.max(...[...a].map(([n,m])=>matrixError(m,b.get(n))));assert.ok(report.idle_loop_matrix_error<.00002);
 Object.assign(report,{status:'PASS',skeletons:1,bones:21,meshes:1,triangles:source.triangles,materials:1,pose_count:poseCount,impact_contact_error_m:contactError,max_weight_normalization_error:maxWeightError,max_influences:maxInfluences,rigid_glove_vertices:gloves.length,sole_vertices:sole.length,original_runtime_hashes_verified:true,scope:'Babylon NullEngine actual clip playback, CPU skinning and material bindings. GPU appearance and gameplay integration remain untested.'});
}finally{scene.dispose();engine.dispose();}
writeFileSync(file('babylon-validation.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
