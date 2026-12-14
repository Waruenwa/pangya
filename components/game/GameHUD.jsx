import HoleCelebration from './HoleCelebration';
import { scoreLabel } from '../../game/core/Round.js';
import { useEffect, useRef, useState } from 'react';
import ShotControls from './ShotControls';
import MobileShotControls from './MobileShotControls';
import ShotGauge from './ShotGauge';
import AimControls from './AimControls';
import ClubPreview from './ClubPreview';
import { SpinBallIcon } from './SpinBallPad';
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

const SHOT_MODE_META = {
  normal: { short: 'ท่าตี', pill: 'ปกติ', active: false },
  backspin: { short: '⬇ สปินลง', pill: '⬇ สปินลง', active: true },
  topspin: { short: '⬆ สปินขึ้น', pill: '⬆ สปินขึ้น', active: true },
  tomahawk: { short: '⚡ โทมา', pill: '⚡ โทมาฮอว์ก', active: true },
  tomahawk_backspin: { short: '⚡⬇ โทมาลง', pill: '⚡⬇ โทมาลง', active: true },
  tomahawk_topspin: { short: '⚡⬆ โทมาขึ้น', pill: '⚡⬆ โทมาขึ้น', active: true },
};

const SHOT_MODE_ROWS = [
  {
    title: 'ตีธรรมดา & พาวเวอร์สปิน (0⚡ · ต้องติด PangYa!)',
    requiresGauge: false,
    items: [
      { id: 'normal', label: 'ปกติ', sub: 'ตีธรรมดา' },
      { id: 'backspin', label: '⬇ สปินลง', sub: 'ดึงถอยหลัง' },
      { id: 'topspin', label: '⬆ สปินขึ้น', sub: 'พุ่งกลิ้งไกล' },
    ],
  },
  {
    title: '⚡ โทมาฮอว์ก (ใช้ 1⚡ · แรง 80%+ · ต้องติด PangYa!)',
    requiresGauge: true,
    items: [
      { id: 'tomahawk', label: '⚡ ปกติ', sub: 'ตกปักหยุด' },
      { id: 'tomahawk_backspin', label: '⚡⬇ สปินลง', sub: 'ปัก+ถอยหลัง' },
      { id: 'tomahawk_topspin', label: '⚡⬆ สปินขึ้น', sub: 'ปัก+พุ่งต่อ' },
    ],
  },
];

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
  POWER_SPIN: '🔥 POWER SPIN!',
  CHARGE: '+1 ⚡ เกจพลัง',
  LOW_POWER: 'แรงไม่ถึง 80% · ออกท่าปกติ',
  MISSED_PANGYA: 'ท่าพิเศษแป้ก (ต้องติด PangYa!)',
  NO_GAUGE: 'เกจ ⚡ ไม่พอ · ออกท่าปกติ',
};

function ShotDistanceEstimate({ prediction: p, putting }) {
  if (!p) return <small className="fgHud-landingEstimate" aria-label="Shot distance estimate">Estimate unavailable</small>;
  const risk = p.risk ?? (['water', 'out-of-bounds'].includes(p.kind) ? p : null);
  const carry = p.kind === 'landing' ? p.distance : null;
  const total = p.total ?? (p.kind === 'roll' ? p.distance : null);
  const basis = p.basis?.startsWith('Locked') ? 'Locked' : 'Preview';
  const metres = distance => Number.isFinite(distance) ? `≈ ${distance.toFixed(1)} m` : '—';
  return (
    <div className="fgHud-landingEstimate" aria-label="Shot distance estimate" title="Horizontal estimates assuming centered impact. Total measures to the predicted stop.">
      <small className="fgHud-estimateBasis">{basis} {Math.round((p.gaugePower ?? p.power) * 100)}% · Centered impact</small>
      <div className="fgHud-estimateValues">
        {!putting && <span>Carry / first landing <strong>{metres(carry)}</strong></span>}
        <span>{putting ? 'Est. roll' : 'Est. total'} <strong>{metres(total)}</strong></span>
      </div>
      {risk && (
        <small className="fgHud-hazardEstimate">
          {risk.kind === 'water' ? 'Water' : 'OB'} {metres(risk.distance)}{p.risk ? ' after landing' : ''}
        </small>
      )}
    </div>
  );
}

