'use client';

import { useRef } from 'react';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const roundTenth = value => Math.round(value * 10) / 10;

export function SpinBallIcon({ vertical = 0, horizontal = 0, max = 1, size = 28 }) {
  const safeMax = max > 0 ? max : 1;
  const nx = clamp(horizontal / safeMax, -1, 1);
  const ny = clamp(-vertical / safeMax, -1, 1);
  const mag = Math.hypot(nx, ny);
  const scale = mag > 1 ? 1 / mag : 1;
  const cx = 18 + nx * scale * 9.5;
  const cy = 18 + ny * scale * 9.5;
  const active = Math.abs(vertical) > 0.001 || Math.abs(horizontal) > 0.001;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      aria-hidden="true"
      className="fgHud-spinBallSvg"
      data-active={active}
    >
      <defs>
        <radialGradient id="fgSpinBallShade" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="58%" stopColor="#e8f1f8" />
          <stop offset="100%" stopColor="#9eb6cb" />
        </radialGradient>
        <radialGradient id="fgSpinDotGlow" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#ff7a90" />
          <stop offset="55%" stopColor="#ff244e" />
          <stop offset="100%" stopColor="#b8092c" />
        </radialGradient>
      </defs>
      <circle cx="18" cy="18" r="15.5" fill="url(#fgSpinBallShade)" stroke="#ffffffcc" strokeWidth="1.2" />
      <g fill="#7c96ad" opacity="0.26">
        <circle cx="12" cy="11" r="1.2" />
        <circle cx="18" cy="9.5" r="1.2" />
        <circle cx="24" cy="11" r="1.2" />
        <circle cx="10" cy="17" r="1.2" />
        <circle cx="26" cy="17" r="1.2" />
        <circle cx="12.5" cy="23.5" r="1.2" />
        <circle cx="18" cy="25.5" r="1.2" />
        <circle cx="23.5" cy="23.5" r="1.2" />
      </g>
      <line x1="6" y1="18" x2="30" y2="18" stroke="#4f6d88" strokeWidth="0.6" strokeOpacity="0.28" />
      <line x1="18" y1="6" x2="18" y2="30" stroke="#4f6d88" strokeWidth="0.6" strokeOpacity="0.28" />
      <circle cx={cx} cy={cy} r="4.3" fill="#ff2e58" opacity="0.28" />
      <circle cx={cx} cy={cy} r="3.1" fill="url(#fgSpinDotGlow)" stroke="#ffffff" strokeWidth="0.9" />
    </svg>
  );
}

export default function SpinBallPad({ vertical = 0, horizontal = 0, max = 1, disabled = false, onChange, compact = false }) {
  const padRef = useRef(null);
  const safeMax = max > 0 ? max : 1;
  const nx = clamp(horizontal / safeMax, -1, 1);
  const ny = clamp(-vertical / safeMax, -1, 1);
  const mag = Math.hypot(nx, ny);
  const scale = mag > 1 ? 1 / mag : 1;
  const dotX = 50 + nx * scale * 36;
  const dotY = 50 + ny * scale * 36;
  const isNeutral = Math.abs(vertical) < 0.001 && Math.abs(horizontal) < 0.001;

  const applyPointer = event => {
    if (disabled || !padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.38);
    const dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.38);
    const len = Math.hypot(dx, dy);
    const factor = len > 1 ? 1 / len : 1;
    const nextH = roundTenth(clamp(dx * factor * safeMax, -safeMax, safeMax));
    const nextV = roundTenth(clamp(-dy * factor * safeMax, -safeMax, safeMax));
    if (Math.abs(nextV - vertical) >= 0.05) onChange('vertical', nextV);
    if (Math.abs(nextH - horizontal) >= 0.05) onChange('horizontal', nextH);
  };

  return (
    <div className={compact ? 'fgHud-spinPadWrap fgHud-spinPadCompact' : 'fgHud-spinPadWrap'}>
      <div className="fgHud-spinPadStage">
        <span className="fgHud-spinAxis fgHud-spinAxisTop">TOP</span>
        <span className="fgHud-spinAxis fgHud-spinAxisBottom">BACK</span>
        <span className="fgHud-spinAxis fgHud-spinAxisLeft">L</span>
        <span className="fgHud-spinAxis fgHud-spinAxisRight">R</span>
        <div
          ref={padRef}
          className="fgHud-spinPadBall"
          data-disabled={disabled}
          role="group"
          aria-label="Interactive golf ball spin pad"
          onPointerDown={event => {
            if (disabled || event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            applyPointer(event);
          }}
          onPointerMove={event => {
            if (disabled || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            applyPointer(event);
          }}
        >
          <span className="fgHud-spinPadCrossH" aria-hidden="true" />
          <span className="fgHud-spinPadCrossV" aria-hidden="true" />
          <span className="fgHud-spinPadRing" aria-hidden="true" />
          <span
            className="fgHud-spinPadDot"
            style={{ left: `${dotX}%`, top: `${dotY}%` }}
            aria-hidden="true"
          />
        </div>
      </div>
      {!compact && (
        <div className="fgHud-spinPadFooter">
          <span className="fgHud-spinPadHint">แตะหรือลากจุดแดงบนลูกกอล์ฟ</span>
          <button
            type="button"
            className="fgHud-spinResetBtn"
            disabled={disabled || isNeutral}
            onClick={() => {
              onChange('vertical', 0);
              onChange('horizontal', 0);
            }}
          >
            รีเซ็ตกลาง
          </button>
        </div>
      )}
    </div>
  );
}
