import ui from './hudStyles';

export default function AimControls({
  snapshot: s,
  ready,
  onStart,
  onStop,
  onNudge,
  onReset,
  onFocusCourse,
  onCameraToggle,
  onShot,
  shotBlocked,
}) {
  const locked = !ready || ['BALL_MOVING', 'HOLE_COMPLETE', 'WATER_HAZARD', 'OUT_OF_BOUNDS'].includes(s.status);
  const timing = s.status === 'POWER' || s.status === 'ACCURACY';
  const shoot = pointerType => {
    onFocusCourse();
    onShot(pointerType === 'touch' ? 'touch' : 'classic');
  };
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

  return (
    <section className={`${ui.frame} ${ui.controls}`} aria-label="Shot aiming controls">
      <div className={ui.controlRow}>
        <button
          type="button"
          className={`${ui.button} fgHud-desktopShot`}
          aria-label="Shoot ball"
          disabled={locked || shotBlocked || (!timing && s.controlsLocked)}
          onClick={event => shoot(event.nativeEvent.pointerType)}
          onKeyDown={event => {
            if (event.repeat && event.key === 'Enter') event.preventDefault();
            if (event.code === 'Space') {
              event.preventDefault();
              if (!event.repeat) shoot();
            }
          }}
        >
          {s.cameraMode === 'landing' ? 'กลับมุมตี' : s.status === 'POWER' ? 'ล็อกแรง' : 'ตี'}
        </button>
        <button
          className={ui.button}
          {...hold(-1)}
          aria-label="Aim left"
          title="Hold A / pointer to aim left"
          disabled={locked}
          style={{ touchAction: 'none' }}
        >
          ◀ A
        </button>
        <button
          className={ui.button}
          {...hold(1)}
          aria-label="Aim right"
          title="Hold D / pointer to aim right"
          disabled={locked}
          style={{ touchAction: 'none' }}
        >
          D ▶
        </button>
        <button className={ui.button} onClick={onReset} disabled={locked} title="Align aim with pin">
          Aim at hole
        </button>
        <button
          className={ui.button}
          onClick={onCameraToggle}
          disabled={locked}
          aria-label="Toggle top-down zoom view"
          aria-pressed={s.cameraMode === 'landing'}
          title="V or 0 switches Top-Down Zoom / behind ball. Drag left/right to aim; drag up/down or scroll to pan and zoom."
        >
          {s.cameraMode === 'landing' ? 'กลับมุมตี' : 'มุมบน'} · V
        </button>
      </div>
    </section>
  );
}
