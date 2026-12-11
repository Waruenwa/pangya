export const BEAM_MODES = Object.freeze(['CAPTURE', 'VISUAL_ONLY', 'DISABLED']);

export function createHoleBeamData(options, cupRadius) {
  const beam = {
    mode: 'DISABLED',
    visualHeight: 7,
    captureHeight: 3.2,
    captureRadius: Math.min(.46, cupRadius),
    minimumHeight: .5,
    minSpeed: 1,
    maxSpeed: 110,
    descendingOnly: true,
    offGreenOnly: true,
    bonus: 100,
    bonusParOrBetter: true,
    flagVisible: true,
    glowIntensity: .68,
    ...options,
  };
  if (!BEAM_MODES.includes(beam.mode) ||
    !['descendingOnly', 'offGreenOnly', 'bonusParOrBetter', 'flagVisible'].every(key => typeof beam[key] === 'boolean') ||
    !['visualHeight', 'captureHeight', 'captureRadius', 'minimumHeight', 'minSpeed', 'maxSpeed', 'glowIntensity'].every(key => Number.isFinite(beam[key])) ||
    beam.captureRadius <= 0 || beam.captureRadius > cupRadius || beam.minimumHeight <= 0 ||
    beam.minimumHeight >= beam.captureHeight || beam.captureHeight > beam.visualHeight ||
    beam.minSpeed < 0 || beam.maxSpeed <= beam.minSpeed || beam.glowIntensity < 0 || beam.glowIntensity > 1 ||
    !Number.isSafeInteger(beam.bonus) || beam.bonus < 0) {
    throw new Error('Invalid hole beam settings');
  }
  return Object.freeze(beam);
}
