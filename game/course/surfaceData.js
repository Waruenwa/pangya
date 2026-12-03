export const CLOVER_SURFACES = Object.freeze({ version: 1, generator: 'clover',
  fairway: Object.freeze({ minZ: 4, maxZ: 65, originZ: 0, centerOffset: 0, centerAmplitude: 2.3, centerPeriod: 70,
    width: 8.5, waveAmplitude: 1.5, waveFrequency: 0.13, rippleAmplitude: 0.5, rippleFrequency: 0.27, endScale: 0.85 }),
  green: Object.freeze({ radiusX: 11.5, radiusZ: 10.5 }), tee: Object.freeze({ radiusX: 4.6, radiusZ: 3.1 }),
  bunkers: Object.freeze([Object.freeze({ x: -11, z: 48, rx: 4.8, rz: 7 }), Object.freeze({ x: 12, z: 67, rx: 3.7, rz: 5.8 })]),
});
