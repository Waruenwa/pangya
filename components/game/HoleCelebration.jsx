'use client';
import { useEffect, useRef } from 'react';
import { scoreLabel } from '../../game/core/Round.js';

export default function HoleCelebration({ row, finalHole, audio, onDone }) {
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    audio?.play('cup');
    const timers = [
      setTimeout(() => { audio?.play('pop'); void audio?.announce(row.tier); }, 160),
      setTimeout(() => audio?.play('coins'), 760),
      setTimeout(() => { if (finalHole) audio?.play('finale'); }, 1480),
      setTimeout(() => done.current(), finalHole ? 2300 : 1850),
    ];
    return () => { timers.forEach(clearTimeout); audio?.stopVoice(); };
  }, [row.completionId, row.tier, finalHole, audio]);
  return <section className="holeCelebration" aria-label="Hole celebration" aria-live="polite">
    <strong>{scoreLabel(row.strokes, row.par)}</strong>
    <span className="pangBurst"><i aria-hidden="true">✦</i> +{row.pang} Pang <i aria-hidden="true">✦</i></span>
    <button onClick={onDone}>ข้าม · Skip</button>
  </section>;
}