export default function GameHUD({
  round, holeCount, onProgress, celebrating, onCelebrated, audio, volume, onVolume,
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
  const [spinOpen, setSpinOpen] = useState(false);
  const [shotModeOpen, setShotModeOpen] = useState(false);
  const degrees = windCompassDegrees(s.wind);
  const aim = ((s.aimAngle * 180) / Math.PI % 360 + 360) % 360;
  const p = s.prediction;
  const inspecting = s.cameraMode === 'landing';
  const mobileLocked = !ready || s.controlsLocked;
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
  const spinActive =
    Math.abs(s.spin?.vertical ?? 0) > 0.001 || Math.abs(s.spin?.horizontal ?? 0) > 0.001;
  const activeShotType = s.shotType ?? 'normal';
  const shotMeta = SHOT_MODE_META[activeShotType] ?? SHOT_MODE_META.normal;
  const specialActive = shotMeta.active;
  const pangyaGauge = s.pangyaGauge ?? 1;
  const maxPangyaGauge = s.maxPangyaGauge ?? 3;
  const anySheetOpen = settingsOpen || spinOpen || shotModeOpen;
  const shotModeButtonProps = {
    type: 'button',
    disabled: mobileLocked,
    onClick: () => {
      setShotModeOpen(v => !v);
      setSpinOpen(false);
      setSettingsOpen(false);
    },
    'aria-expanded': shotModeOpen,
    'aria-label': 'Shot mode and spin selector',
    'data-active': specialActive || shotModeOpen,
    'data-shot-type': activeShotType,
  };
  const closeAllSheets = () => {
    setSettingsOpen(false);
    setSpinOpen(false);
    setShotModeOpen(false);
    aimControls?.onFocusCourse?.();
  };
  return (
    <div
      className={ui.hud}
      data-camera={s.cameraMode}
      data-status={s.status}
      data-shot-settings-open={settingsOpen}
      data-in-flight={inFlight}
      data-spin-open={spinOpen}
      data-shot-mode-open={shotModeOpen}
      data-has-tilt={Boolean(s.lieTilt && !inFlight)}
      data-has-notice={Boolean(s.hazard || s.obWarning)}
      aria-label="Golf gameplay HUD"
    >
      {anySheetOpen && (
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
          <h1 className={ui.course}>{s.courseName}</h1>
          <span className="pangWallet" aria-label="Pang balance">◉ {round?.balance ?? 0} Pang</span>
          <div className={ui.score}>
            <span>
              HOLE <b>{String(s.holeNumber).padStart(2, '0')}</b>
            </span>
            <span className="fgHud-sep" aria-hidden="true">·</span>
            <span>
              PAR <b>{s.par}</b>
            </span>
            <span className="fgHud-sep" aria-hidden="true">·</span>
            <span>
              SHOT <b data-testid="strokes">{s.strokes}</b>
            </span>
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
          <div className="fgHud-targetPills">
            <span className="fgHud-toPinBadge"><span aria-hidden="true">⚑ </span>TO PIN</span>
            {s.status !== 'HOLE_COMPLETE' && (
              <span className="fgHud-elevBadge" data-dir={elevDir} title="Elevation difference to pin">
                {elevText}
              </span>
            )}
          </div>
        </div>
        <small className={ui.srOnly} aria-label="Shot aim angle">
          Aim {aim.toFixed(1)}°
        </small>
        {!inFlight && <ShotDistanceEstimate prediction={p} putting={s.putting} />}
      </section>

      {/* Top-Right Aim Readout Badge (matches PangYa zoom/putt aim card) */}
      {!inFlight && s.aimToPin && (
        <aside
          className="fgHud-aimBadge"
          data-aligned={s.aimToPin.aligned}
          role="status"
          aria-label="Aim alignment to pin"
        >
          <span className="fgHud-aimBadgeTitle">เล็ง</span>
          {s.aimToPin.aligned ? (
            <strong>ตรงพิน</strong>
          ) : (
            <>
              <strong>
                {s.aimToPin.degrees.toFixed(2)}°{' '}
                {s.aimToPin.direction === 'left' ? '◀ ซ้าย' : '▶ ขวา'}
              </strong>
              <small>ห่างพินด้านข้าง {s.aimToPin.lateral.toFixed(1)}m</small>
            </>
          )}
        </aside>
      )}

      {/* Top-Right: Wind Compass + Menu */}
      <section className={`${ui.frame} ${ui.wind}`} aria-label="Wind indicator">
        <div className={ui.compass}>
          <span className={ui.north}>+Z</span>
          <span
            className={ui.arrow}
            data-testid="wind-arrow"
            style={{
              transform: `rotate(${degrees}deg)`,
              opacity: s.wind.enabled && s.wind.speed > 0 ? 1 : 0.35,
            }}
            aria-hidden="true"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3.5L17.2 12.2H13.6V20.5H10.4V12.2H6.8L12 3.5Z"
                fill="currentColor"
              />
            </svg>
          </span>
        </div>
        <div className="fgHud-windReadout">
          <strong>{s.wind.enabled ? s.wind.speed.toFixed(1) : '0.0'}</strong>
          <small>m/s</small>
          <small>{degrees.toFixed(0)}°</small>
        </div>
        <div className={ui.srOnly}>WORLD COMPASS · +X → · blows toward</div>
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
              setSpinOpen(false);
              setShotModeOpen(false);
            }
          }}
        >
          <span className="fgHud-desktopLabel">{settingsOpen ? 'Hide' : 'Show'} shot settings</span>
          <span className="fgHud-mobileLabel" aria-hidden="true">
            {settingsOpen ? (
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M3 5H15M3 9H15M3 13H15" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
              </svg>
            )}
          </span>
        </button>

        {!settingsOpen && (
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
            <small>กระเป๋า Pang ทดลอง · บันทึกในเบราว์เซอร์นี้</small>
            <div className="fgHud-menuQuickRow">
              <label>Volume <input type="range" aria-label="Volume" min="0" max="1" step=".05" value={volume} onChange={event => onVolume(Number(event.target.value))} /></label>
              <button className={ui.button} onClick={onSoundToggle} aria-pressed={soundEnabled}>
                {soundEnabled ? '🔊 เสียง ON' : '🔇 เสียง OFF'}
              </button>
              <button
                className={ui.button}
                onClick={() => {
                  onReset?.();
                  setSettingsOpen(false);
                }}
                disabled={!ready || s.status === 'HOLE_COMPLETE'}
              >
                ↺ เริ่มหลุมใหม่
              </button>
            </div>
            <button className={ui.button} disabled={!ready || !s.canRequestRelief} onClick={() => {
              setSettingsOpen(false); onRequestRelief();
            }}>ขอวางลูกใหม่ (UNPLAYABLE)</button>
            <details className="fgHud-devDetails">
              <summary>เครื่องมือนักพัฒนา (Dev Tools)</summary>
              <div className="fgHud-devBody">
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
                <ShotControls snapshot={s} ready={ready} onSpinChange={onSpinChange} onWindToggle={onWindToggle} />
                <ClubPreview visualId={s.clubVisualId} />
              </div>
            </details>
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
            3D · Aster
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

      {/* Right-Side PangYa Camera & Zoom Action Rail (No Map Mode!) */}
      <nav
        className={`fgHud-cameraActions${inspecting ? ' fgHud-zoomRailActive' : ' fgHud-mobile'}`}
        aria-label="Camera and zoom controls"
      >
        <button
          type="button"
          className="fgHud-pangyaCircleBtn fgHud-pangyaBlueBtn"
          disabled={mobileLocked}
          onClick={aimControls?.onPreview}
          aria-label={inspecting ? 'Exit top-down view' : 'Top-down zoom view'}
          aria-pressed={inspecting}
          data-active={inspecting}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="11.5" r="8.2" stroke="currentColor" strokeWidth="1.8" opacity="0.9" />
            <path
              d="M12 5.2L17.4 15.8H6.6L12 5.2Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
              fill="rgba(255,255,255,0.18)"
            />
            <circle cx="12" cy="12.2" r="1.8" fill="#ffffff" />
          </svg>
          <small>มุมบน</small>
        </button>

        {inspecting ? (
          <>
            <button
              type="button"
              className="fgHud-pangyaCircleBtn fgHud-pangyaBlueBtn fgHud-panBtn"
              aria-label="Pan forward toward pin"
              style={{ touchAction: 'none' }}
              {...holdZoomPan(1)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 6L20 17H4L12 6Z" fill="currentColor" />
              </svg>
            </button>

            <button
              type="button"
              className="fgHud-pangyaCircleBtn fgHud-pangyaBlueBtn fgHud-panBtn"
              aria-label="Pan backward toward ball"
              style={{ touchAction: 'none' }}
              {...holdZoomPan(-1)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 18L4 7H20L12 18Z" fill="currentColor" />
              </svg>
            </button>

            <button
              type="button"
              className="fgHud-pangyaCircleBtn fgHud-pangyaGreenBtn"
              aria-label="Focus green and pin"
              onClick={onFocusGreen}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M11 4.5V16.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M11 5L18.2 7.8L11 10.6V5Z" fill="currentColor" />
                <ellipse cx="11.5" cy="17.2" rx="6.2" ry="2.4" stroke="currentColor" strokeWidth="1.7" />
              </svg>
              <small>กรีน</small>
            </button>

            <button
              type="button"
              className="fgHud-pangyaCircleBtn fgHud-pangyaBlueBtn"
              aria-label="Zoom in"
              onClick={() => onZoomCamera?.(-5)}
            >
              <span className="fgHud-zoomSymbol" aria-hidden="true">+</span>
              <small>ซูมเข้า</small>
            </button>

            <button
              type="button"
              className="fgHud-pangyaCircleBtn fgHud-pangyaBlueBtn"
              aria-label="Zoom out"
              onClick={() => onZoomCamera?.(5)}
            >
              <span className="fgHud-zoomSymbol" aria-hidden="true">−</span>
              <small>ซูมออก</small>
            </button>
          </>
        ) : (
          <>
            {!s.putting && (
              <button
                {...shotModeButtonProps}
                className="fgHud-tomahawkRailBtn"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z"
                    fill={specialActive ? '#ffe478' : 'currentColor'}
                  />
                </svg>
                <small>{shotMeta.short}</small>
                <span className="fgHud-railGaugePip" data-has-gauge={pangyaGauge > 0} aria-label={`PangYa power ${pangyaGauge} of ${maxPangyaGauge}`}>
                  ⚡{pangyaGauge}
                </span>
              </button>
            )}

            {!s.putting && (
              <button
                type="button"
                disabled={mobileLocked}
                onClick={() => {
                  setSpinOpen(v => !v);
                  setShotModeOpen(false);
                  setSettingsOpen(false);
                }}
                aria-expanded={spinOpen}
                aria-label="Mobile spin settings"
                data-active={spinOpen || spinActive}
                className="fgHud-spinActionBtn"
              >
                <SpinBallIcon
                  vertical={s.spin?.vertical ?? 0}
                  horizontal={s.spin?.horizontal ?? 0}
                  max={s.spinLimit}
                  size={26}
                />
                <small>สปิน</small>
              </button>
            )}
          </>
        )}
      </nav>

      {/* Unified 2x3 PangYa Shot Mode Sheet (Normal/Backspin/Topspin + Tomahawk x3) */}
      {shotModeOpen && !s.putting && !inFlight && (
        <section className="fgHud-shotModeSheet" role="region" aria-label="PangYa shot modes">
          <div className="fgHud-shotModeHeader">
            <div>
              <b>เลือกท่าตี &amp; พาวเวอร์สปิน</b>
              <div className="fgHud-pangyaPowerRow" aria-label="PangYa power gauge">
                <span className="fgHud-pangyaPips" aria-hidden="true">
                  {Array.from({ length: maxPangyaGauge }, (_, idx) => (
                    <span key={idx} className="fgHud-pangyaPip" data-filled={idx < pangyaGauge}>
                      ⚡
                    </span>
                  ))}
                </span>
                <small>
                  เกจปังย่า {pangyaGauge}/{maxPangyaGauge} · ตีติด PangYa! สะสม +1
                </small>
              </div>
            </div>
            <button type="button" aria-label="Close shot modes" onClick={() => setShotModeOpen(false)}>
              ×
            </button>
          </div>
          {SHOT_MODE_ROWS.map(row => {
            const lockedByGauge = row.requiresGauge && pangyaGauge < 1;
            return (
              <div key={row.title} className="fgHud-shotModeGroup">
                <div className="fgHud-shotModeTitle">
                  {row.title}
                  {lockedByGauge && <em className="fgHud-shotModeLockNote"> · เกจ ⚡ ไม่พอ</em>}
                </div>
                <div className="fgHud-shotModeGrid">
                  {row.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className="fgHud-shotModeOption"
                      data-shot-type={item.id}
                      aria-pressed={activeShotType === item.id}
                      disabled={mobileLocked || lockedByGauge}
                      onClick={() => {
                        onShotTypeChange?.(item.id);
                        setShotModeOpen(false);
                      }}
                    >
                      <strong>{item.label}</strong>
                      <small>{item.sub}</small>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Mobile Spin Bottom Sheet (Compact horizontal ~185px so 3D view stays wide open!) */}
      {spinOpen && (
        <section className="fgHud-mobile fgHud-spinSheet" role="region" aria-label="Shot spin">
          <div className="fgHud-sheetHeading">
            <div>
              <b>ปรับสปินลูกกอล์ฟ</b>
              <small>ลากลงเพื่อเพิ่ม Backspin</small>
            </div>
            <button aria-label="Close spin settings" onClick={() => setSpinOpen(false)}>
              ×
            </button>
          </div>
          <ShotControls
            snapshot={s}
            ready={ready}
            onSpinChange={onSpinChange}
            onWindToggle={onWindToggle}
            spinOnly
          />
          <div className="fgHud-spinLandingChoice">
            <small>ดึงลูกกลับหลังตกเมื่อกด PangYa!</small>
            <button
              type="button"
              className={ui.button}
              disabled={mobileLocked || s.putting}
              aria-pressed={activeShotType === 'backspin'}
              onClick={() => {
                onShotTypeChange?.('backspin');
                setSpinOpen(false);
              }}
            >
              ใช้ Power Backspin
            </button>
          </div>
        </section>
      )}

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

        <ShotGauge snapshot={s} cursorRef={gaugeCursorRef} fillRef={gaugeFillRef} />
        <AimControls snapshot={s} {...aimControls} shotBlocked={anySheetOpen}>
          {!s.putting && !inspecting && (
            <button
              {...shotModeButtonProps}
              className={`${ui.button} fgHud-desktopTomahawk`}
              title={`เลือกท่าตีและสปิน · เกจ ${pangyaGauge}/${maxPangyaGauge}`}
            >
              {specialActive ? shotMeta.pill : '⚡ Tomahawk'}
            </button>
          )}
        </AimControls>
        <MobileShotControls snapshot={s} ready={ready && !settingsOpen} controls={aimControls} />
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
      {round?.rows[round.index] && celebrating && <HoleCelebration row={round.rows[round.index]}
        finalHole={round.rows.length === holeCount} audio={audio} onDone={onCelebrated} />}
      {round?.rows[round.index] && !celebrating && (
        <section className="roundScorecard" aria-label="Round scorecard">
          <span className="fgHud-completeBadge">{scoreLabel(round.rows.at(-1).strokes, s.par)}</span>
          <h2>{round.rows.length === holeCount ? 'Round Complete' : 'Hole Complete'}</h2>
          <p>Practice Round · Hole {round.index + 1} / {holeCount}</p>
          <table><thead><tr>{['Hole','Par','Stroke','Penalty','Hole Score','Pang'].map(k => <th key={k}>{k}</th>)}</tr></thead>
            <tbody>{round.rows.map(row => <tr key={row.number}><td>{row.number}</td><td>{row.par}</td>
              <td>{row.strokes - row.penalty}</td><td>{row.penalty}</td><td>{row.strokes} · {scoreLabel(row.strokes, row.par)}</td><td className="pangValue">+{row.pang}</td></tr>)}</tbody>
          </table>
          <strong>Total Score · {round.rows.reduce((sum,row) => sum + row.strokes, 0)} strokes
            {' · '}{round.rows.reduce((sum,row) => sum + row.strokes - row.par, 0)} vs par</strong>
          <span className="pangValue">Round Pang · {round.rows.reduce((sum, row) => sum + row.pang, 0)}</span>
          {round.rows.at(-1).beamBonus > 0 && <p>Beam Impact · +{round.rows.at(-1).beamBonus} Pang</p>}
          <button className="fgHud-playAgainBtn" onClick={() => onProgress(round.rows.length === holeCount ? 'restart' : 'next')}>
            {round.rows.length === holeCount ? 'Start New Round' : 'Next Hole'}
          </button>
        </section>
      )}
    </div>
  );
}
