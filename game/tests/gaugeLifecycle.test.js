import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfGame } from '../core/GolfGame.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { timeToPerfect, powerGaugePosition } from '../systems/ShotGauge.js';

for (const fps of [30,60,144]) {
  test(`one unattended power round returns READY without a shot at ${fps} Hz`,()=>{
    const g=new GolfGame();g.setClub('SW');g.setSpin('vertical',.4);g.nudgeAim(.3);
    const ball=structuredClone(g.ball),angle=g.shot.aim;g.press();
    for(let i=0;i<fps*C.powerPeriod/2;i++)g.advance(1/fps);
    assert.ok(g.shot.power>.98);assert.equal(g.shot.state,'POWER');
    for(let i=0;i<fps*(C.maxPowerHoldSeconds+.3);i++)g.advance(1/fps);
    assert.ok(g.shot.power<.88);assert.ok(g.shot.power>.80);
    for(let i=0;i<fps*10;i++)g.advance(1/fps);
    assert.equal(g.shot.state,'IDLE');assert.equal(g.shot.feedback,'POWER CANCELED');
    assert.equal(g.shot.strokes,0);assert.equal(g.shot.gaugePosition,C.gauge.perfectPosition);
    assert.equal(g.shot.clubId,'SW');assert.equal(g.shot.aim,angle);assert.equal(g.shot.spinSettings.vertical,.4);
    assert.deepEqual(g.ball,ball);assert.equal(g.shot.lastCommand,null);
    g.press();assert.equal(g.shot.state,'POWER');
  });
  test(`uncommitted impact ends once with no stroke at ${fps} Hz`,()=>{
    const g=new GolfGame();const ball=structuredClone(g.ball);g.press();for(let i=0;i<fps*.6;i++)g.advance(1/fps);g.press();
    for(let i=0;i<fps*8;i++)g.advance(1/fps);
    assert.equal(g.shot.state,'IDLE');assert.equal(g.shot.feedback,'IMPACT CANCELED');assert.equal(g.shot.strokes,0);
    assert.deepEqual(g.ball,ball);g.press();assert.equal(g.shot.state,'POWER');
  });
}
test('last legal impact tick commits a MISS once; endpoint cancels instead of reflection',()=>{
  const g=new GolfGame();g.press();g.shot.update(.6);g.press();
  const timeout=C.gauge.settleSeconds+powerGaugePosition(g.shot.power,C)/C.gauge.returnSpeed;
  g.shot.update(timeout-C.fixedStep);assert.equal(g.shot.state,'ACCURACY');assert.equal(g.shot.accuracy,1);
  g.press();assert.equal(g.shot.strokes,1);assert.equal(g.shot.lastCommand.accuracy,1);
  const late=new GolfGame();late.press();late.shot.update(.6);late.press();late.shot.update(timeout);
  assert.equal(late.shot.state,'IDLE');assert.equal(late.shot.strokes,0);
});
test('cancellation does not consume replay intent and next committed v1/v2 shot replays identically',()=>{
  for(const id of ['iron','7I']){
    const g=new GolfGame();g.setClub(id);g.press();g.shot.update(C.powerPeriod);
    g.press();g.shot.update(.6);g.press();g.shot.update(timeToPerfect(g.shot.power,C));g.press();
    const clone=new GolfGame();clone.executeShot(JSON.parse(JSON.stringify(g.shot.lastCommand)));
    assert.deepEqual(clone.ball,g.ball);assert.equal(g.shot.strokes,1);
  }
});
test('focus/pause cancellation only affects active gauges; committed shot cannot be canceled',()=>{
  const g=new GolfGame();for(const presses of [1,2]){
    g.reset();for(let i=0;i<presses;i++)g.press();assert.equal(g.shot.cancelGauge(),true);
    assert.equal(g.shot.state,'IDLE');assert.equal(g.shot.strokes,0);
  }
  g.press();g.press();g.press();const before=g.exportState();assert.equal(g.shot.cancelGauge(),false);assert.deepEqual(g.exportState(),before);
});
