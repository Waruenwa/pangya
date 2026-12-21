// Input type affects presentation only. Putts share a minimum return travel
// so even low-power shots have a readable timing cue on every device.
export const PUTT_TIMING = Object.freeze({
  returnSpeed: .4,
  settleSeconds: .22,
  minTravelSeconds: .38,
  perfectSeconds: .12,
  greatSeconds: .18,
  goodSeconds: .26,
  missSeconds: .38,
});

export const impactTiming = profile => profile === 'putt' ? PUTT_TIMING : null;
export const gaugePowerPeriod = config => config.powerPeriod;
export const gaugeReturnSpeed = (config, profile) => impactTiming(profile)?.returnSpeed ?? config.gauge.returnSpeed;
export const gaugeSettleSeconds = (config, profile) => impactTiming(profile)?.settleSeconds ?? config.gauge.settleSeconds ?? 0;
