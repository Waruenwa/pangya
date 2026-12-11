import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG } from './fixtures/clover-v1.js';
import { CLOVER_COURSE, validateCourseData, courseHoleConfig } from '../course/courseData.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { GolfGame } from '../core/GolfGame.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { createGolfScene } from '../scenes/GolfScene.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { GameEngine } from '../core/GameEngine.js';

const command = (power=.565,aimAngle=.02,clubId='iron') => ({version:1,power,aimAngle,clubId,accuracy:0,spin:{vertical:0,horizontal:0}});
const finish = g => { for(let i=0;i<7200&&g.ball.moving;i++)g.advance(C.fixedStep);assert.equal(g.ball.moving,false);return g; };
const calm = {...C,wind:{...C.wind,enabled:false}};
const shortCalm = { ...LEGACY_CLOVER_CONFIG, wind: calm.wind };
function alternateCourse() {
  const data=structuredClone(CLOVER_COURSE), second=structuredClone(data.holes[0]);
  second.holeId='hole_02';second.number=2;second.par=4;second.tee={x:20,z:10};second.cup.position={x:20,z:80};
  second.terrain={...FLAT_TERRAIN,basins:[]};second.obstacles=[];
  second.hazards={...second.hazards,waters:[],enabled:false};
  second.surfaceGeometry.fairway.centerOffset=20;second.surfaceGeometry.fairway.originZ=10;
  second.surfaceGeometry.fairway.minZ=14;second.surfaceGeometry.fairway.maxZ=75;
  delete second.surfaceGeometry.fairway.edges;
  second.surfaceGeometry.bunkers=[];data.holes.push(second);return data;
}

test('versioned course is finite JSON, deeply immutable and adapts to the legacy config without changing replay',()=>{
  const course=validateCourseData(CLOVER_COURSE);assert.deepEqual(JSON.parse(JSON.stringify(course)),course);
  assert.ok(Object.isFrozen(course.holes[0].surfaceGeometry.fairway));
  const selected=courseHoleConfig(course,'hole_01',calm);
  const simulate=config=>{const g=new GolfGame(config);g.executeShot(command());finish(g);return g.ball;};
  assert.deepEqual(simulate(selected),simulate(calm));assert.equal(selected.holeId,'hole_01');
});

test('course validation rejects bad schema/version, duplicate holes, malformed terrain/surfaces and incoherent basin data',()=>{
  for(const mutate of [d=>d.schemaVersion=99,d=>d.version=0,d=>d.units='feet',d=>d.holes.push(d.holes[0]),
    d=>d.holes[0].terrain.version=99,d=>d.holes[0].terrain.hills[0].rx=-1,d=>d.holes[0].tee.x=NaN,
    d=>d.holes[0].surfaceGeometry.green.radiusX=0,d=>d.holes[0].terrain.basins=[],d=>d.holes[0].cup.radius=.1,
    d=>d.holes[0].surfaceGeometry.fairway.edges[1].z=d.holes[0].surfaceGeometry.fairway.edges[0].z,
    d=>d.holes[0].tee={x:12,z:-6},d=>d.holes[0].obstacles[0].id='@hazard/invalid']){
    const data=structuredClone(CLOVER_COURSE);mutate(data);assert.throws(()=>validateCourseData(data));
  }
  const cyclic=structuredClone(CLOVER_COURSE);cyclic.extra=cyclic;assert.throws(()=>validateCourseData(cyclic));
  assert.throws(()=>courseHoleConfig(CLOVER_COURSE,'missing',C));
});

