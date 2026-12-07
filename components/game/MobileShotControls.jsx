import { useRef } from 'react';

const hold = (direction, controls) => ({
  onPointerDown: event => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    controls.onStart(direction);
  },
  onPointerUp: () => { controls.onStop(); controls.onFocusCourse(); },
  onPointerCancel: controls.onStop,
  onLostPointerCapture: controls.onStop,
  onClick: event => { if (event.detail === 0) controls.onNudge(direction); },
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
    onPointerUp: () => { if (pointerActivation.current !== null) pointerActivation.current = Date.now(); },
    onPointerCancel: () => { pointerActivation.current = null; },
    onClick: event => {
      // Keep Safari click-only and keyboard activation, without firing the same
      // touch twice when its compatibility click follows pointerdown.
      const handled = pointerActivation.current !== null && Date.now() - pointerActivation.current < 1000;
      pointerActivation.current = null;
      if (event.detail === 0 || !handled) activate();
    },
    onContextMenu: event => event.preventDefault(),
  };
  const locked = !ready || s.controlsLocked || s.cameraMode !== 'behind';
  const shooting = s.status === 'POWER' || s.status === 'ACCURACY';
  const label = s.status === 'POWER' ? 'ล็อกแรง' : s.status === 'ACCURACY' ? 'ตี!' : s.status === 'HOLE_COMPLETE' ? 'Complete' : s.status === 'BALL_MOVING' ? 'In flight' : 'เริ่มตี';
  return <div className="fgHud-mobile fgHud-touchShot">
    <div className="fgHud-touchHint" role="status">{s.status === 'POWER' ? '2 · แตะเพื่อล็อกแรงที่ต้องการ' : s.status === 'ACCURACY' ? `3 · แรง ${Math.round(s.power * 100)}% ล็อกแล้ว · แตะตอนเข็มเข้าแถบชมพู` : s.cameraMode === 'target' ? 'กด Back เพื่อกลับมุมตี' : s.status === 'IDLE' ? '1 · แตะเริ่มตี → ล็อกแรง → จับจังหวะปังย่า' : 'รอลูกหยุดก่อนตีครั้งต่อไป'}</div>
    <div className="fgHud-touchShotRow">
      <button aria-label="Mobile aim left" disabled={!ready || (!shooting && locked)} {...hold(-1, controls)}>‹</button>
      <button className="fgHud-shotButton" aria-label="Shoot ball" disabled={!ready || (!shooting && locked)} data-in-zone={s.gauge.inPerfectWindow} {...shotInput}>{label}</button>
      <button aria-label="Mobile aim right" disabled={!ready || (!shooting && locked)} {...hold(1, controls)}>›</button>
    </div>
  </div>;
}
