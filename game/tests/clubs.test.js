import test from 'node:test';
import assert from 'node:assert/strict';
import { readRuntimeAsset } from '../../scripts/lib/runtime-assets.mjs';
import { FULL_SIZE_CLUB_SET as SET, createClubSet, recommendedClub } from '../config/clubSet.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG } from './fixtures/clover-v1.js';
import { FLAT_TERRAIN } from '../course/terrainData.js';
import { GolfGame } from '../core/GolfGame.js';
import { ShotPrediction } from '../systems/ShotPrediction.js';
import { validateShotCommand } from '../core/ShotCommand.js';
import { GameEngine } from '../core/GameEngine.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { createClubPreview } from '../scenes/ClubPreview.js';
import { CLUB_VISUALS } from '../config/clubVisuals.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';

const IDS = ['1W','2W','3W','2I','3I','4I','5I','6I','7I','8I','9I','PW','SW','PT'];
const calm = { ...C, wind: { ...C.wind, enabled: false } };
const flat = { ...calm, terrain: FLAT_TERRAIN, hole: { x: 1e6, z: 1e6 }, obstacles: [], hazards: { ...C.hazards, enabled: false } };
const intent = (clubId, power = 1) => ({ version: 2, clubSetId: SET.id, clubId, power, accuracy: 0, aimAngle: 0, spin: { vertical: 0, horizontal: 0 } });
const green = g => {
  const { x, z } = g.config.hole;
  Object.assign(g.ball.position, { x, z: z - 5, y: g.terrain.heightAt(x, z - 5) + C.ballRadius });
};
const finish = g => { for (let i=0;i<7200 && g.ball.moving;i++) g.advance(C.fixedStep); assert.equal(g.ball.moving,false); };

test('standard equipped set contains the exact 14-club PangYa order, immutable complete launch descriptors', () => {
  assert.deepEqual(SET.clubs.map(c => c.id), IDS);
  assert.ok(Object.isFrozen(SET.clubs)); assert.ok(SET.clubs.every(Object.isFrozen));
  assert.ok(SET.clubs.every(c => c.visualId === (c.mode === 'putt' ? 'azure-putter' : 'azure-comet-placeholder')));
  const g = new GolfGame(); assert.equal(g.snapshot().clubId, '1W'); assert.equal(g.snapshot().clubAutomatic,true);
});

test('club set validation rejects duplicate IDs, bad ordering, unsupported modes and nonfinite parameters', () => {
  for (const mutate of [s=>s.clubs[1].id=s.clubs[0].id,s=>s.clubs[1].nominalDistance=999,
    s=>s.clubs[0].maxSpeed=NaN,s=>s.clubs[0].mode='laser',s=>s.clubs.at(-1).loft=.1,
    s=>s.clubs.pop(),s=>s.clubs[0].minSpeed=s.clubs[0].maxSpeed,s=>s.clubs[0].name=42,s=>s.clubs[0].id='auto']) {
    const bad=structuredClone(SET); mutate(bad); assert.throws(()=>createClubSet(bad));
    assert.throws(()=>new GolfGame({...C,clubSet:bad}));
  }
  const source=structuredClone(SET),copy=createClubSet(source);source.clubs[0].maxSpeed=999;assert.equal(copy.clubs[0].maxSpeed,SET.clubs[0].maxSpeed);
});

test('UP moves longer, DOWN moves shorter, ends never wrap and putter obeys actual green constraint', () => {
  const g=new GolfGame();g.setClub('1W');assert.equal(g.cycleClub(-1),false);assert.equal(g.snapshot().clubId,'1W');
  for(const id of IDS.slice(1,-1)){assert.equal(g.cycleClub(1),true);assert.equal(g.snapshot().clubId,id);}
  assert.equal(g.cycleClub(1),false);assert.equal(g.snapshot().clubId,'SW');
  green(g);assert.equal(g.cycleClub(1),true);assert.equal(g.snapshot().clubId,'PT');assert.equal(g.cycleClub(1),false);
  for(const id of IDS.slice(0,-1).toReversed()){assert.equal(g.cycleClub(-1),true);assert.equal(g.snapshot().clubId,id);}
});

