import { writeFileSync } from 'node:fs';
import { GolfGame } from '../../game/core/GolfGame.js';
import { terrainContact } from '../../game/physics/TerrainContact.js';
import { greenDistance } from '../../game/course/surfaceMetadata.js';

const game=new GolfGame();
const {config:c,terrain:t,shot:s,physics,wind}=game;
const starting=structuredClone(game.ball);
const h=c.hole;
const checks=new Set();
const selected=[];
const grades=['uphill','downhill','sidehill'];
let attempts=0;

function trial(item) {
  const {x,z,aim}=item.plan;
  if (game.hazardRegistry.outside({x,z},c.ballRadius)) return null;
  if (item.club!=='PT' && t.surfaceAt(x,z)==='green') return null;
  const b=structuredClone(starting);
  b.position={x,y:0,z};
  b.position.y=terrainContact(t,b.position,c.ballRadius).centerHeight;
  if (physics.collisions.penetrating(b.position,c.ballRadius))return null;
  s.reset();physics.hole.reset();physics.collisions.reset();game.hazards.reset();
  if (!s.setClub(item.club,b))return null;
  if(item.range) {
    if(item.club==='PT')s.setPuttRange(item.range,b);
    else s.setChipRange(item.range===55?35:item.range,b);
  }
  s.setShotType(item.type,b);
  if(item.spin)s.setSpin('vertical',item.spin,b);
  s.power=item.power;s.aim=aim;
  if(!s.launch(b,s.command(b),wind))return null;
  let active, first, nearTree;
  const activeSurfaces=new Set();
  for(let step=0;step<2200&&b.moving;step++){
    physics.step(b,c.fixedStep);
    if(b.powerSpin?.contacts>0&&!first)first={...b.position};
    if(b.powerSpin?.phase==='active'){
      const surface=t.surfaceAt(b.position.x,b.position.z);
      activeSurfaces.add(surface);
      if(!active)active={...b.position,surface,t:step*c.fixedStep};
      nearTree??=c.obstacles.find(o=>o.collisionEnabled&&Math.hypot(o.position.x-b.position.x,o.position.z-b.position.z)<1.6)?.id;
    }
    if(game.hazards.hit||game.hazardRegistry.outside(b.position,c.ballRadius)&&b.motionState==='ROLLING')break;
  }
  if(!active)return null;
  const n=t.normalAt(active.x,active.z);
  const forward=n.x*Math.sin(aim)+n.z*Math.cos(aim);
  const sideways=n.x*Math.cos(aim)-n.z*Math.sin(aim);
  const grade=Math.abs(sideways)>.035 && Math.abs(sideways)>Math.abs(forward)*1.35?'sidehill':
      forward<-.035?'uphill':forward>.035?'downhill':null;
  return {active,first,grade,activeSurfaces:[...activeSurfaces],fringe:greenDistance(active.x,active.z,h,c.surfaceGeometry),
    ended:b.powerSpin.phase,end:{...b.position},cup:b.holed,hazard:game.hazards.hit?.type??null,
    ob:game.hazardRegistry.outside(b.position,c.ballRadius),nearTree,travel:b.powerSpin.distance};
}
function consider(item, keys) {
 attempts++;
 const sample=trial(item);
 if(!sample)return;
 const newKeys=keys(sample).filter(k=>!checks.has(k));
 if(!newKeys.length)return;
 for(const k of newKeys)checks.add(k);
 selected.push({...item,checks:newKeys,forecast:sample});
}

