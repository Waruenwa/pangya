// Pure normalized bar coordinates. Power occupies [perfectPosition, 1].
export function powerGaugePosition(power, config) {
  return config.gauge.perfectPosition + power * (1 - config.gauge.perfectPosition);
}

export function accuracyGaugePosition(power, elapsed, config) {
  const start = powerGaugePosition(power, config);
  if (elapsed === 0) return start;
  // One return sweep. ShotSystem owns the finite cancellation at the endpoint.
  return Math.max(0, start - elapsed * config.gauge.returnSpeed);
}

export function gaugeAccuracy(position, config) {
  const error = (config.gauge.perfectPosition - position) / config.gauge.accuracyWindow;
  return Math.abs(error) < 1e-10 ? 0 : Math.max(-1, Math.min(1, error));
}

export function timeToPerfect(power, config) {
  return (powerGaugePosition(power, config) - config.gauge.perfectPosition) / config.gauge.returnSpeed;
}
