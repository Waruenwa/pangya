import { GAME_CONFIG } from '../config/gameConfig.js';
import { gaugePowerPeriod } from '../systems/ShotTiming.js';
import { timeToPerfect } from '../systems/ShotGauge.js';

// Audition only. The third press at centre is also the existing full-swing
// contact frame (46). The whoosh peaks just before that frame.
export function sequenceTimes(profile = 'touch', power = .8) {
  const lock = gaugePowerPeriod(GAME_CONFIG, profile) * power / 2;
  const contact = lock + timeToPerfect(power, GAME_CONFIG, profile);
  return { lock, swing: contact - .32, contact };
}
export function playSequence(audio, perfect, impact, profile) {
  const times = sequenceTimes(profile);
  const start = audio.context.currentTime + .035;
  audio.play('start',start);
  audio.rise(start,times.lock,.8);
  audio.play('lock',start + times.lock);
  audio.prepareSwing(times.contact-times.lock,impact,false,.8,start+times.lock);
  audio.play(perfect,start + times.contact,impact==='putter' ? .55 : 1);
  audio.play(impact,start + times.contact,.9);
  return { ...times, start };
}
