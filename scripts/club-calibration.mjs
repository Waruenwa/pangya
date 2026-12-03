import fs from 'node:fs';
import {GAME_CONFIG as C} from '../game/config/gameConfig.js';
import {STANDARD_CLUB_SET as SET} from '../game/config/clubSet.js';
import {PhysicsSystem,createBallState} from '../game/systems/PhysicsSystem.js';
import {ShotSystem} from '../game/systems/ShotSystem.js';
import {CollisionSystem} from '../game/physics/CollisionSystem.js';
import {ObstacleRegistry} from '../game/world/ObstacleRegistry.js';
const config={...C,terrain:{version:1,id:'club-calibration-flat',hills:[]},hole:{x:1e6,z:1e6}};
const results=[];
for(const club of SET.clubs){
 const surface=club.mode==='putt'?'green':'tee';
 const terrain={heightAt:()=>0,normalAt:()=>({x:0,y:1,z:0}),surfaceAt:()=>surface,propertiesAt:()=>C.surfaces[surface]};
 const ball=createBallState(config),shot=new ShotSystem(config,terrain),physics=new PhysicsSystem(config,terrain,new CollisionSystem(new ObstacleRegistry([])));
 let first=null,peak=ball.position.y,ticks=0;
 physics.groundContact=b=>{first??={...b.position};physics.resolveGround(b);};
 shot.launch(ball,{version:2,clubSetId:SET.id,clubId:club.id,power:1,accuracy:0,aimAngle:0,spin:{vertical:0,horizontal:0}},{x:0,z:0});
 while(ball.moving&&ticks++<14400){physics.step(ball,C.fixedStep);peak=Math.max(peak,ball.position.y);}
 if(ball.moving)throw new Error(`${club.id} did not settle`);
 results.push({clubId:club.id,nominalMetres:club.nominalDistance,maxSpeed:club.maxSpeed,loftDegrees:club.loft*180/Math.PI,
  firstLandingMetres:first?Math.hypot(first.x-C.tee.x,first.z-C.tee.z):null,rollEndMetres:Math.hypot(ball.position.x-C.tee.x,ball.position.z-C.tee.z),peakAboveLie:peak-C.ballRadius,timeSeconds:ticks*C.fixedStep});
}
const output=process.argv[2]||'artifacts/pr3/club-calibration.json';
fs.writeFileSync(output,JSON.stringify({fixture:'Real launch/120-Hz physics, uniform flat tee (flight) or green (PT), zero wind/spin/accuracy, full power, no obstacles/hazards/cup in path. Not a guarantee for actual course lies.',results},null,2));
console.log(JSON.stringify(results,null,2));
