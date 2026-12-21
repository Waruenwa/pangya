import ui from './hudStyles';

function TurnClock({ timer, paused }) {
  const { seconds, fraction, penalty, extra, bonusAvailable } = timer;
  const level = seconds <= 5 ? 'urgent' : seconds <= 10 ? 'low' : seconds <= 20 ? 'mid' : 'normal';
  return (
    <div className="fgHud-turnClock" data-level={level} data-paused={paused}
      title={bonusAvailable ? 'มีเวลาพิเศษ 10 วินาที หนึ่งครั้งต่อหลุม' : 'ใช้เวลาพิเศษแล้ว หมดเวลาปรับ 1 สโตรก'}>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
        <circle cx="10" cy="11.5" r="7"/><path d="M8 1.5h4M10 2v2M15.5 6l1.5-1.5"/>
        <path d={paused ? 'M8.4 9.5v4M11.6 9.5v4' : 'M10 7.5v4l2.5 1.5'}/>
      </svg>
      <b role="timer" aria-label={`เหลือ ${seconds} วินาที`}>{seconds}s</b>
      <i aria-hidden="true"><span style={{transform: `scaleX(${fraction})`}} /></i>
      <span role="status">{penalty ? 'หมดเวลา +1' : extra ? 'ต่อเวลา' : bonusAvailable ? '+10s' : ''}</span>
    </div>
  );
}

function estimateTargetPower(s) {
  if (!Number.isFinite(s.distance) || s.distance <= 0.25 || s.status === 'HOLE_COMPLETE') return null;
  if (s.putting) return s.puttPower ?? null;
  return s.carryPower ?? null;
}

