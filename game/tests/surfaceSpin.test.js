import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG as C } from './fixtures/clover-v1.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { PhysicsSystem, createBallState } from '../systems/PhysicsSystem.js';
import { ShotSystem } from '../systems/ShotSystem.js';
import { ballLieAt } from '../systems/BallLie.js';
import { GolfGame } from '../core/GolfGame.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { spinEnergy, transferSpin } from '../physics/SpinContact.js';
const close=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const command=overrides=>({version:1,clubId:'iron',power:.5,accuracy:0,aimAngle:0,spin:{vertical:0,horizontal:0},...overrides});
function fixture(type='fairway', dx=0,dz=0,config={}) {
 const c={...C,terrain:FLAT_TERRAIN,hole:{x:1e6,z:1e6},...config};const l=Math.hypot(dx,1,dz);
 const terrain={heightAt:(x,z)=>x*dx+z*dz,normalAt:()=>({x:-dx/l,y:1/l,z:-dz/l}),
   surfaceAt:typeof type==='function'?type:()=>type,propertiesAt(x,z){return c.surfaces[this.surfaceAt(x,z)];}};
 const physics=new PhysicsSystem(c,terrain,new CollisionSystem(new ObstacleRegistry([]))),ball=createBallState(c);
 ball.position.y=terrainContact(terrain,ball.position,c.ballRadius).centerHeight;ball.moving=true;
 const shot=new ShotSystem(c,terrain);
 return {c,terrain,physics,ball,shot};
}
const tick=(f,n=1)=>{for(let i=0;i<n;i++)f.physics.step(f.ball,f.c.fixedStep);return f.ball;};
function settle(f){for(let i=0;i<14400&&f.ball.moving;i++)tick(f);assert.equal(f.ball.moving,false);return f.ball;}
const energy=(b,c)=>.5*(b.velocity.x**2+b.velocity.y**2+b.velocity.z**2)+spinEnergy(b.spin,c);

test('all five central materials define finite independent traction, hold, spin and lie properties',()=>{
 for(const m of Object.values(C.surfaces))for(const key of ['rolling','staticFriction','dynamicFriction','restitution','landingRetention','spinGrip','spinRetention','spinDecay','shotPower','shotAccuracy'])assert.ok(Number.isFinite(m[key])&&m[key]>=0,key);
 assert.ok(C.surfaces.rough.rolling>C.surfaces.fairway.rolling);assert.ok(C.surfaces.bunker.rolling>C.surfaces.rough.rolling);
 assert.ok(C.surfaces.bunker.spinDecay>C.surfaces.rough.spinDecay);assert.ok(C.surfaces.rough.spinDecay>C.surfaces.fairway.spinDecay);
});

test('surface impact and rollout are measured in real simulation: bunker loses more energy than fairway',()=>{
 const run=type=>{const f=fixture(type);Object.assign(f.ball.velocity,{y:-8,z:5});f.physics.resolveGround(f.ball);const bounce=f.ball.velocity.y;const impactSpeed=Math.hypot(...Object.values(f.ball.velocity));settle(f);return {bounce,impactSpeed,distance:f.ball.position.z};};
 const fair=run('fairway'),sand=run('bunker'),rough=run('rough'),green=run('green'),tee=run('tee');
 assert.ok(sand.bounce<rough.bounce&&rough.bounce<fair.bounce);assert.ok(sand.impactSpeed>0&&sand.impactSpeed<fair.impactSpeed);
 assert.ok(sand.distance<rough.distance&&rough.distance<fair.distance);assert.ok(green.distance>fair.distance);assert.ok(tee.distance>fair.distance);
});

test('topspin increases rollout while sustained backspin brakes and can reverse a slow roll',()=>{
 const run=vertical=>{const f=fixture();f.ball.velocity.z=1;f.ball.spin.vertical=vertical;let peak=0,reversed=false;
 for(let i=0;i<2400&&f.ball.moving;i++){tick(f);peak=Math.max(peak,f.ball.position.z);reversed ||= f.ball.velocity.z<-.05;}assert.equal(f.ball.moving,false);return {z:f.ball.position.z,peak,reversed};};
 const top=run(1),flat=run(0),back=run(-1);assert.ok(top.z>flat.z);assert.ok(back.z<flat.z);assert.equal(back.reversed,true);assert.ok(back.z<back.peak);
});

