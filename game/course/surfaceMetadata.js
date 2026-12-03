// Shared analytic boundaries in metres. No material colours or rendering imports.
import { CLOVER_SURFACES } from './surfaceData.js';
export const BUNKERS = CLOVER_SURFACES.bunkers;
export function fairwayDistance(x, z, geometry = CLOVER_SURFACES) {
  const f = geometry.fairway, clampedZ = Math.max(f.minZ, Math.min(f.maxZ, z));
  const centre = f.centerOffset + Math.sin((clampedZ-f.originZ)/f.centerPeriod*Math.PI)*f.centerAmplitude;
  const width = f.width + Math.sin(clampedZ*f.waveFrequency)*f.waveAmplitude + Math.cos(clampedZ*f.rippleFrequency)*f.rippleAmplitude;
  return Math.hypot(x-centre,(z-clampedZ)*f.endScale)-width;
}

export const greenDistance = (x, z, hole, geometry = CLOVER_SURFACES) => Math.hypot((x - hole.x) / geometry.green.radiusX, (z - hole.z) / geometry.green.radiusZ);
export const teeDistance = (x, z, tee, geometry = CLOVER_SURFACES) => Math.hypot((x - tee.x) / geometry.tee.radiusX, (z - tee.z) / geometry.tee.radiusZ);
export function bunkerDistance(x, z, bunker) {
  const angle = Math.atan2((z - bunker.z) / bunker.rz, (x - bunker.x) / bunker.rx);
  return Math.hypot((x - bunker.x) / bunker.rx, (z - bunker.z) / bunker.rz)
    + 0.09 * Math.sin(angle * 3) + 0.05 * Math.cos(angle * 2);
}

export function getSurfaceType(x, z, config) {
  const geometry = config.surfaceGeometry ?? CLOVER_SURFACES;
  for (const bunker of geometry.bunkers) if (bunkerDistance(x, z, bunker) < 0.94) return 'bunker';
  if (teeDistance(x, z, config.tee, geometry) < 1) return 'tee';
  if (greenDistance(x, z, config.hole, geometry) < 1) return 'green';
  return fairwayDistance(x, z, geometry) < 0 ? 'fairway' : 'rough';
}

export { getTerrainHeight as getCollisionHeight } from './terrainData.js';