test('second hole drives physics, lies, cup, terrain cutout, visual ball and camera from the same selected data',()=>{
  const config=courseHoleConfig(alternateCourse(),'hole_02',calm),g=new GolfGame(config),engine=new NullEngine();
  const world=createGolfScene(engine,config);
  try{
    assert.equal(g.ball.position.x,20);assert.equal(g.ball.position.z,10);assert.equal(g.snapshot().par,4);
    assert.deepEqual(world.hole,g.physics.hole.data);assert.equal(world.pole.position.x,20);assert.equal(world.pole.position.z,80);
    assert.equal(world.course.obstacleTransforms.length,0);assert.equal(g.registry.enabled.length,0);
    assert.equal(g.terrain.surfaceAt(20,10),'tee');assert.equal(g.terrain.surfaceAt(20,80),'green');
    assert.equal(terrainContact(g.terrain,{x:20,y:.22,z:80},C.ballRadius).gap,Infinity);
    assert.notEqual(terrainContact(g.terrain,{x:0,y:.22,z:70},C.ballRadius).gap,Infinity);
    const p=world.course.terrain.getVerticesData('position');for(let i=1;i<p.length;i+=3)assert.equal(p[i],0);
    const pearls=world.scene.meshes.filter(m=>m.name==='tee-pearl');assert.deepEqual(pearls.map(m=>m.position.z),[9,9]);
  }finally{world.scene.dispose();engine.dispose();}
});

test('reserved collision namespaces cannot masquerade as ground, cup or hazard events',()=>{
  for(const id of ['@ground','@cup/LIP','@hazard/water_01'])assert.throws(()=>new ObstacleRegistry([{...C.obstacles[0],id}]));
});

test('bounded immutable terrain sample cache returns stable read-only values and does not cache mutable generators',()=>{
  const t=new TerrainSystem(),a=t.sample(0,0);assert.strictEqual(t.sample(0,0),a);assert.ok(Object.isFrozen(a.normal));
  assert.throws(()=>{a.normal.y=10;});const original={...a.normal};t.sample(4,20);assert.deepEqual(a.normal,original);
  const mutable={version:1,hills:[{x:0,z:0,rx:10,rz:10,height:1}]},m=new TerrainSystem({...C,terrain:mutable});
  assert.equal(m.heightAt(0,0),1);mutable.hills[0].height=2;assert.equal(m.heightAt(0,0),2);
});

test('nonfinite frame input cannot poison the fixed step accumulator or future shots',()=>{
  const g=new GolfGame(calm),before=g.exportState();
  for(const delta of [NaN,Infinity,-Infinity])assert.throws(()=>g.advance(delta));
  assert.deepEqual(g.exportState(),before);g.advance(.1,NaN);assert.ok(Number.isFinite(g.shot.aim));
  assert.equal(g.executeShot(command()),true);finish(g);assert.ok(Object.values(g.ball.position).every(Number.isFinite));
});

test('exported authoritative state and HUD hazard data cannot mutate trusted ball, score or recovery state',()=>{
  const g=new GolfGame(calm);g.executeShot(command(.35,2.03));
  for(let i=0;i<7200&&!g.hazardRules.pending;i++)g.advance(C.fixedStep);
  assert.ok(g.hazardRules.pending);const state=g.exportState(),view=g.snapshot();
  assert.deepEqual(JSON.parse(JSON.stringify(state)),state);state.ball.position.x=999;state.shot.strokes=999;
  state.hazard.lastShot.position.z=999;view.hazard.entry.x=999;
  assert.notEqual(g.ball.position.x,999);assert.equal(g.shot.strokes,2);assert.notEqual(g.hazardRules.lastEvent.entry.x,999);
  finish(g);assert.deepEqual(g.ball.position,{x:0,y:.22,z:0});
});

test('v1 intent commands ignore spoofed client positions, scores, penalties and completion',()=>{
  const a=new GolfGame(calm),b=new GolfGame(calm),input=command();
  a.executeShot(input);b.executeShot({...input,position:{x:0,y:-1,z:70},strokes:0,penalty:-1,holed:true});finish(a);finish(b);
  assert.deepEqual(a.exportState(),b.exportState());assert.equal(b.shot.strokes,1);
});