const normal=(x,z,aim,power=.42,type='backspin',range=10,spin=0)=>({type,club:'SW',range,power,spin,plan:{x,z,aim}});
if(process.argv.includes('--cup')){
  const matches=[];
  for(const dz of [-17,-19,-22,-25,-28,17,19,22]){
    for(const dx of [2,-2,5,-5,0,8,-8]){
      for(const type of ['topspin','backspin']){
        for(const range of [20,55]){
          const direction=Math.atan2(-dx,-dz);
          for(const shift of [-.09,-.055,-.027,0,.027,.055,.09]){
            for(let step=18;step<=48;step++){
              const item=normal(h.x+dx,h.z+dz,direction+shift,step/50,type,range,.7*(type==='backspin'?-1:1));
              const sample=trial(item);
              if(!sample?.cup)continue;
              const near=[-.008,.008,-.016,.016].map(d=>trial({...item,power:item.power+d})?.cup??false);
              matches.push({...item,checks:['cup'],forecast:sample,robust:near.filter(Boolean).length});
              if(near.every(Boolean))break;
            }
            if(matches.some(m=>m.robust===4))break;
          }
          if(matches.some(m=>m.robust===4))break;
        }
        if(matches.some(m=>m.robust===4))break;
      }
      if(matches.some(m=>m.robust===4))break;
    }
    if(matches.some(m=>m.robust===4))break;
  }
  const chosen=matches.sort((a,b)=>b.robust-a.robust)[0];
  if(chosen)writeFileSync(new URL('./cup-plan.json',import.meta.url),JSON.stringify(chosen,null,2));
  console.log('Cup with active spin',matches.length,chosen);
  process.exit(chosen?0:1);
}
const surfaces=sample=>[
  ...(sample.active.surface==='tee'?[]:[sample.active.surface]),
  ...(sample.fringe>1.015&&sample.fringe<1.065?['fringe']:[]),
  ...(sample.activeSurfaces.includes('green')&&sample.activeSurfaces.some(s=>s!=='green')?['green-edge']:[]),
  ...(sample.grade?[sample.grade]:[]),
  ...(sample.cup?['cup']:[]),
  ...(sample.nearTree?['tree']:[]),
];
for(const x of [17,18,19,-17,-18,-19,3,-3,22,-22]){
 for(const dz of [0,5,-5,11,-11,16,-16,21,-21,26,-26]){
  for(const angle of [-Math.PI/2,Math.PI/2,0,Math.PI,Math.atan2(-x,-dz)]){
   for(const power of [.28,.41,.55,.72]){
    const type=(attempts%2===0)?'backspin':'topspin';
    consider(normal(h.x+x,h.z+dz,angle,power,type,power>.6?20:10,type==='backspin'?-.4:.5),surfaces);
    if(['rough','fairway','bunker','green','fringe','green-edge','cup',...grades].every(k=>checks.has(k)))break;
   }
   if(['rough','fairway','bunker','green','fringe','green-edge','cup',...grades].every(k=>checks.has(k)))break;
  }
 }
}
for(const x of [-58,-55,86,87,88,6,7,8,16,17,18,-22,-23,-25,-31]){
 for(const z of [-20,-16,-12,-8,-4,0,4,8,12]){
  for(const aim of [-Math.PI/2,Math.PI/2,0,Math.PI,.8,-.8]){
    for(const power of [.26,.39,.48,.61]){
     consider(normal(x,z,aim,power,'topspin'),sample=>[
       ...(sample.hazard==='WATER'?['water-during-spin']:[]),
       ...(sample.ob?['ob-during-spin']:[]),...(sample.nearTree?['tree']:[]),
     ]);
     if(['water-during-spin','ob-during-spin','tree'].every(k=>checks.has(k)))break;
    }
    if(['water-during-spin','ob-during-spin','tree'].every(k=>checks.has(k)))break;
  }
 }
 if(['water-during-spin','ob-during-spin','tree'].every(k=>checks.has(k)))break;
}
const extras=[
 {type:'backspin',club:'1W',power:.96,spin:-.2,checks:['wood']},
 {type:'topspin',club:'PW',power:1,spin:.8,checks:['wedge','full']},
 {type:'backspin',club:'SW',range:55,power:.48,spin:-.7,checks:['SW55']},
 {type:'topspin',club:'SW',range:20,power:.62,spin:.3,checks:['SW20']},
 {type:'tomahawk_backspin',club:'7I',power:.48,checks:['low-tomahawk']},
 {type:'backspin',club:'7I',power:.52,miss:true,checks:['missed-impact']},
 {type:'normal',club:'PT',range:10,power:.35,lie:'green',checks:['putter']},
];
writeFileSync(new URL('./gameplay-matrix.json',import.meta.url),JSON.stringify([...extras,...selected],null,2));
console.log(Math.round(attempts),'simulated choices',JSON.stringify([...checks]),selected.length,'targeted setups');
