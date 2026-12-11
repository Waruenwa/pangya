import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GolferView } from '../scenes/GolferView.js';
import { GolfGame } from '../core/GolfGame.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { timeToPerfect } from '../systems/ShotGauge.js';
import { previewCommand } from '../systems/ShotPrediction.js';
import { readRuntimeAsset } from '../../scripts/lib/runtime-assets.mjs';

const candidate = readFileSync(new URL('../../public' + V.url, import.meta.url));
const contract = JSON.parse(readFileSync(new URL('../../tools/blender/characters/aster_vale/rebuilt/integration-contract.json', import.meta.url)));
const source = readFileSync(new URL('../../tools/blender/characters/aster_vale/rebuilt/aster-rebuilt.glb', import.meta.url));
const validation = JSON.parse(readFileSync(new URL('../../tools/blender/characters/aster_vale/rebuilt/babylon-validation.json', import.meta.url)));
const putterBytes = readFileSync(new URL('../../public/assets/clubs/putter_01.glb', import.meta.url));
const staticBytes = readRuntimeAsset('golfer').bytes, clubBytes = readRuntimeAsset('driver').bytes;
const loadAsset = (url,scene,options) => LoadAssetContainerAsync(new Uint8Array(url === V.url ? candidate : url === V.fallbackUrl ? staticBytes : url.endsWith('putter_01.glb') ? putterBytes : clubBytes), scene, options);
async function fixture(run, options={}) {
 const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame(),calls=[];
 const view=new GolferView(scene,game.terrain,null,{enabled:true,load:(url,s,o)=>{calls.push(url);return (options.load ?? loadAsset)(url,s,o);}});
 try { await view.ready;await run({engine,scene,game,view,calls}); }
 finally { view.dispose();assert.equal(scene.meshes.length,0);assert.equal(scene.transformNodes.length,0);assert.equal(scene.skeletons.length,0);assert.equal(scene.animationGroups.length,0);assert.equal(scene.materials.length,0);assert.equal(scene.textures.filter(t=>t!==scene.environmentBRDFTexture).length,0);scene.dispose();engine.dispose(); }
}
const world = (p,node) => { node.computeWorldMatrix(true);return Vector3.TransformCoordinates(p,node.getWorldMatrix()); };
const tick=(view,game,dt)=>view.updateAnimation(dt,{state:game.shot.state,elapsed:game.shot.elapsed,contactTime:timeToPerfect(game.shot.power,game.config)});

