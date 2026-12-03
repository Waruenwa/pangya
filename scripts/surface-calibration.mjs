import { writeFileSync } from 'node:fs';
import { GAME_CONFIG as C } from '../game/config/gameConfig.js';
import { FLAT_TERRAIN } from '../game/course/terrainData.js';
import { PhysicsSystem, createBallState } from '../game/systems/PhysicsSystem.js';
import { ShotSystem } from '../game/systems/ShotSystem.js';
import { CollisionSystem } from '../game/physics/CollisionSystem.js';
import { ObstacleRegistry } from '../game/world/ObstacleRegistry.js';
const results=[];
const config={...C,terrain:FLAT_TERRAIN,hole:{x:1e6,z:1e6}};
for(const type of Object.keys(C.surfaces)){
 const terrain={heightAt:()=>0,normalAt:()=>({x:0,y:1,z:0}),surfaceAt:()=>type,propertiesAt:()=>C.surfaces[type]};
 const physics=new PhysicsSystem(config,terrain,new CollisionSystem(new ObstacleRegistry([])));
 const ball=createBallState(config);ball.position.y+=.01;Object.assign(ball.velocity,{x:0,y:-8,z:5});ball.spin={vertical:.8,horizontal:.4};ball.moving=true;
 let peak=0,path=0,ticks=0,spinAtHalfSecond;
 while(ball.moving&&ticks<14400){const p={...ball.position};physics.step(ball,C.fixedStep);ticks++;peak=Math.max(peak,ball.position.y-C.ballRadius);path+=Math.hypot(ball.position.x-p.x,ball.position.z-p.z);if(ticks===60)spinAtHalfSecond={...ball.spin};}
 const shot=new ShotSystem(config,terrain),launch=createBallState(config);shot.launch(launch,{version:1,clubId:'iron',power:.5,accuracy:.5,aimAngle:0,spin:{vertical:0,horizontal:0}},{x:0,z:0});
 results.push({surface:type,material:C.surfaces[type],fixture:{velocity:{x:0,y:-8,z:5},height:.01,spin:{vertical:.8,horizontal:.4}},bounceHeight:peak,totalTravel:path,timeToRest:ticks*C.fixedStep,rested:!ball.moving,spinAtHalfSecond:spinAtHalfSecond ?? { ...ball.spin },effectiveLaunchSpeed:Math.hypot(...Object.values(launch.velocity)),launchHeading:Math.atan2(launch.heading.x,launch.heading.z)});
}
writeFileSync(new URL('../artifacts/pr2-3-2/'+(process.argv.includes('--before')?'surface-before.json':'surface-after.json'),import.meta.url),JSON.stringify({physicsVersion:C.physicsVersion,fixedStep:C.fixedStep,results},null,2));
console.log(results.map(r=>({surface:r.surface,bounce:r.bounceHeight,travel:r.totalTravel,rest:r.timeToRest,spin:r.spinAtHalfSecond,speed:r.effectiveLaunchSpeed})));
