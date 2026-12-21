const {chromium} = require(process.env.GOLF_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const dir = 'artifacts/carry-uat';
const cases = JSON.parse(fs.readFileSync(dir+'/physics.json')).filter(r=>r.wind && r.mode==='normal');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const results=[],errors=[];
 try {
  const page=await browser.newPage({viewport:{width:430,height:844},isMobile:true,hasTouch:true});
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto('http://localhost:3000/game',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>{
    const c=document.querySelector('canvas'); if(!c)return false;
    const k=Object.keys(c).find(k=>k.startsWith('__reactFiber'));
    for(let f=c[k];f;f=f.return) for(let h=f.memoizedState;h&&typeof h==='object';h=h.next){
      const e=h.memoizedState?.current;
      if(e?.game?.shot && e?.world?.scene && e.renderFrame){window.__golf=e;return true;}
    }
    return false;
  },null,{timeout:60000});
  for(const r of cases){
    await page.evaluate(({id,x,z,range})=>{
      const e=window.__golf,g=e.game;
      e.turnTimer?.resetTurn();
      e.caliperPower=null;
      Object.assign(g.ball.position,{x,z,y:g.terrain.heightAt(x,z)+e.config.ballRadius+.001});
      g.resetAim();
      g.setWindEnabled(true);
      if(id==='PT')g.setPuttRange(range);
      if(id==='SW')g.setChipRange(range);
      e.setClub(id);
    },r);
    await page.waitForFunction(id=>!window.__golf.carrySearch && document.querySelector('[aria-label="Selected club"]')?.textContent===id && (id==='PT'||document.querySelector('.fgHud-pinFlag')),r.id,{timeout:15000});
    const flag=page.locator('.fgHud-pinFlag');
    const row={id:r.id,range:r.range,distance:r.distance};
    if(r.id==='PT'){
      row.guide=await page.locator('.fgHud-puttTargetLine').getAttribute('aria-label');
      row.preview=await page.evaluate(()=>window.__golf.predictionGaugePower);
      row.pass=await flag.count()===0 && await page.locator('.fgHud-puttTargetZone').isVisible()
        && await page.evaluate(()=>window.__golf.game.snapshot().puttRange)===r.range
        && row.guide.endsWith(r.percent+'%') && Math.abs(row.preview*100-r.percent)<.001;
    }else{
      row.label=await flag.getAttribute('aria-label');
      await flag.tap({timeout:4000});
      const state=await page.evaluate(()=>{const e=window.__golf;return {power:e.caliperPower,carry:e.prediction?.distance,kind:e.prediction?.kind};});
      Object.assign(row,state);
      row.pass=state.kind==='landing' && Math.abs(state.power*100-r.percent)<.001 && Math.abs(state.carry-r.distance)<.25;
    }
    results.push(row);
    console.log(row.id,row.range,row.pass,row.carry);
    await page.screenshot({path:dir+'/'+r.id+'-'+r.range+'.png',timeout:10000});
  }
 } finally {
   fs.writeFileSync(dir+'/browser.json',JSON.stringify({results,errors},null,2));
   console.log(errors);
   await browser.close();
 }
 if(errors.length||results.some(r=>!r.pass))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
