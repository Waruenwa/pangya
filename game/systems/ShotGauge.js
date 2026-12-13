import { PUTT_TIMING, impactTiming, gaugeReturnSpeed, gaugeSettleSeconds } from './ShotTiming.js';

// Pure normalized bar coordinates. Power occupies [perfectPosition, 1].
export function powerGaugePosition(power, config) {
  return config.gauge.perfectPosition + power * (1 - config.gauge.perfectPosition);
}

export function accuracyStartPosition(power, config, profile = 'classic') {
  if (profile === 'touch') return 1;
  const locked = powerGaugePosition(power, config);
  if (profile !== 'putt') return locked;
  const minimum = config.gauge.perfectPosition + PUTT_TIMING.minTravelSeconds * PUTT_TIMING.returnSpeed;
  return Math.min(1, Math.max(locked, minimum));
}

export function accuracyGaugePosition(power, elapsed, config, profile = 'classic') {
  const start = accuracyStartPosition(power, config, profile);
  if (elapsed === 0) return start;
  // One return sweep. ShotSystem owns the finite cancellation at the endpoint.
  return Math.max(0, start - Math.max(0, elapsed - gaugeSettleSeconds(profile)) * gaugeReturnSpeed(config, profile));
}

export function gaugeAccuracy(position, config, profile = 'classic') {
  const timing = impactTiming(profile);
  if (timing) {
    const seconds = (config.gauge.perfectPosition - position) / timing.returnSpeed;
    const t = Math.abs(seconds);
    if (t < 1e-10) return 0;
    const limits = [[0, 0], [timing.perfectSeconds, .05], [timing.greatSeconds, .2],
      [timing.goodSeconds, .5], [timing.missSeconds, 1]];
    for (let i = 1; i < limits.length; i++) {
      const [end, max] = limits[i], [start, min] = limits[i - 1];
      if (t <= end + 1e-10) return Math.sign(seconds) * Math.min(max, min + (max - min) * (t - start) / (end - start));
    }
    return Math.sign(seconds);
  }
  const error = (config.gauge.perfectPosition - position) / config.gauge.accuracyWindow;
  return Math.abs(error) < 1e-10 ? 0 : Math.max(-1, Math.min(1, error));
}

export function accuracyWindows(config, profile) {
  const timing = impactTiming(profile);
  return timing ? {
    accuracyWindow: timing.goodSeconds * timing.returnSpeed / .5,
    perfectWindow: timing.perfectSeconds * timing.returnSpeed,
  } : {
    accuracyWindow: config.gauge.accuracyWindow,
    perfectWindow: config.gauge.accuracyWindow * .05,
  };
}

export function timeToPerfect(power, config, profile = 'classic') {
  return gaugeSettleSeconds(profile) + (accuracyStartPosition(power, config, profile) - config.gauge.perfectPosition) / gaugeReturnSpeed(config, profile);
}
