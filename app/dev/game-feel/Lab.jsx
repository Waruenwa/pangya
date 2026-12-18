'use client';

import { useEffect, useRef, useState } from 'react';
import { ShotAudio } from '@/game/systems/ShotAudio';
import { labSounds, samples, gamePerfect } from '@/game/audio/AudioBank';
import { playSequence, sequenceTimes } from '@/game/audio/ShotSequence';
import './lab.css';

const variants = [
  ['perfect','Original Perfect','เสียงเดิมของ Fairway Club','#aec2d9'],
  ['perfect-a','Classic Arcade','คม กระชับ','#60efc4'],
  ['perfect-b','Magical Crystal','ใส มีประกาย','#83c9ff'],
  ['perfect-c','Premium Fantasy','นุ่ม ลึก มีมิติ','#d7a3ff'],
  [gamePerfect,'Sky Chime','เสียงในเกม · GF02','#ffe09b'],
];
const cues = {
  start:'Gauge Start',lock:'Power Lock',great:'Great',good:'Good',miss:'Miss',
  swing:'Swing Whoosh',driver:'Driver Impact',wood:'Wood Impact',iron:'Iron Impact',wedge:'Wedge Impact',putter:'Putter Impact',
};
const labels = {...Object.fromEntries(variants.map(([id,title])=>[id,title])), ...cues, full:'Full Shot Sequence'};
const levels = {master:70,ui:100,magic:100,impact:100};