test('left/right ground sidespin deflect symmetrically with a finite rotational energy budget',()=>{
 const run=horizontal=>{const f=fixture();f.ball.velocity.z=4;f.ball.spin.horizontal=horizontal;const initial=energy(f.ball,f.c);tick(f,120);assert.ok(energy(f.ball,f.c)<initial);return f.ball;};
 const left=run(-1),right=run(1);assert.ok(left.position.x<0&&right.position.x>0);close(left.position.x,-right.position.x);close(left.position.z,right.position.z);
});

test('ground spin decay follows the material rate when coupling is isolated',()=>{
 for(const type of Object.keys(C.surfaces)){
  const f=fixture(type,0,0,{spin:{...C.spin,groundCoupling:0,sideGroundCoupling:0}});f.ball.velocity.z=10;f.ball.spin={vertical:.6,horizontal:-.8};tick(f,120);
  const decay=Math.exp(-C.spin.groundDecay*C.surfaces[type].spinDecay);close(f.ball.spin.vertical,.6*decay);close(f.ball.spin.horizontal,-.8*decay);
 }
});

test('contact spin transfer never creates total kinetic plus mapped spin energy',()=>{
 for(const type of Object.keys(C.surfaces))for(const vertical of [-1,1]){
  const f=fixture(type);Object.assign(f.ball.velocity,{x:1,y:-8,z:5});f.ball.spin={vertical,horizontal:.7};let before=energy(f.ball,f.c);
  f.physics.resolveGround(f.ball);assert.ok(energy(f.ball,f.c)<=before+1e-8);
  f.ball.velocity.y=0;f.ball.motionState='ROLLING';
  for(let i=0;i<1000&&f.ball.moving;i++){before=energy(f.ball,f.c);tick(f);assert.ok(energy(f.ball,f.c)<=before+1e-8);}
 }
 // A deliberately enormous requested impulse is still bounded by the reservoir.
 const f=fixture();f.ball.spin.vertical=1;const before=energy(f.ball,f.c);transferSpin(f.ball,{x:0,y:1,z:0},f.c,1e6,1e6,1e6);assert.ok(energy(f.ball,f.c)<=before+1e-7);
});

test('lie selects actual contact material and applies power once plus deterministic timing spread',()=>{
 for(const type of ['tee','fairway','rough','green','bunker']){
  const f=fixture(type);f.ball.moving=false;f.shot.launch(f.ball,command({accuracy:.5}),{x:0,z:0});
  close(Math.hypot(...Object.values(f.ball.velocity)),15.5*C.surfaces[type].shotPower);
  close(Math.atan2(f.ball.heading.x,f.ball.heading.z),.5*C.accuracySpread*C.surfaces[type].shotAccuracy);
 }
 const f=fixture(x=>x<0?'fairway':'rough',.2);f.ball.position.x=-.02;f.ball.position.y=terrainContact(f.terrain,f.ball.position,C.ballRadius).centerHeight;
 assert.equal(f.terrain.surfaceAt(f.ball.position.x,0),'fairway');assert.equal(ballLieAt(f.terrain,f.ball.position,C.ballRadius).surface,'rough');
 f.ball.moving=false;f.shot.launch(f.ball,command(),{x:0,z:0});close(Math.hypot(...Object.values(f.ball.velocity)),15.5*.8);
});

for(const [from,to] of [['fairway','rough'],['rough','fairway'],['fairway','green'],['fairway','bunker'],['bunker','rough'],['green','fairway']])test(`${from} to ${to} on a slope changes force without resetting velocity`,()=>{
 const f=fixture(x=>x<0?from:to,.08);f.ball.position.x=-.04;f.ball.position.y=terrainContact(f.terrain,f.ball.position,C.ballRadius).centerHeight;Object.assign(f.ball.velocity,{x:5,y:.4,z:0});
 assert.equal(ballLieAt(f.terrain,f.ball.position,C.ballRadius).surface,from);const before={...f.ball.velocity};tick(f);
 assert.equal(ballLieAt(f.terrain,f.ball.position,C.ballRadius).surface,to);assert.ok(f.ball.velocity.x>4.8);assert.ok(Math.hypot(f.ball.velocity.x-before.x,f.ball.velocity.y-before.y)<.15);
 const first=f.ball.velocity.x;tick(f);assert.ok(f.ball.velocity.x<first);assert.ok(terrainContact(f.terrain,f.ball.position,C.ballRadius).gap>=-1e-8);
});

