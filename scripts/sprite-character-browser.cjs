// Local WebGL prototype checks. Fixture camera/terrain inspections are labeled;
// actual shots and mode changes use the existing UI/keyboard paths.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.GOLF_PLAYWRIGHT_MODULE);
const origin=process.env.GOLF_TEST_ORIGIN||'http://127.0.0.1:3100';
const out=path.resolve(process.env.GOLF_ARTIFACT_DIR||'artifacts/character-2d-prototype/browser');
fs.mkdirSync(out,{recursive:true});
const report={checks:[],pageErrors:[],consoleErrors:[],expectedAssetErrors:[],pairs:[]};
const save=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
async function check(name,fn){try{const evidence=await fn();report.checks.push({name,status:'PASS',evidence});console.log('PASS',name);}catch(e){report.checks.push({name,status:'FAIL',error:e.stack});console.error('FAIL',name,e.message);}save();}
async function attach(p){await p.waitForFunction(()=>{const c=document.querySelector('canvas');if(!c)return false;const key=Object.keys(c).find(k=>k.startsWith('__reactFiber'));for(let f=c[key];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){const e=h.memoizedState?.current;if(e?.game?.shot&&e.golfer){window.__golf=e;return true;}}return false;});await p.evaluate(()=>__golf.golfer.ready);await p.waitForFunction(()=>__golf.golfer.status==='ready'&&__golf.golfer.character.meshes.every(m=>m.isReady(true)));}
async function mode(p,m){await p.getByRole('button',{name:m==='2d'?'2D · Prototype':'3D · Aster',exact:true}).click();if(m==='2d')await p.waitForFunction(()=>__golf.spriteGolfer.status!=='loading');await p.evaluate(()=>{const e=__golf;e.spriteGolfer?.sync(e.game.ball,e.game.shot.aim,e.camera.mode,Boolean(e.game.hazardRules.pending));e.applyCharacterMode();e.world.scene.render();});}
const resume=p=>p.evaluate(()=>__golf.engine.runRenderLoop(__golf.renderFrame));
const stop=p=>p.evaluate(()=>__golf.engine.stopRenderLoop(__golf.renderFrame));
async function pair(p,label){await stop(p);const before=await p.evaluate(()=>({game:__golf.game.exportState(),camera:[__golf.camera.camera.alpha,__golf.camera.camera.beta,__golf.camera.camera.radius,...__golf.camera.camera.target.asArray()]}));for(const m of ['3d','2d']){await mode(p,m);await p.screenshot({path:path.join(out,`${label}-${m}.png`)});}const after=await p.evaluate(()=>({game:__golf.game.exportState(),camera:[__golf.camera.camera.alpha,__golf.camera.camera.beta,__golf.camera.camera.radius,...__golf.camera.camera.target.asArray()]}));assert.deepEqual(after,before,'comparison preserves camera, ball, shot and gauge');report.pairs.push({label,camera:before.camera,identicalState:true});save();}
async function state(p){return p.evaluate(()=>{const e=__golf,v=e.spriteGolfer;return{mode:e.characterMode,phase:v?.animation.phase,seconds:v?.animation.seconds,view:v?.viewIndex,frame:v?.frameIndex,position:v?.position.asArray(),soleGap:v?v.position.y-e.game.terrain.heightAt(v.position.x,v.position.z):null,
  cardEnabled:v?.root.isEnabled(),asterEnabled:e.golfer.root.isEnabled(),ball:structuredClone(e.game.ball),strokes:e.game.shot.strokes,shotState:e.game.shot.state,cameraMode:e.camera.mode,meshes:e.world.scene.meshes.length,loops:e.engine.activeRenderLoops.length};});}
async function reset(p){await p.getByRole('button',{name:'Reset game ↺',exact:true}).click();await resume(p);await p.clock.runFor(1800);}

