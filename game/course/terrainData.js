import { CLOVER_WATER } from '../world/hazardMetadata.js';
const roughHills = [
  [-34, 31, 22, 28, 4.4], [58, 59, 20, 37, 4.8], [-39, 140, 25, 38, 6.2],
  [74, 117, 20, 40, 5.4], [-26, 221, 28, 42, 6.4], [74, 239, 20, 36, 5.2],
  [64, 310, 26, 44, 6.3], [-39, 355, 24, 37, 5.4], [61, 389, 25, 38, 5.9],
];
const sandBowls = [
  [8, 200, 5.5, 8.4, -0.38], [59, 169, 4.7, 7, -0.33],
  [-23, 379, 4.6, 7, -0.36], [25, 402, 4.7, 6.8, -0.35],
];
// Versioned pure data. Y is up, X/Z are horizontal metres. No mesh dependency.
export const CLOVER_TERRAIN = Object.freeze({ version: 2, basins: CLOVER_WATER, id: 'clover-meadow-hole-1',
  // Smooth compact hills return to a flat exterior; no boundary clamp seam.
  hills: Object.freeze([
    Object.freeze({ x: -31, z: 91, rx: 40, rz: 64, height: 2.1 }),
    Object.freeze({ x: 45, z: 200, rx: 35, rz: 75, height: 1.2 }),
    Object.freeze({ x: -32, z: 319, rx: 32, rz: 64, height: 2.2 }),
    Object.freeze({ x: 0, z: 392, rx: 39, rz: 28, height: 0.9 }),
    ...roughHills.concat(sandBowls).map(([x, z, rx, rz, height]) => Object.freeze({ x, z, rx, rz, height })),
  ]) });
export const FLAT_TERRAIN = Object.freeze({ version: 1, id: 'flat', hills: Object.freeze([]) });

export function sampleTerrain(x, z, data = CLOVER_TERRAIN) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new TypeError('Terrain coordinates must be finite');
  if (![1, 2].includes(data.version)) throw new Error('Unsupported terrain version');
  let height = 0, dx = 0, dz = 0;
  for (const hill of data.hills) {
    const u = (x - hill.x) / hill.rx, v = (z - hill.z) / hill.rz;
    const t = 1 - u * u - v * v;
    if (t <= 0) continue;
    height += hill.height * t ** 3;
    dx -= 6 * hill.height * u * t * t / hill.rx;
    dz -= 6 * hill.height * v * t * t / hill.rz;
  }
  // Local pond bed/shore only. Shared basin metadata also drives detection and
  // rendering. Outside their shore blend, the surrounding heightfield is used.
  for (const water of data.basins ?? []) {
    if (!water.enabled) continue;
    const u = (x - water.position.x) / water.radiusX, v = (z - water.position.z) / water.radiusZ;
    const rho2 = u * u + v * v, rho = Math.sqrt(rho2);
    if (rho >= 1 + water.shore) continue;
    if (rho <= 1) {
      height = water.surfaceHeight - water.depth * (1 - rho2) ** 2;
      dx = 4 * water.depth * (1 - rho2) * u / water.radiusX;
      dz = 4 * water.depth * (1 - rho2) * v / water.radiusZ;
    } else {
      const t = (rho - 1) / water.shore, blend = t * t * (3 - 2 * t);
      const derivative = (height - water.surfaceHeight) * 6 * t * (1 - t) / water.shore;
      height = water.surfaceHeight + (height - water.surfaceHeight) * blend;
      dx = dx * blend + derivative * u / (water.radiusX * rho);
      dz = dz * blend + derivative * v / (water.radiusZ * rho);
    }
  }
  const length = Math.hypot(dx, 1, dz);
  const normal = { x: dx === 0 ? 0 : -dx / length, y: 1 / length, z: dz === 0 ? 0 : -dz / length };
  return { height, normal, slope: Math.atan(Math.hypot(dx, dz)) };
}
export const getTerrainHeight = (x, z, data) => sampleTerrain(x, z, data).height;
export const getTerrainNormal = (x, z, data) => sampleTerrain(x, z, data).normal;
export const getTerrainSlope = (x, z, data) => sampleTerrain(x, z, data).slope;