test('actual putter on a sloping green handles uphill, downhill and side break without jumping',()=>{
 const run=(dx,dz)=>{const f=fixture('green',dx,dz);f.ball.moving=false;assert.equal(f.shot.launch(f.ball,command({clubId:'putter',power:.5}),{x:0,z:0}),true);
 for(let i=0;i<120;i++){tick(f);close(terrainContact(f.terrain,f.ball.position,C.ballRadius).gap,0);assert.equal(f.ball.motionState,'ROLLING');}return f.ball;};
 const up=run(0,.12),down=run(0,-.12),side=run(.1,0),flat=run(0,0);
 assert.ok(up.velocity.z<flat.velocity.z);assert.ok(down.velocity.z>flat.velocity.z);assert.ok(down.velocity.z>3.1);assert.ok(side.position.x<-.1);
});

test('short/long putts, overshoot and multiple actual green putts preserve cup capture',()=>{
 const g=new GolfGame({...C,wind:{...C.wind,enabled:false}});g.ball.position.z=65;g.ball.position.y=terrainContact(g.terrain,g.ball.position,C.ballRadius).centerHeight;
 g.executeShot(command({clubId:'putter',power:.12}));for(let i=0;i<7200&&g.ball.moving;i++)g.advance(C.fixedStep);assert.equal(g.ball.holed,false);assert.ok(g.ball.position.z<69);
 g.resetAim();const d=g.snapshot().distance,speed=Math.sqrt(2*C.rollingFriction*C.surfaces.green.rolling*d);
 g.executeShot(command({clubId:'putter',power:(speed-C.minPuttSpeed)/(C.maxPuttSpeed-C.minPuttSpeed),aimAngle:g.shot.aim}));for(let i=0;i<7200&&g.ball.moving;i++)g.advance(C.fixedStep);
 assert.equal(g.ball.holed,true);assert.equal(g.shot.strokes,2);
 const fast=new GolfGame({...C,cup:{...C.cup,flagstickEnabled:false}});fast.ball.position.z=69;fast.executeShot(command({clubId:'putter',power:1}));fast.advance(.1);fast.advance(.1);fast.advance(.1);assert.ok(fast.ball.position.z>70&&!fast.ball.holed);
 const short=fixture('green'),long=fixture('green');for(const [f,p] of [[short,.1],[long,.9]]){f.ball.moving=false;f.shot.launch(f.ball,command({clubId:'putter',power:p}),{x:0,z:0});settle(f);}assert.ok(long.ball.position.z>short.ball.position.z*5);
});

test('static grip prevents jitter, allows steep restart and settles strong spin without infinite rolling',()=>{
 const gentle=fixture('green',.03,.02);gentle.ball.velocity.z=.2;settle(gentle);const before=structuredClone(gentle.ball);tick(gentle,2400);assert.deepEqual(gentle.ball,before);
 const steep=fixture('fairway',.4,0);steep.ball.moving=false;tick(steep,120);assert.equal(steep.ball.moving,true);assert.ok(steep.ball.velocity.x<0);
 for(const type of Object.keys(C.surfaces)){const f=fixture(type);f.ball.velocity.z=5;f.ball.spin={vertical:1,horizontal:1};settle(f);assert.equal(f.ball.motionState,'RESTING');assert.deepEqual(f.ball.spin,{vertical:0,horizontal:0});}
});

test('snapshot lie updates after movement and reset without storing a second lie state on the ball',()=>{
 const g=new GolfGame(C);assert.equal(g.snapshot().lie.surface,'tee');Object.assign(g.ball.position,{x:-11,z:48});g.ball.position.y=terrainContact(g.terrain,g.ball.position,C.ballRadius).centerHeight;
 assert.equal(g.snapshot().lie.surface,'bunker');assert.equal(g.snapshot().lie.powerModifier,.6);assert.equal(g.snapshot().lie.settled,true);
 g.executeShot(command());assert.equal(g.snapshot().lie.settled,false);assert.equal(g.snapshot().physicsVersion,4);g.reset();assert.equal(g.snapshot().lie.surface,'tee');assert.equal(g.snapshot().lie.powerModifier,1);
 assert.equal(g.ball.version,3);assert.equal(g.shot.lastCommand,null);
});


