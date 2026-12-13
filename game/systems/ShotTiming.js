// Touch changes only how intent is entered. Committed power/accuracy and the
// deterministic shot physics retain the same command format.
export const TOUCH_TIMING = Object.freeze({
  powerPeriod: 5.7,
  returnSpeed: .26,
  settleSeconds: .3,
  perfectSeconds: .17,
  greatSeconds: .24,
  goodSeconds: .39,
  missSeconds: .55,
});

// The keyboard putt keeps the same power sweep. Give its return sweep enough
// travel to be readable even when the player locks very little power.
export const PUTT_TIMING = Object.freeze({
  returnSpeed: .4,
  settleSeconds: .22,
  minTravelSeconds: .38,
  perfectSeconds: .12,
  greatSeconds: .18,
  goodSeconds: .26,
  missSeconds: .38,
});

export const impactTiming = profile => profile === 'touch' ? TOUCH_TIMING : profile === 'putt' ? PUTT_TIMING : null;
export const gaugePowerPeriod = (config, profile = 'classic') => profile === 'touch' ? TOUCH_TIMING.powerPeriod : config.powerPeriod;
export const gaugeReturnSpeed = (config, profile) => impactTiming(profile)?.returnSpeed ?? config.gauge.returnSpeed;
export const gaugeSettleSeconds = (config, profile) => impactTiming(profile)?.settleSeconds ?? config.gauge.settleSeconds ?? 0;
