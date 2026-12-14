import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function run(root) {
  const { GolfGame } = await import(pathToFileURL(resolve(root,'game/core/GolfGame.js')));
  const { PhysicsSystem, createBallState } = await import(pathToFileURL(resolve(root,'game/systems/PhysicsSystem.js')));
  const { ShotSystem } = await import(pathToFileURL(resolve(root,'game/systems/ShotSystem.js')));
  const { GAME_CONFIG, LEGACY_SURFACES } = await import(pathToFileURL(resolve(root,'game/config/gameConfig.js')));
  const internalChipRanges=[10,20,35];
  const all=new GolfGame().config.clubSet.clubs.flatMap(({id,category})=>
    (id==='PT'?[10,20,30]:id==='SW'?internalChipRanges:[null]).flatMap(range=>
      [.22,.56,.9].map((power,i)=>({id,category,range,power,accuracy:[-.45,0,.24][i],
        spin:[-.47,0,.62][i],type:'normal'}))));
  all.push({id:'7I',category:'iron',range:null,power:.91,accuracy:0,spin:0,type:'tomahawk'});
  return all.map(({id,category,range,power,accuracy,spin,type})=>{
    const surface=category==='putter'?'green':power<.3?'rough':power<.8?'fairway':'bunker';
    const terrain={heightAt:()=>0,normalAt:()=>({x:0,y:1,z:0}),surfaceAt:()=>surface,
      propertiesAt:()=>GAME_CONFIG.surfaces[surface]??LEGACY_SURFACES[surface]};
    const config={...GAME_CONFIG,tee:{x:0,z:0},hole:{x:1e3,z:1e3},obstacles:[],vegetationPhysics:false};
    const physics=new PhysicsSystem(config,terrain), shots=new ShotSystem(config,terrain), ball=createBallState(config);
    ball.position.y=config.ballRadius;
    assert.equal(shots.setClub(id,ball),true);
    if(id==='SW')shots.setChipRange(range,ball);
    if(id==='PT')shots.setPuttRange(range,ball);
    shots.setShotType(type,ball);
    shots.setSpin('vertical',spin,ball);
    shots.power=power;
    const command={...shots.command(ball),accuracy};
    assert.equal(shots.launch(ball,command,{x:1.3,z:.6}),true);
    let ticks=0;
    const hash=createHash('sha256');
    while(ball.moving&&ticks<4000){
      physics.step(ball,config.fixedStep);
      hash.update(JSON.stringify(ball));ticks++;
    }
    assert.equal(ball.moving,false,id);
    return {id,range,surface,type,command,ticks,final:ball.position,sha256:hash.digest('hex')};
  });
}
const before=await run(process.argv[2]);
const after=await run(process.argv[3]);
assert.deepEqual(after,before);
const evidence={status:'PASS',shots:before.length,ticks:before.reduce((sum,s)=>sum+s.ticks,0),comparisons:before};
writeFileSync(new URL('./replay.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
console.log('PASS',evidence.shots,'trajectories',evidence.ticks,'byte-identical fixed ticks');