export default function Lab() {
  const audio = useRef(null), canvas = useRef(null), fx = useRef(null), run = useRef(0);
  const frame = useRef(0), bar = useRef(null), last = useRef(gamePerfect);
  const [choice,select] = useState(gamePerfect), [profile,setProfile] = useState('touch');
  const [club,setClub] = useState('driver'), [volume,setVolume] = useState(levels);
  const [active,setActive] = useState(''), [phase,setPhase] = useState('พร้อมทดลอง');
  const [notice,setNotice] = useState(''), [visual,setVisual] = useState('Loading VFX');
  const [muted,mute] = useState(false);
  const times = sequenceTimes(profile);
  useEffect(()=>{
    let live = true;
    const sound = audio.current = new ShotAudio();
    sound.setVolume(levels.master/100);
    import('./Preview').then(({preview})=>{
      if (!live) return;
      fx.current = preview(canvas.current);
      setVisual('Live VFX');
    }).catch(()=>{ if (live) setVisual('Audio only'); });
    function hide() { if (document.hidden) stop(); }
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      live=false;
      document.removeEventListener('visibilitychange',hide);
      cancelAnimationFrame(frame.current);
      sound.dispose();
      fx.current?.dispose();
      fx.current=null;
    };
  },[]);
  function stop() {
    run.current++;
    cancelAnimationFrame(frame.current);
    audio.current?.stopAll();
    fx.current?.clear();
    bar.current.style.transform='scaleX(0)';
    setActive('');
    setPhase('พร้อมทดลอง');
  }
  async function play(id) {
    stop();
    const ticket=run.current, sound=audio.current;
    if (muted) { setNotice('เปิดเสียงก่อนทดลอง'); return; }
    if (!sound?.unlock()) { setNotice('อุปกรณ์นี้เปิดเสียงไม่ได้'); return; }
    last.current=id;
    const perfect=variants.some(v=>v[0]===id) ? id : choice;
    select(perfect);
    if (labSounds.slice(4).includes(id)) setClub(id);
    for (const [key,value] of Object.entries(volume)) sound.mixer.set(key,value/100);
    const compare=id==='compare';
    const needed=(compare ? variants.map(([key])=>key) : id==='full' ? [perfect,'lift','swing',club] : [id]).filter(k=>samples[k]);
    setNotice('');
    setActive(id);
    setPhase('เตรียมเสียง');
    const ready=await Promise.all(needed.map(k=>sound.bank.load(k)));
    if (sound.disposed || ticket!==run.current) return;
    if (ready.includes(null)) setNotice('โหลดไฟล์ไม่สำเร็จ · กำลังใช้เสียงสำรอง');
    const ctx=sound.context;
    const sequence=id==='full' ? playSequence(sound,perfect,club,profile) : null;
    const start=sequence?.start ?? ctx.currentTime;
    const interval=1.35;
    if (compare) {
      variants.forEach(([key],i)=>sound.play(key,start+i*interval));
    } else if (!sequence) {
      sound.play(id);
      if (id==='start') sound.rise(start,1,.8);
    }
    // Decode the other audition samples after the first requested sound.
    for (const key of labSounds) if (!needed.includes(key)) void sound.bank.load(key);
    const duration=compare ? interval*variants.length : sequence ? sequence.contact+1.25 : id==='start' ? 1 : Math.max(.45,sound.bank.buffers.get(id)?.duration ?? .55);
    let fired=-1;
    function draw() {
      if (sound.disposed || ticket!==run.current) return;
      const elapsed=Math.max(0,ctx.currentTime-start);
      bar.current.style.transform='scaleX('+Math.min(1,elapsed/duration)+')';
      const contact=elapsed >= (sequence?.contact ?? 0);
      const index=compare ? Math.min(variants.length-1,Math.floor(elapsed/interval)) : 0;
      if (contact && fired!==index && (compare || sequence || id.startsWith('perfect') || labSounds.slice(4).includes(id))) {
        fired=index;
        if (compare) setActive(variants[index][0]);
        fx.current?.fire();
      }
      setPhase(compare ? variants[index][1] : !sequence ? labels[id] : contact ? 'Perfect · Impact' : elapsed>=sequence.swing ? 'Swing' : elapsed>=sequence.lock ? 'Power Lock' : 'Gauge Start');
      if (elapsed < duration) frame.current=requestAnimationFrame(draw);
      else { setActive(''); setPhase('พร้อมทดลอง'); }
    }
    draw();
  }
  function adjust(key,value) {
    setVolume({...volume,[key]:value});
    if(key==='master') audio.current.setVolume(value/100);
    else audio.current.mixer?.set(key,value/100);
  }
  return <main className="gfLab-lab">
    <div className="gfLab-wrap">
      <header><b><i>⚑</i> FAIRWAY CLUB</b><span>DEVELOPER ONLY　/　GF 02</span></header>
      <h1>Game Feel Lab<span>.</span></h1>
      <p>แตะเพื่อฟังเสียงทีละแบบ หรือทดลองทั้งช็อตด้วยจังหวะเกจจริงที่แรง 80%</p>
      <div className="gfLab-grid">
        <section className="gfLab-stage">
          <div className="gfLab-scene">
            <div className="gfLab-status"><span>●　{phase}</span><small>{visual}</small></div>
            <div className="gfLab-orbit"/><div className="gfLab-ball"/>
            <canvas ref={canvas} aria-hidden="true"/>
            <div className="gfLab-readout">{labels[choice]} · {club}</div>
          </div>
          <div className="gfLab-progress"><div ref={bar}/></div>
          <div className="gfLab-deck">
            <div className="gfLab-row"><b>Full Shot Sequence</b><select aria-label="Timing profile" value={profile} onChange={e=>{stop();setProfile(e.target.value);}}>
              <option value="touch">Mobile</option><option value="classic">Desktop</option>
            </select></div>
            <div className="gfLab-times"><span>Start 0.00s</span><span>Lock {times.lock.toFixed(2)}s</span><span>Impact {times.contact.toFixed(2)}s</span></div>
            <div className="gfLab-buttons">
              <button className="gfLab-primary" aria-label="Full Shot Sequence" onClick={()=>play('full')}>▶　เล่นเต็มช็อต</button>
              <button aria-label="Replay" onClick={()=>play(last.current)}>↻ Replay</button>
              <button aria-label="Stop All" onClick={stop}>■ Stop All</button>
            </div>
            {notice && <p role="alert">{notice}</p>}
          </div>
        </section>
        <section className="gfLab-panel">
          <h2>Perfect <button className="gfLab-compare" onClick={()=>play('compare')}>▶ ฟังเทียบ เดิม → A → B → C → D</button></h2>
          {variants.map(([id,title,sub,color],i)=><div className="gfLab-variant" key={id} style={{'--tint':color}} data-current={id===choice}>
            <button aria-pressed={id===choice} aria-label={i?'Perfect '+ 'ABCD'[i-1]:'Original Perfect Sound'} onClick={()=>play(id)}>
              <strong>{i?'ABCD'[i-1]:'♫'}</strong><span>{title}<small>{sub}</small></span>
              <i>{active===id?'●':'▶'}</i>
            </button>
            {i>0 && <a href={samples[id]} download aria-label={'Download '+title}>WAV ↓</a>}
          </div>)}
        </section>
        <section className="gfLab-panel">
          <h2>Shot sounds <small>02 / AUDITION</small></h2>
          <div className="gfLab-cues">{Object.entries(cues).map(([id,title])=><button aria-label={title} key={id} onClick={()=>play(id)} data-active={active===id} aria-pressed={club===id}>
            <i>▶</i> {title}
          </button>)}</div>
          <p>แตะเสียง Impact เพื่อเลือกไม้สำหรับช็อตเต็ม</p>
        </section>
        <section className="gfLab-panel">
          <h2>Mixer <button aria-pressed={muted} onClick={()=>{stop();audio.current.setEnabled(muted);mute(!muted);setNotice('');}}>{muted?'Unmute':'Mute'}</button></h2>
          {Object.entries(volume).map(([key,value])=><label className="gfLab-level" key={key}>
            <span>{key==='ui'?'UI':key}</span>
            <input aria-label={key+' volume'} type="range" min="0" max="100" value={value} onChange={e=>adjust(key,+e.target.value)}/>
            <output>{value}%</output>
          </label>)}
        </section>
      </div>
    </div>
  </main>;
}