test('deterministic recommendation covers target distance, lie penalty and thresholds without automatic overrides', () => {
  const tee={surface:'tee',powerModifier:1};
  assert.equal(recommendedClub(C,70,tee),'PW');assert.equal(recommendedClub(C,500,tee),'1W');
  assert.equal(recommendedClub(C,20,tee),'SW');assert.equal(recommendedClub(C,75,tee),'PW');
  assert.equal(recommendedClub(C,75.001,tee),'9I');
  assert.equal(recommendedClub(C,70,{surface:'rough',powerModifier:.8}),'7I');
  assert.equal(recommendedClub(C,70,{surface:'bunker',powerModifier:.6}),'1W');
  assert.equal(recommendedClub(C,500,{surface:'green',powerModifier:1}),'PT');
  const g=new GolfGame();g.setClub('SW');
  for(let i=0;i<120;i++){g.snapshot();g.advance(C.fixedStep);}assert.equal(g.snapshot().clubId,'SW');
  green(g);assert.equal(g.snapshot().clubId,'SW','manual choice persists until new-shot event');
  g.setClub('auto');assert.equal(g.snapshot().clubId,'PT');
});

test('next settled shot and recovery restore automatic club selection; settings lock throughout gauge/flight/completion', () => {
  const g=new GolfGame(calm);g.setClub('SW');g.executeShot(intent('SW',.2));finish(g);assert.equal(g.shot.clubId,'auto');
  g.setClub('1W');g.shot.recover(g.shot.aim);assert.equal(g.shot.clubId,'auto');
  for(const phase of ['POWER','ACCURACY','BALL_MOVING']){g.reset();g.shot.state=phase;const before=g.exportState();
    assert.equal(g.setClub('SW'),false);assert.equal(g.cycleClub(1),false);assert.deepEqual(g.exportState(),before);}
  g.reset();g.ball.holed=true;assert.equal(g.setClub('SW'),false);assert.equal(g.cycleClub(-1),false);
});

test('green detection is contact classification, not closeness; PT uses zero spin and tangent ground launch', () => {
  const g=new GolfGame(calm);Object.assign(g.ball.position,{x:C.hole.x+16,z:C.hole.z});
  assert.notEqual(g.snapshot().surface,'green');assert.notEqual(g.snapshot().clubId,'PT');assert.equal(g.setClub('PT'),false);
  green(g);assert.equal(g.snapshot().clubId,'PT');g.setSpin('vertical',.8);
  const cmd=g.shot.command(g.ball);assert.deepEqual(cmd.spin,{vertical:0,horizontal:0});cmd.power=.5;
  g.executeShot(cmd);assert.equal(g.ball.motionState,'ROLLING');const n=g.snapshot().lie.normal,v=g.ball.velocity;
  assert.ok(Math.abs(v.x*n.x+v.y*n.y+v.z*n.z)<1e-9);
  assert.equal(g.shot.strokes,1);assert.equal(g.shot.state,'BALL_MOVING');
});

test('v2 commands validate equipped set and discard spoofed properties; v1 intents remain unchanged', () => {
  const input={...intent('1W'),velocity:{z:999},maxSpeed:999,strokes:0};const valid=validateShotCommand(input);
  assert.equal(valid.maxSpeed,undefined);assert.equal(valid.velocity,undefined);assert.ok(Object.isFrozen(valid));
  for(const bad of [{...input,clubId:'LASER'},{...input,clubSetId:'other'},{...input,version:3}])assert.throws(()=>validateShotCommand(bad));
  const g=new GolfGame(),legacy={...intent('7I'),version:1,clubId:'iron'};delete legacy.clubSetId;
  g.executeShot(legacy);assert.deepEqual(g.shot.lastCommand,legacy);
  assert.equal(Math.hypot(g.ball.velocity.x,g.ball.velocity.y,g.ball.velocity.z),C.maxShotSpeed);
});

test('alternative equipped set supplies its own launch parameters, nominal range and replay identity', () => {
  const source=structuredClone(SET);source.id='training-v1';source.clubs[0].maxSpeed=50;source.clubs[0].nominalDistance=220;source.clubs[0].accuracyFactor=1.3;
  const config={...C,clubSet:createClubSet(source)},g=new GolfGame(config);g.setClub('1W');
  assert.equal(g.snapshot().clubNominalDistance,220);g.executeShot({...intent('1W'),accuracy:.25,clubSetId:source.id});
  assert.equal(Math.hypot(...Object.values(g.ball.velocity)),50);
  assert.ok(Math.abs(Math.atan2(g.ball.heading.x,g.ball.heading.z)-.25*C.accuracySpread*1.3)<1e-9);
  assert.throws(()=>new GolfGame(config).executeShot(intent('1W')));
});

