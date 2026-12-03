const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.GOLF_PLAYWRIGHT_MODULE);
const output=path.resolve(process.env.GOLF_ARTIFACT_DIR||'artifacts/pr3-2/golfer');fs.mkdirSync(output,{recursive:true});
const report={results:[],consoleErrors:[],pageErrors:[],requests:[]};
const save=()=>fs.writeFileSync(path.join(output,'browser-results.json'),JSON.stringify(report,null,2));
async function attach(page){await page.waitForFunction(()=>{
 const c=document.querySelector('canvas');if(!c)return false;const k=Object.keys(c).find(k=>k.startsWith('__reactFiber'));
 for(let f=c[k];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){const e=h.memoizedState?.current;if(e?.game?.shot&&e.golfer){window.__golf=e;return true;}}return false;
});await page.evaluate(()=>__golf.golfer.ready);}
async function check(name,fn){try{const evidence=await fn();report.results.push({name,status:'PASS',evidence});console.log('PASS '+name);}catch(e){report.results.push({name,status:'FAIL',error:e.stack});console.log('FAIL '+name+': '+e.message);}save();}
async function state(page){return page.evaluate(()=>{const e=__golf,v=e.golfer;v.root.computeWorldMatrix(true);v.attachment.computeWorldMatrix(true);return{
 status:v.status,warning:v.warning,position:v.root.position.asArray(),rotation:v.root.rotationQuaternion.asArray(),visible:v.root.isEnabled(),updates:v.poseUpdates,
 characterMeshes:v.character?.meshes.length,clubMeshes:v.club?.meshes.length,requests:v.assets.size,meshes:e.world.scene.meshes.length,loops:e.engine.activeRenderLoops.length,
 ball:structuredClone(e.game.ball),shot:e.game.exportState().shot,aim:e.game.shot.aim,club:e.game.snapshot().clubId,mode:e.camera.mode,
 };});}
