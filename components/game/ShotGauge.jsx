import ui from './hudStyles';
export default function ShotGauge({ snapshot: s, cursorRef, fillRef }) {
 const {gauge:g}=s;
 const phase=s.status==='POWER'?(g.direction==='return'?'RETURN ◀':'POWER ▶'):s.status==='ACCURACY'?'IMPACT ◀':s.status==='IDLE'?'READY':s.status.replaceAll('_',' ');
 const result=s.feedback;
 const zone=g.accuracyWindow*(g.feedbackBands.find(b=>b.label==='GOOD')?.max??1);
 return <section className={ui.gauge} aria-label="Shot gauge panel" data-mode={s.putting?'putt':'flight'}>
 <div className={ui.phase}><span>{s.putting?'PT · ':''}{phase}</span><strong>{Math.round(s.power*100)}<small>%</small></strong><span className={ui.feedback} aria-label="Accuracy feedback" role="status" data-result={s.feedback}>{result}</span></div>
 <div className={ui.meter} role="meter" aria-label="Unified shot gauge" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.position*100)} aria-valuetext={`${phase}; ${Math.round(s.power*100)}% power; ${s.feedback}`} data-phase={s.status}>
 <div className={ui.track}>
 <div className={ui.badZone} style={{width:`${(g.perfectPosition-zone)*100}%`}}/>
 <div ref={fillRef} className={ui.fill} style={{left:`${g.perfectPosition*100}%`,width:0}}/>
 <div className={ui.pinkZone} style={{left:`${(g.perfectPosition-zone)*100}%`,width:`${zone*200}%`}}/>
 {g.timingProfile==='touch'&&<div className="fgHud-perfectZone" aria-label="PangYa timing zone" style={{left:`${(g.perfectPosition-g.perfectWindow)*100}%`,width:`${g.perfectWindow*200}%`}}/>}
 <div className={ui.impactLine} style={{left:`calc(${g.perfectPosition*100}% - 1px)`}}/>
 <div className={ui.ticks} style={{left:`${g.perfectPosition*100}%`}}/>
 </div>
 {g.locked&&<span className={ui.locked} aria-label="Locked power marker" style={{left:`${g.powerPosition*100}%`}}/>}
 <span ref={cursorRef} className={ui.cursor} aria-label="Shot gauge cursor" style={{left:`calc(${g.position*100}% - 2px)`}}/>
 </div>
 <div className={ui.scale} style={{marginLeft:`${g.perfectPosition*100}%`}}>{g.timingProfile==='touch'&&s.status==='ACCURACY'?<><span className="fgHud-pangyaLabel">ปังย่า</span><span>แรง {Math.round(s.power*100)}% ล็อกแล้ว</span></>:[0,25,50,75,100].map(v=><span key={v}>{v}%</span>)}</div>
 </section>;
}