const trajectories=[];
for (const id of IDS.slice(0,-1)) test(`${id} prediction matches actual first impact within 1e-7 m through shared club launch`, () => {
  const g=new GolfGame(flat),predictor=new ShotPrediction(flat),command=intent(id,.8),before=g.exportState();
  const prediction=predictor.predict(g.ball,command,g.wind);assert.equal(prediction.kind,'landing');assert.deepEqual(g.exportState(),before);
  let impact;g.physics.groundContact=b=>{impact??={...b.position};g.physics.resolveGround(b);};g.executeShot(command);
  const launchLoft=Math.atan2(g.ball.velocity.y,Math.hypot(g.ball.velocity.x,g.ball.velocity.z));
  for(let i=0;i<7200&&!impact;i++)g.advance(C.fixedStep);assert.ok(impact);
  assert.ok(Math.hypot(...['x','y','z'].map(k=>prediction.position[k]-impact[k]))<1e-7);
  trajectories.push({id,distance:prediction.distance,loft:launchLoft});
  const origin = new GolfGame(flat);
  const measured = [.25,.50,.75,1].map(power => predictor.predict(origin.ball, intent(id,power), origin.wind).distance);
  assert.ok(measured.every((carry, i) => i === 0 || carry > measured[i - 1]));
  assert.ok(Math.abs(measured.at(-1) - SET.clubs.find(club => club.id === id).nominalDistance) < .75);
});
test('club ranges decrease meaningfully from woods through wedges and launch lofts increase', () => {
  assert.equal(trajectories.length,13);
  for(let i=1;i<trajectories.length;i++){
    assert.ok(trajectories[i-1].distance>trajectories[i].distance,JSON.stringify(trajectories));
    assert.ok(SET.clubs[i].loft>SET.clubs[i-1].loft);
    assert.ok(trajectories[i].loft>trajectories[i-1].loft);
  }
  assert.ok(trajectories[0].distance>trajectories.at(-1).distance*3);
});

test('PT predicted roll end matches actual physics and an actual putt completes once', () => {
  const g=new GolfGame(calm);green(g);const cmd={...intent('PT',.3),aimAngle:-.8};
  const p=new ShotPrediction(calm).predict(g.ball,cmd,g.wind);assert.equal(p.kind,'roll');g.executeShot(cmd);finish(g);
  assert.deepEqual(p.position,g.ball.position);
  const h=new GolfGame({ ...LEGACY_CLOVER_CONFIG, wind: calm.wind });green(h);h.executeShot({...intent('PT',.43),clubSetId:h.config.clubSet.id});finish(h);assert.equal(h.ball.holed,true);assert.equal(h.shot.strokes,1);assert.equal(h.press(),false);
});

for(const clubId of ['1W','SW','PT']) test(`${clubId} v2 command replay is identical at 30/60/144 display Hz`,()=>{
  const run=fps=>{const g=new GolfGame(calm);if(clubId==='PT')green(g);
    g.executeShot({...intent(clubId,.4),aimAngle:-.2});for(let i=0;i<fps*30;i++)g.advance(1/fps);return g.exportState();};
  assert.deepEqual(run(30),run(60));assert.deepEqual(run(60),run(144));
});

test('v2 wood prediction includes live wind, spin, timing error, terrain and obstacle ordering',()=>{
  const g=new GolfGame(),cmd={...intent('1W',.7),accuracy:.2,aimAngle:-.4,spin:{vertical:-.5,horizontal:.4}};
  const p=new ShotPrediction(C).predict(g.ball,cmd,g.wind);assert.equal(p.kind,'landing');let impact;
  g.physics.groundContact=b=>{impact??={...b.position};g.physics.resolveGround(b);};g.executeShot(cmd);
  for(let i=0;i<7200&&!impact;i++)g.advance(C.fixedStep);
  assert.ok(impact);assert.ok(Math.hypot(...['x','y','z'].map(k=>impact[k]-p.position[k]))<1e-7);
});

test('Tomahawk special shot stops much shorter after impact and reduces crosswind drift', () => {
  const predictor = new ShotPrediction(C), g = new GolfGame(C);
  const normal = predictor.predict(g.ball, intent('8I', 1), g.wind, { includeRoll: true });
  const tomahawk = predictor.predict(g.ball, { ...intent('8I', 1), shotType: 'tomahawk' }, g.wind, { includeRoll: true });
  assert.ok(tomahawk && normal);
  assert.ok(tomahawk.roll < normal.roll * 0.25, `expected Tomahawk roll (${tomahawk.roll}) << normal roll (${normal.roll})`);
  assert.ok(Math.abs(tomahawk.position.x) < Math.abs(normal.position.x), 'Tomahawk should resist crosswind drift');
});