test('rebuilt runtime Aster matches its validated new mesh and retargeted rig',()=>{
 assert.deepEqual(A.driverFitting,contract.driver_fitting_matrix_blender_rows);
 assert.deepEqual(candidate,source);assert.equal(createHash('sha256').update(candidate).digest('hex'),A.sha256);
 assert.equal(validation.status,'PASS');assert.equal(validation.candidate_sha256,A.sha256);
 const gltf=JSON.parse(candidate.subarray(20,20+candidate.readUInt32LE(12)));
 assert.equal(gltf.skins.length,1);assert.equal(gltf.skins[0].joints.length,21);
 const triangles=gltf.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+gltf.accessors[p.indices].count/3,0);
 assert.ok(triangles<25000,'rebuilt character stays within the mobile geometry budget');
 assert.equal(gltf.materials.length,1,'new component details share one runtime material');
 assert.deepEqual(gltf.animations.map(a=>a.name).sort(),Object.keys(A.durations).sort());
});
test('Aster retains its skin, original hierarchy, flight/putt groups, socket and textures; only static club is batched',()=>fixture(({engine,scene,view,calls})=>{
 assert.equal(view.status,'ready');assert.equal(view.variant,'animated');assert.equal(view.warning,null);
 assert.equal(scene.skeletons.length,1);assert.equal(scene.animationGroups.length,Object.keys(A.durations).length);assert.equal(view.character.meshes.length,1);
 assert.equal(view.character.meshes[0].skeleton,view.character.skeleton);assert.ok(view.character.meshes[0].material.albedoTexture);
 assert.ok(view.socket.parent.name==='hand.R');assert.equal(view.attachment.parent,view.socket);assert.equal(view.club.meshes.length,8);
 assert.equal(calls.length,2);assert.equal(engine.activeRenderLoops.length,0);
 for(const mesh of view.meshes){assert.equal(mesh.isPickable,false);assert.equal(mesh.checkCollisions,false);}
}));
test('validated driver fitting follows socket and exact impact surface at every aim angle',()=>fixture(({game,view})=>{
 for(const aim of [0,.5,-.5,Math.PI/2,Math.PI,-Math.PI/2]) {
  const before=game.exportState();view.sync(game.ball,aim);view.animation.seek('Impact',A.contactSeconds);
  const held=world(view.club.sockets.Socket_Grip_Center,view.attachment);view.socket.computeWorldMatrix(true);
  assert.ok(Vector3.Distance(held,view.socket.getAbsolutePosition())<1e-5,'driver grip socket mismatch');
  const actualFace=world(view.club.sockets.Socket_Face_Center,view.attachment);
  const expected=new Vector3(game.ball.position.x,game.ball.position.y,game.ball.position.z).subtract(view.forward.scale(game.config.ballRadius));
  assert.ok(Vector3.Distance(actualFace,expected)<1e-5,'driver contact '+Vector3.Distance(actualFace,expected));
  assert.deepEqual(game.exportState(),before);
 }
}));
test('all six phases follow gauge intent; authoritative shot launches immediately once at contact',()=>fixture(({game,view})=>{
 view.sync(game.ball,game.shot.aim);const original=game.shot.onLaunch;let launches=0;
 game.shot.onLaunch=(ball,command,id)=>{original(ball,command,id);launches++;view.captureLaunch(ball,command.aimAngle,id);};
 assert.equal(view.animation.phase,'Idle');game.press();game.advance(.25);tick(view,game,.25);assert.equal(view.animation.phase,'Address');
 for(let i=0;i<70;i++){game.advance(1/60);tick(view,game,1/60);}assert.equal(view.animation.phase,'Backswing');
 game.press();const perfect=timeToPerfect(game.shot.power,game.config);
 for(let i=0;i<Math.floor((perfect-.1)*120);i++){game.advance(1/120);tick(view,game,1/120);}assert.equal(view.animation.phase,'Downswing');
 assert.equal(game.press(),true);assert.equal(game.ball.moving,true);assert.equal(game.shot.strokes,1);assert.equal(launches,1);
 assert.equal(view.animation.phase,'Impact');assert.equal(view.animation.seconds,A.contactSeconds);
 const command=game.shot.lastCommand;assert.equal(game.executeShot(command),false);assert.equal(game.press(),false);assert.equal(view.captureLaunch(game.ball,command.aimAngle,1),false);
 for(let i=0;i<10;i++){game.advance(1/60);tick(view,game,1/60);}assert.equal(view.animation.phase,'FollowThrough');assert.equal(launches,1);
}));
test('physics, shot commands and ball trajectories are identical with the animated presentation attached',()=>fixture(({game,view})=>{
 const baseline=new GolfGame(),command=previewCommand(game),original=game.shot.onLaunch;
 game.shot.onLaunch=(ball,c,id)=>{original(ball,c,id);view.captureLaunch(ball,c.aimAngle,id);};
 assert.equal(game.executeShot(command),true);assert.equal(baseline.executeShot(command),true);
 for(let i=0;i<600;i++){game.advance(1/120);baseline.advance(1/120);tick(view,game,1/120);view.sync(game.ball,game.shot.aim);assert.deepEqual(game.exportState(),baseline.exportState());}
}));
test('cancellation, reset, early commits, repeated shots, target view and every club remain safe',()=>fixture(({game,view,calls})=>{
 view.sync(game.ball,0);game.press();game.advance(.1);tick(view,game,.1);game.shot.cancelGauge();tick(view,game,1/60);
 for(let i=0;i<30;i++)tick(view,game,1/60);assert.equal(view.animation.phase,'Idle');
 const old=game.shot.onLaunch;game.shot.onLaunch=(ball,c,id)=>{old(ball,c,id);view.captureLaunch(ball,c.aimAngle,id);};
 // Three immediate inputs must still launch, even with no preparation time.
 game.press();game.press();assert.equal(game.press(),true);assert.equal(view.animation.phase,'Impact');assert.equal(game.shot.strokes,1);
 const origin=view.root.position.clone();for(let i=0;i<20;i++){game.advance(1/60);tick(view,game,1/60);view.sync(game.ball,game.shot.aim);}assert.deepEqual(view.root.position,origin);
 game.reset();view.resetAnimation();tick(view,game,0);view.sync(game.ball,0);assert.equal(view.animation.phase,'Idle');
 view.sync(game.ball,0,'target');assert.equal(view.root.isEnabled(),false);view.sync(game.ball,0,'behind');assert.equal(view.root.isEnabled(),true);
 Object.assign(game.ball.position,{x:0,z:game.config.hole.z-5,y:game.terrain.heightAt(0,game.config.hole.z-5)+game.config.ballRadius});
 for(const id of game.config.clubSet.clubs.map(c=>c.id)){assert.ok(game.setClub(id));view.sync(game.ball,game.shot.aim,'behind',false,game.snapshot().clubVisualId);}
 assert.equal(calls.length,3);assert.equal(view.assets.size,3);
 game.executeShot(previewCommand(game));assert.equal(view.animation.phase,'Impact');assert.equal(game.shot.strokes,1);
}));
test('skinned feet remain planted through the swing on flat and sloped terrain, without changing ball position',()=>fixture(({game,view})=>{
 const mesh=view.character.meshes[0],nodes=new Map(view.character.skeleton.bones.map(b=>[b.name,b.getTransformNode()]));
 for(const [x,z]of [[0,0],[-10,25],[0,65]]){
  Object.assign(game.ball.position,{x,z,y:game.terrain.heightAt(x,z)+game.config.ballRadius});view.sync(game.ball,.2);view.animation.seek('Idle',0);
  const before=game.exportState(),feet=new Map(['foot.R','foot.L'].map(n=>{const node=nodes.get(n);node.computeWorldMatrix(true);return[n,node.getAbsolutePosition().clone()];}));
  for(const name of ['Backswing','Downswing','Impact'])for(const t of [0,.25,.5,.75,1]){
   view.animation.seek(name,A.durations[name]*t);for(const [n,p]of feet){const node=nodes.get(n);node.computeWorldMatrix(true);assert.ok(Vector3.Distance(node.getAbsolutePosition(),p)<1e-5);}
  }
  const base=mesh.getVerticesData('position'),mw=mesh.computeWorldMatrix(true);const gaps=[];
  for(let i=0;i<base.length;i+=3)if(base[i+1]<.03){const p=Vector3.TransformCoordinates(Vector3.FromArray(base,i),mw);gaps.push(p.y-game.terrain.heightAt(p.x,p.z));}
  assert.ok(Math.min(...gaps)>-.15&&Math.max(...gaps)<.18,'terrain sole gaps '+[Math.min(...gaps),Math.max(...gaps)]);
  assert.deepEqual(game.exportState(),before);
 }
}));
test('missing, corrupt or invalid animated rig falls back once to the preserved static golfer',async()=>{
 for(const kind of ['missing','corrupt','invalid'])await fixture(async({view,calls,game,scene})=>{
  assert.equal(view.status,'ready');assert.equal(view.variant,'static');assert.match(view.warning,/classic golfer/);assert.equal(scene.skeletons.length,0);assert.equal(scene.animationGroups.length,0);
  for(let i=0;i<120;i++)view.sync(game.ball,0);assert.deepEqual(calls,[V.url,V.fallbackUrl,'/assets/clubs/driver_01.glb']);
  assert.equal(game.executeShot(previewCommand(game)),true);
 },{load:async(url,s,o)=>{
  if(url!==V.url)return loadAsset(url,s,o);
  if(kind==='missing')throw new Error('404');if(kind==='corrupt')return LoadAssetContainerAsync(new Uint8Array([1,2,3,4]),s,o);
  const asset=await loadAsset(url,s,o);asset.animationGroups.pop().dispose();return asset;
 }});
});
test('late animated load after disposal releases skin, textures and groups without callbacks',async()=>{
 const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame();let release,status=0;
 const wait=new Promise(r=>release=r);const view=new GolferView(scene,game.terrain,null,{enabled:true,load:async(url,s,o)=>{await wait;return loadAsset(url,s,o);},onStatus:()=>status++});
 view.dispose();release();assert.equal(await view.ready,'disposed');assert.equal(status,0);assert.equal(scene.meshes.length,0);assert.equal(scene.skeletons.length,0);assert.equal(scene.animationGroups.length,0);assert.equal(scene.textures.filter(t=>t!==scene.environmentBRDFTexture).length,0);scene.dispose();engine.dispose();
});

