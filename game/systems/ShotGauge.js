import { TOUCH_TIMING, gaugeReturnSpeed, gaugeSettleSeconds } from './ShotTiming.js';

// Pure normalized bar coordinates. Power occupies [perfectPosition, 1].
export function powerGaugePosition(power, config) {
  return config.gauge.perfectPosition + power * (1 - config.gauge.perfectPosition);
}

export function accuracyStartPosition(power, config, profile = 'classic') {
  return profile === 'touch' ? 1 : powerGaugePosition(power, config);
}

export function accuracyGaugePosition(power, elapsed, config, profile = 'classic') {
  const start = accuracyStartPosition(power, config, profile);
  if (elapsed === 0) return start;
  // One return sweep. ShotSystem owns the finite cancellation at the endpoint.
  return Math.max(0, start - Math.max(0, elapsed - gaugeSettleSeconds(profile)) * gaugeReturnSpeed(config, profile));
}

export function gaugeAccuracy(position, config, profile = 'classic') {
  if (profile === 'touch') {
    const seconds = (config.gauge.perfectPosition - position) / TOUCH_TIMING.returnSpeed;
    const t = Math.abs(seconds);
    if (t < 1e-10) return 0;
    const limits = [[0, 0], [TOUCH_TIMING.perfectSeconds, .05], [TOUCH_TIMING.greatSeconds, .2],
      [TOUCH_TIMING.goodSeconds, .5], [TOUCH_TIMING.missSeconds, 1]];
    for (let i = 1; i < limits.length; i++) {
      const [end, max] = limits[i], [start, min] = limits[i - 1];
      if (t <= end + 1e-10) return Math.sign(seconds) * Math.min(max, min + (max - min) * (t - start) / (end - start));
    }
    return Math.sign(seconds);
  }
  const error = (config.gauge.perfectPosition - position) / config.gauge.accuracyWindow;
  return Math.abs(error) < 1e-10 ? 0 : Math.max(-1, Math.min(1, error));
}

export function timeToPerfect(power, config, profile = 'classic') {
  return gaugeSettleSeconds(profile) + (accuracyStartPosition(power, config, profile) - config.gauge.perfectPosition) / gaugeReturnSpeed(config, profile);
}