test('Putter 10m / 20m / 30m scales roll distance proportionally', () => {
  const config = { ...LEGACY_CLOVER_CONFIG, wind: calm.wind };
  const g = new GolfGame(config), predictor = new ShotPrediction(config);
  green(g);
  assert.equal(g.snapshot().puttRange, 30);
  const p10 = predictor.predict(g.ball, { ...intent('PT', 1), aimAngle: -0.8, clubSetId:config.clubSet.id, puttRange: 10 }, g.wind);
  const p20 = predictor.predict(g.ball, { ...intent('PT', 1), aimAngle: -0.8, clubSetId:config.clubSet.id, puttRange: 20 }, g.wind);
  const p30 = predictor.predict(g.ball, { ...intent('PT', 1), aimAngle: -0.8, clubSetId:config.clubSet.id, puttRange: 30 }, g.wind);
  assert.ok(p10.distance < p20.distance && p20.distance < p30.distance, `${p10.distance} < ${p20.distance} < ${p30.distance}`);
  assert.equal(g.setPuttRange(10), true); assert.equal(g.snapshot().puttRange, 10);
});

test('SW dynamic chip range (10m / 20m / 35m) scales carry and lands softly like PangYa', () => {
  const g = new GolfGame(flat), predictor = new ShotPrediction(flat);
  g.setClub('SW');
  assert.equal(g.snapshot().chipRange, 35);
  const c10 = predictor.predict(g.ball, { ...intent('SW', 1), chipRange: 10 }, g.wind, { includeRoll: true });
  const c20 = predictor.predict(g.ball, { ...intent('SW', 1), chipRange: 20 }, g.wind, { includeRoll: true });
  const c35 = predictor.predict(g.ball, intent('SW', 1), g.wind, { includeRoll: true });
  assert.ok(c10.carry < c20.carry && c20.carry < c35.carry, `${c10.carry} < ${c20.carry} < ${c35.carry}`);
  assert.ok(c10.roll < c35.roll, `short chip roll (${c10.roll}) should be softer than full SW (${c35.roll})`);
  assert.equal(g.setChipRange(20), true); assert.equal(g.snapshot().chipRange, 20);
});

test('Power Spin changes the predicted rollout after the shared landing sequence', () => {
  const predictor = new ShotPrediction(flat), g = new GolfGame(flat);
  const normal = predictor.predict(g.ball, intent('8I', 0.8), g.wind, { includeRoll: true });
  const back = predictor.predict(g.ball, { ...intent('8I', 0.8), shotType: 'backspin' }, g.wind, { includeRoll: true });
  const top = predictor.predict(g.ball, { ...intent('8I', 0.8), shotType: 'topspin' }, g.wind, { includeRoll: true });
  const tom = predictor.predict(g.ball, { ...intent('8I', 0.8), shotType: 'tomahawk' }, g.wind, { includeRoll: true });
  const tomBack = predictor.predict(g.ball, { ...intent('8I', 0.8), shotType: 'tomahawk_backspin' }, g.wind, { includeRoll: true });
  const tomTop = predictor.predict(g.ball, { ...intent('8I', 0.8), shotType: 'tomahawk_topspin' }, g.wind, { includeRoll: true });
  assert.ok(back.roll < normal.roll - 1, `Power Backspin (${back.roll}) should check normal rollout (${normal.roll})`);
  assert.ok(top.roll > normal.roll, `Power Topspin (${top.roll}) should roll farther than normal (${normal.roll})`);
  assert.ok(tomBack.roll < tom.roll, `Tomahawk Backspin (${tomBack.roll}) should finish behind Tomahawk (${tom.roll})`);
  assert.ok(tomTop.roll > tom.roll, `Tomahawk Topspin (${tomTop.roll}) should roll farther than Tomahawk (${tom.roll})`);
});

test('SW 20m + Backspin on sloped Hole 01 fairway resolves finite landing and roll instead of timing out to null', () => {
  const predictor = new ShotPrediction(C), g = new GolfGame(C);
  const p = predictor.predict(
    g.ball,
    { ...intent('SW', 1), chipRange: 20, shotType: 'backspin' },
    g.wind,
    { includeRoll: true }
  );
  assert.ok(p, 'expected non-null prediction for SW 20m + backspin on sloped fairway');
  assert.equal(p.kind, 'landing');
  assert.ok(Number.isFinite(p.carry) && p.carry > 0, `carry=${p.carry}`);
  assert.ok(Number.isFinite(p.total) && p.total > 0, `total=${p.total}`);
  assert.ok(Number.isFinite(p.roll), `roll=${p.roll}`);
});

