import { preventRepeatShotKey } from '@/game/core/ShotInput';
import ui from './hudStyles';

export function AimPad({ controls, disabled, mobile = false }) {
  const { onStart, onStop, onFocusCourse, onNudge } = controls;
  const hold = direction => ({
    onPointerDown: event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      onStart(direction);
    },
    onPointerUp: () => {
      onStop();
      onFocusCourse();
    },
    onPointerCancel: onStop,
    onLostPointerCapture: onStop,
    // Native keyboard / assistive activation has no pointerdown.
    onClick: event => {
      if (event.detail === 0) {
        onNudge(direction);
        onFocusCourse();
      }
    },
  });

  const arrow = direction => (
    <button type="button" className="fgHud-aimBtn" {...hold(direction)} disabled={disabled}
      aria-label={mobile ? (direction < 0 ? 'Mobile aim left' : 'Mobile aim right') : (direction < 0 ? 'Aim left' : 'Aim right')}
      title={direction < 0 ? 'เล็งซ้าย (A)' : 'เล็งขวา (D)'}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none">
        <path d={direction < 0 ? 'M15 5 8 12 15 19' : 'M9 5 16 12 9 19'}
          stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </button>
  );
  return (
    <div className="fgHud-aimCluster" role="group" aria-label="Aim left and right">
      {arrow(-1)}
      <span className="fgHud-aimLabel">
        <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5"/>
          <path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>
          <circle cx="12" cy="12" r="2.5" fill="#25ffff" stroke="none"/>
        </svg>
        เล็ง
      </span>
      {arrow(1)}
    </div>
  );
}

export default function AimControls({
  snapshot: s,
  ready,
  onStart,
  onStop,
  onNudge,
  onReset,
  onFocusCourse,
  onShot,
  onPreview,
  shotBlocked,
}) {
  const locked = !ready || ['BALL_MOVING', 'HOLE_COMPLETE', 'WATER_HAZARD', 'OUT_OF_BOUNDS'].includes(s.status);
  const timing = s.status === 'POWER' || s.status === 'ACCURACY';
  const shoot = pointerType => {
    onFocusCourse();
    onShot(pointerType === 'touch' ? 'touch' : 'classic');
  };
  return (
    <section className={`${ui.frame} ${ui.controls}`} aria-label="Shot aiming controls">
      <div className={ui.controlRow}>
        <button
          type="button"
          className={`${ui.button} fgHud-desktopShot`}
          aria-label="Shoot ball"
          disabled={locked || shotBlocked || (!timing && s.controlsLocked)}
          onClick={s.cameraMode === 'landing' ? onPreview : event => shoot(event.nativeEvent.pointerType)}
          onKeyDown={preventRepeatShotKey}
        >
          {s.cameraMode === 'landing' ? 'กลับมุมตี' : s.status === 'POWER' ? 'ล็อกแรง' : 'ตี'}
        </button>
        <AimPad disabled={locked} controls={{ onStart, onStop, onFocusCourse, onNudge }} />
        <button className={ui.button} onClick={onReset} disabled={locked} title="Align aim with pin">
          Aim at hole
        </button>
      </div>
    </section>
  );
}