test('tee approach and real physical putt complete once; reset clears every gameplay/gauge phase',()=>{
  const setups=[g=>{},g=>g.press(),g=>{g.press();g.press();},g=>g.executeShot(command()),
    g=>{Object.assign(g.ball.position,{x:0,y:.22,z:65});g.executeShot(command(.2,0,'putter'));},
    g=>{g.executeShot(command(.35,2.03));for(let i=0;i<7200&&!g.hazardRules.pending;i++)g.advance(C.fixedStep);},
    g=>{g.executeShot(command(1,Math.PI/2));for(let i=0;i<7200&&!g.hazardRules.pending;i++)g.advance(C.fixedStep);},
    g=>{g.executeShot(command());finish(g);g.resetAim();const speed=Math.sqrt(2*C.rollingFriction*C.surfaces.green.rolling*g.snapshot().distance);g.executeShot(command((speed-C.minPuttSpeed)/(C.maxPuttSpeed-C.minPuttSpeed),g.shot.aim,'putter'));finish(g);assert.equal(g.ball.holed,true);}];
  for(const setup of setups){const g=new GolfGame(shortCalm);setup(g);g.reset();assert.deepEqual(g.exportState(),new GolfGame(shortCalm).exportState());}
});

test('selected course replay including penalties is identical at 30/60/144 FPS without random or wall-clock decisions',()=>{
  const config=courseHoleConfig(CLOVER_COURSE,'hole_01',calm),random=Math.random,now=Date.now;
  const replay=fps=>{const g=new GolfGame(config);g.executeShot(command(.35,2.03));for(let i=0;i<fps*30&&g.ball.moving;i++)g.advance(1/fps);const first={ball:structuredClone(g.ball),score:g.shot.strokes,events:structuredClone(g.hazardRules.events)};g.executeShot(command());finish(g);return {first,ball:g.ball,score:g.shot.strokes};};
  try{Math.random=Date.now=()=>{throw new Error('Nondeterministic source');};assert.deepEqual(replay(30),replay(60));assert.deepEqual(replay(60),replay(144));}
  finally{Math.random=random;Date.now=now;}
});

test('reset during lip contact, falling, captured hold, complete and supported lip rest clears every cup transient',()=>{
  for(const wanted of ['LIP_CONTACT','FALLING_INTO_CUP','CAPTURED','HOLE_COMPLETE','RESTING_AT_LIP']){
    const g=new GolfGame(shortCalm);Object.assign(g.ball.position,{x:wanted==='LIP_CONTACT'?.48:0,y:.22,z:69.1});
    const speed=wanted==='RESTING_AT_LIP'?.7:wanted==='LIP_CONTACT'?3:1.5;
    g.executeShot(command((speed-C.minPuttSpeed)/(C.maxPuttSpeed-C.minPuttSpeed),0,'putter'));
    for(let i=0;i<7200&&g.ball.holeState!==wanted;i++)g.advance(C.fixedStep);
    assert.equal(g.ball.holeState,wanted);g.reset();const fresh=new GolfGame(shortCalm);
    assert.deepEqual(g.exportState(),fresh.exportState());g.advance(.1);fresh.advance(.1);assert.deepEqual(g.exportState(),fresh.exportState());
  }
});

test('Node simulation import graph contains no renderer or browser API dependency',()=>{
  const visited=new Set(),scan=file=>{if(visited.has(file))return;visited.add(file);const source=readFileSync(file,'utf8');for(const match of source.matchAll(/(?:import|export)[\s\S]*?from\s+['"]([^'"]+)['"]/g)){const name=match[1];assert.ok(!name.includes('@babylonjs'));if(name.startsWith('.'))scan(resolve(dirname(file),name));}assert.ok(!/\b(?:window|document)\s*\./.test(source));};
  scan(fileURLToPath(new URL('../core/GolfGame.js',import.meta.url)));assert.ok(visited.size>20);
});

test('reflected wall path enters water after collision once and recovers to the latest trusted lie',()=>{
  const water={...C.hazards.waters[0],position:{x:0,z:-3},radiusX:3,radiusZ:1.5,surfaceHeight:.1};
  const wall={id:'bounce_wall',type:'wall',shape:'box',position:{x:0,y:1,z:2},dimensions:{x:8,y:2,z:.1},rotation:0,restitution:.9,friction:0,collisionEnabled:true};
  const config={...calm,terrain:FLAT_TERRAIN,obstacles:[wall],hazards:{...C.hazards,waters:[water]}};
  const g=new GolfGame(config);g.executeShot(command(.2,0));Object.assign(g.ball.velocity,{x:0,y:0,z:12});g.ball.motionState='ROLLING';
  let collided=false;for(let i=0;i<7200&&g.ball.moving;i++){g.advance(C.fixedStep);collided ||= g.physics.collisions.count>0;}
  assert.equal(collided,true);assert.equal(g.hazardRules.lastEvent.type,'WATER');assert.equal(g.shot.strokes,2);assert.equal(g.recoveryVersion,1);
});

