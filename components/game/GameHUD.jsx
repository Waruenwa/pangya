import HoleCelebration from './HoleCelebration';
import { scoreLabel } from '../../game/core/Round.js';
import { useEffect, useRef, useState } from 'react';
import ShotControls from './ShotControls';
import MobileShotControls from './MobileShotControls';
import ShotGauge from './ShotGauge';
import AimControls from './AimControls';
import ClubPreview from './ClubPreview';
import ShotRail from './ShotPicker';
import { windCompassDegrees } from '@/game/core/HUDPresentation';
import ui from './hudStyles';

const DROP_SURFACES = { tee: 'แท่นที', fairway: 'แฟร์เวย์', rough: 'รัฟ', bunker: 'บังเกอร์', green: 'กรีน' };

function ReliefDialog({ relief, onFinish }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const { position, origin, penalty } = relief;
  return (
    <dialog ref={dialog} className="fgHud-relief" aria-labelledby="relief-title"
      onCancel={event => { event.preventDefault(); onFinish(relief.id, false); }}>
      <h2 id="relief-title">ขอวางลูกใหม่ (UNPLAYABLE)</h2>
      {position ? (
        <>
          <p>{relief.method === 'LAST_SHOT' ? 'กลับไปยังจุดตีครั้งก่อน' : 'วางที่จุดสีส้มบนสนาม'} · {DROP_SURFACES[relief.surface] ?? relief.surface}</p>
          <p>ห่างจากลูกเดิม {Math.hypot(position.x - origin.x, position.z - origin.z).toFixed(2)} ม.</p>
          <small>X {position.x.toFixed(2)} · Z {position.z.toFixed(2)}</small>
          <p>ปรับโทษ +{penalty} สโตรก</p>
        </>
      ) : <p>ไม่พบจุดวางลูกที่ปลอดภัยและไม่ใกล้หลุมกว่าเดิม</p>}
      <div className="fgHud-reliefActions">
        <button className={ui.button} onClick={() => onFinish(relief.id, false)}>ยกเลิก</button>
        <button className={ui.button} disabled={!position} onClick={() => onFinish(relief.id, true)}>ยืนยันการวางลูก</button>
      </div>
    </dialog>
  );
}

const SURFACE_TH = {
  tee: 'แท่นที',
  fairway: 'แฟร์เวย์',
  rough: 'รัฟ',
  green: 'กรีน',
  bunker: 'หลุมทราย',
};

const CLUB_CATEGORY_META = {
  wood: { icon: '/assets/clubs/icons/wood.png', label: 'หัวไม้' },
  iron: { icon: '/assets/clubs/icons/iron.png', label: 'เหล็ก' },
  wedge: { icon: '/assets/clubs/icons/wedge.png', label: 'เวดจ์' },
  putter: { icon: '/assets/clubs/icons/putter.png', label: 'พัตเตอร์' },
};

const SPECIAL_OUTCOME_LABEL = {
  TOMAHAWK: '⚡ TOMAHAWK!',
  POWER_SPIN: '✦ POWER SPIN!',
  MISSED_PANGYA: 'ท่าพิเศษแป้ก (ต้องติด PangYa!)',
};