test('a settled short putt can immediately start a second shot before the first follow-through finishes',()=>fixture(({game,view})=>{
 Object.assign(game.ball.position,{x:0,z:game.config.hole.z-5,y:game.terrain.heightAt(0,game.config.hole.z-5)+game.config.ballRadius});
 const original=game.shot.onLaunch;game.shot.onLaunch=(ball,c,id)=>{original(ball,c,id);view.captureLaunch(ball,c.aimAngle,id);};
 view.sync(game.ball,game.shot.aim);const first=view.root.position.clone();
 assert.equal(game.executeShot({...previewCommand(game),power:0}),true);
 let frames=0;while(game.ball.moving&&frames++<1000){game.advance(1/120);tick(view,game,1/120);view.sync(game.ball,game.shot.aim);}
 assert.ok(frames<120,'short putt should stop before follow-through ends');assert.equal(game.shot.state,'IDLE');assert.equal(view.animation.following,true);
 assert.deepEqual(view.root.position,first);
 assert.equal(game.executeShot({...previewCommand(game),power:0}),true);assert.equal(game.shot.strokes,2);assert.equal(view.animation.phase,'Impact');
 assert.ok(Vector3.Distance(view.root.position,first)>.001,'second launch must capture the new lie');
}));

test('a slow asset import catches up to an accepted shot without replaying or moving its origin',async()=>{
 const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame();let release;const waiting=new Promise(r=>release=r);
 const view=new GolferView(scene,game.terrain,null,{enabled:true,load:async(url,s,o)=>{if(url===V.url)await waiting;return loadAsset(url,s,o);}});
 try {
  const original=game.shot.onLaunch;let launches=0;game.shot.onLaunch=(ball,c,id)=>{original(ball,c,id);launches++;view.captureLaunch(ball,c.aimAngle,id);};
  assert.equal(game.executeShot(previewCommand(game)),true);const origin=view.root.position.clone();
  for(let i=0;i<60;i++){game.advance(1/120);tick(view,game,1/120);view.sync(game.ball,game.shot.aim);}
  assert.equal(view.status,'loading');release();assert.equal(await view.ready,'ready');assert.equal(view.variant,'animated');assert.equal(view.animation.phase,'FollowThrough');
  assert.deepEqual(view.root.position.asArray(),origin.asArray());assert.equal(launches,1);assert.equal(game.shot.strokes,1);assert.equal(game.ball.moving,true);
 } finally {release();view.dispose();assert.equal(scene.skeletons.length,0);assert.equal(scene.animationGroups.length,0);scene.dispose();engine.dispose();}
});

