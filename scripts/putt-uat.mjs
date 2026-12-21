import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { GolfGame } from '../game/core/GolfGame.js';
import { TEST_ROUND } from '../game/course/testRound.js';
import { ShotPrediction } from '../game/systems/ShotPrediction.js';
import { automaticPuttRange, puttGuide } from '../game/systems/PuttGuide.js';
import { timeToPerfect } from '../game/systems/ShotGauge.js';
import { gaugePowerPeriod } from '../game/systems/ShotTiming.js';
import { terrainContact } from '../game/physics/TerrainContact.js';

const results = [];
for (const c of TEST_ROUND) {
  const predictor = new ShotPrediction(c);
  for (let direction = 0; direction < 8; direction++) {
    for (const distance of [1,4,8,12,14]) {
      const g = new GolfGame(c), angle = direction * Math.PI / 4;
      const x = c.hole.x + distance * Math.sin(angle), z = c.hole.z - distance * Math.cos(angle);
      if (g.terrain.surfaceAt(x,z) !== 'green') continue;
      const y = terrainContact(g.terrain,{x,z,y:0},c.ballRadius).centerHeight;
      Object.assign(g.ball.position,{x,y,z});
      g.resetAim();
      assert.ok(g.setClub('PT'));
      const rise = g.snapshot().elevationDelta;
      const range = automaticPuttRange(c,distance,rise);
      g.setPuttRange(range);
      const plan = puttGuide(g,predictor);
      const row = {hole:c.holeNumber,direction:direction*45,distance,rise,range,power:plan?.power};
      results.push(row);
      if (!plan) continue;
      const shot = g.shot;
      shot.setTimingProfile('touch');
      g.press();
      shot.advanceGauge(gaugePowerPeriod(c,'touch') * plan.power / 2);
      g.press();
      shot.advanceGauge(timeToPerfect(shot.power,c,shot.impactProfile));
      g.press();
      assert.equal(shot.feedback,'PERFECT');
      for(let i=0;g.ball.moving && i<7200;i++)g.advance(c.fixedStep);
      const end = g.ball.position, pred = plan.forecast.position;
      row.holed = g.ball.holed;
      row.remaining = g.snapshot().distance;
      row.previewError = Math.hypot(end.x-pred.x,end.z-pred.z);
      row.matches = !g.ball.moving && row.previewError < .001 && g.ball.holed === plan.forecast.holed;
    }
  }
}
writeFileSync('artifacts/carry-uat/putts.json',JSON.stringify(results,null,2));
console.log({tested:results.length,matched:results.filter(r=>r.matches).length,holed:results.filter(r=>r.holed).length});
console.log(results.filter(r=>!r.matches).slice(0,5));
assert.ok(results.every(r=>r.matches));
