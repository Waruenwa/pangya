import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { SpriteGolferView } from '../scenes/SpriteGolferView.js';
import { SPRITE_CHARACTER as S, spriteViewIndex } from '../config/spriteCharacter.js';
import { GolfGame } from '../core/GolfGame.js';
import { timeToPerfect } from '../systems/ShotGauge.js';
import { previewCommand } from '../systems/ShotPrediction.js';
import { GameEngine } from '../core/GameEngine.js';
import { GolferView } from '../scenes/GolferView.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { readRuntimeAsset } from '../../scripts/lib/runtime-assets.mjs';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';

async function fixture(run, fail=false) {
  const engine=new NullEngine(),scene=new Scene(engine),game=new GolfGame();
  const camera=new FreeCamera('sprite-test-camera',new Vector3(0,5,-12),scene);
  const view=new SpriteGolferView(scene,game.terrain,{enabled:true,textureFactory:(_url,ok,error)=>{
    queueMicrotask(fail?error:ok);return new Texture(null,scene);
  }});
  try { await view.ready; await run({view,game,scene,camera}); }
  finally {view.dispose();camera.dispose();assert.equal(scene.meshes.length,0);assert.equal(scene.materials.length,0);assert.equal(scene.textures.filter(t=>t!==scene.environmentBRDFTexture).length,0);scene.dispose();engine.dispose();}
}
const tick=(view,game,dt)=>{view.updateAnimation(dt,{state:game.shot.state,elapsed:game.shot.elapsed,
  contactTime:timeToPerfect(game.shot.power,game.config)});view.sync(game.ball,game.shot.aim);};

test('transparent atlas has eight complete independent view rows and the declared dimensions',()=>{
  const png=readFileSync(new URL('../../public'+S.url,import.meta.url));
  assert.equal(png.subarray(1,4).toString(),'PNG');
  assert.equal(png.readUInt32BE(16),S.cellWidth*S.columns);
  assert.equal(png.readUInt32BE(20),S.cellHeight*S.views);
  assert.equal(png[25],6,'RGBA alpha channel');
  const used=Object.values(S.clips).flat();assert.deepEqual([...new Set(used)].sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i));
});
test('view selection wraps, preserves handedness and does not chatter around sector boundaries',()=>{
  for(let i=0;i<8;i++)assert.equal(spriteViewIndex(i*Math.PI/4),i);
  assert.equal(spriteViewIndex(Math.PI*2),0);assert.equal(spriteViewIndex(-Math.PI/4),7);
  assert.equal(spriteViewIndex(Math.PI/8+.02,0),0);
  assert.equal(spriteViewIndex(Math.PI/8+.06,0),1);
});
test('sprite anchors its sole on terrain, rotates with aim/camera and hides in target view',()=>fixture(({view,game,camera})=>{
  view.setEnabled(true);
  for(const [x,z]of [[0,0],[-10,25],[0,65]])for(const aim of [0,.7,Math.PI,-Math.PI/2]) {
    Object.assign(game.ball.position,{x,z,y:game.terrain.heightAt(x,z)+game.config.ballRadius});
    const before=game.exportState();view.sync(game.ball,aim);
    assert.equal(view.root.position.y,game.terrain.heightAt(view.position.x,view.position.z));
    assert.deepEqual(game.exportState(),before);assert.equal(view.root.isEnabled(),true);
    const indices=new Set();
    for(let i=0;i<8;i++) {
      const a=aim-i*Math.PI/4;camera.position.set(view.position.x+Math.cos(a)*10,view.position.y+5,view.position.z+Math.sin(a)*10);
      camera.computeWorldMatrix();view.updateView();indices.add(view.viewIndex);
      assert.ok(view.root.rotationQuaternion.asArray().every(Number.isFinite));
      assert.ok(view.texture.uScale>0&&view.texture.vScale>0,'never mirror a right-handed swing');
    }
    assert.equal(indices.size,8);
  }
  view.sync(game.ball,0,'target');assert.equal(view.root.isEnabled(),false);
  view.sync(game.ball,0,'behind');assert.equal(view.root.isEnabled(),true);
}));
test('sprite follows shot events through all six phases without controlling launch or trajectory',()=>fixture(({view,game})=>{
  const baseline=new GolfGame(),old=game.shot.onLaunch;let launches=0;
  const advance=seconds=>{for(let left=seconds;left>1e-9;left-=1/60){const dt=Math.min(left,1/60);game.advance(dt);baseline.advance(dt);tick(view,game,dt);}};
  game.shot.onLaunch=(ball,c,id)=>{old(ball,c,id);launches++;view.captureLaunch(ball,c.aimAngle,id);assert.equal(ball.moving,false);};
  view.sync(game.ball,game.shot.aim);assert.equal(view.animation.phase,'Idle');
  game.press();baseline.press();tick(view,game,0);assert.equal(view.animation.phase,'Address');
  advance(.9);assert.equal(view.animation.phase,'Backswing');
  game.press();baseline.press();tick(view,game,0);
  const perfect=timeToPerfect(game.shot.power,game.config);
  advance(Math.max(0,perfect-.02));
  assert.equal(view.animation.phase,'Downswing');
  assert.equal(game.press(),true);assert.equal(baseline.press(),true);assert.equal(launches,1);assert.equal(view.animation.phase,'Impact');
  assert.equal(view.animation.seconds,2/60);
  const origin=view.root.position.clone();
  for(let i=0;i<600;i++) {game.advance(1/120);baseline.advance(1/120);tick(view,game,1/120);assert.deepEqual(game.exportState(),baseline.exportState());}
  assert.equal(view.animation.phase,'FollowThrough');assert.equal(launches,1);
  assert.deepEqual(view.root.position,origin);
}));
test('sprite failure, reset and disposal do not block gameplay or retain pending resources',async()=>{
  await fixture(({view,game})=>{assert.equal(view.status,'unavailable');view.setEnabled(true);view.sync(game.ball,0);assert.equal(view.root.isEnabled(),false);assert.match(view.warning,/fallback/);assert.equal(game.executeShot(previewCommand(game)),true);},true);
  await fixture(({view,game})=>{view.sync(game.ball,0);view.captureLaunch(game.ball,0,1);view.resetAnimation();assert.equal(view.animation.phase,'Idle');assert.equal(view.animation.following,false);assert.equal(view.captureLaunch(game.ball,0,1),true);});
  const engine=new NullEngine(),scene=new Scene(engine);let complete;
  const view=new SpriteGolferView(scene,new GolfGame().terrain,{enabled:true,textureFactory:(_url,ok)=>{complete=ok;return new Texture(null,scene);}});
  view.dispose();assert.equal(await view.ready,'disposed');complete();assert.equal(scene.meshes.length,0);scene.dispose();engine.dispose();
});
test('mode switching affects visibility only, keeps static fallback, and is restricted to Hole 01',async()=>{
  await fixture(async({view,game,scene})=>{
    const root={enabled:true,setEnabled(v){this.enabled=v;}};
    const adapter=Object.create(GameEngine.prototype);
    Object.assign(adapter,{config:game.config,game,world:{scene},camera:{mode:'behind'},
      golfer:{root,status:'ready',visible:true,variant:'static'},spriteGolfer:view,onUpdate:()=>{},characterMode:'3d'});
    const before=game.exportState();assert.equal(adapter.setCharacterMode('2d'),true);view.sync(game.ball,0);assert.equal(root.enabled,false);assert.equal(view.root.isEnabled(),true);
    assert.equal(adapter.setCharacterMode('3d'),true);assert.equal(root.enabled,true);assert.equal(view.root.isEnabled(),false);
    for(let i=0;i<30;i++)adapter.setCharacterMode(i%2?'2d':'3d');
    assert.deepEqual(game.exportState(),before);assert.equal(scene.meshes.length,2);
    adapter.config={...game.config,holeId:'other-hole'};assert.equal(adapter.setCharacterMode('2d'),false);
  });
});

