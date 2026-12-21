import { writeFileSync } from 'node:fs';
import { GolfGame } from '../game/core/GolfGame.js';
import { ShotPrediction, previewCommand } from '../game/systems/ShotPrediction.js';
import { findCarryPower } from '../game/systems/ShotAssist.js';
import { puttGuide } from '../game/systems/PuttGuide.js';
import { timeToPerfect } from '../game/systems/ShotGauge.js';
import { gaugePowerPeriod } from '../game/systems/ShotTiming.js';
import { CHIP_RANGES, PUTT_RANGES } from '../game/config/clubSet.js';

const rows = [];
const round = n => Math.round(n * 1000) / 1000;
function check(id, range, distance, mode, wind, profile, outside = false) {
  const g = new GolfGame(), c = g.config, pt = id === 'PT';
  const x = distance === 138.8 ? 26.8 : Math.min(distance * .26, 36 * Math.sin(Math.PI * distance / 392));
  const z = c.hole.z - Math.sqrt(distance ** 2 - x ** 2);
  Object.assign(g.ball.position, {x,z,y:g.terrain.heightAt(x,z) + c.ballRadius + .001});
  g.resetAim();
  g.setWindEnabled(wind);
  if (!g.setClub(id)) throw Error('Cannot select ' + id);
  if (pt) g.setPuttRange(range);
  if (id === 'SW') g.setChipRange(range);
  g.setShotType(mode);
  const snap = g.snapshot(), predictor = new ShotPrediction(c), cmd = previewCommand(g);
  const row = {id,range,distance,x,z,mode,wind,profile,lie:snap.surface,outside};
  rows.push(row);
  let power;
  if (pt) power = puttGuide(g, predictor)?.power ?? null;
  else {
    const search = findCarryPower(predictor,g.ball,cmd,g.wind,c.hole);
    let r;
    do { r = search.next(); } while (!r.done);
    power = r.value;
  }
  row.percent = power == null ? null : round(power * 100);
  if (outside || !power) {
    row.pass = outside && power === null;
    return;
  }
  const origin = {...g.ball.position}, contact = g.physics.groundContact;
  let landing, cupHit;
  const resolve = g.physics.hole.resolve.bind(g.physics.hole);
  g.physics.hole.resolve = (ball,hit) => {
    if (!landing) cupHit ??= {...ball.position};
    resolve(ball,hit);
  };
  g.physics.groundContact = ball => { landing ??= {...ball.position}; contact(ball); };
  const shot = g.shot;
  shot.setTimingProfile(profile);
  g.press();
  shot.advanceGauge(gaugePowerPeriod(c, profile) * power / 2);
  g.press();
  shot.advanceGauge(timeToPerfect(shot.power,c,shot.impactProfile));
  g.press();
  row.impact = shot.feedback;
  const cup = g.terrain.cup, height = cup.position.y + c.ballRadius;
  for (let i = 0; g.ball.moving && i < 7200; i++) {
    const prev = {...g.ball.position};
    g.advance(c.fixedStep);
    const next = cupHit ?? g.ball.position;
    if (!pt && !landing && prev.y > height && next.y <= height) {
      const f = (prev.y-height)/(prev.y-next.y);
      const px = prev.x + (next.x-prev.x)*f, pz = prev.z + (next.z-prev.z)*f;
      if (Math.hypot(px-c.hole.x,pz-c.hole.z) <= cup.radius) {
        landing = {x:px,z:pz};
        row.cupCrossing = true;
      }
    }
  }
  if (pt) {
    row.remaining = round(g.snapshot().distance);
    row.pass = g.ball.holed && !g.ball.moving && row.impact === 'PERFECT' && snap.putting && snap.puttRange === range && shot.lastCommand.clubId === id;
    return;
  }
  const point = landing ?? (g.ball.holed ? g.ball.position : null);
  row.carry = point ? round(Math.hypot(point.x-origin.x,point.z-origin.z)) : null;
  row.error = point ? round(row.carry-distance) : null;
  row.pass = row.impact === 'PERFECT' && shot.lastCommand.clubId === id && !!point && Math.abs(row.error) <= .25;
}
for (const club of new GolfGame().config.clubSet.clubs) {
  const id = club.id;
  if (id === 'PT') {
    for (const range of PUTT_RANGES) check(id,range,range*.4,'normal',true,'touch');
    continue;
  }
  for (const range of id === 'SW' ? CHIP_RANGES : [club.nominalDistance]) {
    const ref = id === 'SW' && range === 35 ? 55 : range;
    const distance = id === '4I' ? 138.8 : round(ref*.75);
    check(id,range,distance,'normal',true,'touch');
    check(id,range,round(ref*.6),'normal',false,'classic');
    for (const mode of ['topspin','backspin','tomahawk','tomahawk_topspin','tomahawk_backspin'])
      check(id,range,round(ref*.55),mode,true,'touch');
    check(id,range,round(ref*1.35),'normal',false,'classic',true);
  }
}
writeFileSync('artifacts/carry-uat/physics.json', JSON.stringify(rows,null,2));
console.table(rows.filter(r=>!r.pass || r.mode==='normal' && r.wind).map(({id,range,distance,mode,percent,carry,error,remaining,pass})=>({id,range,distance,mode,percent,carry,error,remaining,pass})));
console.log(rows.filter(r=>r.pass).length, '/', rows.length);
if (rows.some(r=>!r.pass)) process.exitCode=1;
