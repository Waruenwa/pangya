const {chromium}=require(process.env.GOLF_PLAYWRIGHT_MODULE);
const fs=require('node:fs');
const path=require('node:path');
const output=process.env.GOLF_ARTIFACT_DIR || '/tmp/pangya-mobile-qa';
fs.mkdirSync(output,{recursive:true});
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.GOLF_BROWSER_EXECUTABLE,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:Number(process.env.GOLF_TEST_DPR || 3),isMobile:true,hasTouch:true});
const errors=[];const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
await page.goto(process.env.GOLF_TARGET_URL || 'http://localhost:3000/game');
await page.waitForFunction(()=>{
 const canvas=document.querySelector('canvas');if(!canvas)return false;
 const key=Object.keys(canvas).find(k=>k.startsWith('__reactFiber'));
 for(let f=canvas[key];f;f=f.return)for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){let e=h.memoizedState?.current;if(e?.game?.shot&&e?.camera){window.__golf=e;return e.golfer.status==='ready';}}
 return false;
},null,{timeout:90000});
await page.waitForFunction(()=>__golf.world.scene.isReady(),null,{timeout:60000});
// Software WebGL can starve the screenshot compositor when a render loop keeps
// submitting frames. Freeze only the still capture, then resume before input.
const capture=async options=>{
 await page.evaluate(()=>__golf.engine.stopRenderLoop(__golf.renderFrame));
 try { await page.screenshot(options); }
 finally { await page.evaluate(()=>__golf.engine.runRenderLoop(__golf.renderFrame)); }
};
// Safari can deliver a normal click without pointerdown and null focusout targets.
const clickShot=page.getByRole('button',{name:'Shoot ball'});
await clickShot.dispatchEvent('click',{detail:1});
assert.equal(await page.evaluate(()=>__golf.game.shot.state),'POWER');
await page.evaluate(()=>document.querySelector('canvas').parentElement.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:null})));
assert.equal(await page.evaluate(()=>__golf.game.shot.state),'POWER');
await page.waitForTimeout(150);await clickShot.dispatchEvent('click',{detail:1});
assert.equal(await page.evaluate(()=>__golf.game.shot.state),'ACCURACY');
await page.evaluate(()=>document.querySelector('canvas').parentElement.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:null})));
assert.equal(await page.evaluate(()=>__golf.game.shot.state),'ACCURACY');
await clickShot.dispatchEvent('click',{detail:1});
assert.equal(await page.evaluate(()=>__golf.game.shot.strokes),1);
await page.evaluate(()=>__golf.reset());console.log('SAFARI CLICK/FOCUS REGRESSION PASSED');
await capture({path:path.join(output,'mobile-shot.png')});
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
await capture({path:path.join(output,'mobile-preview.png')});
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
await page.setViewportSize({width:320,height:568});await capture({path:path.join(output,'mobile-small.png')});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
await page.setViewportSize({width:1440,height:900});
assert.equal(await shot.isVisible(),false);
await page.locator('canvas').focus();await page.evaluate(()=>__golf.reset());await page.keyboard.press('Space');
assert.equal(await page.evaluate(()=>__golf.game.shot.state),'POWER');
await capture({path:path.join(output,'desktop.png')});console.log('DESKTOP PASSED');assert.deepEqual(errors,[],'No browser runtime errors');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
