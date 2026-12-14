const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || '/tmp/pangya-08c-qa/node_modules/playwright-core');
const run = process.argv[2] || 'after';
const profile = process.argv.includes('--touch') ? 'touch' : 'mouse';
const matrix = process.argv.includes('--matrix');
const soak = process.argv.includes('--soak');
const closeup = process.argv.includes('--closeup');
const cupOnly = process.argv.includes('--cup');
const output = __dirname;
const origin = process.env.GOLF_UAT_ORIGIN ?? 'http://127.0.0.1:3000/game';
const shotTypes = ['normal','backspin','topspin','tomahawk','tomahawk_backspin','tomahawk_topspin'];
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
const report = { run, profile, origin, cases: [], errors: [] };
const save = () => fs.writeFileSync(path.join(output,run+'.json'),JSON.stringify(report,null,2));
const target = (page,name) => page.getByRole('button',{name,exact:true});
const read = page => page.evaluate(()=>{
 const g=uat.game, s=g.snapshot();
 return {phase:s.status, feedback:s.feedback, power:s.power, elapsed:g.shot.elapsed, strokes:s.strokes,
   shotId:s.shotId, club:s.clubId, lie:s.surface, range:s.putting?s.puttRange:s.clubId==='SW'?s.clubNominalDistance:null,
   shotType:g.ball.shotType, selected:g.shot.shotType, impact:s.gauge.impactProfile,
   distance:s.distance, moving:g.ball.moving, position:{...g.ball.position}, holeState:g.ball.holeState,
   custom:g.ball.powerSpin?.phase ?? null, spinSetting:s.spin,
   hazardEvents:structuredClone(g.hazardRules.events)};
});
async function setup(page) {
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 const net=await page.context().newCDPSession(page);
 await net.send('Network.enable'); await net.send('Network.setCacheDisabled',{cacheDisabled:true});
 await net.send('Network.setBypassServiceWorker',{bypass:true});
 assert.equal((await page.goto(origin,{timeout:90000})).status(),200);
 await page.waitForFunction(()=>{
   const c=document.querySelector('canvas');
   if(!c)return false;
   const key=Object.keys(c).find(k=>k.startsWith('__reactFiber'));
   for(let f=c[key];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){
     const e=h.memoizedState?.current;
     if(e?.game?.shot&&e.golfer?.status==='ready'&&!e.disposed){window.uat=e;return true;}
   }
   return false;
 },null,{timeout:90000});
 report.environment=await page.evaluate(()=>({ width:innerWidth,height:innerHeight,touch:navigator.maxTouchPoints,
   browser:navigator.userAgent, period:uat.game.config.powerPeriod }));
 await page.evaluate(()=>{
   const e=uat,g=e.game;
   const hook=(o,key,fn)=>{
     const original=o[key].bind(o);
     o[key]=(...args)=>fn(original,args);
   };
   const unpack=b=>({ position:{...b.position}, velocity:{...b.velocity}, spin:{...b.spin},
     omega:b.powerSpin?.angularSpeed??null, active:b.powerSpin?.phase??null, motion:b.motionState,
     landing:b.specialLanding, moving:b.moving, surface:g.terrain.surfaceAt(b.position.x,b.position.z),
     hole:b.holeState, spinDistance:b.powerSpin?.distance??null });
   hook(g.shot,'onLaunch',(original,args)=>{
     if(window.audit){audit.launches++;audit.command=structuredClone(args[1]);}
     return original(...args);
   });
   hook(g.physics,'resolveGround',(original,args)=>{
     if(!window.audit||!args[0].moving)return original(...args);
     const before=unpack(args[0]), result=original(...args);
     audit.contacts.push({t:audit.tick*g.config.fixedStep,before,after:unpack(args[0])});
     return result;
   });
   hook(g.physics,'step',(original,args)=>{
     const a=window.audit,b=args[0], moving=b.moving;
     const result=original(...args);
     if(a&&moving){
       a.tick++;
       const sample=unpack(b);
       if(a.tick%4===0||sample.active!==a.phase||sample.motion!==a.motion||!b.moving){
         a.samples.push({t:a.tick*g.config.fixedStep,...sample});
         a.phase=sample.active;a.motion=sample.motion;
       }
     }
     return result;
   });
   hook(e.tomahawkVfx,'start',(original,args)=>{
     if(window.audit)audit.tomahawkVfx++;
     return original(...args);
   });
   hook(e.audio,'play',(original,args)=>{
     if(window.audit)audit.cues.push(args[0]);return original(...args);
   });
   if(e.audio.setPowerSpin)hook(e.audio,'setPowerSpin',(original,args)=>{
     const before=e.audio.powerSpinLoop?.mode??null;
     const result=original(...args);
     const after=e.audio.powerSpinLoop?.mode??null;
     if(window.audit&&before!==after)audit.sound.push({before,after,t:audit.tick*g.config.fixedStep});
     return result;
   });
   hook(e,'frame',(original,args)=>{
     const start=performance.now(), dt=e.engine.getDeltaTime(), result=original(...args);
     if(window.audit){
       const fx=e.powerSpinVfx;
       audit.frames.push([dt,performance.now()-start,e.world.scene.meshes.length,e.engine._drawCalls?.current??null,
         fx?.activeDecals??0,fx?.particleCount??0,fx?.activeMode??null]);
     }
     return result;
   });
 });
}
const activate = locator => profile==='touch'?locator.tap():locator.click();
async function place(page,item) {
 if(!item.lie && !item.plan)return;
 await page.evaluate(item=>{
   const e=uat,g=e.game,c=g.config,t=g.terrain,b=g.ball,h=c.hole;
   const target=item.plan??(()=> {
     for(let dz=-12;dz>=-160;dz-=2)for(const dx of [0,6,-6,12,-12,20,-20,26,-26,35,-35]){
       const p={x:h.x+dx,z:h.z+dz};
       if(t.surfaceAt(p.x,p.z)===item.lie)return p;
     }
     return null;
   })();
   if(!target)throw Error('No fixture lie '+item.lie);
   const p=b.position; p.x=target.x;p.z=target.z;
   let x=p.x,z=p.z;
   for(let i=0;i<5;i++){const n=t.normalAt(x,z);x=p.x-c.ballRadius*n.x;z=p.z-c.ballRadius*n.z;}
   p.y=t.heightAt(x,z)+c.ballRadius*t.normalAt(x,z).y;
   g.resetAim();
   if(target.aim!==undefined)g.nudgeAim(target.aim-g.shot.aim);
   else if(item.club==='PT')g.nudgeAim(Math.PI/2);
   e.presentation.reset(b);e.refreshPrediction(true);e.publish();
 },item);
}
async function reset(page) {
 await activate(target(page,'Game menu'));
 await activate(page.getByRole('button',{name:/เริ่มหลุมใหม่/}));
 await sleep(170);
}
async function configure(page,item) {
 await place(page,item);
 const id=item.club;
 for(let i=0;i<14;i++){
   const s=await read(page);if(s.club===id)break;
   const longer=await page.evaluate(({a,b})=>{
     const clubs=uat.game.config.clubSet.clubs.map(c=>c.id);return clubs.indexOf(a)>clubs.indexOf(b);
   },{a:s.club,b:id});
   await activate(target(page,longer?'Longer club':'Shorter club'));
 }
 assert.equal((await read(page)).club,id);
 if(item.range)await activate(target(page,item.range+'m'));
 if(item.spin){
   await activate(target(page,'Mobile spin settings'));
   const label=(item.spin<0?'Decrease':'Increase')+' Top / Back';
   for(let i=0;i<Math.round(Math.abs(item.spin)*10);i++)await activate(target(page,label));
   await activate(target(page,'Close spin settings'));
   assert.ok(Math.abs((await read(page)).spinSetting.vertical-item.spin)<.001);
 }
 if(id==='PT'){
   assert.equal(await target(page,'Shot mode and spin selector').count(),0);
   assert.equal(await target(page,'Mobile spin settings').count(),0);
 }
 if(item.type!=='normal'){
   await activate(target(page,'Shot mode and spin selector'));
   await activate(page.locator('button[data-shot-type="'+item.type+'"]'));
 }
 assert.equal((await read(page)).selected,item.type);
}
async function press(page) {
 const rect=await target(page,'Shoot ball').boundingBox();
 assert.ok(rect);
 const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
 if(profile==='touch')await page.touchscreen.tap(x,y);
 else await page.mouse.click(x,y);
}
async function one(page,item) {
 const ready=await read(page);
 assert.equal(ready.phase,'IDLE');
 await page.evaluate(()=>{window.audit={launches:0,tomahawkVfx:0,tick:0,frames:[],samples:[],contacts:[],cues:[],sound:[]};});
 await press(page);
 await page.waitForFunction(()=>uat.game.shot.state==='POWER',null,{timeout:3500});
 await page.waitForFunction(p=>uat.game.shot.elapsed>=p,item.power===1?2.875:item.power*2.85-.022,{timeout:6000});
 await press(page);
 await page.waitForFunction(()=>uat.game.shot.state==='ACCURACY',null,{timeout:3500});
 const locked=await read(page);
 await page.waitForFunction(t=>uat.game.shot.elapsed>=t,item.miss?0.03:.30+.84/.26-.028,{timeout:6000});
 await press(page);
 const launched=await read(page);
 assert.equal(launched.phase,'BALL_MOVING');
 if(!item.miss&&launched.feedback!=='PERFECT')console.log('timing sample',item.type,launched.feedback);
 assert.equal(launched.strokes,ready.strokes+1);
 assert.equal(launched.shotId,ready.shotId+1);
 const box=await target(page,'Shoot ball').boundingBox();
 if(box&&await target(page,'Shoot ball').isDisabled()){
   if(profile==='touch')await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
   else await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
 }
 await page.waitForFunction(()=>['IDLE','HOLE_COMPLETE'].includes(uat.game.snapshot().status),null,{timeout:32000});
 const settled=await read(page);
 const audit=await page.evaluate(()=>{const a=window.audit;window.audit=null;return a;});
 assert.equal(audit.launches,1);assert.equal(settled.shotId,launched.shotId);
 const record={item,ready,locked,launched,settled,audit};
 report.cases.push(record);save();
 console.log(run,item.type,item.club,item.range??'',item.lie??'tee',Math.round(launched.power*100)+'%',launched.feedback,
   'contacts',audit.contacts.length,'spin',audit.samples.find(s=>s.active==='active')?.t??'-','end',settled.phase,settled.distance.toFixed(2));
 return record;
}
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const viewport={width:660,height:820};
 const page=await browser.newPage({viewport,hasTouch:profile==='touch',isMobile:profile==='touch',serviceWorkers:'block',
   recordVideo:matrix||soak?undefined:{dir:path.join(output,'video-raw'),size:viewport}});
 try {
   await setup(page);
   const cdp=await page.context().newCDPSession(page);
   const resources=async()=>{
     await cdp.send('HeapProfiler.collectGarbage');
     return {...(await cdp.send('Runtime.getHeapUsage')), ...(await page.evaluate(()=>{
       const e=uat;
       return {meshes:e.world.scene.meshes.length,textures:e.world.scene.textures.length,
         decals:e.powerSpinVfx?.activeDecals??0,particles:e.powerSpinVfx?.particleCount??0};
     }))};
   };
   report.initialResources=await resources();
   if(closeup)await page.evaluate(()=>{
     const e=uat,c=e.camera.camera;
     e.world.scene.onBeforeRenderObservable.add(()=>{
       const b=e.game.ball, phase=b.powerSpin?.phase;
       if(!b.powerSpin || phase==='approach')return;
       c.setTarget(new c.target.constructor(b.position.x,b.position.y+.04,b.position.z));
       c.alpha=.26;c.beta=.74;c.radius=3.5;
     });
   });
   const cleanShot={type:'backspin',club:'SW',range:20,power:.53,plan:{x:4,z:360,aim:.12}};
   const items=closeup?[cleanShot]:cupOnly?[require('./cup-plan.json')]:soak?Array.from({length:7},()=>cleanShot):matrix?require('./gameplay-matrix.json'):shotTypes.map(type=>({type,club:'7I',power:.89}));
   const section=process.argv.find(arg=>arg.startsWith('--take='))?.slice(7).split(':').map(Number);
   for(const item of section?items.slice(...section):items){

     for(let attempt=0;attempt<3;attempt++){
       if((!soak&&report.cases.length)||attempt)await reset(page);
       await configure(page,item);
       const record=await one(page,item);
       const expected=item.miss||item.type.startsWith('tomahawk')&&item.power<.8?'normal':item.type;
       if(record.launched.shotType===expected){
         record.matched=true;
         if(soak){record.resources=await resources();save();}
         break;
       }
     }
     assert.equal(report.cases.at(-1).matched,true,JSON.stringify(item));
   }
   if(closeup)await sleep(1300);
   report.beforeReset=await resources();
   if(cupOnly){
     const shot=report.cases.at(-1);
     assert.equal(shot.settled.phase,'HOLE_COMPLETE');
     assert.ok(shot.audit.samples.some(sample=>sample.active==='active'));
     const celebration=page.locator('.holeCelebration button');
     if(await celebration.count())await celebration.click({timeout:10000});
     await page.evaluate(()=>{window.previousHole=uat;});
     await target(page,'Next Hole').click({timeout:12000});
     report.holeTransition=await page.waitForFunction(()=>{
       const old=window.previousHole, canvas=document.querySelector('canvas');
       if(!canvas||!old.disposed)return false;
       const key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber'));
       for(let f=canvas[key];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){
         const engine=h.memoizedState?.current;
         if(engine?.game?.config.holeNumber===2&&engine.golfer?.status==='ready'){
           window.uat=engine;
           return {oldDisposed:old.disposed,sceneDisposed:old.world.scene.isDisposed,
             oldDecals:old.powerSpinVfx.activeDecals,newDecals:engine.powerSpinVfx.activeDecals,
             oldRenderLoops:old.engine.activeRenderLoops.length,hole:engine.game.config.holeNumber};
         }
       }
       return false;
     },null,{timeout:45000}).then(handle=>handle.jsonValue());
     assert.deepEqual(report.holeTransition,{oldDisposed:true,sceneDisposed:true,oldDecals:0,newDecals:0,oldRenderLoops:0,hole:2});
   }else await reset(page);
   report.afterReset=await resources();
   assert.equal(report.afterReset.decals,0);
   assert.equal(report.afterReset.particles,0);
   assert.deepEqual(report.errors,[]);
   report.status='PASS';
 } catch(error){report.failure=error.stack;throw error;}
 finally{
   save();const video=page.video();await page.close();
   if(video){await video.saveAs(path.join(output,run+'.webm'));await video.delete();}
   await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