test('a new preparation blends from an interrupted follow-through without a pose jump or delayed contact',()=>fixture(({view,game})=>{
 view.sync(game.ball,0);
 const animation=view.animation;
 animation.seek('FollowThrough',.7);animation.following=true;animation.state='BALL_MOVING';
 const nodes=animation.targets;
 const before=nodes.map(n=>({p:n.position.clone(),q:n.rotationQuaternion?.clone()}));
 const state=game.exportState();
 animation.update(0,{state:'POWER',elapsed:0});
 assert.equal(animation.phase,'Address');assert.ok(animation.transition);
 nodes.forEach((n,i)=>{
  assert.ok(Vector3.Distance(n.position,before[i].p)<1e-7);
  if(before[i].q)assert.ok(Math.abs(Math.abs(n.rotationQuaternion.dot(before[i].q))-1)<1e-6);
 });
 animation.update(.08,{state:'POWER',elapsed:.08});
 animation.update(.08,{state:'POWER',elapsed:.16});assert.equal(animation.transition,null);
 const blended=nodes.map(n=>({p:n.position.clone(),q:n.rotationQuaternion?.clone()}));
 animation.seek('Address',.16);
 nodes.forEach((n,i)=>{
  assert.ok(Vector3.Distance(n.position,blended[i].p)<1e-7);
  if(blended[i].q)assert.ok(Math.abs(Math.abs(n.rotationQuaternion.dot(blended[i].q))-1)<1e-6);
 });
 animation.seek('Idle',0);animation.state='IDLE';animation.update(0,{state:'POWER',elapsed:0});
 assert.ok(animation.transition);animation.launch(42);
 assert.equal(animation.transition,null);assert.equal(animation.phase,'Impact');assert.equal(animation.seconds,A.contactSeconds);
 assert.deepEqual(game.exportState(),state);
}));

