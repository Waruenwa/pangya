// Edge offsets, in metres, are independent on either side of the original route.
const fairwayEdges = [
  [27, -4.5, 0], [48, -1, -2], [76, 2, 3], [108, 2, -3.5],
  [138, -3, 2], [165, 3.5, 0], [184, 0, 0], [223, 0, 0],
  [250, -1.5, 3.5], [279, 2.5, 0], [310, 0, -4],
  [334, -3, -1], [352, -1, 2], [378, -2.5, 0],
].map(([z, left, right]) => Object.freeze({ z, left, right }));

export const CLOVER_SURFACES = Object.freeze({ version: 1, generator: 'clover',
  fairway: Object.freeze({ minZ: 27, maxZ: 378, originZ: 0, centerOffset: 0, centerAmplitude: 36, centerPeriod: 392,
    width: 21, waveAmplitude: 1.5, waveFrequency: 0.018, rippleAmplitude: 0.5, rippleFrequency: 0.055, endScale: 0.9,
    edges: Object.freeze(fairwayEdges) }),
  green: Object.freeze({ radiusX: 15, radiusZ: 16 }), tee: Object.freeze({ radiusX: 4.6, radiusZ: 3.1 }),
  bunkers: Object.freeze([
    Object.freeze({ x: 8, z: 200, rx: 8.7, rz: 13, rotation: -0.45 }),
    Object.freeze({ x: 59, z: 169, rx: 7.2, rz: 10.5, rotation: 0.56 }),
    Object.freeze({ x: -23, z: 379, rx: 7.4, rz: 10.6, rotation: -0.55 }),
    Object.freeze({ x: 25, z: 402, rx: 7.2, rz: 10, rotation: 0.3 }),
  ]),
});
