import ui from './hudStyles';

function estimateTargetPower(s) {
  if (!Number.isFinite(s.distance) || s.distance <= 0.25 || s.status === 'HOLE_COMPLETE') return null;
  if (s.putting) {
    // Authentic PangYa 1:1 linear putting gauge: target block sits directly on the exact meter mark (elev * 5).
    const puttRange = Math.max(1, s.puttRange ?? s.clubNominalDistance ?? 10);
    const elev = Number.isFinite(s.elevationDelta) ? s.elevationDelta : 0;
    const adjustedDist = Math.max(0.25, s.distance + elev * 5);
    const frac = adjustedDist / puttRange;
    if (!Number.isFinite(frac) || frac <= 0) return null;
    if (frac < 0.03 || frac > 1.04) return null;
    return Math.min(1, frac);
  }
  const p = s.prediction;
  const fullDist =
    p?.power === 1 && (p.kind === 'landing' || p.kind === 'roll') && Number.isFinite(p.distance) && p.distance > 0.5
      ? p.distance
      : s.clubNominalDistance * ((s.lie?.powerModifier ?? 1) ** 2);
  if (!Number.isFinite(fullDist) || fullDist <= 0.5) return null;
  const shotType = s.shotType ?? 'normal';
  const rollFactor =
    shotType === 'tomahawk_backspin'
      ? 1.03
      : shotType === 'backspin'
        ? 1.04
        : shotType === 'tomahawk'
          ? 0.97
          : shotType === 'tomahawk_topspin'
            ? 0.88
            : shotType === 'topspin'
              ? 0.76
              : 0.82;
  const targetDistance = s.distance * rollFactor;
  const ratio = targetDistance / fullDist;
  if (!Number.isFinite(ratio) || ratio <= 0) return null;
  const power = Math.sqrt(ratio);
  if (power < 0.06 || power > 1.02) return null;
  return Math.min(1, power);
}