(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();try{
 const context=await browser.newContext({viewport:{width:1440,height:900}}),p=await context.newPage();
 p.on('pageerror',e=>report.pageErrors.push(e.stack));p.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});
 await p.clock.install();await p.goto(origin+'/game');await attach(p);await p.clock.runFor(1800);
 await check('real UI mode switching, transparent GPU texture, exact same-camera idle comparison',async()=>{
  await mode(p,'2d');await p.waitForFunction(()=>__golf.spriteGolfer.root.isReady(true));await p.clock.runFor(1800);
  await pair(p,'idle');const s=await state(p);assert.equal(s.cardEnabled,true);assert.equal(s.asterEnabled,false);assert.equal(s.soleGap,0);
  return{...s,texture:await p.evaluate(()=>({ready:__golf.spriteGolfer.texture.isReady(),alpha:__golf.spriteGolfer.texture.hasAlpha,size:__golf.spriteGolfer.texture.getSize()}))};
 });
 await check('actual aiming rotates actor with fixed ball and preserves the same camera in both modes',async()=>{
  await resume(p);const before=(await state(p)).ball;await p.locator('canvas').focus();await p.keyboard.down('KeyA');await p.clock.runFor(400);await p.keyboard.up('KeyA');await p.clock.runFor(1600);assert.deepEqual((await state(p)).ball,before);await pair(p,'aim');return state(p);
 });
 await check('native three-click shot: all six phases, immediate impact, world club contact, follow-through and completed shot',async()=>{
  await reset(p);await p.evaluate(()=>{window.__spritePhases=[];window.__spriteLaunches=[];const e=__golf;e.world.scene.onBeforeRenderObservable.add(()=>{const phase=e.spriteGolfer.animation.phase;if(__spritePhases.at(-1)!==phase)__spritePhases.push(phase);});const old=e.game.shot.onLaunch;e.game.shot.onLaunch=(ball,c,id)=>{old(ball,c,id);__spriteLaunches.push({id,phase:e.spriteGolfer.animation.phase,time:e.spriteGolfer.animation.seconds,moving:ball.moving});};});
  await p.keyboard.press('Space');await p.clock.runFor(220);assert.equal((await state(p)).phase,'Address');await pair(p,'address');
  await resume(p);await p.clock.runFor(1730);assert.equal((await state(p)).phase,'Backswing');await pair(p,'backswing');
  await resume(p);await p.keyboard.press('Space');const perfect=await p.evaluate(()=>__golf.game.shot.power*(1-__golf.config.gauge.perfectPosition)/__golf.config.gauge.returnSpeed);await p.clock.runFor(Math.max(0,perfect*1000-30));assert.equal((await state(p)).phase,'Downswing');await pair(p,'downswing');
  await resume(p);await p.keyboard.press('Space');const event=await p.evaluate(()=>__spriteLaunches.at(-1));assert.equal(event.phase,'Impact');assert.equal(event.time,2/60);assert.equal(event.moving,false);await pair(p,'impact');
  const contact=await p.evaluate(()=>{const e=__golf,v=e.spriteGolfer;v.updateView();v.clubRoot.computeWorldMatrix(true);const V=v.position.constructor,face=V.TransformCoordinates(v.clubAsset.sockets.Socket_Face_Center,v.clubRoot.getWorldMatrix());return{faceError:V.Distance(face,v.clubFace),handError:V.Distance(V.TransformCoordinates(v.clubAsset.sockets.Socket_Grip_Center,v.clubRoot.getWorldMatrix()),v.clubHand),origin:v.position.asArray()};});assert.ok(contact.faceError<1e-5&&contact.handError<1e-5);
  await resume(p);await p.clock.runFor(160);assert.equal((await state(p)).phase,'FollowThrough');await pair(p,'follow-through');
  await resume(p);let steps=0;while((await state(p)).ball.moving&&steps++<120)await p.clock.runFor(500);await p.clock.runFor(1800);const settled=await state(p);assert.equal(settled.ball.moving,false);assert.equal(settled.strokes,1);assert.equal(settled.phase,'Idle');assert.notDeepEqual(settled.position,contact.origin);await pair(p,'next-lie');
  const phases=await p.evaluate(()=>__spritePhases);for(const phase of ['Idle','Address','Backswing','Downswing','Impact','FollowThrough'])assert.ok(phases.includes(phase));return{event,contact,settled,phases};
 });
 await check('eight explicit orbit fixtures, no mirrored UVs, exact ground pivot and pitched camera comparisons',async()=>{
  await reset(p);await stop(p);const views=[];
  for(let i=0;i<8;i++){
   const row=await p.evaluate(i=>{const e=__golf,v=e.spriteGolfer,c=e.camera.camera,V=v.position.constructor;e.camera.clearInertia();e.camera.returnTime=0;const a=i*Math.PI/4,centre=v.position.add(new V(0,3,0));c.setTarget(centre);c.setPosition(centre.add(new V(Math.cos(a)*12,4,Math.sin(a)*12)));c.getViewMatrix(true);v.sync(e.game.ball,e.game.shot.aim);e.world.scene.render();return{view:v.viewIndex,frame:v.frameIndex,scales:[v.texture.uScale,v.texture.vScale],gap:v.position.y-e.game.terrain.heightAt(v.position.x,v.position.z)};},i);
   assert.equal(row.view,i);assert.equal(row.gap,0);assert.ok(row.scales.every(x=>x>0));views.push(row);await pair(p,'orbit-'+i);
  }
  await p.evaluate(()=>{const e=__golf,c=e.camera.camera;e.camera.clearInertia();e.camera.returnTime=0;c.beta=.4;c.getViewMatrix(true);e.spriteGolfer.updateView();e.world.scene.render();});await pair(p,'high-pitch');return views;
 });
 await check('Top View, sloped terrain fixtures, thirteen real club selections and resource reuse',async()=>{
  await reset(p);await p.keyboard.press('KeyV');await p.clock.runFor(1800);assert.equal((await state(p)).cardEnabled,false);await p.screenshot({path:path.join(out,'top-view.png')});await p.keyboard.press('KeyV');await p.clock.runFor(1800);assert.equal((await state(p)).cardEnabled,true);
  const slopes=[];for(const[x,z]of[[-10,25],[0,65]]){await p.evaluate(([x,z])=>{const e=__golf;e.game.reset();Object.assign(e.game.ball.position,{x,z,y:e.game.terrain.heightAt(x,z)+e.config.ballRadius});e.game.resetAim();e.golfer.resetAnimation();e.spriteGolfer.resetAnimation();e.presentation.reset(e.game.ball);e.camera.recover(e.game.ball);e.refreshPrediction(true);e.publish();},[x,z]);await p.clock.runFor(1800);assert.equal((await state(p)).soleGap,0);await pair(p,'terrain-'+z);slopes.push(await state(p));await resume(p);}
  await p.locator('canvas').focus();for(let i=0;i<13;i++)await p.keyboard.press('ArrowUp');const clubs=[];for(let i=0;i<13;i++){clubs.push(await p.evaluate(()=>__golf.game.snapshot().clubId));await p.keyboard.press('ArrowDown');}assert.equal(new Set(clubs).size,13);
  const before=await state(p);for(let i=0;i<12;i++)await mode(p,i%2?'2d':'3d');const after=await state(p);assert.equal(after.meshes,before.meshes);assert.equal(after.loops,1);return{slopes,clubs,resources:after};
 });
 await check('switching during flight does not add strokes, move the actor origin or delay a launch; reset cancels sprite',async()=>{
  await reset(p);await mode(p,'3d');await p.locator('canvas').focus();await p.keyboard.press('Space');await p.keyboard.press('Space');await p.keyboard.press('Space');const before=await state(p);await mode(p,'2d');await p.clock.runFor(80);assert.equal((await state(p)).strokes,1);assert.deepEqual((await state(p)).position,before.position);await reset(p);const resetState=await state(p);assert.equal(resetState.strokes,0);assert.equal(resetState.phase,'Idle');return resetState;
 });
 await check('first lazy sprite load during an already accepted 3D shot catches up at its original lie',async()=>{
  const c=await browser.newContext({viewport:{width:1440,height:900}}),q=await c.newPage();q.on('pageerror',e=>report.pageErrors.push(e.stack));
  await q.clock.install();await q.goto(origin+'/game');await attach(q);await q.clock.runFor(1500);
  assert.equal(await q.evaluate(()=>Boolean(__golf.spriteGolfer)),false);
  await q.locator('canvas').focus();await q.keyboard.press('Space');await q.clock.runFor(900);await q.keyboard.press('Space');await q.keyboard.press('Space');
  // Freeze the accepted shot for a deterministic async-loading comparison.
  // Otherwise live RAFs legitimately advance Impact into FollowThrough while
  // the UI click and texture download are in progress.
  await stop(q);
  const launchOrigin=await q.evaluate(()=>({position:__golf.golfer.root.position.asArray(),ball:__golf.game.exportState(),phase:__golf.golfer.animation.phase}));
  await mode(q,'2d');const s=await state(q);assert.equal(s.phase,launchOrigin.phase);assert.equal(s.strokes,1);assert.equal(s.soleGap,0);
  assert.deepEqual(await q.evaluate(()=>__golf.game.exportState()),launchOrigin.ball);
  assert.ok(Math.hypot(s.position[0]-launchOrigin.position[0],s.position[2]-launchOrigin.position[2])<1e-5);
  await resume(q);await q.clock.runFor(160);assert.equal((await state(q)).phase,'FollowThrough');
  await q.screenshot({path:path.join(out,'lazy-load-in-flight.png')});await c.close();return s;
 });
 await check('missing sprite preserves playable 3D; missing Aster preserves static fallback with both display modes',async()=>{
  const rows=[];for(const scenario of ['missing-sprite','missing-aster']){
   const c=await browser.newContext({viewport:{width:1440,height:900}});await c.route(scenario==='missing-sprite'?'**/prototype2d/golfer-atlas.png':'**/aster_vale_animated.glb',r=>r.fulfill({status:404,body:'test fixture'}));const q=await c.newPage();q.on('console',m=>{if(m.type()==='error')report.expectedAssetErrors.push({scenario,message:m.text()});});q.on('pageerror',e=>report.pageErrors.push(e.stack));await q.clock.install();await q.goto(origin+'/game');await attach(q);await q.clock.runFor(1500);await mode(q,'2d');
   if(scenario==='missing-sprite'){assert.equal(await q.evaluate(()=>__golf.spriteGolfer.status),'unavailable');assert.equal(await q.evaluate(()=>__golf.golfer.root.isEnabled()),true);}else{assert.equal(await q.evaluate(()=>__golf.golfer.variant),'static');await mode(q,'3d');assert.equal(await q.evaluate(()=>__golf.golfer.root.isEnabled()),true);await mode(q,'2d');}
   await q.screenshot({path:path.join(out,scenario+'.png')});await q.locator('canvas').focus();await q.keyboard.press('Space');await q.keyboard.press('Space');await q.keyboard.press('Space');assert.equal((await state(q)).strokes,1);rows.push({scenario,state:await state(q)});await c.close();
  }return rows;
 });
 await check('normal WebGL play is error-free; cleanup releases both character modes',async()=>{
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);
  const cleaned=await p.evaluate(()=>{const e=__golf;e.dispose();return{meshes:e.world.scene.meshes.length,textures:e.world.scene.textures.length,materials:e.world.scene.materials.length,loops:e.engine.activeRenderLoops.length};});assert.deepEqual(cleaned,{meshes:0,textures:0,materials:0,loops:0});return cleaned;
 });
 await context.close();
 }finally{await browser.close();save();}if(report.checks.some(x=>x.status==='FAIL'))process.exitCode=1;
})().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