test('the preserved driver follows the painted hand and true impact point at every heading without mutating shared assets',()=>fixture(async({view,game,scene,camera})=>{
  const classic=new GolferView(scene,game.terrain,null,{enabled:true,characterUrl:V.fallbackUrl,fallbackUrl:null,
    load:(url,s,options)=>LoadAssetContainerAsync(new Uint8Array(readRuntimeAsset(url===V.fallbackUrl?'golfer':'driver').bytes),s,options)});
  try {
    await classic.ready;view.clubSource=()=>classic.club;
    const parents=classic.club.meshes.map(m=>m.parent),mat=classic.club.meshes[0].material;
    for(const aim of [0,.3,1.5,Math.PI,-2,-Math.PI/2]) {
      view.resetAnimation();view.sync(game.ball,aim);view.animation.seek('Impact',2/60);
      camera.computeWorldMatrix();view.updateView();view.clubRoot.computeWorldMatrix(true);
      const grip=Vector3.TransformCoordinates(classic.club.sockets.Socket_Grip_Center,view.clubRoot.getWorldMatrix());
      const face=Vector3.TransformCoordinates(classic.club.sockets.Socket_Face_Center,view.clubRoot.getWorldMatrix());
      const target=new Vector3(game.ball.position.x,game.ball.position.y,game.ball.position.z).subtract(view.forward.scale(game.config.ballRadius));
      assert.ok(Vector3.Distance(grip,view.clubHand)<1e-5);
      assert.ok(Vector3.Distance(face,target)<1e-5);
      assert.deepEqual(classic.club.meshes.map(m=>m.parent),parents);
    }
    assert.equal(view.clubMeshes.length,8);view.dispose();
    assert.equal(classic.club.meshes[0].isDisposed(),false);assert.ok(scene.materials.includes(mat));
  } finally {classic.dispose();}
}));
