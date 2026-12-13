// Touch changes only how intent is entered. Committed power/accuracy and the
// deterministic shot physics retain the same command format.
export const TOUCH_TIMING = Object.freeze({
  powerPeriod: 3.2,
  returnSpeed: .35,
  settleSeconds: .3,
  perfectSeconds: .09,
  greatSeconds: .18,
  goodSeconds: .30,
  missSeconds: .50,
});

// The keyboard putt keeps the same power sweep. Give its return sweep enough
// travel to be readable even when the player locks very little power.
export const PUTT_TIMING = Object.freeze({
  returnSpeed: .5,
  settleSeconds: .22,
  minTravelSeconds: .38,
  perfectSeconds: .06,
  greatSeconds: .12,
  goodSeconds: .20,
  missSeconds: .32,
});

export const impactTiming = profile => profile === 'touch' ? TOUCH_TIMING : profile === 'putt' ? PUTT_TIMING : null;
export const gaugePowerPeriod = (config, profile = 'classic') => profile === 'touch' ? TOUCH_TIMING.powerPeriod : config.powerPeriod;
export const gaugeReturnSpeed = (config, profile) => impactTiming(profile)?.returnSpeed ?? config.gauge.returnSpeed;
export const gaugeSettleSeconds = profile => impactTiming(profile)?.settleSeconds ?? 0;
