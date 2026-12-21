import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfGame } from '../core/GolfGame.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { powerGaugePosition, timeToPerfect } from '../systems/ShotGauge.js';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const lock=(power=.5)=>{
 const g=new GolfGame();g.shot.setTimingProfile('touch');g.press();g.shot.update(power*C.powerPeriod/2);g.press();return g;
};

test('touch and desktop return from the same locked power at the same speed', () => {
  for (const power of [0, .01, .1, .5, 1]) {
    const game = lock(power);
    const start = powerGaugePosition(power, C);
    close(game.shot.power, power);
    close(game.shot.gaugePosition, start);
    assert.equal(game.snapshot().feedback, 'POWER LOCKED');
    game.shot.update(C.gauge.settleSeconds);
    close(game.shot.gaugePosition, start);
    const travel = (start - C.gauge.perfectPosition) / C.gauge.returnSpeed;
    close(timeToPerfect(power, C, 'touch'), timeToPerfect(power, C));
    game.shot.update(travel / 2);
    close(game.shot.gaugePosition, (start + C.gauge.perfectPosition) / 2);
    game.shot.update(travel / 2);
    close(game.shot.gaugePosition, C.gauge.perfectPosition);
    assert.equal(game.snapshot().gauge.inPerfectWindow, true);
    game.press();
    assert.equal(game.shot.feedback, 'PERFECT');
  }
});

test('touch PangYa window and shot grades match the desktop gauge', () => {
  for (const [offset, grade] of [[0, 'PERFECT'], [.09, 'PERFECT'], [.11, 'GREAT'], [.16, 'GOOD'], [.25, 'MISS']]) {
    for (const sign of [-1, 1]) {
      const game = lock();
      game.shot.update(timeToPerfect(.5, C) + sign * offset);
      const gauge = game.snapshot().gauge;
      assert.equal(gauge.inPerfectWindow, grade === 'PERFECT');
      close(gauge.perfectWindow, C.gauge.perfectWindow);
      game.press();
      assert.equal(game.shot.feedback, grade);
      assert.equal(game.shot.strokes, 1);
      const replay = new GolfGame();
      replay.executeShot(game.shot.lastCommand);
      assert.deepEqual(replay.ball, game.ball);
    }
  }
});

test('touch timing stays fixed during the attempt and cancels an unattended sweep without a stroke',()=>{
 const g=lock();assert.equal(g.shot.setTimingProfile('classic'),false);
 g.shot.update(4.3);assert.equal(g.shot.state,'IDLE');assert.equal(g.shot.strokes,0);
 assert.equal(g.shot.feedback,'IMPACT CANCELED');assert.equal(g.shot.setTimingProfile('classic'),true);
 g.press();g.shot.update(C.powerPeriod/4);close(g.shot.power,.5);g.press();
 close(timeToPerfect(g.shot.power,C),C.gauge.settleSeconds+(1-C.gauge.perfectPosition)/2/C.gauge.returnSpeed);
 close(g.snapshot().gauge.perfectWindow*2/C.gauge.returnSpeed,2*.04/.42);
});

for(const fps of [30,60,120])test(`touch centre timing and locked power remain consistent at ${fps} FPS`,()=>{
 const g=lock(.1);
 const touchCenter=timeToPerfect(.1,C);
 for(let i=0;i<Math.ceil(touchCenter*fps);i++)g.advance(1/fps);
 close(g.shot.power,.1);assert.equal(g.snapshot().gauge.inPerfectWindow,true);
 g.press();assert.equal(g.shot.feedback,'PERFECT');assert.equal(g.shot.strokes,1);
});