test('putting uses a blade head and a planted short stroke without moving gameplay state',()=>fixture(async({view,game})=>{
 Object.assign(game.ball.position,{x:0,z:game.config.hole.z-5,y:game.terrain.heightAt(0,game.config.hole.z-5)+game.config.ballRadius});
 await view.setClubVisual('azure-putter');
 view.updateAnimation(0,{state:'IDLE',putting:true});
 view.animation.transition=null;view.animation.seek('PuttImpact',0);
 view.sync(game.ball,0,'behind',false,'azure-putter');
 assert.equal(view.clubUrl,'/assets/clubs/putter_01.glb');
 assert.ok(view.club.meshes.some(m=>m.material.name.includes('Putter_brushed_steel')));
 const before=game.exportState(),nodes=new Map(view.character.skeleton.bones.map(b=>[b.name,b.getTransformNode()]));
 const feet=['foot.R','foot.L'].map(n=>world(Vector3.Zero(),nodes.get(n)));
 const contact=world(view.club.sockets.Socket_Face_Center,view.attachment);
 const expected=new Vector3(game.ball.position.x,game.ball.position.y,game.ball.position.z).subtract(view.forward.scale(game.config.ballRadius));
 assert.ok(Vector3.Distance(contact,expected)<.015,'putter face rests at the ball: '+Vector3.Distance(contact,expected));
 for(const name of ['PuttBackswing','PuttImpact','PuttFollowThrough'])for(const t of [0,.25,.5,.75,1]){
  view.animation.seek(name,A.durations[name]*t);
  const face=world(view.club.sockets.Socket_Face_Center,view.attachment);
  assert.ok(Vector3.Distance(face,contact)<1.5,'short putt arc stays near ball');
  ['foot.R','foot.L'].forEach((n,i)=>assert.ok(Vector3.Distance(world(Vector3.Zero(),nodes.get(n)),feet[i])<1e-5));
  for(const n of ['hand.R','hand.L'])assert.ok(world(Vector3.Zero(),nodes.get(n)).y<world(Vector3.Zero(),nodes.get('chest')).y,'hands stay below chest');
 }
 view.animation.putting=true;view.animation.launch(999);
 assert.equal(view.animation.phase,'PuttImpact');
 view.animation.update(.2,{state:'BALL_MOVING',putting:true});
 assert.equal(view.animation.phase,'PuttFollowThrough');
 assert.deepEqual(game.exportState(),before,'presentation cannot change shot or physics state');
}));