test('a penalized real shot can escape the actual bunker without relocating the ball',()=>{
 const g=new GolfGame({...C,wind:{...C.wind,enabled:false}});
 Object.assign(g.ball.position,{x:-11,z:48});g.ball.position.y=terrainContact(g.terrain,g.ball.position,C.ballRadius).centerHeight;
 assert.equal(g.snapshot().lie.surface,'bunker');g.executeShot(command({power:.55,aimAngle:Math.atan2(11,22)}));
 for(let i=0;i<7200&&g.ball.moving;i++)g.advance(C.fixedStep);
 assert.equal(g.ball.moving,false);assert.notEqual(g.snapshot().lie.surface,'bunker');
 assert.equal(g.shot.strokes,1);assert.equal(g.shot.lastCommand.version,1);
});


test('curved green putt launches in the support contact tangent with no spurious impact loss',()=>{
 const g=new GolfGame({...C,wind:{...C.wind,enabled:false}});Object.assign(g.ball.position,{x:-6,z:65});
 g.ball.position.y=terrainContact(g.terrain,g.ball.position,C.ballRadius).centerHeight;const n=g.snapshot().lie.normal;
 g.executeShot(command({clubId:'putter',power:.18,aimAngle:Math.atan2(n.x,n.z)}));const v=g.ball.velocity;
 close(v.x*n.x+v.y*n.y+v.z*n.z,0,1e-10);const before=Math.hypot(v.x,v.y,v.z);
 g.advance(C.fixedStep);assert.equal(g.ball.motionState,'ROLLING');assert.ok(Math.hypot(...Object.values(g.ball.velocity))>before);
 for(let i=0;i<30;i++){g.advance(C.fixedStep);assert.equal(g.ball.motionState,'ROLLING');close(terrainContact(g.terrain,g.ball.position,C.ballRadius).gap,0);}
});

test('ordinary aerial contacts check harder while a putt leaving the green lip uses the original contact response', () => {
  const landing = (surface, surfaces, putting = false) => {
    const f = fixture(surface, 0, 0, { surfaces });
    Object.assign(f.ball.velocity, { y: -20, z: 16 });
    f.ball.putting = putting;
    f.physics.resolveGround(f.ball);
    return f.ball.velocity;
  };
  for (const surface of ['fairway', 'rough', 'bunker', 'green']) {
    const old = landing(surface, C.surfaces);
    const tuned = landing(surface, GAME_CONFIG.surfaces);
    assert.ok(tuned.y <= old.y && tuned.z < old.z);
  }
  assert.deepEqual(landing('green', GAME_CONFIG.surfaces, true), landing('green', C.surfaces, true));
});

test('high-speed rolling loses energy faster after entering rough and bunker without bouncing', () => {
  for (const surface of ['rough', 'bunker']) {
    const f = fixture((_x, z) => z < 0 ? 'fairway' : surface, 0, 0, { surfaces: GAME_CONFIG.surfaces });
    f.ball.position.z = -.4;
    f.ball.velocity.z = 20;
    f.ball.motionState = 'ROLLING';
    let originDeceleration, destinationDeceleration;
    while (f.ball.moving && destinationDeceleration === undefined) {
      const before = f.ball.velocity.z;
      const startSurface = f.terrain.surfaceAt(0, f.ball.position.z);
      tick(f);
      assert.equal(f.ball.motionState, 'ROLLING');
      assert.equal(f.ball.velocity.y, 0);
      const deceleration = (before - f.ball.velocity.z) / C.fixedStep;
      if (startSurface === 'fairway') originDeceleration = deceleration;
      else destinationDeceleration = deceleration;
    }
    close(originDeceleration, C.rollingFriction * GAME_CONFIG.surfaces.fairway.rolling);
    close(destinationDeceleration, C.rollingFriction * GAME_CONFIG.surfaces[surface].rolling);
    assert.ok(destinationDeceleration > originDeceleration * 3);
  }
});
