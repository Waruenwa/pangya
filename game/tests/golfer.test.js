import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GolferView } from '../scenes/GolferView.js';
import { GolfGame } from '../core/GolfGame.js';
import { previewCommand } from '../systems/ShotPrediction.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';

const character=readFileSync(new URL('../../public/assets/characters/golfer_male_01.glb',import.meta.url));
const club=readFileSync(new URL('../../public/assets/clubs/driver_01.glb',import.meta.url));
const loader=calls=>(url,scene,options)=>{calls.push(url);return LoadAssetContainerAsync(new Uint8Array(url.includes('/characters/')?character:club),scene,options);};
async function fixture(run){
 const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame(),calls=[];
 const view=new GolferView(scene,game.terrain,null,{enabled:true,load:loader(calls)});
 try{assert.equal(await view.ready,'ready');await run({engine,scene,game,view,calls});}
 finally{view.dispose();assert.equal(scene.meshes.length,0);assert.equal(scene.transformNodes.length,0);assert.equal(scene.materials.length,0);scene.dispose();engine.dispose();}
}
function world(point,node){node.computeWorldMatrix(true);return Vector3.TransformCoordinates(point,node.getWorldMatrix());}

test('original Blender GLB, six logical regions, nine materials and no animation match runtime bytes',()=>{
 assert.deepEqual(character,readFileSync(new URL('../../../tools/blender/output/golfer_male_01.glb',import.meta.url)));
 const json=JSON.parse(character.subarray(20,20+character.readUInt32LE(12)).toString());
 assert.equal(json.meshes.length,6);assert.equal(json.materials.length,9);assert.equal(json.animations?.length??0,0);
 assert.ok(json.nodes.some(n=>n.name==='Club_Grip_Anchor'));assert.ok(json.nodes.some(n=>n.name==='Address_Ball_Anchor'));
});
test('actual GLBs import once, batch to seventeen draw meshes and add no render loop',()=>fixture(({engine,scene,view,calls})=>{
 assert.equal(view.character.meshes.length,9);assert.equal(view.club.meshes.length,8);assert.equal(scene.meshes.length,17);
 assert.equal(calls.length,2);assert.equal(engine.activeRenderLoops.length,0);
 for(const m of scene.meshes){assert.equal(m.isPickable,false);assert.equal(m.checkCollisions,false);assert.ok(m.getTotalVertices()>0);}
}));
test('import-axis normalized hand grip, ball anchor and separate Azure face align at every heading',()=>fixture(({game,view})=>{
 for(const aim of [0,.5,-.5,Math.PI/2,Math.PI,-Math.PI/2]){
  const before=game.exportState();view.sync(game.ball,aim);const p=game.ball.position;
  const hand=world(view.character.sockets.Club_Grip_Anchor,view.characterAxis);
  const held=world(view.club.sockets.Socket_Grip_Center,view.attachment);
  const anchor=world(view.character.sockets.Address_Ball_Anchor,view.characterAxis);
  assert.ok(Vector3.Distance(hand,held)<1e-6);assert.ok(Vector3.Distance(anchor,new Vector3(p.x,p.y,p.z))<1e-6);
  const face=world(view.club.sockets.Socket_Face_Center,view.attachment);
  assert.ok(Vector3.Distance(face,anchor)>.3&&Vector3.Distance(face,anchor)<.4);
  assert.deepEqual(game.exportState(),before);assert.ok(view.root.position.x*Math.cos(aim)-view.root.position.z*Math.sin(aim)<-2.4);
 }
}));
test('feet fit supported terrain; stationary caching and Top View preserve ball/shot/collision state',()=>fixture(({game,view})=>{
 for(const [x,z]of [[0,0],[-10,25],[0,65]]){
  Object.assign(game.ball.position,{x,z,y:game.terrain.heightAt(x,z)+game.config.ballRadius});
  view.sync(game.ball,.2);const before=game.exportState(),updates=view.poseUpdates;
  for(let i=0;i<60;i++)view.sync(game.ball,.2);
  assert.equal(view.poseUpdates,updates);view.sync(game.ball,.2,'target');assert.equal(view.root.isEnabled(),false);
  view.sync(game.ball,.2,'behind');assert.equal(view.root.isEnabled(),true);assert.deepEqual(game.exportState(),before);
  for(const name of ['Foot_Near_Anchor','Foot_Far_Anchor']){
   const foot=world(view.character.sockets[name],view.characterAxis);const gap=foot.y-game.terrain.heightAt(foot.x,foot.z);
   assert.ok(Math.abs(gap)<.09,'foot terrain gap '+gap);
  }
 }
}));
test('actual flight freezes golfer at shot origin, then next settled shot repositions it',()=>fixture(({game,view})=>{
 view.sync(game.ball,game.shot.aim);const origin=view.root.position.clone(),rotation=view.root.rotationQuaternion.clone();
 const colliders=game.registry.enabled.map(c=>c.id);game.executeShot(previewCommand(game));
 for(let i=0;i<30;i++){game.advance(1/60);view.sync(game.ball,game.shot.aim);}
 assert.ok(game.ball.moving);assert.deepEqual(view.root.position,origin);assert.deepEqual(view.root.rotationQuaternion,rotation);
 let frames=0;while((game.ball.moving||game.hazardRules.pending)&&frames++<15000){game.advance(1/60);view.sync(game.ball,game.shot.aim,'behind',Boolean(game.hazardRules.pending));}
 assert.ok(!game.ball.moving&&!game.ball.holed);view.sync(game.ball,game.shot.aim);assert.ok(Vector3.Distance(view.root.position,origin)>1);
 assert.deepEqual(game.registry.enabled.map(c=>c.id),colliders);
}));
test('all thirteen club selections and putting keep the same loaded golfer/club resources',()=>fixture(({game,view,calls,scene})=>{
 Object.assign(game.ball.position,{x:0,y:game.terrain.heightAt(0,65)+game.config.ballRadius,z:65});
 assert.equal(game.shot.resolveClub(game.ball),'PT');const meshes=scene.meshes.slice();
 for(const id of game.config.clubSet.clubs.map(c=>c.id)){assert.ok(game.shot.setClub(id,game.ball));view.sync(game.ball,game.shot.aim);}
 assert.equal(calls.length,2);assert.deepEqual(scene.meshes,meshes);assert.equal(view.assets.size,2);
}));
test('missing or malformed character is optional, warned once, never retried per frame and still allows a shot',async()=>{
 for(const corrupt of [false,true]){
  const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame();let calls=0,warnings=0;
  const view=new GolferView(scene,game.terrain,null,{enabled:true,onStatus:()=>warnings++,load:(url,s,o)=>{calls++;return corrupt?LoadAssetContainerAsync(new Uint8Array([1,2,3,4]),s,o):Promise.reject(new Error('404'));}});
  try{assert.equal(await view.ready,'unavailable');assert.match(view.warning,/play continues/);for(let i=0;i<100;i++)view.sync(game.ball,0);assert.equal(calls,1);assert.equal(warnings,1);assert.equal(scene.meshes.length,0);game.executeShot(previewCommand(game));assert.ok(game.ball.moving);}
  finally{view.dispose();scene.dispose();engine.dispose();}
 }
});
test('disposal during asynchronous load releases late container without status callback or duplicate roots',async()=>{
 const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame();let resolve,disposed=0,status=0;
 const pending=new Promise(r=>resolve=r);const view=new GolferView(scene,game.terrain,null,{enabled:true,load:()=>pending,onStatus:()=>status++});
 view.dispose();resolve({dispose(){disposed++;}});assert.equal(await view.ready,'disposed');assert.equal(disposed,1);assert.equal(status,0);assert.equal(scene.transformNodes.length,0);scene.dispose();engine.dispose();
});