export default function ShotGauge({ guided, snapshot: s, timer, cursorRef, fillRef, onFocusCourse, onPreview }) {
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
  const targetPower = guided ? s.caliperPower : estimateTargetPower(s);
  const targetGaugePos =
    targetPower !== null ? g.perfectPosition + targetPower * (1 - g.perfectPosition) : null;
  const targetPercent = targetPower !== null ? Math.round(targetPower * 1000) / 10 : null;
  const showPuttHint = s.putting && s.status === 'IDLE' && targetPercent !== null;
  const puttRange = s.puttRange ?? Math.round(s.clubNominalDistance || 10);
  const swMeterScale = !s.putting && s.clubId === 'SW' ? (s.clubNominalDistance ?? 35) : null;
  const interactive = !s.putting && s.status === 'IDLE' && !s.controlsLocked && Boolean(onPreview);
  const trial = Math.round((s.caliperPower ?? 1) * 1000) / 10;
  const showTarget = !s.putting && targetGaugePos !== null && (interactive || s.status === 'POWER');
  const merged = showTarget && s.caliperPower != null && trial === targetPercent;
  const touchTiming = g.timingProfile === 'touch' && s.status === 'ACCURACY';
  const drag = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - rect.left) / rect.width;
    const value = Math.round((fraction - g.perfectPosition) * 100 / (1 - g.perfectPosition));
    onPreview(Math.max(5,Math.min(100,value)) / 100);
  };
  const puttZoneWidth = s.putting && targetGaugePos !== null ? (1 - g.perfectPosition) * 0.11 : 0;
  const puttZoneLeft =
    s.putting && targetGaugePos !== null
      ? Math.max(g.perfectPosition, targetGaugePos - puttZoneWidth * .5)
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
      <div className={ui.phase} data-timed={Boolean(timer)}>
        {timer && <TurnClock timer={timer} paused={s.status !== 'IDLE' || Boolean(s.relief || s.lieIssue)} />}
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
        {!interactive && <strong className="fgHud-powerBadge">
          {showPuttHint ? targetPercent : Math.round(s.power * 100)}<small>%</small>
        </strong>}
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
          {...(!interactive && {
            role:'meter', 'aria-label':'Unified shot gauge', 'aria-valuemin':0, 'aria-valuemax':100,
            'aria-valuenow':Math.round(g.position * 100), 'aria-valuetext':`${phase} ${Math.round(s.power * 100)}% ${s.feedback}`,
          })}
          data-phase={s.status}
        >
          {interactive && (
            <div className="fgHud-previewSlider" role="slider" tabIndex={0} aria-label="ทดลองแรงตี" title="ลากเพื่อทดลองแรงตี ขีดฟ้าแสดงแรงทดลอง ธงบอกแรงให้ลูกตกที่ระยะหลุมก่อนกลิ้ง"
              aria-valuemin={5} aria-valuemax={100} aria-valuenow={trial}
              onPointerDown={e => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); drag(e); } }}
              onPointerUp={() => onFocusCourse?.()}
              onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e); }}
              onKeyDown={e => {
                if (['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) {
                  e.preventDefault(); e.stopPropagation();
                  onPreview(e.key === 'Home' ? .05 : e.key === 'End' ? 1 : (trial + (e.key === 'ArrowLeft' ? -1 : 1)) / 100);
                }
              }}
            />
          )}
          <div className={ui.track}>
            {guided && targetGaugePos != null && !g.locked && <span className="training-power-mark" style={{left: targetGaugePos * 100 + '%'}} />}
            <div className={ui.badZone} style={{ width: `${(g.perfectPosition - zone) * 100}%` }} />
            <div ref={fillRef} className={ui.fill} style={{ left: `${g.perfectPosition * 100}%`, width: 0 }} />
            <div
              className={ui.pinkZone}
              style={{ left: `${(g.perfectPosition - zone) * 100}%`, width: `${zone * 200}%` }}
            />
            <div
              className="fgHud-perfectZone"
              aria-label="PangYa timing zone"
              style={{
                left: `${(g.perfectPosition - g.perfectWindow) * 100}%`,
                width: `${g.perfectWindow * 200}%`,
              }}
            />
            <div className={ui.impactLine} style={{ left: `calc(${g.perfectPosition * 100}% - 1.5px)` }} />
            {s.putting && g.impactProfile !== 'putt' && puttZoneLeft !== null && (
              <div
                className="fgHud-puttTargetZone"
                style={{ left: `${puttZoneLeft * 100}%`, width: `${(Math.min(1, targetGaugePos + puttZoneWidth * .5) - puttZoneLeft) * 100}%` }}
                aria-hidden="true"
              />
            )}
            {s.putting && puttZoneLeft !== null && !g.locked && (
              <span className="fgHud-puttTargetLine" style={{ left: `${targetGaugePos * 100}%` }}
                role="img" aria-label={`แรงพัตต์แนะนำ ${targetPercent}%`} />
            )}
            {caliperPos !== null && !merged && !g.locked && (
              <div
                className="fgHud-caliperPin"
                style={{ left: `${caliperPos * 100}%` }}
                aria-hidden="true"
              />
            )}
            <div className={ui.ticks} style={{ left: `${g.perfectPosition * 100}%` }} />
          </div>

          {showTarget && !guided && (
            <span className="fgHud-pinTarget" data-merged={merged}
              style={{ left: `${targetGaugePos * 100}%` }}>
              <button type="button" className="fgHud-pinFlag" disabled={!interactive}
                title={`ระยะตกก่อนกลิ้ง · ${targetPercent}%`}
                aria-label={`ทดลองแรงให้ลูกตกที่ระยะหลุม ${targetPercent}%`}
                onClick={() => { onPreview(targetPower); onFocusCourse?.(); }}>
                <svg viewBox="0 0 20 9" width="20" height="9" aria-hidden="true">
                  <path d="M10 1 19 4.5 10 8Z" fill="#ff263e" stroke="white" strokeWidth="0.9" strokeLinejoin="round"/>
                </svg>
              </button>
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
          <div className={ui.scale} data-numeric={!touchTiming}>
            {g.timingProfile === 'touch' && s.status === 'ACCURACY' ? (
              <>
                <span className="fgHud-pangyaLabel">จับจังหวะแถบขาว</span>
                <span>ล็อกแรง {Math.round(s.power * 100)}%</span>
              </>
            ) : s.putting || swMeterScale !== null ? (
              [0, 0.25, 0.5, 0.75, 1].map(f => {
                const dist = (s.putting ? puttRange : swMeterScale) * f;
                const label = Number.isInteger(dist) ? `${dist}m` : `${dist.toFixed(1)}m`;
                return <span key={f} style={{ left: `${f * 100}%` }}>{label}</span>;
              })
            ) : (
              [0, 25, 50, 75, 100].map(v => <span key={v} style={{ left: `${v}%` }}>{v}%</span>)
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
