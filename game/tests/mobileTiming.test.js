import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfGame } from '../core/GolfGame.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { TOUCH_TIMING } from '../systems/ShotTiming.js';
import { timeToPerfect } from '../systems/ShotGauge.js';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const lock=(power=.5)=>{
 const g=new GolfGame();g.shot.setTimingProfile('touch');g.press();g.shot.update(power*TOUCH_TIMING.powerPeriod/2);g.press();return g;
};

test('touch always gives a full readable return sweep, even after a near-zero power lock',()=>{
 for(const power of [0,.01,.1,.5,1]){
  const g=lock(power);close(g.shot.power,power);close(g.shot.gaugePosition,1);
  assert.equal(g.snapshot().feedback,'POWER LOCKED');
  g.shot.update(.3);close(g.shot.gaugePosition,1);
  close(timeToPerfect(power,C,'touch'),3.3);
  g.shot.update(3);close(g.shot.gaugePosition,C.gauge.perfectPosition);
  assert.equal(g.shot.accuracy,0);assert.equal(g.snapshot().gauge.inPerfectWindow,true);
  close(g.shot.power,power);g.press();assert.equal(g.shot.feedback,'PERFECT');
 }
});

test('touch PangYa window is 300 ms and visible target agrees with actual scoring',()=>{
 for(const offset of [-.5,-.31,-.19,-.14,0,.14,.19,.31,.5]){
  const g=lock();g.shot.update(timeToPerfect(.5,C,'touch')+offset);
  const expected=Math.abs(offset)<=.15?'PERFECT':Math.abs(offset)<=.24?'GREAT':Math.abs(offset)<=.39?'GOOD':'MISS';
  assert.equal(g.snapshot().gauge.inPerfectWindow,expected==='PERFECT');
  close(g.snapshot().gauge.perfectWindow*2/TOUCH_TIMING.returnSpeed,.30);
  g.press();assert.equal(g.shot.feedback,expected);assert.equal(g.shot.strokes,1);
  const replay=new GolfGame();replay.executeShot(g.shot.lastCommand);assert.deepEqual(replay.ball,g.ball);
 }
});

test('touch timing stays fixed during the attempt and cancels an unattended sweep without a stroke',()=>{
 const g=lock();assert.equal(g.shot.setTimingProfile('classic'),false);
 g.shot.update(3.9);assert.equal(g.shot.state,'IDLE');assert.equal(g.shot.strokes,0);
 assert.equal(g.shot.feedback,'IMPACT CANCELED');assert.equal(g.shot.setTimingProfile('classic'),true);
 g.press();g.shot.update(.75);close(g.shot.power,.5);g.press();
 close(timeToPerfect(g.shot.power,C),.75);
 close(g.snapshot().gauge.perfectWindow*2/C.gauge.returnSpeed,.125);
});

for(const fps of [30,60,120])test(`touch centre timing and locked power remain consistent at ${fps} FPS`,()=>{
 const g=lock(.1);
 for(let i=0;i<Math.round(3.3*fps);i++)g.advance(1/fps);
 close(g.shot.power,.1);close(g.shot.accuracy,0);
 g.press();assert.equal(g.shot.feedback,'PERFECT');assert.equal(g.shot.strokes,1);
});
