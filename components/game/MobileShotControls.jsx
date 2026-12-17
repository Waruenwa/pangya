import { preventRepeatShotKey } from '@/game/core/ShotInput';
import { AimPad } from './AimControls';

export default function MobileShotControls({ snapshot: s, ready, controls }) {
  const locked = !ready || s.controlsLocked;
  const aimLocked = !ready || (s.controlsLocked && s.status !== 'POWER' && s.status !== 'ACCURACY');
  const shooting = s.status === 'POWER' || s.status === 'ACCURACY';
  const shotType = s.shotType ?? 'normal';
  const isTomahawk = !s.putting && shotType.startsWith('tomahawk');
  const isSpecial = !s.putting && shotType !== 'normal';
  const inspecting = s.cameraMode === 'landing';
  const shotLabel =
    s.status === 'POWER'
      ? 'ล็อกแรง'
      : s.status === 'ACCURACY'
        ? 'ตี!'
        : s.status === 'HOLE_COMPLETE'
          ? 'จบหลุม'
          : s.status === 'BALL_MOVING'
            ? 'กำลังลอย...'
            : 'ตี';

  const label = inspecting ? 'กลับ' : shotLabel;
  const hint =
    inspecting
      ? 'ลากซ้าย–ขวาเพื่อเล็ง · ลากเกจเพื่อลองแรง'
      : s.status === 'BALL_MOVING'
        ? 'รอลูกหยุดนิ่งเพื่อตีช็อตถัดไป'
        : s.status === 'POWER'
          ? s.putting
            ? s.puttPower == null ? 'แตะเพื่อล็อกแรงพัตต์' : 'แตะล็อกแรงที่ขีดขาวในแถบเขียว'
            : isTomahawk
              ? 'ล็อกแรงตามระยะที่ต้องการ แล้วกดให้ติด PangYa!'
              : s.caliperPower != null ? 'แตะล็อกแรงที่ ' + Math.round(s.caliperPower * 1000) / 10 + '%' : 'แตะเพื่อล็อกแรงที่ต้องการ'
          : s.status === 'ACCURACY'
            ? isSpecial
              ? 'ท่าพิเศษ: แตะเมื่อเข็มเข้าแถบขาว PangYa!'
              : 'แตะเมื่อเข็มเข้าแถบขาว PangYa!'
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
        <AimPad mobile controls={controls} disabled={aimLocked} />

        <button
          type="button"
          className="fgHud-shotButton"
          aria-label={inspecting ? 'กลับมุมตี' : 'Shoot ball'}
          data-return={inspecting}
          disabled={inspecting ? locked : s.cameraMode !== 'behind' || s.returningFromMap || !ready || (!shooting && locked)}
          data-phase={s.status}
          data-in-zone={s.gauge.inPerfectWindow}
          data-long={label.length > 3}
          onClick={inspecting ? controls.onPreview : () => controls.onShot('touch')}
          onKeyDown={preventRepeatShotKey}
          onContextMenu={event => event.preventDefault()}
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