export default function GameHUD({
  tutorial, trainingShot,
  golfer,
  tournament = false,
  round, practice, holeCount, onProgress, celebrating, onCelebrated, audio, volume, onVolume,
  snapshot: s,
  ready,
  onReset,
  debugEnabled,
  onDebugToggle,
  onSpinChange,
  onShotTypeChange,
  onPuttRangeChange,
  onChipRangeChange,
  onZoomCamera,
  onZoomPanStart,
  onZoomPanStop,
  onZoomPanStep,
  onFocusGreen,
  onWindToggle,
  gaugeCursorRef,
  gaugeFillRef,
  collisionDebugEnabled,
  onCollisionDebugToggle,
  aimControls,
  onCharacterMode,
  soundEnabled,
  onSoundToggle,
  onRequestRelief,
  onFinishRelief,
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shotModeOpen, setShotModeOpen] = useState(false);
  const degrees = windCompassDegrees(s.wind);
  const speed = s.wind.enabled ? s.wind.speed : 0;
  const score = round?.rows.reduce((total, row) => total + row.strokes - row.par, 0) ?? 0;
  const aim = ((s.aimAngle * 180) / Math.PI % 360 + 360) % 360;
  const timing = s.status === 'POWER' || s.status === 'ACCURACY';
  const inspecting = s.cameraMode === 'landing';
  const liePowerPct = Math.round((s.lie?.powerModifier ?? 1) * 100);
  const slopeDeg = ((s.lie?.slope ?? 0) * 180) / Math.PI;
  const elev = Number.isFinite(s.elevationDelta) ? s.elevationDelta : 0;
  const elevText = Math.abs(elev) < 0.05 ? '0.0m' : `${elev > 0 ? '▲ +' : '▼ '}${elev.toFixed(1)}m`;
  const elevDir = Math.abs(elev) < 0.05 ? 'flat' : elev > 0 ? 'up' : 'down';
  const inFlight = ['BALL_MOVING', 'HOLE_COMPLETE', 'WATER_HAZARD', 'OUT_OF_BOUNDS'].includes(s.status);
  const holdZoomPan = direction => ({
    onPointerDown: event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      onZoomPanStart?.(direction);
    },
    onPointerUp: () => onZoomPanStop?.(),
    onPointerCancel: () => onZoomPanStop?.(),
    onLostPointerCapture: () => onZoomPanStop?.(),
    onClick: event => {
      if (event.detail === 0) onZoomPanStep?.(direction);
    },
  });
  const waiting = tutorial === 'drive'
    ? s.caliperPower == null || (timing && !s.lessonPaused)
    : Boolean(trainingShot && s.shotType !== trainingShot);
  const anySheetOpen = settingsOpen || shotModeOpen;
  const closeAllSheets = () => {
    setSettingsOpen(false);
    setShotModeOpen(false);
    aimControls?.onFocusCourse?.();
  };
  return (
    <div
      className={ui.hud}
      data-training={tutorial}
      data-camera={s.cameraMode}
      data-roi={s.roiActive}
      data-status={s.status}
      data-shot-settings-open={settingsOpen}
      data-in-flight={inFlight}
      data-shot-mode-open={shotModeOpen}
      data-has-tilt={Boolean(s.lieTilt && !inFlight)}
      data-has-notice={Boolean(s.hazard || s.obWarning)}
      aria-label="Golf gameplay HUD"
    >
      {settingsOpen && (
        <div
          className="fgHud-sheetBackdrop"
          aria-hidden="true"
          onClick={closeAllSheets}
        />
      )}
      {s.assetWarning && (
        <small className="fgHud-assetWarning" role="status">
          {s.assetWarning}
        </small>
      )}

      {/* Top-Left: Course, Score & Compact Lie Chip */}
      <div className="fgHud-topLeft">
        <header className={`${ui.frame} ${ui.hole}`}>
          <div className="fgHud-portrait" data-golfer={golfer.id} aria-hidden="true" />
          <div className="fgHud-profile">
            <b title={golfer.playerName}>{golfer.playerName ?? golfer.name.split(" ")[0]}</b>
            <span className="pangWallet" title={practice ? 'ซ้อม · ไม่บันทึก' : 'Pang balance'}>
              {tournament ? "Tournament" : practice ? <>ซ้อม<span className={ui.srOnly}> · ไม่บันทึก</span></> : `◉ ${round?.balance ?? 0} Pang`}
            </span>
            <strong aria-label="คะแนนรวมเทียบพาร์">{score === 0 ? '±0' : score > 0 ? '+' + score : score}</strong>
          </div>
          <div className={ui.score}>
            <span>HOLE <b>{String(s.holeNumber).padStart(2, '0')}</b></span>
            <span>PAR <b>{s.par}</b></span>
          </div>
          <div className="fgHud-courseRow">
            <span>SHOT <b data-testid="strokes">{s.strokes}</b> / {s.par}</span>
            <h1 className={ui.course}>{s.courseName}</h1>
          </div>
        </header>

        <div
          className={ui.lie}
          data-surface={s.surface}
          data-penalized={liePowerPct < 100}
          aria-label="Lie penalty"
        >
          <b>{SURFACE_TH[s.surface] ?? s.surface.toUpperCase()}</b>
          <span className="fgHud-lieSep" aria-hidden="true">·</span>
          <span>{liePowerPct < 100 ? `แรง ${liePowerPct}%` : `${liePowerPct}%`}</span>
          {slopeDeg >= 0.5 && (
            <>
              <span className="fgHud-lieSep" aria-hidden="true">·</span>
              <span className="fgHud-lieSlope">{slopeDeg.toFixed(1)}°</span>
            </>
          )}
          {s.putting && <span className="fgHud-liePutt">PT</span>}
        </div>

        {!inFlight && !timing && s.aimToPin && (
          <aside className="fgHud-aimBadge" data-aligned={s.aimToPin.aligned}
            role="status" aria-label="Aim alignment to pin">
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <circle cx="10" cy="10" r="6.5"/><path d="M10 0v6m0 8v6M0 10h6m8 0h6"/>
            </svg>
            <strong>{s.aimToPin.aligned ? 'ตรงพิน' :
              `${s.aimToPin.direction === 'left' ? 'ซ้าย' : 'ขวา'} ${s.aimToPin.degrees.toFixed(2)}°`}</strong>
            {!s.aimToPin.aligned && <small>· {s.aimToPin.lateral.toFixed(1)} ม.</small>}
          </aside>
        )}

        {/* Type-A Ball Slope Indicator: only shown when standing on a tilted lie (>= 1.5°) */}
        {s.lieTilt && !inFlight && (
          <div className="fgHud-tiltChip" data-dir={s.lieTilt.direction} role="status" aria-label="Ball ground tilt">
            <svg width="18" height="13" viewBox="0 0 20 14" fill="none" aria-hidden="true">
              <g transform={`rotate(${s.lieTilt.direction === 'right' ? 16 : -16} 10 9)`}>
                <line x1="2" y1="10" x2="18" y2="10" stroke="#ffd87a" strokeWidth="2" strokeLinecap="round" />
                <circle cx="10" cy="6.2" r="2.7" fill="#ffffff" />
              </g>
            </svg>
            <span>
              {s.lieTilt.direction === 'left'
                ? 'พื้นเอียงซ้าย · เบี้ยวซ้าย'
                : 'พื้นเอียงขวา · เบี้ยวขวา'}
            </span>
          </div>
        )}
      </div>

      {/* Top-Center: Hero Pin Distance */}
      <section className={`${ui.frame} ${ui.target}`} aria-label="Aiming direction">
        <div className="fgHud-targetHero">
          <span className={ui.distance} aria-label="Distance to pin">{s.distance.toFixed(1)} m</span>
          {!timing && <div className="fgHud-targetPills">
            {s.status !== 'HOLE_COMPLETE' && (
              <span className="fgHud-elevBadge" data-dir={elevDir} title="Elevation difference to pin">
                {elevText}
              </span>
            )}
          </div>}
        </div>
        <small className={ui.srOnly} aria-label="Shot aim angle">
          Aim {aim.toFixed(1)}°
        </small>
      </section>

      {/* Top-Right: Wind relative to aim + Menu */}
      <section className={ui.wind} aria-label="Wind indicator">
        <div className="fgHud-windDial" aria-hidden="true" style={{ transform: `rotate(${-s.aimAngle}rad)` }}>
          <span className="fgHud-windNorth" style={{ transform: `rotate(${s.aimAngle}rad)` }}>N</span>
          <span className={ui.arrow} data-testid="wind-arrow"
            data-wind={speed < .05 ? 'calm' : speed >= 7 ? 'strong' : speed >= 4 ? 'brisk' : 'light'}
            style={{ transform: `rotate(${degrees}deg)`, '--wind-period': `${Math.max(.55, 1.85 - speed * .16)}s` }}>
            <svg viewBox="0 0 48 48" fill="none">
              <path d="M21 21H27V46H21Z" fill="currentColor"/>
              <path d="M22 24V45" stroke="white" strokeWidth="1.5"/>
              <path d="M24 2 39 31 24 25 9 31Z" fill="currentColor" stroke="var(--wind-edge)" strokeLinejoin="round"/>
              <path d="M24 2V25L9 31Z" fill="var(--wind-edge)"/>
              <path d="M9 31 24 2" stroke="white" strokeWidth="1.8"/>
              <g className="fgHud-windFlow" stroke="white" strokeLinecap="round" strokeLinejoin="round">
                <path d="M24 44V6" strokeWidth="4" strokeDasharray="11 44"/>
                <path d="M17 24 24 18 31 24" strokeWidth="3"/>
              </g>
            </svg>
          </span>
        </div>
        <div className="fgHud-windReadout">
          <strong>{speed.toFixed(1)}</strong>
          <small>m/s</small>
          <span className={ui.srOnly}>ทิศลมเทียบแนวเล็ง {Math.round((degrees - aim + 360) % 360) % 360}°</span>
        </div>
      </section>

      <aside className={ui.utilities}>
        <button
          className={`${ui.button} fgHud-menuTrigger`}
          aria-expanded={settingsOpen}
          aria-controls="shot-settings"
          aria-label="Game menu"
          onClick={() => {
            if (settingsOpen) closeAllSheets();
            else {
              setSettingsOpen(true);
              setShotModeOpen(false);
            }
          }}
        >
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 2h4l.6 2.5 2 .9 2.3-1.1 2.8 3.9-1.9 1.9v3.8l1.9 1.9-2.8 3.9-2.3-1.1-2 .9L14 22h-4l-.6-2.5-2-.9-2.3 1.1-2.8-3.9 1.9-1.9v-3.8L2.3 8.2l2.8-3.9 2.3 1.1 2-.9Z"/>
            <circle cx="12" cy="12" r="3.5"/>
          </svg>
        </button>

        {!tournament && !settingsOpen && (
          <button
            className={`${ui.button} fgHud-desktopReset`}
            style={{ marginLeft: 6 }}
            onClick={onReset}
            disabled={!ready || s.status === 'HOLE_COMPLETE'}
            title="Restart this hole"
          >
            Reset ↺
          </button>
        )}

        {settingsOpen && (
          <div id="shot-settings" className={`${ui.frame} ${ui.panel}`}>
            <div className="fgHud-menuHeading">
              <b>ตั้งค่าเกม</b>
              <button
                className={`${ui.button} fgHud-closeIconBtn`}
                onClick={closeAllSheets}
                aria-label="Close game menu"
              >
                ×
              </button>
            </div>
            {!tournament && !tutorial && <small>กระเป๋า Pang ทดลอง · บันทึกในเบราว์เซอร์นี้</small>}
            {tutorial && <p className="training-menu-help">เลื่อน Volume หรือกดลำโพงเพื่อปรับเสียง · กด × เพื่อฝึกต่อ</p>}
            <div className="fgHud-menuQuickRow">
              <label>Volume <input type="range" aria-label="Volume" min="0" max="1" step=".05" value={volume} onChange={event => onVolume(Number(event.target.value))} /></label>
              <button className={ui.button} onClick={onSoundToggle} aria-pressed={soundEnabled}>
                {soundEnabled ? '🔊 เสียง ON' : '🔇 เสียง OFF'}
              </button>
              {!tournament && <button
                className={ui.button}
                onClick={() => {
                  onReset?.();
                  setSettingsOpen(false);
                }}
                disabled={!ready || s.status === 'HOLE_COMPLETE'}
              >
                ↺ เริ่มหลุมใหม่
              </button>}
            </div>
            <button className={ui.button} disabled={!ready || !s.canRequestRelief} onClick={() => {
              setSettingsOpen(false); onRequestRelief();
            }}>ขอวางลูกใหม่ (UNPLAYABLE)</button>
            {tutorial && <p className="training-menu-help">เริ่มหลุมใหม่จะกลับแท่นที · จำลองว่าตีแล้ว 1 ครั้ง ลองขอวางลูกใหม่เพื่อดูจุดวางและโทษก่อนยืนยันหรือยกเลิก</p>}
            {!tournament && <details className="fgHud-devDetails">
              <summary>เครื่องมือนักพัฒนา (Dev Tools)</summary>
              <div className="fgHud-devBody">
                {tutorial && <p className="training-menu-help">FPS ดูความลื่นไหล · Colliders แสดงขอบเขตชน · Wind เปิดหรือปิดลม · Lie ดูพื้นและความชัน</p>}
                <div className={ui.debugButtons}>
                  <button className={ui.button} onClick={onDebugToggle} disabled={!ready} aria-pressed={debugEnabled}>
                    FPS {debugEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    className={ui.button}
                    onClick={onCollisionDebugToggle}
                    disabled={!ready}
                    aria-pressed={collisionDebugEnabled}
                  >
                    Colliders {collisionDebugEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                {tutorial && <p className="training-menu-help">ลากจุดบนลูกขึ้นหรือลงเพื่อปรับสปิน ซ้ายหรือขวาเพื่อโค้ง ใช้ + และ − ปรับละเอียด กด Reset เพื่อคืนจุดกลาง และ Preview club mockup เพื่อดูไม้</p>}
                <ShotControls snapshot={s} ready={ready} onSpinChange={onSpinChange} onWindToggle={onWindToggle} />
                <ClubPreview visualId={s.clubVisualId} />
              </div>
            </details>}
          </div>
        )}
      </aside>

      {/* Desktop Character Mode Toggle */}
      <aside className="fgHud-characterModes" aria-label="Character display mode">
        <div role="group" aria-label="Character mode">
          <button
            className={ui.button}
            disabled={!ready}
            aria-pressed={(s.characterMode ?? '3d') === '3d'}
            onClick={() => onCharacterMode?.('3d')}
          >
            3D · {golfer.name}
          </button>
          <button
            className={ui.button}
            disabled={!ready}
            aria-pressed={s.characterMode === '2d'}
            onClick={() => onCharacterMode?.('2d')}
          >
            2D · Prototype
          </button>
        </div>
        {s.characterMode === '2d' && (
          <small role="status">
            ภาพชั่วคราว · 8 มุม{s.spriteStatus === 'loading' ? ' · กำลังโหลด' : ''}
          </small>
        )}
      </aside>

      {!inFlight && !timing && <ShotRail training={trainingShot} snapshot={s} ready={ready} inspecting={inspecting}
        onPreview={aimControls?.onPreview} onFocusGreen={onFocusGreen} holdZoomPan={holdZoomPan}
        onZoomCamera={onZoomCamera} open={shotModeOpen} onOpen={() => setShotModeOpen(true)}
        onClose={closeAllSheets} onSelect={onShotTypeChange} />}

      {/* Shot Feedback Callout + Clean In-Flight Pill */}
      {s.status === 'BALL_MOVING' && s.feedback && s.feedback !== 'READY' && (
        <div className="fgHud-shotResult" data-result={s.feedback} role="status">
          {s.feedback === 'PERFECT' ? 'PangYa!' : s.feedback}
          <small>{Math.round(s.power * 100)}% POWER</small>
          {s.specialOutcome && SPECIAL_OUTCOME_LABEL[s.specialOutcome] && (
            <span className="fgHud-specialSub" data-outcome={s.specialOutcome}>
              {SPECIAL_OUTCOME_LABEL[s.specialOutcome]}
            </span>
          )}
        </div>
      )}

      {s.status === 'BALL_MOVING' && (
        <div className="fgHud-flightBanner" role="status">
          <span className="fgHud-flightDot" aria-hidden="true" />
          <span>กำลังติดตามลูก · เหลือ <b>{s.distance.toFixed(1)} m</b> ถึงธง</span>
        </div>
      )}

      {/* Open-view Top-Down Zoom: bottom controls remain accessible; drag left/right on course to aim */}

      {/* Bottom Dock: Club Selector, PangYa Gauge, Aim & Shot Controls */}
      <div className={ui.bottom}>
        <section className={`${ui.frame} ${ui.club}`} aria-label="Current club">
          <button
            className="fgHud-clubStep fgHud-clubStepLeft"
            aria-label={s.putting && s.surface === 'green' ? 'Shorter putter range' : 'Shorter club'}
            title={s.putting && s.surface === 'green' ? 'Down: shorter putter range (10m/20m/30m)' : 'Down: shorter club'}
            onClick={aimControls?.onClubDown}
            disabled={
              !ready ||
              s.controlsLocked ||
              (s.putting && s.surface === 'green' ? (s.puttRange ?? 10) <= 10 : !s.canClubDown)
            }
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div className={ui.clubTop} title={s.clubName}>
            {(() => {
              const clubCategory = s.putting ? 'putter' : s.clubCategory ?? 'iron';
              const clubMeta = CLUB_CATEGORY_META[clubCategory] ?? CLUB_CATEGORY_META.iron;
              const hasRangeScale = s.putting || (s.clubId === 'SW' && s.chipRange < 35);
              return (
                <>
                  <span className="fgHud-clubThumb" data-category={clubCategory}>
                    <img src={clubMeta.icon} alt="" aria-hidden="true" />
                  </span>
                  <div className="fgHud-clubText">
                    <div className="fgHud-clubLine">
                      <strong className={ui.clubId} aria-label="Selected club">
                        {s.clubId.toUpperCase()}
                      </strong>
                      <p className={ui.clubRange}
                        aria-label={hasRangeScale ? 'Selected distance scale' : 'Club reference distance'}
                        title={hasRangeScale ? 'Selected gauge distance scale' : 'Nominal club reference in calm conditions'}>
                        <span className="fgHud-clubRangeLabel">{hasRangeScale ? 'Scale' : 'Ref'}</span>{' '}
                        <b>{Math.round(s.clubNominalDistance)} m</b>
                      </p>
                    </div>
                    <div className={ui.clubMeta}>{clubMeta.label}</div>
                  </div>
                </>
              );
            })()}
            {s.putting ? (
              <div className="fgHud-puttRanges" role="group" aria-label="Putter distance scale">
                {[10, 20, 30].map(range => (
                  <button
                    key={range}
                    type="button"
                    className="fgHud-puttRangeBtn"
                    aria-pressed={s.puttRange === range}
                    disabled={!ready || s.controlsLocked}
                    onClick={() => onPuttRangeChange?.(range)}
                  >
                    {range}m
                  </button>
                ))}
              </div>
            ) : s.clubId === 'SW' ? (
              <div className="fgHud-puttRanges" role="group" aria-label="SW chip distance scale">
                {[10, 20, 35].map(range => (
                  <button
                    key={range}
                    type="button"
                    className="fgHud-puttRangeBtn"
                    aria-pressed={s.chipRange === range}
                    disabled={!ready || s.controlsLocked}
                    onClick={() => onChipRangeChange?.(range)}
                  >
                    {range === 35 ? s.fullWedgeReference : range}m
                  </button>
                ))}
                <button
                  type="button"
                  className="fgHud-clubAutoBtn fgHud-clubAutoCompact"
                  aria-label="Recommend club"
                  title="Auto-select recommended club"
                  data-auto={s.clubAutomatic}
                  onClick={aimControls?.onClubAuto}
                  disabled={!ready || s.controlsLocked}
                >
                  AUTO
                </button>
              </div>
            ) : (
              <button
                className="fgHud-clubAutoBtn"
                aria-label="Recommend club"
                title="Auto-select recommended club"
                data-auto={s.clubAutomatic}
                onClick={aimControls?.onClubAuto}
                disabled={!ready || s.controlsLocked}
              >
                AUTO
              </button>
            )}
          </div>

          <button
            className="fgHud-clubStep fgHud-clubStepRight"
            aria-label={s.putting && s.surface === 'green' ? 'Longer putter range' : 'Longer club'}
            title={s.putting && s.surface === 'green' ? 'Up: longer putter range (10m/20m/30m)' : 'Up: longer club'}
            onClick={aimControls?.onClubUp}
            disabled={
              !ready ||
              s.controlsLocked ||
              (s.putting && s.surface === 'green' ? (s.puttRange ?? 10) >= 30 : !s.canClubUp)
            }
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </section>

        <ShotGauge guided={tutorial === 'drive'} timer={!inFlight && !round?.rows[round.index] ? s.turnTimer : null} onFocusCourse={aimControls?.onFocusCourse} onPreview={aimControls?.onPreviewPower} snapshot={s} cursorRef={gaugeCursorRef} fillRef={gaugeFillRef} />
        <AimControls snapshot={s} {...aimControls} shotBlocked={anySheetOpen || waiting} />
        <MobileShotControls snapshot={s} ready={ready && !settingsOpen && !waiting} controls={aimControls} />
      </div>

      {/* Hazard / OB Notification */}
      {s.relief && <ReliefDialog key={s.relief.id} relief={s.relief} onFinish={onFinishRelief} />}
      {(s.hazard || s.obWarning || s.lieIssue) && !s.relief && (
        <div className={`${ui.frame} ${ui.notice}`} role="status" aria-label="Hazard notification">
          <b>
            {s.hazard
              ? s.hazard.type === 'WATER'
                ? 'ลูกตกน้ำ (WATER)'
                : s.hazard.type === 'UNPLAYABLE' ? 'วางลูกใหม่แล้ว (UNPLAYABLE)' : 'ออกนอกเขตสนาม (OB)'
              : s.lieIssue ? 'ลูกอยู่ในตำแหน่งที่เล่นต่อไม่ได้ (UNPLAYABLE)' : 'คำเตือนออกนอกเขต (OB)'}
          </b>
          {s.hazard ? (
            <>
              <p>
                ปรับโทษ +{s.hazard.penalty} สโตรก · รวม {s.strokes} สโตรก
              </p>
              <small>
                {s.hazard.recovered
                  ? 'วางลูกแล้ว เล็งและตีใหม่ได้เลย'
                  : 'กำลังนำลูกกลับไปยังจุดตีก่อนหน้า…'}
              </small>
            </>
          ) : (
            <p>{s.lieIssue ? 'เปิดเมนูเกมเพื่อขอวางลูกใหม่' : 'ลูกกำลังลอยออกนอกหลักเขตสีขาว'}</p>
          )}
        </div>
      )}

      {/* Hole Complete Celebration Card */}
      {!tournament && round?.rows[round.index] && celebrating && <HoleCelebration row={round.rows[round.index]}
        finalHole={round.rows.length === holeCount} audio={audio} onDone={onCelebrated} />}
      {!tournament && round?.rows[round.index] && round.rows.length === holeCount && !celebrating && (
        <section className="roundScorecard" aria-label="Round scorecard">
          <span className="fgHud-completeBadge">{scoreLabel(round.rows.at(-1).strokes, s.par)}</span>
          <h2>จบรอบ</h2>
          <p>{practice ? `ซ้อมหลุม ${round.rows[0].number}–${s.holeNumber} · ไม่บันทึกคะแนน` : `ครบ ${holeCount} หลุม`}</p>
          <table><thead><tr>{['Hole','Par','Stroke','Penalty','Hole Score','Pang'].map(k => <th key={k}>{k}</th>)}</tr></thead>
            <tbody>{round.rows.map(row => <tr key={row.number}><td>{row.number}</td><td>{row.par}</td>
              <td>{row.strokes - row.penalty}</td><td>{row.penalty}</td><td>{row.strokes} · {scoreLabel(row.strokes, row.par)}</td><td className="pangValue">+{row.pang}</td></tr>)}</tbody>
          </table>
          <strong>Total Score · {round.rows.reduce((sum,row) => sum + row.strokes, 0)} strokes
            {' · '}{round.rows.reduce((sum,row) => sum + row.strokes - row.par, 0)} vs par</strong>
          <span className="pangValue">Round Pang · {round.rows.reduce((sum, row) => sum + row.pang, 0)}</span>
          {round.rows.at(-1).beamBonus > 0 && <p>Beam Impact · +{round.rows.at(-1).beamBonus} Pang</p>}
          <button className="fgHud-playAgainBtn" onClick={() => onProgress('restart')}>
            {practice ? 'ซ้อมอีกครั้ง' : 'เริ่มรอบใหม่'}
          </button>
        </section>
      )}
    </div>
  );
}
