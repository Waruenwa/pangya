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
  return Math.max(0, start - Math.max(0, elapsed - gaugeSettleSeconds(config, profile)) * gaugeReturnSpeed(config, profile));
}

function impactBoundaries(config, profile) {
  const timing = impactTiming(profile);
  if (timing) {
    return [timing.perfectSeconds, timing.greatSeconds, timing.goodSeconds, timing.missSeconds]
      .map(seconds => seconds * timing.returnSpeed);
  }
  const { perfectWindow, greatWindow, goodWindow, accuracyWindow } = config.gauge;
  return [perfectWindow, greatWindow, goodWindow, accuracyWindow];
}

const accuracyScores = [0, .05, .2, .5, 1];

export function gaugeAccuracy(position, config, profile = 'classic') {
  const delta = config.gauge.perfectPosition - position;
  const distance = Math.abs(delta);
  if (distance < 1e-10) return 0;

  const boundaries = impactBoundaries(config, profile);
  let start = 0;
  for (let i = 0; i < boundaries.length; i++) {
    const end = boundaries[i];
    if (distance <= end + 1e-10) {
      const progress = Math.min(1, (distance - start) / (end - start));
      const score = accuracyScores[i] + progress * (accuracyScores[i + 1] - accuracyScores[i]);
      return Math.sign(delta) * score;
    }
    start = end;
  }
  return Math.sign(delta);
}

export function accuracyWindows(config, profile) {
  const [perfectWindow, , goodWindow] = impactBoundaries(config, profile);
  return { perfectWindow, accuracyWindow: goodWindow / .5 };
}

export function timeToPerfect(power, config, profile = 'classic') {
  return gaugeSettleSeconds(config, profile) + (accuracyStartPosition(power, config, profile) - config.gauge.perfectPosition) / gaugeReturnSpeed(config, profile);
}
