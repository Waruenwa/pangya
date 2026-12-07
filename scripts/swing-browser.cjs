const {chromium}=require(process.env.GOLF_PLAYWRIGHT_MODULE);
const fs=require('node:fs');
const path=require('node:path');
const output=process.env.GOLF_ARTIFACT_DIR || '/tmp/pangya-mobile-qa';
fs.mkdirSync(output,{recursive:true});
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:3,isMobile:true,hasTouch:true});
const errors=[];const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
await page.goto(process.env.GOLF_TARGET_URL || 'http://localhost:3000/game');
await page.waitForFunction(()=>{
 const canvas=document.querySelector('canvas');if(!canvas)return false;
 const key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber'));
 for(let f=canvas[key];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){let e=h.memoizedState?.current;if(e?.game?.shot&&e?.camera){window.__golf=e;return e.golfer.status==='ready';}}
 return false;
},null,{timeout:90000});
await page.evaluate(()=>__golf.world.scene.whenReadyAsync());
await page.waitForTimeout(150);
await page.evaluate(()=>{
 const e=__golf;e.engine.stopRenderLoop(e.renderFrame);e.reset();
 e.camera.preparationLift=2.8;e.camera.preparationAzimuth=.1188;
 for(let i=0;i<180;i++)e.camera.update(e.game.ball,e.game.shot.aim,1/60);
 e.golfer.sync(e.game.ball,e.game.shot.aim,'behind');
});
for(const [phase,seconds]of [['Idle',0],['Address',.8],['Backswing',1.2],['Downswing',.2],['Impact',1/30],['FollowThrough',.8]]){
 await page.evaluate(({phase,seconds})=>{__golf.golfer.animation.seek(phase,seconds);__golf.world.scene.render();},{phase,seconds});
 await page.screenshot({path:path.join(output,'pose-'+phase+'.png')});
}
await page.evaluate(()=>{__golf.reset();__golf.engine.runRenderLoop(__golf.renderFrame);});
await page.screenshot({path:path.join(output,'mobile-shot.png')});
console.log('MOBILE',await page.evaluate(()=>({mode:__golf.camera.mode,camera:__golf.camera.camera.position.asArray(),state:__golf.game.shot.state,overflow:document.documentElement.scrollWidth>innerWidth})));
await page.getByRole('button',{name:'Mobile top view',exact:true}).tap();
assert.equal(await page.evaluate(()=>__golf.camera.mode),'target');
assert.equal(await page.getByRole('button',{name:'Shoot ball'}).isEnabled(),false);
await page.getByRole('button',{name:'Mobile top view',exact:true}).tap();
await page.getByRole('button',{name:'Mobile spin settings',exact:true}).tap();
await page.getByRole('button',{name:'Increase Top / Back',exact:true}).tap();
assert.equal(await page.evaluate(()=>__golf.game.shot.spinSettings.vertical),.1);
await page.getByRole('button',{name:'Close spin settings',exact:true}).tap();
await page.getByRole('button',{name:'Shorter club',exact:true}).tap();
await page.getByRole('button',{name:'Preview landing',exact:true}).tap();
await page.waitForFunction(()=>__golf.camera.mode==='landing');
await page.waitForTimeout(1800);
await page.screenshot({path:path.join(output,'mobile-preview.png')});
console.log('PREVIEW',await page.getByLabel('Landing preview details').innerText());
assert.equal(await page.getByRole('button',{name:'Shoot ball'}).isVisible(),false);
await page.getByRole('button',{name:'Back to shot'}).tap();
await page.waitForFunction(()=>__golf.camera.mode==='behind');
const shot=page.getByRole('button',{name:'Shoot ball'});
await shot.tap();assert.equal(await page.evaluate(()=>__golf.game.shot.state),'POWER');
await page.waitForTimeout(350);await shot.tap();assert.equal(await page.evaluate(()=>__golf.game.shot.state),'ACCURACY');
await page.waitForTimeout(200);await shot.tap();
assert.equal(await page.evaluate(()=>__golf.game.shot.strokes),1);
console.log('TOUCH SHOT PASSED');
await page.setViewportSize({width:320,height:568});await page.screenshot({path:path.join(output,'mobile-small.png')});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
await page.setViewportSize({width:1440,height:900});
assert.equal(await shot.isVisible(),false);
await page.locator('canvas').focus();await page.evaluate(()=>__golf.reset());await page.keyboard.press('Space');
assert.equal(await page.evaluate(()=>__golf.game.shot.state),'POWER');
await page.screenshot({path:path.join(output,'desktop.png')});console.log('DESKTOP PASSED');assert.deepEqual(errors,[],'No browser runtime errors');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
