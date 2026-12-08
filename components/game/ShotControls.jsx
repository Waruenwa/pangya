import SpinBallPad from './SpinBallPad';

const valueText = value => `${value > 0 ? '+' : ''}${Math.round(value * 100)}%`;

function SpinControl({ label, axis, value, disabled, onChange, max }) {
  return (
    <div className="fgHud-spinRow">
      <span className="fgHud-spinLabel">{label}</span>
      <div className="fgHud-spinStepper">
        <button
          type="button"
          className="fgHud-spinStepBtn"
          aria-label={`Decrease ${label}`}
          onClick={() => onChange(axis, Math.round((value - 0.1) * 10) / 10)}
          disabled={disabled || value <= -max}
        >
          −
        </button>
        <span className="fgHud-spinValue">{valueText(value)}</span>
        <button
          type="button"
          className="fgHud-spinStepBtn"
          aria-label={`Increase ${label}`}
          onClick={() => onChange(axis, Math.round((value + 0.1) * 10) / 10)}
          disabled={disabled || value >= max}
        >
          +
        </button>
      </div>
    </div>
  );
}

export default function ShotControls({ snapshot: s, ready, onSpinChange, onWindToggle, spinOnly = false }) {
  const locked = !ready || s.controlsLocked;
  const direction = ((s.wind.direction * 180) / Math.PI % 360 + 360) % 360;
  const vertical = s.spin.vertical === 0 ? 'Neutral' : s.spin.vertical > 0 ? 'Topspin' : 'Backspin';
  const horizontal = s.spin.horizontal === 0 ? 'Straight' : s.spin.horizontal > 0 ? 'Right curve' : 'Left curve';

  return (
    <div className="fgHud-shotControls">
      {!spinOnly && (
        <div className="fgHud-settingsSection">
          <div className="fgHud-windSettingRow">
            <div>
              <div className="fgHud-settingsKicker">WIND · WORLD DIRECTION</div>
              <div className="fgHud-settingsValue">
                <span
                  style={{ display: 'inline-block', transform: `rotate(${direction}deg)`, marginRight: 6 }}
                  aria-hidden="true"
                >
                  ↑
                </span>
                {s.wind.enabled ? s.wind.speed.toFixed(1) : '0.0'} m/s · {direction.toFixed(0)}°
              </div>
            </div>
            <button
              type="button"
              className="fgHud-pillToggle"
              onClick={onWindToggle}
              disabled={locked}
              aria-pressed={s.wind.enabled}
            >
              Wind {s.wind.enabled ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="fgHud-settingsSub">Blows toward: 0° +Z · 90° +X</div>

          <div className="fgHud-lieDetailCard" aria-label="Ball lie details">
            <div>
              Lie: <b>{s.surface.toUpperCase()}</b> · {s.putting ? 'Putting' : 'Approach'}
            </div>
            {s.lie && (
              <>
                <div>
                  Slope: {((s.lie.slope * 180) / Math.PI).toFixed(2)}° ·{' '}
                  {s.lie.settled ? 'Settled' : 'In motion'}
                </div>
                <div className={s.lie.powerModifier < 1 ? 'fgHud-lieWarn' : 'fgHud-lieOk'}>
                  Power: {Math.round(s.lie.powerModifier * 100)}% · Spread: {s.lie.accuracyModifier.toFixed(2)}x
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {spinOnly ? (
        <div className="fgHud-spinCompactLayout">
          <SpinBallPad
            vertical={s.spin.vertical}
            horizontal={s.spin.horizontal}
            max={s.spinLimit}
            disabled={locked || s.putting}
            onChange={onSpinChange}
            compact
          />
          <div className="fgHud-spinCompactSide">
            <div className="fgHud-spinControlsGroup">
              <SpinControl
                label="Top / Back"
                axis="vertical"
                value={s.spin.vertical}
                max={s.spinLimit}
                disabled={locked || s.putting}
                onChange={onSpinChange}
              />
              <SpinControl
                label="Sidespin"
                axis="horizontal"
                value={s.spin.horizontal}
                max={s.spinLimit}
                disabled={locked || s.putting}
                onChange={onSpinChange}
              />
            </div>
            <div className="fgHud-spinCompactFooter">
              <span className="fgHud-spinSummary">
                {s.putting ? 'พัตเตอร์ไม่ใช้สปิน' : `${vertical} · ${horizontal}`}
              </span>
              <button
                type="button"
                className="fgHud-spinResetBtn"
                disabled={locked || s.putting || (Math.abs(s.spin.vertical) < 0.001 && Math.abs(s.spin.horizontal) < 0.001)}
                onClick={() => {
                  onSpinChange('vertical', 0);
                  onSpinChange('horizontal', 0);
                }}
              >
                รีเซ็ต
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <SpinBallPad
            vertical={s.spin.vertical}
            horizontal={s.spin.horizontal}
            max={s.spinLimit}
            disabled={locked || s.putting}
            onChange={onSpinChange}
          />

          <div className="fgHud-spinControlsGroup">
            <SpinControl
              label="Top / Back"
              axis="vertical"
              value={s.spin.vertical}
              max={s.spinLimit}
              disabled={locked || s.putting}
              onChange={onSpinChange}
            />
            <SpinControl
              label="Sidespin"
              axis="horizontal"
              value={s.spin.horizontal}
              max={s.spinLimit}
              disabled={locked || s.putting}
              onChange={onSpinChange}
            />
          </div>

          <div className="fgHud-spinSummary">
            {s.putting ? 'พัตเตอร์ไม่ใช้สปิน (Putter uses zero spin)' : `${vertical} · ${horizontal}`}
          </div>
        </>
      )}
      {locked && <div className="fgHud-spinLockedNote">Settings lock when the gauge starts.</div>}
    </div>
  );
}