const canvas=()=>Object.assign(new EventTarget(),{width:800,height:600,clientWidth:800,clientHeight:600,focus(){}});
test('keyboard club controls and HUD API update preview immediately while preserving exact aim, ball and camera', () => {
  const saved={window:globalThis.window,document:globalThis.document,ResizeObserver:globalThis.ResizeObserver};
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.hidden=false;globalThis.ResizeObserver=class{observe(){}disconnect(){}};
  const engine=new NullEngine(),c=canvas();let adapter;
  try{
    adapter=new GameEngine(c,()=>{},()=>{},()=>engine);engine.getDeltaTime=()=>1000/60;adapter.frame();
    adapter.toggleCamera();const camera={alpha:adapter.camera.camera.alpha,beta:adapter.camera.camera.beta,radius:adapter.camera.camera.radius,mode:adapter.camera.mode};
    const before=structuredClone(adapter.game.ball),aim=adapter.game.shot.aim,old=adapter.prediction;
    const key=new Event('keydown',{cancelable:true});Object.defineProperties(key,{code:{value:'ArrowDown'},target:{value:c}});adapter.keydown(key);
    assert.ok(key.defaultPrevented);assert.equal(adapter.game.snapshot().clubId,'2W');assert.notDeepEqual(adapter.prediction.position,old.position);
    assert.deepEqual(adapter.game.ball,before);assert.equal(adapter.game.shot.aim,aim);
    assert.deepEqual({alpha:adapter.camera.camera.alpha,beta:adapter.camera.camera.beta,radius:adapter.camera.camera.radius,mode:adapter.camera.mode},camera);
    adapter.cycleClub(-1);assert.equal(adapter.game.snapshot().clubId,'1W');
    adapter.game.press();const locked=adapter.game.shot.resolveClub(adapter.game.ball);adapter.cycleClub(-1);assert.equal(adapter.game.shot.resolveClub(adapter.game.ball),locked);
  }finally{adapter?.dispose();Object.assign(globalThis,saved);}
});

test('real Azure Comet GLB imports with original materials/proportions; preview adds no render loop', async () => {
  const { bytes, json: gltf }=readRuntimeAsset('driver');
  assert.equal(gltf.meshes.length,31);assert.equal(gltf.materials.length,8);
  for(const name of ['Socket_Grip_Center','Socket_Face_Center','Driver_01_SWING_PIVOT'])
    assert.ok(gltf.nodes.some(node=>node.name===name),`Missing club socket: ${name}`);
  const engine=new NullEngine();let calls=0;
  const preview=createClubPreview(canvas(),CLUB_VISUALS['azure-comet-placeholder'],{engineFactory:()=>engine,
    load:(url,scene,options)=>{calls++;return LoadAssetContainerAsync(new Uint8Array(bytes),scene,options);}});
  try{assert.equal(await preview.ready,'ready');assert.equal(calls,1);assert.equal(preview.scene.materials.length,8);
    assert.equal(engine.activeRenderLoops.length,0);assert.ok(preview.scene.meshes.length>=31);
    assert.deepEqual(preview.scene.materials.map(m=>m.name).sort(),gltf.materials.map(m=>m.name).sort());
    const bounds=preview.scene.meshes.find(m=>m.name==='__root__').getHierarchyBoundingVectors(true),size=bounds.max.subtract(bounds.min);
    for(const [axis,expected] of [['x',.14830768],['y',1.1565],['z',.10850489]])assert.ok(Math.abs(size[axis]-expected)<1e-6);
    preview.resize();assert.equal(calls,1);
  }finally{preview.dispose();assert.equal(engine.scenes.length,0);}
});

test('missing model and disposal during asynchronous import stay optional and release resources', async () => {
  const failed=createClubPreview(canvas(),{url:'missing.glb'},{engineFactory:()=>new NullEngine(),load:()=>Promise.reject(new Error('404'))});
  assert.equal(await failed.ready,'unavailable');failed.dispose();assert.equal(failed.engine.scenes.length,0);
  let resolve,disposed=0;const loading=new Promise(r=>resolve=r);
  const pending=createClubPreview(canvas(),{url:'late.glb'},{engineFactory:()=>new NullEngine(),load:()=>loading});
  await Promise.resolve();pending.dispose();resolve({dispose(){disposed++;}});
  assert.equal(await pending.ready,'disposed');assert.equal(disposed,1);assert.equal(pending.engine.scenes.length,0);
});
