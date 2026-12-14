const { chromium } = require(process.env.GOLF_PLAYWRIGHT_MODULE || '/tmp/pangya-08c-qa/node_modules/playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const mode = process.argv[2];
const smoke = process.argv.includes('--smoke');
const comparison = process.argv.includes('--comparison');
const edges = process.argv.includes('--edges');
const rapid = process.argv.includes('--rapid');
const suffix = rapid ? mode+'-rapid' : edges ? mode+'-edges' : comparison ? 'comparison' : smoke ? mode+'-smoke' : mode;
const out = __dirname;
const resume = process.argv.includes('--resume');
const priorPath = path.join(out,suffix+'.json');
const prior = resume ? JSON.parse(fs.readFileSync(priorPath,'utf8')) : null;
const report = prior ?? { mode, smoke, comparison, cases: [], errors: [], fixtures: [] };
report.videoSegments ??= [];
report.deliveryIssues ??= [];
const segment = resume ? report.videoSegments.length + 1 : 1;
const shortFirst = process.argv.includes('--short-first');
if (resume && report.errors.length) {
  report.priorBrowserErrors = [...(report.priorBrowserErrors ?? []), ...report.errors];
  report.errors = [];
}
if (report.failure) {
  report.deliveryIssues.push({ previousRunFailure:report.failure });
  delete report.failure;
}
delete report.status;
const save = () => fs.writeFileSync(path.join(out,suffix+'.json'),JSON.stringify(report,null,2));
const touch = mode === 'touch';
const viewport = touch ? {width:500,height:760} : {width:1152,height:720};
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const button = (p,name)=>p.getByRole('button',{name,exact:typeof name==='string'});

async function mount(page) {
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  const network = await page.context().newCDPSession(page);
  await network.send('Network.enable');
  await network.send('Network.setCacheDisabled', {cacheDisabled:true});
  await network.send('Network.setBypassServiceWorker', {bypass:true});
  await page.bringToFront();
 await page.goto('http://127.0.0.1:3000/game',{timeout:90000});
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('canvas');
    if(!canvas)return false;
    const key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber'));
    for(let f=canvas[key];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){
      const e=h.memoizedState?.current;
      if(e?.game?.shot && e.golfer?.status==='ready' && !e.disposed){window.uat=e;return true;}
    }
    return false;
  },null,{timeout:90000});
  await page.evaluate(()=>{
    const e=uat,g=e.game;
    window.audit=null;
    const watch=(object,k,hook)=>{
      const fn=object[k].bind(object);
      object[k]=(...args)=>{if(audit)hook(audit,args);return fn(...args);};
    };
    watch(e,'pressShot',(a,args)=>a.inputs.push({profile:args[0],phase:g.shot.state,at:performance.now()}));
    watch(g.shot,'onLaunch',(a,args)=>{a.launches++;a.command=structuredClone(args[1]);});
    watch(e.golfer,'captureLaunch',a=>a.animations++);
    watch(e.pangyaVfx,'triggerPangyaHit',a=>a.pangyaVfx++);
    watch(e.tomahawkVfx,'start',a=>a.tomahawkVfx++);
    watch(e.audio,'play',(a,args)=>a.sounds.push(args[0]));
    watch(g.physics,'step',a=>{if(g.ball.moving && !a.physicsStarted){a.physicsStarted=true;a.physicsStarts++;}});
    const frame=e.frame.bind(e);
    e.frame=()=>{
      const start=performance.now(), dt=e.engine.getDeltaTime();
      frame();
      if(audit)audit.frames.push({dt,cpu:performance.now()-start});
    };
    for(const type of ['keydown','pointerdown','click']){
      window.addEventListener(type,event=>{
        if(!audit)return;
        if(type==='keydown' && !['Enter','Space'].includes(event.key==='Enter'?event.key:event.code))return;
        if(type!=='keydown'&&!event.target.closest('[aria-label="Shoot ball"]'))return;
        audit.events.push({type,repeat:Boolean(event.repeat),pointer:event.pointerType,at:event.timeStamp,phase:g.shot.state,trusted:event.isTrusted});
      },true);
    }
  });
  report.environment=await page.evaluate(()=>{
    const e=uat,gl=e.engine._gl,x=gl.getExtension('WEBGL_debug_renderer_info');
    return {viewport:[innerWidth,innerHeight],touchPoints:navigator.maxTouchPoints,
      renderer:x&&gl.getParameter(x.UNMASKED_RENDERER_WEBGL),dpr:devicePixelRatio,userAgent:navigator.userAgent};
  });
  report.clubSet=await page.evaluate(()=>uat.game.config.clubSet.clubs.map(({id,category,nominalDistance})=>({id,category,nominalDistance})));
}
const state=page=>page.evaluate(()=>{
 const e=uat,g=e.game,s=g.snapshot(),shot=g.shot;
 return {phase:s.status,input:shot.timingProfile,impact:shot.impactProfile,elapsed:shot.elapsed,
   pos:shot.gaugePosition,power:shot.power,feedback:s.feedback,strokes:s.strokes,shotId:s.shotId,club:s.clubId,
   range:s.putting?s.puttRange:s.clubId==='SW'?s.clubNominalDistance:null,surface:s.surface,hole:s.holeNumber,
   distance:s.distance,special:s.specialOutcome,pangyaGauge:s.pangyaGauge,shotType:s.shotType,wind:g.wind,aim:s.aimAngle,frameFps:e.engine.getFps(),ball:{...g.ball.position}};
});
async function reset(page) {
 if(touch){
  await button(page,'Game menu').tap();await button(page,/เริ่มหลุมใหม่/).tap();
 }else await button(page,/^Reset/).click();
 await sleep(300);
 assert.equal((await state(page)).phase,'IDLE');
}
async function fixture(page,item) {
 await page.evaluate(({putting,distance})=>{
   const e=uat,g=e.game,c=g.config,t=g.terrain,b=g.ball,p=b.position;
   p.x=putting?c.hole.x-distance*5/Math.hypot(5,8):c.tee.x;
   p.z=putting?c.hole.z-distance*8/Math.hypot(5,8):c.tee.z;
   let x=p.x,z=p.z;
   for(let i=0;i<4;i++){const n=t.normalAt(x,z);x=p.x-c.ballRadius*n.x;z=p.z-c.ballRadius*n.z;}
   p.y=t.heightAt(x,z)+c.ballRadius*t.normalAt(x,z).y;
   g.resetAim();
   if(putting)g.nudgeAim(Math.PI/2);
   e.presentation.reset(b);e.refreshPrediction(true);e.publish();
 },{putting:item.id==='PT',distance:item.pinDistance??Math.hypot(5,8)});
 await sleep(40);
 const field=await state(page);
 if(item.id==='PT')assert.equal(field.surface,'green');
 return field.surface;
}
async function pick(page,item) {
 const activate=locator=>touch?locator.tap():locator.click();
 if(item.id==='PT'){
  if((await state(page)).club!=='PT')await activate(button(page,'Recommend club'));
  await activate(button(page,item.range+'m'));
 }else{
  let s=await state(page);
  if(s.club==='PT')await activate(button(page,'Recommend club'));
  for(let i=0;i<14;i++){
   s=await state(page);if(s.club===item.id)break;
   const left=report.clubSet.findIndex(c=>c.id===s.club)>report.clubSet.findIndex(c=>c.id===item.id);
   await activate(button(page,left?'Longer club':'Shorter club'));
  }
  if(item.id==='SW')await activate(button(page,item.range+'m'));
 }
 const ready=await state(page);
 assert.equal(ready.club,item.id);
 if(item.range!==undefined)assert.equal(ready.range,item.range);
}
async function freshAudit(page) {
 await page.evaluate(()=>{
   window.audit={inputs:[],events:[],sounds:[],frames:[],launches:0,animations:0,pangyaVfx:0,tomahawkVfx:0,physicsStarts:0,physicsStarted:false};
 });
}
function costs(samples) {
 const median=list=>quantile(list,.5);
 const quantile=(list,p)=>list.toSorted((a,b)=>a-b)[Math.max(0,Math.ceil(list.length*p)-1)] ?? 0;
 const intervals=samples.map(f=>f.dt).filter(x=>x>0);
 return {frames:intervals.length,fps:intervals.length*1000 / intervals.reduce((a,b)=>a+b,0),
   frameP95Ms:quantile(intervals,.95),cpuMedianMs:median(samples.map(s=>s.cpu))};
}
async function route(page) {
 const box=await button(page,'Shoot ball').boundingBox();
 assert.ok(box);
 const x=box.x+box.width/2,y=box.y+box.height/2;
 if(mode==='keyboard') {
   await page.locator('canvas').focus();
   return async hold=>{
     if(!hold){await page.keyboard.press('Space');return;}
     await page.keyboard.down('Space');await sleep(105);await page.keyboard.down('Space');
     await sleep(105);await page.keyboard.down('Space');await page.keyboard.up('Space');
   };
 }
 if(touch){
   const cdp=page.uatTouchSession ??= await page.context().newCDPSession(page);
   return async hold=>{
     if(!hold){await page.touchscreen.tap(x,y);return;}
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     await sleep(240);
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   };
 }
 return async hold=>{
   const current=await button(page,'Shoot ball').boundingBox();
   assert.ok(current);
   const center={x:current.x+current.width/2,y:current.y+current.height/2};
   (report.desktopButtonCenters??=[]).push({initial:{x,y},current:center,chromeClock:Date.now()});
   if(!hold){await page.mouse.click(center.x,center.y);return;}
   await page.mouse.move(center.x,center.y);await page.mouse.down();await sleep(240);await page.mouse.up();
 };
}
async function finish(page) {
 await page.waitForFunction(()=>['IDLE','HOLE_COMPLETE'].includes(uat.game.snapshot().status),null,{timeout:23000});
}
function timing(locked) {
 if(locked.impact==='touch')return {center:.30 + .84/.26, good:.318, miss:.48};
 if(locked.impact==='putt')return {center:.22+Math.max(.38,.84*locked.power/.4),good:.215,miss:.325};
 return {center:.18+.84*locked.power/.42,good:.164,miss:.246};
}
async function interruptedAttempt(page, item, plan, ready, observed, stage) {
 const telemetry=await page.evaluate(()=>{
   const data=window.audit;
   window.audit=null;
   delete data.frames;
   return {...data, visibility:document.visibilityState, focused:document.hasFocus()};
 });
 assert.equal(observed.strokes,ready.strokes,'strokes changed before impact');
 assert.equal(telemetry.launches,0,'unexpected launch before impact');
 assert.equal(telemetry.animations,0,'unexpected animation before impact');
 assert.equal(telemetry.physicsStarts,0,'unexpected physics before impact');
 report.deliveryIssues.push({item,plan,ready,observed,telemetry,stage});
 console.log('Input did not reach expected phase',item.id,stage,observed.phase,observed.feedback,
    telemetry.inputs.map(input=>input.phase),telemetry.visibility,telemetry.focused);
 save();
 if(observed.phase!=='IDLE')await reset(page);
 return null;
}
async function attempt(page,item,plan, sample=0) {
 const ready=await state(page);assert.equal(ready.phase,'IDLE');
 await freshAudit(page);
 const go=await route(page);
 await go(plan.hold);
 const powered=await state(page);
 if(powered.phase!=='POWER')return interruptedAttempt(page,item,plan,ready,powered,'start');
 assert.equal(powered.strokes,ready.strokes);
 const half=touch?2.85:2.15;
 await page.waitForFunction(t=>uat.game.shot.elapsed>=t,plan.power*half-.02,{timeout:9000});
 await go(false);
 const locked=await state(page);
 if(locked.phase!=='ACCURACY')return interruptedAttempt(page,item,plan,ready,locked,'lock');
 assert.equal(locked.strokes,ready.strokes);
 const inPowerBand = plan.power<=.25 ? locked.power>0 && locked.power<.34
   : plan.power>=.8 ? locked.power>=.72 && locked.power<=1
   : locked.power>=.34 && locked.power<.72;
 const t=timing(locked);
 const extraEarly = [0,.07,.12,.035,.10,.14][sample%6];
 const target=t.center+(plan.feedback==='GOOD'?t.good:0)-.035-extraEarly;
 if(plan.feedback!=='MISS')await page.waitForFunction(t=>uat.game.shot.elapsed>=t,target,{timeout:8500});
 await go(false);
 const launched=await state(page);
 if(launched.phase!=='BALL_MOVING' && launched.strokes===ready.strokes){
   return interruptedAttempt(page,item,plan,ready,launched,'impact');
 }
 assert.equal(launched.phase,'BALL_MOVING');
 assert.equal(launched.strokes,ready.strokes+1);assert.equal(launched.shotId,ready.shotId+1);
 // The separate rapid cases also exercise a fourth physical press in the moving phase.
 if(mode==='keyboard')await page.keyboard.press('Space');
 else {
   const movingButton=button(page,'Shoot ball');
   const box=await movingButton.isDisabled()?await movingButton.boundingBox():null;
   if(box && (await state(page)).phase==='BALL_MOVING'){
     if(touch)await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
     else await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   }
 }
 await sleep(comparison?1250:70);
 const live=await state(page);
 assert.equal(live.strokes,launched.strokes);
 await finish(page);
 const settled=await state(page);
 // A fourth deliberate press delivered after settle can start the next gauge.
 // It is distinct from the measured shot and cannot increment its counters.
 const data=await page.evaluate(()=>{const a=window.audit;window.audit=null;return a;});
 const metrics=costs(data.frames);
 delete data.frames;
 assert.equal(data.launches,1);assert.equal(data.animations,1);assert.equal(data.physicsStarts,1);
 assert.equal(data.tomahawkVfx,plan.tomahawk?1:0);
 if(plan.tomahawk){
   assert.equal(data.command.shotType,plan.tomahawk);
   assert.equal(launched.pangyaGauge,ready.pangyaGauge-1);
 }
 assert.equal(data.pangyaVfx,!plan.tomahawk&&['PERFECT','GREAT'].includes(launched.feedback)&&item.id!=='PT'?1:0);
 assert.equal(data.sounds.filter(s=>['strike','perfect','miss'].includes(s)).length,1);
 const starts=data.sounds.filter(s=>s==='start').length;
 assert.equal(starts,1+data.inputs.slice(3).filter(i=>i.phase==='IDLE').length);
 assert.equal(data.sounds.filter(s=>s==='lock').length,1);
 assert.equal(settled.shotId,launched.shotId);
 const record={item,plan,ready,locked,launched,settled,telemetry:data,metrics,segment};
 if(!inPowerBand || launched.feedback!==plan.feedback)record.retry=true;
 report.cases.push(record);save();
 console.log(mode,item.id,item.range||'',plan.power,plan.feedback,launched.feedback,launched.power.toFixed(3),metrics.fps.toFixed(1));
 return record;
}
async function holdRegression(page) {
 if(!touch)return;
 await reset(page);
 const control=button(page,'Shoot ball');
 await control.focus();await freshAudit(page);
 await page.keyboard.down('Enter');await sleep(340);
 await page.keyboard.down('Enter');await sleep(120);await page.keyboard.down('Enter');await page.keyboard.up('Enter');
 const s=await state(page),a=await page.evaluate(()=>{const a=window.audit;window.audit=null;return a;});
 assert.equal(s.phase,'POWER');assert.equal(s.strokes,0);assert.equal(a.inputs.length,1);
 assert.equal(a.events.filter(e=>e.type==='click').length,1);
 assert.equal(a.events.filter(e=>e.repeat).length,2);
 delete a.frames;report.holdEnter={state:s,audit:a};console.log('PASS hold Enter',a.events);
}
async function checkEdges(page) {
 await reset(page);
 const shot = button(page,'Shoot ball');
 const go = await route(page);
 await freshAudit(page);
 await sleep(650);
 for(let pass=0;pass<3&&(await state(page)).phase==='IDLE';pass++){
   await go(false);
   if((await state(page)).phase==='IDLE')await sleep(200);
 }
 assert.equal((await state(page)).phase,'POWER');
 await page.waitForFunction(()=>uat.game.shot.state==='POWER'&&uat.game.shot.elapsed>=.5,null,{timeout:4000});
 await go(false);
 await page.waitForFunction(()=>uat.game.shot.feedback==='IMPACT CANCELED',null,{timeout:8500});
 const canceled=await state(page);
 assert.equal(canceled.phase,'IDLE');
 assert.equal(canceled.strokes,0);
 const audited=await page.evaluate(()=>{const a=window.audit;window.audit=null;return a;});
 assert.equal(audited.inputs.length,2);
 assert.equal(audited.launches,0);
 assert.equal(audited.physicsStarts,0);
 assert.equal(audited.animations,0);
 assert.equal(audited.pangyaVfx,0);
 assert.equal(audited.tomahawkVfx,0);
 delete audited.frames;
 report.canceled={state:canceled,audit:audited};
 await shot.focus();
 await freshAudit(page);
 await page.keyboard.down('Space');await sleep(140);
 await page.keyboard.down('Space');await sleep(125);await page.keyboard.down('Space');
 assert.equal((await state(page)).phase,'IDLE');
 await page.keyboard.up('Space');
 const started=await state(page);
 const restarted=await page.evaluate(()=>{const a=window.audit;window.audit=null;return a;});
 assert.equal(started.phase,'POWER');
 assert.equal(started.strokes,0);
 assert.equal(restarted.inputs.length,1);
 assert.equal(restarted.events.filter(e=>e.type==='click').length,1);
 delete restarted.frames;
 report.nativeSpaceRestart={state:started,audit:restarted};
 await reset(page);
 if(touch){
   const item=report.clubSet.find(c=>c.id==='1W');
   await fixture(page,item);await pick(page,item);
   await button(page,'Shot mode and spin selector').tap();
   await page.locator('button[data-shot-type="tomahawk_backspin"]').tap();
   const plan={power:.9,feedback:'PERFECT',hold:true,tomahawk:'tomahawk_backspin'};
   const record=await attempt(page,item,plan);
   assert.ok(record && !record.retry);
 }
 const putter=report.clubSet.find(c=>c.id==='PT');
 for(const [range,pinDistance,power] of [[10,1.5,.15],[20,8.5,.43],[30,15,.5]]){
   await reset(page);
   const item={...putter,range,pinDistance};
   await fixture(page,item);await pick(page,item);
   let record=await attempt(page,item,{power,feedback:'PERFECT',hold:false});
   for(let sample=1;sample<6 && (!record || record.retry || Math.abs(record.launched.power-power)>.07);sample++){
     await reset(page);await fixture(page,item);await pick(page,item);
     record=await attempt(page,item,{power,feedback:'PERFECT',hold:false},sample);
   }
   assert.ok(record && Math.abs(record.ready.distance-pinDistance)<.05 && Math.abs(record.launched.power-power)<=.07 && !record.retry);
 }
}
async function checkRapid(page) {
 await reset(page);
 const warmUp=await route(page);
 await warmUp(false);
 await sleep(400);
 await reset(page);
 await sleep(650);
 const ready=await state(page);
 const normalRoute=await route(page);
 const cdp=await page.context().newCDPSession(page);
 const rect=await button(page,'Shoot ball').boundingBox();
 const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
 const keyboardKey={code:'Space',key:' ',windowsVirtualKeyCode:32};
 const mouseButton={x,y,button:'left',clickCount:1};
 const go=()=>{
   if(touch)return normalRoute(false);
   if(mode==='keyboard')return Promise.all([
     cdp.send('Input.dispatchKeyEvent',{type:'keyDown',...keyboardKey}),
     cdp.send('Input.dispatchKeyEvent',{type:'keyUp',...keyboardKey}),
   ]);
   return Promise.all([
     cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',buttons:1,...mouseButton}),
     cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',buttons:0,...mouseButton}),
   ]);
 };
 await freshAudit(page);
 await go();await sleep(85);await go();await sleep(85);await go();await go();
 const launched=await state(page);
 assert.equal(launched.phase,'BALL_MOVING');
 assert.equal(launched.strokes,ready.strokes+1);
 await finish(page);
 const settled=await state(page);
 const telemetry=await page.evaluate(()=>{const a=window.audit;window.audit=null;return a;});
 delete telemetry.frames;
 assert.deepEqual(telemetry.inputs.slice(0,3).map(i=>i.phase),['IDLE','POWER','ACCURACY']);
 assert.equal(telemetry.launches,1);
 assert.equal(telemetry.physicsStarts,1);
 assert.equal(telemetry.animations,1);
 assert.equal(settled.shotId,ready.shotId+1);
 const activationGaps=telemetry.inputs.slice(1,3).map((i,j)=>i.at-telemetry.inputs[j].at);
 report.rapid={ready,launched,settled,telemetry,activationGaps};
 save();
 assert.ok(activationGaps.every(gap=>gap<350),JSON.stringify(activationGaps));
 console.log('PASS rapid',mode,activationGaps,launched.feedback);
}

