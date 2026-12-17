'use client';
import { useEffect, useRef } from 'react';
import { holeResult } from '../../game/systems/HoleResult.js';
import ResultBadge from './ResultBadge';
import './HoleCelebration.css';

export default function HoleCelebration({ row, finalHole, audio, onDone }) {
  const done = useRef(onDone);
  const { theme, duration, dark, score, label } = holeResult(row);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    audio?.play('cup');
    const timers = [setTimeout(() => done.current(), duration)];
    if (dark) {
      timers.push(setTimeout(() => audio?.play(theme === 'bogey' ? 'bogey' : 'storm'), 220));
    } else {
      timers.push(setTimeout(() => { audio?.play('pop'); void audio?.announce(row.tier); }, 200));
      if (row.pang) timers.push(setTimeout(() => audio?.play('coins'), 760));
      if (finalHole) timers.push(setTimeout(() => audio?.play('finale'), duration - 850));
    }
    return () => { timers.forEach(clearTimeout); audio?.stopVoice(); };
  }, [row.completionId, row.tier, row.pang, finalHole, audio, dark, duration, theme]);

  return <section className="holeCelebration" data-theme={theme} data-dark={dark}
    style={{ '--duration': duration + 'ms' }} aria-label="ผลคะแนนหลุม" aria-live="polite">
    <div className="resultStage">
      <ResultBadge theme={theme} dark={dark} label={label} />
      <div className="resultInfo">
        <span>HOLE {String(row.number).padStart(2,'0')}　PAR {row.par}</span>
        <strong>Score　{score}</strong>
        {row.pang > 0 && <small>+{row.pang} Pang</small>}
      </div>
    </div>
    <button type="button" onClick={onDone}>ข้าม  »</button>
  </section>;
}
