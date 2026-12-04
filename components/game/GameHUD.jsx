import { useState } from 'react';
import ShotControls from './ShotControls';
import ShotGauge from './ShotGauge';
import AimControls from './AimControls';
import ClubPreview from './ClubPreview';
import { windCompassDegrees } from '@/game/core/HUDPresentation';
import ui from './hudStyles';
export default function GameHUD({snapshot:s,ready,onReset,debugEnabled,onDebugToggle,onSpinChange,onWindToggle,gaugeCursorRef,gaugeFillRef,collisionDebugEnabled,onCollisionDebugToggle,aimControls,onCharacterMode}) {
 const [settingsOpen,setSettingsOpen]=useState(false);
 const degrees=windCompassDegrees(s.wind), aim=((s.aimAngle*180/Math.PI)%360+360)%360;
 const p=s.prediction;
 const estimate=p?`${p.basis} · ${p.kind==='landing'?'First landing':p.kind==='roll'?'Roll end':p.kind==='water'?'Water entry':'OB entry'} ≈ ${p.distance.toFixed(1)} m`:'Landing estimate unavailable · aim / pin-distance fallback';
 return <div className={ui.hud} aria-label="Golf gameplay HUD">
 {s.assetWarning&&<small className="fgHud-assetWarning" role="status">{s.assetWarning}</small>}
 <header className={`${ui.frame} ${ui.hole}`}><h1 className={ui.course}>{s.courseName}</h1><div className={ui.score}><span>HOLE <b>{String(s.holeNumber).padStart(2,'0')}</b></span><span>PAR <b>{s.par}</b></span><span>SHOT <b data-testid="strokes">{s.strokes}</b></span></div></header>
 <section className={`${ui.frame} ${ui.target}`} aria-label="Aiming direction"><div><span className={ui.distance}>{s.distance.toFixed(1)} m</span> <span>TO PIN</span></div><small className={ui.srOnly} aria-label="Shot aim angle">Aim {aim.toFixed(1)}°</small><small aria-label="Landing prediction" title={estimate}>{p?`◌ ${p.distance.toFixed(1)} m ${p.kind==='landing'?'landing':p.kind==='roll'?'roll':p.kind==='water'?'water':'OB'}`:'Estimate unavailable'}</small></section>
 {s.cameraMode==='target'&&<aside className={ui.inspection} aria-label="Landing inspection controls"><b>Top View</b><span>0 / V · Return</span><small>← → Move · Shift ↑ ↓ Zoom</small></aside>}
 <section className={`${ui.frame} ${ui.wind}`} aria-label="Wind indicator"><div className={ui.compass}><span className={ui.north}>+Z</span><span className={ui.arrow} data-testid="wind-arrow" style={{transform:`rotate(${degrees}deg)`,opacity:s.wind.enabled&&s.wind.speed>0?1:.35}} aria-hidden="true">↑</span></div><div><strong>{s.wind.enabled?s.wind.speed.toFixed(1):'0.0'}</strong><small>m/s WIND</small><small>{degrees.toFixed(0)}°</small></div><div className={ui.srOnly}>WORLD COMPASS · +X → · blows toward</div></section>
 <aside className={ui.utilities}><button className={ui.button} aria-expanded={settingsOpen} aria-controls="shot-settings" onClick={()=>setSettingsOpen(v=>!v)}>{settingsOpen?'Hide':'Show'} shot settings</button>
 {settingsOpen&&<div id="shot-settings" className={`${ui.frame} ${ui.panel}`}><div className={ui.debugButtons}><button className={ui.button} onClick={onDebugToggle} disabled={!ready} aria-pressed={debugEnabled}>FPS {debugEnabled?'ON':'OFF'}</button><button className={ui.button} onClick={onCollisionDebugToggle} disabled={!ready} aria-pressed={collisionDebugEnabled}>Colliders {collisionDebugEnabled?'ON':'OFF'}</button><button className={ui.button} onClick={onReset} disabled={!ready}>Reset game ↺</button></div><ShotControls snapshot={s} ready={ready} onSpinChange={onSpinChange} onWindToggle={onWindToggle}/><ClubPreview visualId={s.clubVisualId}/></div>}
 {!settingsOpen&&<button className={ui.button} style={{marginLeft:6}} onClick={onReset} disabled={!ready} title="Restart this hole">Reset game ↺</button>}</aside>
 <aside className="fgHud-characterModes" aria-label="Character display mode">
   <div role="group" aria-label="Character mode">
     <button className={ui.button} disabled={!ready} aria-pressed={(s.characterMode??'3d')==='3d'} onClick={()=>onCharacterMode?.('3d')}>3D · Aster</button>
     <button className={ui.button} disabled={!ready} aria-pressed={s.characterMode==='2d'} onClick={()=>onCharacterMode?.('2d')}>2D · Prototype</button>
   </div>
   {s.characterMode==='2d'&&<small role="status">ภาพชั่วคราว · 8 มุม{s.spriteStatus==='loading'?' · กำลังโหลด':''}</small>}
 </aside>
 <div className={ui.lie}><b>{s.surface.toUpperCase()}</b>{s.putting?' · PT PUTTING':''}<div aria-label="Lie penalty">Lie <span>{Math.round((s.lie?.powerModifier??1)*100)}%</span> · Slope <span>{((s.lie?.slope??0)*180/Math.PI).toFixed(1)}°</span></div></div>
 <div className={ui.bottom}><section className={`${ui.frame} ${ui.club}`} aria-label="Current club"><div className={ui.clubTop} title={s.clubName}><strong className={ui.clubId} aria-label="Selected club">{s.clubId.toUpperCase()}</strong><div className={ui.clubMeta}>{s.putting?'PUTTING':s.clubCategory?.toUpperCase()} · {s.clubAutomatic?'AUTO':'MANUAL'}</div></div><p className={ui.clubRange} aria-label="Club nominal range"><b>{s.clubNominalDistance.toFixed(1)} m</b></p><div className={ui.clubKeys}><button className={ui.button} aria-label="Longer club" title="Up: longer club" onClick={aimControls?.onClubUp} disabled={!ready||s.controlsLocked||!s.canClubUp}>↑</button><button className={ui.button} aria-label="Shorter club" title="Down: shorter club" onClick={aimControls?.onClubDown} disabled={!ready||s.controlsLocked||!s.canClubDown}>↓</button><button className={ui.button} aria-label="Recommend club" onClick={aimControls?.onClubAuto} disabled={!ready||s.controlsLocked}>Auto</button></div></section>
 <ShotGauge snapshot={s} cursorRef={gaugeCursorRef} fillRef={gaugeFillRef}/><AimControls snapshot={s} {...aimControls}/></div>
 {(s.hazard||s.obWarning)&&<div className={`${ui.frame} ${ui.notice}`} role="status" aria-label="Hazard notification"><b>{s.hazard?(s.hazard.type==='WATER'?'WATER HAZARD':'OUT OF BOUNDS'):'OB WARNING'}</b>{s.hazard?<><p>PENALTY +{s.hazard.penalty} · Total {s.strokes} strokes</p><small>{s.hazard.recovered?'Ball recovered — aim and play again':'Returning to previous shot position…'}</small></>:<p>Return inside the white stakes before landing</p>}</div>}
 {s.status==='HOLE_COMPLETE'&&<div className={`${ui.frame} ${ui.notice} ${ui.complete}`} role="status"><strong>Hole complete!</strong><p>{s.strokes} strokes · Par {s.par}</p></div>}
 </div>;
}