(async()=>{
 assert.ok(['mouse','keyboard','touch'].includes(mode));
 const browser=await chromium.launch({executablePath:process.env.GOLF_BROWSER_EXECUTABLE||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,serviceWorkers:'block',
   recordVideo:smoke||process.argv.includes('--no-video')?undefined:{dir:path.join(out,'video-raw'),size:touch?{width:500,height:760}:{width:960,height:600}}});
 try{
  await mount(page);
  if(!resume)await holdRegression(page);
  const items=report.clubSet.flatMap(c=>c.id==='PT'?[10,20,30].map(range=>({...c,range})):
    c.id==='SW'?[10,20,c.nominalDistance].map(range=>({...c,range})):c);
  const selected=comparison?items.filter(x=>x.id==='1W'||x.id==='7I'||x.id==='SW'&&x.range===20||x.id==='PT'&&x.range===10):
    smoke?items.filter(x=>x.id==='1W'||x.id==='SW'&&x.range===20||x.id==='PT'&&x.range===10):items;
  if(shortFirst){
    const priority=c=>['wedge','putter'].includes(c.category)?0:1;
    selected.sort((a,b)=>priority(a)-priority(b));
  }
  if(edges)await checkEdges(page);
  if(rapid)await checkRapid(page);
  for(const item of edges||rapid?[]:selected){
    const plans=comparison?[{power:item.id==='PT'?.25:.54,feedback:'PERFECT',hold:false}]:[
      {power:.2,feedback:'MISS',hold:false},{power:.53,feedback:'PERFECT',hold:true},
      {power:.85,feedback:'GOOD',hold:false},
    ];
    const previousCases=report.cases.filter(c=>c.item.id===item.id && c.item.range===item.range && !c.retry && !c.supplemental);
    if(plans.every(plan=>previousCases.some(c=>c.plan.power===plan.power && c.launched.feedback===plan.feedback)))continue;
    for (const record of previousCases)record.supplemental=true;
    await reset(page);
    let record;
    for(const plan of plans){
      for(let sample=0;sample<10;sample++){
        if((await state(page)).phase==='HOLE_COMPLETE')await reset(page);
        report.fixtures.push({item:item.id,surface:await fixture(page,item)});
        await pick(page,item);
        record=await attempt(page,item,plan,sample);
        if(record && !record.retry)break;
        console.log('Wall time delivery sample, retrying',item.id,plan,record?.launched.feedback);
      }
      assert.ok(record && !record.retry,JSON.stringify({item,plan}));
    }
  }
  assert.deepEqual(report.errors,[]);
  report.status='PASS';save();
 }catch(error){report.failure=error.stack;throw error;}
 finally{
  save();
  const video=page.video();
  await page.close({runBeforeUnload:false});
  if(video){
    const name=rapid?mode+'-rapid.webm':edges?mode+'-edges.webm':comparison?'after-comparison.webm':mode+'-all-clubs'+(resume?'-part-'+segment:'')+'.webm';
    await video.saveAs(path.join(out,name));await video.delete();
    report.videoSegments.push(name);save();
  }
  await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
