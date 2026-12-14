import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { AimTargetView } from '../scenes/AimTargetView.js';

function fixture(run) {
  const engine=new NullEngine(),scene=new Scene(engine),view=new AimTargetView(scene,{heightAt:(x,z)=>.01*x+.02*z},.22,new Mesh('guidance',scene));
  const ball={position:{x:3,y:.25,z:4},moving:false,holed:false};
  try{run(view,ball,scene);}finally{view.dispose();assert.equal(scene.meshes.length,0);scene.dispose();engine.dispose();}
}
test('aim reference remains on heading while contact preserves exact wind-displaced prediction',()=>fixture((view,ball)=>{
 const aim=.4,prediction={kind:'landing',distance:50,position:{x:28,y:1.4,z:46}};
 const before=structuredClone({ball,prediction});view.update(ball,aim,prediction,50,'behind');
 const ref=view.referencePosition,p=ball.position;
 assert.ok(Math.abs((ref.x-p.x)*Math.cos(aim)-(ref.z-p.z)*Math.sin(aim))<1e-10);
 assert.ok(Math.abs(Math.hypot(ref.x-p.x,ref.z-p.z)-50)<1e-10);
 assert.deepEqual(view.predictionPosition,prediction.position);assert.deepEqual({ball,prediction},before);
 assert.equal(view.labels.items.length,1);assert.equal(view.labels.items[0].role,'reference');assert.equal(view.labels.items[0].text,'Land ≈ 50.0 m');
 assert.equal(view.labels.items[0].position.x,prediction.position.x);
 assert.equal(view.labels.items[0].position.z,prediction.position.z);
 // Both modes originate their continuous green direction line at the ball.
 const line=view.positions.slice(64*3*12,64*4*12);
 assert.ok(Math.abs((line[0]+line[3])/2)<1e-8);
 assert.ok(Math.abs((line[2]+line[5])/2)<1e-8);
 assert.ok(Math.abs(line[line.length-1]-50)<1e-5);
 assert.ok(view.colors[64*3*16+1]>.9);

}));
test('top line, pin and reference are terrain-relative and reuse both meshes across changes',()=>fixture((view,ball,scene)=>{
 const hole={x:0,z:70},mesh=view.mesh,labels=view.labels.mesh;
 for(const distance of [4,30,90,170]){
  view.update(ball,.2,{kind:'landing',distance,position:{x:10,y:2,z:distance}},distance,'target',hole);
  assert.strictEqual(view.mesh,mesh);assert.strictEqual(view.labels.mesh,labels);assert.equal(scene.meshes.length,2);
  assert.equal(view.labels.items.length,2);assert.equal(view.labels.items[1].role,'pin');
  const line=view.positions.slice(64*3*12,64*4*12);assert.ok(Math.abs(line[line.length-1]-line[2])>1);
  assert.ok(view.referencePosition.y>=.01*view.referencePosition.x+.02*view.referencePosition.z);
 }
}));
test('putting keeps only the essential range numeral; unavailable fallback invalidates geometry',()=>fixture((view,ball)=>{
 view.update(ball,0,{kind:'roll',distance:5,position:{x:3,y:.43,z:9}},5);
 assert.equal(view.labels.items.length,1);assert.equal(view.labels.items[0].text,'5.0 m');assert.deepEqual(view.predictionPosition,{x:3,y:.43,z:9});
 view.update(ball,0,null,10);const first=view.referencePosition.z;
 view.update(ball,0,null,20);assert.equal(view.referencePosition.z-first,10);
 ball.moving=true;view.update(ball,0,null,20);assert.equal(view.mesh.isEnabled(),false);assert.equal(view.labels.items.length,0);
 ball.moving=false;ball.holed=true;view.update(ball,0,null,20);assert.equal(view.mesh.isEnabled(),false);
}));

test('putt ending at the cup omits redundant world text and duplicate pin ring',()=>fixture((view,ball)=>{
 const prediction={kind:'roll',distance:5,position:{x:3,y:.43,z:9}};
 view.update(ball,0,prediction,5,'target',{x:3,z:9});
 assert.equal(view.labels.items.length,0);assert.deepEqual(view.predictionPosition,prediction.position);
 const pinRing=view.positions.slice(64*2*12,64*3*12);
 for(let i=3;i<pinRing.length;i+=3)assert.deepEqual([...pinRing.slice(i,i+3)],[...pinRing.slice(0,3)]);
}));

test('behind view raises the pin above the carry label on a straight drive', () => fixture((view, ball) => {
  view.showPinBeacon = true;
  view.update(ball, 0, {kind:'landing', distance:210, position:{x:3,y:5,z:214}}, 210, 'behind', {x:3,z:396});
  const [carry, pin] = view.labels.items;
  assert.equal(pin.role, 'pin');
  assert.equal(carry.role, 'reference');
  assert.ok(pin.offsetY - carry.offsetY >= 30);
}));