async function reset(page){await page.getByRole('button',{name:/Reset game/}).click();await page.clock.runFor(1800);await page.locator('canvas').focus();}
async function alignment(page){return page.evaluate(()=>{
 const e=__golf,v=e.golfer,V=v.root.position.constructor,M=v.root.getWorldMatrix().constructor;
 const world=(p,n)=>{n.computeWorldMatrix(true);return V.TransformCoordinates(p,n.getWorldMatrix());};
 const hand=world(v.character.sockets.Club_Grip_Anchor,v.characterAxis),grip=world(v.club.sockets.Socket_Grip_Center,v.attachment);
 const ball=world(v.character.sockets.Address_Ball_Anchor,v.characterAxis),face=world(v.club.sockets.Socket_Face_Center,v.attachment);
 const camera=e.camera.camera,viewport=camera.viewport.toGlobal(e.engine.getRenderWidth(),e.engine.getRenderHeight());
 const project=p=>V.Project(p,M.Identity(),e.world.scene.getTransformMatrix(),viewport);
 const pixels=[];for(const mesh of v.character.meshes){mesh.computeWorldMatrix(true);for(const p of mesh.getBoundingInfo().boundingBox.vectorsWorld)pixels.push(project(p));}
 const bp=project(ball),height=e.engine.getRenderHeight();
 return {handError:V.Distance(hand,grip),ballError:V.Distance(ball,e.world.ball.mesh.position),faceGap:V.Distance(face,ball),feet:['Foot_Near_Anchor','Foot_Far_Anchor'].map(n=>{const p=world(v.character.sockets[n],v.characterAxis);return p.y-e.game.terrain.heightAt(p.x,p.z);}),
  bounds:{minX:Math.min(...pixels.map(p=>p.x)),maxX:Math.max(...pixels.map(p=>p.x)),minY:Math.min(...pixels.map(p=>p.y)),maxY:Math.max(...pixels.map(p=>p.y))},ballPixel:[bp.x,bp.y],height,colliders:e.game.registry.enabled.map(c=>c.id)};
});}
async function main(){const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE});report.browser=browser.version();
 try{const ctx=await browser.newContext({viewport:{width:1440,height:900}});await ctx.route('**/*',r=>new URL(r.request().url()).origin==='http://localhost:3000'?r.continue():r.abort());
 const page=await ctx.newPage();page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text());});page.on('pageerror',e=>report.pageErrors.push(e.stack));page.on('request',r=>{if(/\.glb/.test(r.url()))report.requests.push(r.url());});
 await page.clock.install();await page.goto('http://localhost:3000/game');await attach(page);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+1000));await page.clock.runFor(1800);
 await check('actual golfer and Azure Comet load, material batching, one loop and tee composition',async()=>{
  const s=await state(page);assert.equal(s.status,'ready');assert.equal(s.warning,null);assert.equal(s.characterMeshes,9);assert.equal(s.clubMeshes,8);assert.equal(s.meshes,34);assert.equal(s.loops,1);
  await page.screenshot({path:path.join(output,'tee-1440.png')});return s;
 });
 await check('three desktop sizes frame golfer left of visible ball, grounded feet and connected club',async()=>{
  const rows=[];for(const [width,height]of [[1280,720],[1440,900],[1920,1080]]){
   await page.setViewportSize({width,height});await page.clock.runFor(1800);const a=await alignment(page);
   assert.ok(a.handError<1e-6);assert.ok(a.ballError<1e-6);assert.ok(a.faceGap>.3&&a.faceGap<.4);
   assert.ok(a.feet.every(g=>Math.abs(g)<.09));assert.ok(a.bounds.minY>50);assert.ok(a.bounds.maxY<height*.85);assert.ok(a.bounds.maxX<a.ballPixel[0]-20);assert.ok(a.ballPixel[1]>height*.65&&a.ballPixel[1]<height*.85);
   assert.ok(a.bounds.maxY-a.bounds.minY>height*.3);await page.screenshot({path:path.join(output,'tee-'+width+'.png')});rows.push({width,height,...a});
  }await page.setViewportSize({width:1440,height:900});await page.clock.runFor(500);
  await page.evaluate(()=>{const e=__golf,c=e.camera.camera;e.camera.onPointer();c.alpha=-Math.PI/3;c.beta=1.2;c.radius=12;});await page.clock.runFor(600);await page.screenshot({path:path.join(output,'held-club-closeup.png')});await reset(page);return rows;
 });
 await check('actual left/right aiming rotates golfer and held club without touching ball or registry',async()=>{
  const start=await state(page),rows=[];for(const key of ['KeyA','KeyD']){
   await page.keyboard.down(key);await page.clock.runFor(key==='KeyA'?400:800);await page.keyboard.up(key);await page.clock.runFor(1800);const s=await state(page),a=await alignment(page);
   assert.deepEqual(s.ball,start.ball);assert.notDeepEqual(s.rotation,start.rotation);assert.ok(a.handError<1e-6);assert.ok(a.ballError<1e-6);
   await page.screenshot({path:path.join(output,key==='KeyA'?'aim-left.png':'aim-right.png')});rows.push({state:s,alignment:a});
  }return rows;
 });
 await check('POWER/ACCURACY stay posed, actual launch freezes origin, next settled lie repositions',async()=>{
  await reset(page);const ready=await state(page);await page.keyboard.press('Space');await page.clock.runFor(500);const power=await state(page);
  assert.equal(power.shot.state,'POWER');assert.deepEqual(power.position,ready.position);assert.deepEqual(power.rotation,ready.rotation);await page.screenshot({path:path.join(output,'power.png')});
  await page.keyboard.press('Space');const accuracy=await state(page);assert.equal(accuracy.shot.state,'ACCURACY');assert.deepEqual(accuracy.position,ready.position);await page.screenshot({path:path.join(output,'accuracy.png')});
  for(let i=0;i<300;i++){if(Math.abs((await state(page)).shot.accuracy)<.04)break;await page.clock.runFor(4);}
  await page.keyboard.press('Space');await page.clock.runFor(180);const flight=await state(page);assert.ok(flight.ball.moving);assert.deepEqual(flight.position,ready.position);assert.deepEqual(flight.rotation,ready.rotation);await page.screenshot({path:path.join(output,'flight.png')});
  for(let i=0;i<500;i++){const s=await state(page);if(!s.ball.moving&&s.shot.state==='IDLE')break;await page.clock.runFor(200);}
  await page.clock.runFor(1800);const settled=await state(page),settledAlignment=await alignment(page);report.settledAlignment=settledAlignment;save();assert.ok(!settled.ball.moving);assert.notDeepEqual(settled.position,ready.position);assert.ok(settledAlignment.handError<1e-5);await page.screenshot({path:path.join(output,'new-lie.png')});return {ready,power,accuracy,flight,settled,settledAlignment};
 });
 await check('Top View hides golfer without state changes; all thirteen clubs and green putting reuse assets',async()=>{
  await reset(page);const before=await state(page);await page.keyboard.press('KeyV');await page.clock.runFor(1800);const top=await state(page);assert.equal(top.visible,false);assert.deepEqual(top.ball,before.ball);assert.deepEqual(top.position,before.position);await page.screenshot({path:path.join(output,'top-view.png')});
  await page.keyboard.press('KeyV');await page.clock.runFor(1800);assert.equal((await state(page)).visible,true);
  // Explicit isolated green fixture; the separate final-gameplay-qa round is no-fixture.
  await page.evaluate(()=>{const e=__golf,g=e.game;Object.assign(g.ball.position,{x:0,z:65,y:g.terrain.heightAt(0,65)+g.config.ballRadius});g.shot.beginShot();g.resetAim();e.presentation.reset(g.ball);e.refreshPrediction(true);e.publish();});await page.clock.runFor(1800);
  assert.equal((await state(page)).club,'PT');const s=await state(page);assert.ok((await alignment(page)).feet.every(g=>Math.abs(g)<.09));await page.screenshot({path:path.join(output,'putting.png')});
  await page.keyboard.press('KeyV');await page.clock.runFor(1800);assert.equal((await state(page)).visible,false);await page.screenshot({path:path.join(output,'putting-top.png')});await page.keyboard.press('KeyV');await page.clock.runFor(1800);
  for(let i=0;i<13;i++)await page.keyboard.press('ArrowUp');const ids=[];for(let i=0;i<13;i++){ids.push((await state(page)).club);await page.keyboard.press('ArrowDown');}
  assert.equal(new Set(ids).size,13);const after=await state(page);assert.equal(after.meshes,34);assert.equal(after.requests,2);assert.deepEqual(after.position,s.position);assert.deepEqual(after.rotation,s.rotation);return {top,green:s,ids,after};
 });
 await check('real scene disposal releases golfer batches, containers, attachments, shadow casters and loop',async()=>{
  const disposed=await page.evaluate(()=>{const e=__golf,root=e.golfer.root;e.dispose();return {scene:e.world.scene.isDisposed,meshes:e.world.scene.meshes.length,root:root.isDisposed(),loops:e.engine.activeRenderLoops.length,engineScenes:e.engine.scenes.length};});
  assert.equal(disposed.scene,true);assert.equal(disposed.meshes,0);assert.equal(disposed.root,true);assert.equal(disposed.loops,0);assert.equal(disposed.engineScenes,0);return disposed;
 });
 await ctx.close();assert.equal(report.consoleErrors.length,0);assert.equal(report.pageErrors.length,0);
 await check('missing/corrupt golfer or missing club warns nonblockingly, does not retry, and actual shot still launches',async()=>{
  const rows=[];report.expectedAssetErrors=[];
  for(const scenario of ['missing-character','corrupt-character','missing-club']){
   const c=await browser.newContext({viewport:{width:1440,height:900}});let requests=0;
   await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost:3000')return r.abort();
    const target=scenario==='missing-club'?'/assets/clubs/driver_01.glb':'/assets/characters/golfer_male_01.glb';if(u.pathname===target){requests++;return r.fulfill(scenario==='corrupt-character'?{status:200,contentType:'model/gltf-binary',body:Buffer.from([1,2,3,4])}:{status:404,body:'fixture missing GLB'});}return r.continue();});
   const p=await c.newPage();p.on('console',m=>{if(m.type()==='error')report.expectedAssetErrors.push({scenario,message:m.text()});});p.on('pageerror',e=>report.pageErrors.push(e.stack));
   await p.clock.install();await p.goto('http://localhost:3000/game');await attach(p);await p.clock.pauseAt(await p.evaluate(()=>Date.now()+1000));await p.clock.runFor(1800);const before=await state(p);assert.ok(before.warning);assert.equal(before.status,scenario==='missing-club'?'ready':'unavailable');
   await p.locator('canvas').focus();await p.keyboard.press('Space');await p.clock.runFor(500);await p.keyboard.press('Space');await p.clock.runFor(100);await p.keyboard.press('Space');await p.clock.runFor(250);const launched=await state(p);assert.equal(launched.shot.strokes,1);assert.ok(launched.ball.moving);assert.equal(requests,1);
   await p.screenshot({path:path.join(output,scenario+'.png')});rows.push({scenario,requests,before,launched});await c.close();
  }assert.equal(report.pageErrors.length,0);return rows;
 });
 }finally{await browser.close();save();}if(report.results.some(r=>r.status==='FAIL'))process.exitCode=1;
}main().catch(e=>{report.fatal=e.stack;save();console.error(e);process.exitCode=1;});
