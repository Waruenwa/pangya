import { useRef } from 'react';

const hold = (direction, controls) => ({
  onPointerDown: event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    controls.onStart(direction);
  },
  onPointerUp: () => {
    controls.onStop();
    controls.onFocusCourse();
  },
  onPointerCancel: controls.onStop,
  onLostPointerCapture: controls.onStop,
  onClick: event => {
    if (event.detail === 0) controls.onNudge(direction);
  },
});

export default function MobileShotControls({ snapshot: s, ready, controls }) {
  const pointerActivation = useRef(null);
  const activate = () => controls.onShot();
  const shotInput = {
    onPointerDown: event => {
      if (event.isPrimary === false || (event.pointerType !== 'touch' && event.button !== 0)) return;
      pointerActivation.current = Date.now();
      activate();
    },
    onPointerUp: () => {
      if (pointerActivation.current !== null) pointerActivation.current = Date.now();
    },
    onPointerCancel: () => {
      pointerActivation.current = null;
    },
    onClick: event => {
      // Keep Safari click-only and keyboard activation, without firing the same
      // touch twice when its compatibility click follows pointerdown.
      const handled = pointerActivation.current !== null && Date.now() - pointerActivation.current < 1000;
      pointerActivation.current = null;
      if (event.detail === 0 || !handled) activate();
    },
    onContextMenu: event => event.preventDefault(),
  };

  const locked = !ready || s.controlsLocked;
  const aimLocked = !ready || (s.controlsLocked && s.status !== 'POWER' && s.status !== 'ACCURACY');
  const shooting = s.status === 'POWER' || s.status === 'ACCURACY';
  const shotType = s.shotType ?? 'normal';
  const isTomahawk = !s.putting && shotType.startsWith('tomahawk');
  const isSpecial = !s.putting && shotType !== 'normal';
  const label =
    s.cameraMode === 'landing'
      ? 'พร้อมตี'
      : s.status === 'POWER'
        ? 'ล็อกแรง'
        : s.status === 'ACCURACY'
          ? 'ตี!'
          : s.status === 'HOLE_COMPLETE'
            ? 'จบหลุม'
            : s.status === 'BALL_MOVING'
              ? 'กำลังลอย...'
              : 'ตี';

  const hint =
    s.cameraMode === 'landing'
      ? 'ลากนิ้วซ้าย–ขวาเพื่อเล็ง · แตะ "พร้อมตี" เพื่อกลับมุมตี'
      : s.status === 'BALL_MOVING'
        ? 'รอลูกหยุดนิ่งเพื่อตีช็อตถัดไป'
        : s.status === 'POWER'
          ? s.putting
            ? 'แตะเพื่อล็อกแรงพัตต์ (เล็งในแถบสีเขียว)'
            : isTomahawk
              ? 'โทมาฮอว์ก: ล็อกแรง 80% ขึ้นไป (เลยขีด ⚡80%)'
              : 'แตะเพื่อล็อกแรงที่ต้องการ (เล็งแถวธงทอง)'
          : s.status === 'ACCURACY'
            ? isSpecial
              ? 'ท่าพิเศษ: ต้องแตะติดแถบชมพู PangYa! เท่านั้น!'
              : 'แตะทันทีเมื่อเข็มวิ่งเข้าแถบชมพู!'
            : s.status === 'IDLE' && s.feedback === 'POWER CANCELED'
              ? 'ยกเลิกแรงตีอัตโนมัติ — แตะ "ตี" เพื่อเริ่มใหม่'
              : s.status === 'IDLE' && s.feedback === 'IMPACT CANCELED'
                ? 'เลยจังหวะตี — แตะ "ตี" เพื่อเริ่มใหม่'
                : '';

  return (
    <div className="fgHud-mobile fgHud-touchShot">
      {hint && (
        <div className="fgHud-touchHint" role="status">
          {hint}
        </div>
      )}
      <div className="fgHud-touchThumbCol">
        <div className="fgHud-aimCluster" role="group" aria-label="Aim left and right">
          <button
            className="fgHud-aimBtn"
            aria-label="Mobile aim left"
            disabled={aimLocked}
            {...hold(-1, controls)}
          >
            <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M12.5 4.5L7 10L12.5 15.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <span className="fgHud-aimLabel">เล็ง</span>
          <button
            className="fgHud-aimBtn"
            aria-label="Mobile aim right"
            disabled={aimLocked}
            {...hold(1, controls)}
          >
            <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M7.5 4.5L13 10L7.5 15.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <button
          className="fgHud-shotButton"
          aria-label="Shoot ball"
          disabled={!ready || (!shooting && locked)}
          data-phase={s.status}
          data-in-zone={s.gauge.inPerfectWindow}
          data-long={label.length > 3}
          {...shotInput}
        >
          <svg className="fgHud-shotDimples" viewBox="0 0 70 70" fill="none" aria-hidden="true">
            <g fill="currentColor">
              <circle cx="23" cy="14" r="2" />
              <circle cx="35" cy="12" r="2" />
              <circle cx="47" cy="14" r="2" />
              <circle cx="15" cy="24" r="2" />
              <circle cx="28" cy="22" r="2.1" />
              <circle cx="42" cy="22" r="2.1" />
              <circle cx="55" cy="24" r="2" />
              <circle cx="12" cy="35" r="2" />
              <circle cx="21" cy="35" r="2.1" />
              <circle cx="49" cy="35" r="2.1" />
              <circle cx="58" cy="35" r="2" />
              <circle cx="15" cy="46" r="2" />
              <circle cx="28" cy="48" r="2.1" />
              <circle cx="42" cy="48" r="2.1" />
              <circle cx="55" cy="46" r="2" />
              <circle cx="23" cy="56" r="2" />
              <circle cx="35" cy="58" r="2" />
              <circle cx="47" cy="56" r="2" />
            </g>
          </svg>
          <span className="fgHud-shotBallCore">{label}</span>
        </button>
      </div>
    </div>
  );
}
