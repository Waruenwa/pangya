import { CLOVER_WATER } from '../world/hazardMetadata.js';
// Versioned pure data. Y is up, X/Z are horizontal metres. No mesh dependency.
export const CLOVER_TERRAIN = Object.freeze({ version: 2, basins: CLOVER_WATER, id: 'clover-meadow-hole-1',
  // Smooth compact hills return to a flat exterior; no boundary clamp seam.
  hills: Object.freeze([
    Object.freeze({ x: -5, z: 24, rx: 26, rz: 22, height: 2.7 }),
    Object.freeze({ x: 10, z: 46, rx: 28, rz: 20, height: -1.3 }),
    Object.freeze({ x: -18, z: 55, rx: 22, rz: 19, height: 1.8 }),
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
  // rendering; the original hills and all playable fairway/green remain intact.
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