export default function ShotGauge({ snapshot: s, cursorRef, fillRef }) {
  const { gauge: g } = s;
  const phase =
    s.status === 'POWER'
      ? g.direction === 'return'
        ? 'RETURN ◀'
        : 'POWER ▶'
      : s.status === 'ACCURACY'
        ? 'IMPACT ◀'
        : s.status === 'IDLE'
          ? 'READY'
          : s.status.replaceAll('_', ' ');
  const result = s.feedback;
  const canceled = result === 'POWER CANCELED' || result === 'IMPACT CANCELED';
  const guide = s.cameraMode === 'landing'
    ? 'กด V เพื่อกลับมุมตี'
    : s.status === 'POWER'
      ? 'กด SPACE เพื่อล็อกแรง'
      : s.status === 'ACCURACY'
        ? g.settling ? 'เตรียมกด SPACE เพื่อจังหวะตี' : 'กด SPACE เพื่อจังหวะตี'
        : s.status === 'IDLE' && !s.controlsLocked
          ? canceled ? 'กด SPACE เพื่อเริ่มใหม่' : 'กด SPACE เพื่อเริ่ม'
          : null;
  const zone = g.accuracyWindow * (g.feedbackBands.find(b => b.label === 'GOOD')?.max ?? 1);
  const targetPower = estimateTargetPower(s);
  const targetGaugePos =
    targetPower !== null ? g.perfectPosition + targetPower * (1 - g.perfectPosition) : null;
  const targetPercent = targetPower !== null ? Math.round(targetPower * 100) : null;
  const puttRange = s.puttRange ?? Math.round(s.clubNominalDistance || 10);
  const swMeterScale = !s.putting && s.clubId === 'SW' ? (s.clubNominalDistance ?? 35) : null;
  const isTomahawk = !s.putting && (s.shotType ?? 'normal').startsWith('tomahawk');
  const tomahawkMinPos = isTomahawk ? g.perfectPosition + 0.8 * (1 - g.perfectPosition) : null;
  const effectiveTargetPower = s.caliperPower ?? targetPower;
  const effectiveTargetPos =
    effectiveTargetPower !== null ? g.perfectPosition + effectiveTargetPower * (1 - g.perfectPosition) : null;
  const puttZoneWidth = s.putting && targetGaugePos !== null ? (1 - g.perfectPosition) * 0.11 : 0;
  const puttZoneLeft =
    s.putting && targetGaugePos !== null
      ? Math.max(g.perfectPosition, Math.min(1 - puttZoneWidth, targetGaugePos - puttZoneWidth * 0.5))
      : null;
  const caliperPos =
    s.caliperPower != null ? g.perfectPosition + s.caliperPower * (1 - g.perfectPosition) : null;
  const activeStep = s.status === 'POWER' ? 2 : s.status === 'ACCURACY' ? 3 : s.status === 'IDLE' ? 1 : 0;

  return (
    <section
      className={ui.gauge}
      aria-label="Shot gauge panel"
      data-mode={s.putting ? 'putt' : 'flight'}
      data-shot-type={s.shotType ?? 'normal'}
    >
      <div className={ui.phase}>
        <span className="fgHud-phaseDesktop">
          {s.putting ? 'PT · ' : ''}
          {phase}
          {guide && <span className="fgHud-spaceGuide" aria-label="Shot keyboard guidance">{guide}</span>}
        </span>
        <div className="fgHud-steps" aria-hidden="true">
          <span className="fgHud-step" data-active={activeStep === 1}>
            1 เริ่ม
          </span>
          <span className="fgHud-stepArrow">→</span>
          <span className="fgHud-step" data-active={activeStep === 2}>
            2 แรง
          </span>
          <span className="fgHud-stepArrow">→</span>
          <span className="fgHud-step fgHud-stepPangya" data-active={activeStep === 3}>
            3 ปังย่า!
          </span>
        </div>
        <strong className="fgHud-powerBadge">
          {Math.round(s.power * 100)}
          <small>%</small>
        </strong>
        <span
          className={ui.feedback}
          aria-label="Accuracy feedback"
          role="status"
          data-result={s.feedback}
        >
          {result}
        </span>
      </div>

      <div className="fgHud-gaugeCard">
        <div
          className={ui.meter}
          role="meter"
          aria-label="Unified shot gauge"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(g.position * 100)}
          aria-valuetext={`${phase}; ${Math.round(s.power * 100)}% power; ${s.feedback}`}
          data-phase={s.status}
        >
          <div className={ui.track}>
            <div className={ui.badZone} style={{ width: `${(g.perfectPosition - zone) * 100}%` }} />
            <div ref={fillRef} className={ui.fill} style={{ left: `${g.perfectPosition * 100}%`, width: 0 }} />
            <div
              className={ui.pinkZone}
              style={{ left: `${(g.perfectPosition - zone) * 100}%`, width: `${zone * 200}%` }}
            />
            {(g.timingProfile === 'touch' || g.impactProfile === 'putt') && (
              <div
                className="fgHud-perfectZone"
                aria-label="PangYa timing zone"
                style={{
                  left: `${(g.perfectPosition - g.perfectWindow) * 100}%`,
                  width: `${g.perfectWindow * 200}%`,
                }}
              />
            )}
            <div className={ui.impactLine} style={{ left: `calc(${g.perfectPosition * 100}% - 1.5px)` }} />
            {s.putting && g.impactProfile !== 'putt' && puttZoneLeft !== null && (
              <div
                className="fgHud-puttTargetZone"
                style={{ left: `${puttZoneLeft * 100}%`, width: `${puttZoneWidth * 100}%` }}
                aria-hidden="true"
              />
            )}
            {caliperPos !== null && (
              <div
                className="fgHud-caliperPin"
                style={{ left: `${caliperPos * 100}%` }}
                aria-hidden="true"
              />
            )}
            <div className={ui.ticks} style={{ left: `${g.perfectPosition * 100}%` }} />
          </div>

          {tomahawkMinPos !== null && (
            <span
              className="fgHud-tomahawkMinMark"
              style={{ left: `${tomahawkMinPos * 100}%` }}
              title="Tomahawk requires at least 80% power"
              aria-hidden="true"
            >
              <span>⚡80%</span>
            </span>
          )}

          {!s.putting && effectiveTargetPos !== null && (
            <span
              className="fgHud-pinTarget"
              style={{ left: `${effectiveTargetPos * 100}%` }}
              title={`Recommended target power ≈ ${targetPercent}%`}
              aria-hidden="true"
            >
              <svg className="fgHud-pinFlag" width="14" height="18" viewBox="0 0 14 18" fill="none">
                <path d="M3 16V2" stroke="#ffe785" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M3.5 2.4L12.5 5.4L3.5 8.8V2.4Z" fill="#ffd94a" stroke="#fff7c2" strokeWidth="0.7" />
              </svg>
              <span className="fgHud-pinDot" />
            </span>
          )}

          {g.locked && (
            <span
              className={ui.locked}
              aria-label="Locked power marker"
              style={{ left: `${g.powerPosition * 100}%` }}
            />
          )}
          <span
            ref={cursorRef}
            className={ui.cursor}
            aria-label="Shot gauge cursor"
            style={{ left: `calc(${g.position * 100}% - 2px)` }}
          />
        </div>

        <div className="fgHud-scaleRow">
          <span
            className="fgHud-pangyaTag"
            style={{ width: `${g.perfectPosition * 100}%` }}
            data-active={s.status === 'ACCURACY'}
          >
            {g.timingProfile === 'touch' && s.status === 'ACCURACY' ? 'ปังย่า!' : 'PANGYA'}
          </span>
          <div className={ui.scale}>
            {g.timingProfile === 'touch' && s.status === 'ACCURACY' ? (
              <>
                <span className="fgHud-pangyaLabel">จับจังหวะแถบชมพู</span>
                <span>ล็อกแรง {Math.round(s.power * 100)}%</span>
              </>
            ) : s.putting || swMeterScale !== null ? (
              [0, 0.25, 0.5, 0.75, 1].map(f => {
                const dist = (s.putting ? puttRange : swMeterScale) * f;
                const label = Number.isInteger(dist) ? `${dist}m` : `${dist.toFixed(1)}m`;
                return <span key={f}>{label}</span>;
              })
            ) : (
              [0, 25, 50, 75, 100].map(v => <span key={v}>{v}%</span>)
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
