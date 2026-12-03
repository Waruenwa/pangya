import fs from 'node:fs';
import {GAME_CONFIG as C} from '../game/config/gameConfig.js';
import {FLAT_TERRAIN} from '../game/course/terrainData.js';
import {PhysicsSystem,createBallState} from '../game/systems/PhysicsSystem.js';
import {ShotSystem} from '../game/systems/ShotSystem.js';
import {CollisionSystem} from '../game/physics/CollisionSystem.js';
import {ObstacleRegistry} from '../game/world/ObstacleRegistry.js';
import {GolfGame} from '../game/core/GolfGame.js';
const output=process.argv[2]||'artifacts/pr2-3-5/calibration-before.json';
const command=(power=.5,spin={vertical:0,horizontal:0},accuracy=0)=>({version:1,clubId:'iron',power,accuracy,aimAngle:0,spin});
const base={...C,tee:{x:0,z:0},terrain:FLAT_TERRAIN,hole:{x:1e6,z:1e6}};
function fixture({surface='fairway',power=.5,spin={vertical:0,horizontal:0},wind={x:0,z:0},accuracy=0,drop=false,slope=0}={}){
 const n={x:0,y:1/Math.hypot(1,slope),z:-slope/Math.hypot(1,slope)};
 const terrain={heightAt:(x,z)=>z*slope,normalAt:()=>n,surfaceAt:()=>surface,propertiesAt:()=>C.surfaces[surface]};
 const f=new PhysicsSystem(base,terrain,new CollisionSystem(new ObstacleRegistry([]))),b=createBallState(base),shot=new ShotSystem(base,terrain);
 shot.launch(b,command(power,spin,accuracy),wind);if(drop){Object.assign(b.position,{x:0,y:.23,z:0});Object.assign(b.velocity,{x:0,y:-8,z:5});b.spin={...spin};}
 let peak=0,landing=null,path=0,ticks=0,energyMax=0;const start=performance.now();
 while(b.moving&&ticks<14400){const x=b.position.x,z=b.position.z;f.step(b,C.fixedStep);ticks++;path+=Math.hypot(b.position.x-x,b.position.z-z);peak=Math.max(peak,b.position.y-terrain.heightAt(b.position.x,b.position.z)-C.ballRadius);if(!landing&&['ROLLING','BOUNCING'].includes(b.motionState))landing={...b.position};energyMax=Math.max(energyMax,.5*Object.values(b.velocity).reduce((a,v)=>a+v*v,0)+.5*C.spin.energySpeed**2*(b.spin.vertical**2+b.spin.horizontal**2)+C.gravity*b.position.y);}
 return {surface,power,spin,wind,accuracy,slope,drop,position:b.position,distance:Math.hypot(b.position.x,b.position.z),peak,landing,rollout:landing?Math.hypot(b.position.x-landing.x,b.position.z-landing.z):null,path,time:ticks*C.fixedStep,rested:!b.moving,energyMax,cpuMs:performance.now()-start};
}
const report={physicsVersion:C.physicsVersion,fixedStep:C.fixedStep,config:JSON.parse(JSON.stringify(C)),power:[.25,.5,.75,1].map(power=>fixture({power})),wind:[{x:0,z:0},{x:0,z:-3},{x:0,z:3},{x:3,z:0}].map(wind=>fixture({wind})),spin:[{vertical:0,horizontal:0},{vertical:.8,horizontal:0},{vertical:-.8,horizontal:0},{vertical:0,horizontal:-.8},{vertical:0,horizontal:.8}].map(spin=>fixture({spin})),surfaces:Object.keys(C.surfaces).map(surface=>fixture({surface,drop:true,spin:{vertical:.8,horizontal:.4}})),slopes:[0,.05,-.05].map(slope=>fixture({slope,power:.25})),accuracy:[-.5,0,.5].map(accuracy=>fixture({accuracy})),routes:[]};
for(const p of [.25,.3,.35,.4,.45])for(const a of [-.35,-.25,-.15,-.05,.05]){
 const g=new GolfGame({...C,wind:{...C.wind,enabled:false}});g.executeShot({...command(p),aimAngle:a});for(let i=0;i<7200&&g.ball.moving;i++)g.advance(C.fixedStep);
 if(g.snapshot().surface==='fairway'&&!g.hazardRules.lastEvent)report.routes.push({power:p,aimAngle:a,position:g.ball.position,distance:g.snapshot().distance,collision:g.physics.collisions.last?.id??null});
}
report.holeGrid=[];
for(const flag of [false,true])for(const offset of [0,.15,.28,.34,.4,.48,.54])for(const speed of [.7,1.5,3,6,8]){
 const c={...C,terrain:FLAT_TERRAIN,cup:{...C.cup,flagstickEnabled:flag}},f=new PhysicsSystem(c,undefined,new CollisionSystem(new ObstacleRegistry([]))),b=createBallState(c);
 Object.assign(b.position,{x:offset,y:.22,z:69.1});b.velocity.z=speed;b.moving=true;const types=new Set(),angles=[];const original=f.hole.resolve.bind(f.hole);
 f.hole.resolve=(ball,hit)=>{types.add(hit.type);if(hit.type==='LIP')angles.push(Math.atan2(ball.position.z-70,ball.position.x));return original(ball,hit);};
 let ticks=0;for(;ticks<3600&&b.moving;ticks++)f.step(b,C.fixedStep);
 const escaped=Math.hypot(b.position.x,b.position.z-70)>c.holeRadius+c.ballRadius,arcDegrees=angles.length?(Math.max(...angles)-Math.min(...angles))*180/Math.PI:0;
 report.holeGrid.push({flag,offset,speed,holed:b.holed,rested:!b.moving,state:b.holeState,types:[...types],arcDegrees,escaped,glancingLipOut:offset>c.ballRadius&&!b.holed&&types.has('LIP')&&arcDegrees>17&&escaped,position:b.position,ticks});
}
fs.writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify({output,power:report.power.map(r=>r.distance),wind:report.wind.map(r=>r.position),routes:report.routes},null,2));