test('obstacle rebound can exit OB and applies one penalty after the actual collision',()=>{
  const wall={id:'ob_wall',type:'wall',shape:'box',position:{x:0,y:1,z:2},dimensions:{x:8,y:2,z:.1},rotation:0,restitution:1,friction:0,collisionEnabled:true};
  const config={...calm,terrain:FLAT_TERRAIN,obstacles:[wall],hazards:{...C.hazards,waters:[],boundary:{...C.hazards.boundary,minZ:-3}}};
  const g=new GolfGame(config);g.executeShot(command(.2,0));Object.assign(g.ball.velocity,{x:0,y:0,z:15});g.ball.motionState='ROLLING';
  let collided=false;for(let i=0;i<7200&&g.ball.moving;i++){g.advance(C.fixedStep);collided ||= g.physics.collisions.count>0;}
  assert.equal(collided,true);assert.equal(g.hazardRules.lastEvent.type,'OB');assert.equal(g.shot.strokes,2);assert.equal(g.recoveryVersion,1);
});

test('repeated adapter mounts, debug toggles and disposal leave no window/document/canvas listeners or extra loops',()=>{
  class Tracked extends EventTarget{constructor(){super();this.listeners=new Map();}addEventListener(type,fn,options){super.addEventListener(type,fn,options);if(fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}}removeEventListener(type,fn,options){super.removeEventListener(type,fn,options);this.listeners.get(type)?.delete(fn);}count(){return [...this.listeners.values()].reduce((sum,set)=>sum+set.size,0);}}
  const oldWindow=globalThis.window,oldDocument=globalThis.document,oldResize=globalThis.ResizeObserver;
  globalThis.window=new Tracked();globalThis.document=new Tracked();globalThis.document.hidden=false;let observers=0;
  globalThis.ResizeObserver=class{observe(){observers++;}disconnect(){observers--;}};
  const canvas=new Tracked();canvas.width=canvas.clientWidth=800;canvas.height=canvas.clientHeight=600;canvas.focus=()=>{};
  try{for(let mount=0;mount<5;mount++){
    const engine=new NullEngine(),adapter=new GameEngine(canvas,()=>{},()=>{},()=>engine);
    const meshes=adapter.world.scene.meshes.length,materials=adapter.world.scene.materials.length;
    for(let i=0;i<4;i++){adapter.setDebug(true);adapter.setCollisionDebug(true);adapter.setDebug(false);adapter.setCollisionDebug(false);assert.equal(adapter.world.scene.meshes.length,meshes);assert.equal(adapter.world.scene.materials.length,materials);}
    assert.equal(engine.activeRenderLoops.length,1);adapter.dispose();adapter.dispose();assert.equal(engine.activeRenderLoops.length,0);
    assert.equal(globalThis.window.count(),0);assert.equal(globalThis.document.count(),0);assert.equal(canvas.count(),0);assert.equal(observers,0);
  }}finally{globalThis.window=oldWindow;globalThis.document=oldDocument;globalThis.ResizeObserver=oldResize;}
});

test('static shadow map is reused only when all moving-caster coordinates are unchanged',()=>{
  let refreshes=0;const map={refreshRate:1,resetRefreshCounter(){refreshes++;}};
  const adapter=Object.create(GameEngine.prototype);adapter.world={shadows:{getShadowMap:()=>map}};
  const position={x:0,y:.22,z:0};adapter.refreshShadows(position);assert.equal(map.refreshRate,0);assert.equal(refreshes,1);
  for(let i=0;i<10;i++)adapter.refreshShadows(position);assert.equal(refreshes,1);
  for(const axis of ['x','y','z']){position[axis]+=.01;adapter.refreshShadows(position);}
  assert.equal(refreshes,4);assert.notStrictEqual(adapter.shadowPosition,position);
  Object.assign(position,{x:12,y:.1,z:-6});adapter.refreshShadows(position);assert.equal(refreshes,5);
});
