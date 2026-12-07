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
export const gaugePowerPeriod = (config, profile = 'classic') => profile === 'touch' ? TOUCH_TIMING.powerPeriod : config.powerPeriod;
export const gaugeReturnSpeed = (config, profile = 'classic') => profile === 'touch' ? TOUCH_TIMING.returnSpeed : config.gauge.returnSpeed;
export const gaugeSettleSeconds = profile => profile === 'touch' ? TOUCH_TIMING.settleSeconds : 0;
