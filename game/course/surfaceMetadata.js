// Shared analytic boundaries in metres. No material colours or rendering imports.
import { CLOVER_SURFACES } from './surfaceData.js';
export const BUNKERS = CLOVER_SURFACES.bunkers;
export function fairwayCenter(z, geometry = CLOVER_SURFACES) {
  const f = geometry.fairway, clampedZ = Math.max(f.minZ, Math.min(f.maxZ, z));
  return f.centerOffset + Math.sin((clampedZ-f.originZ)/f.centerPeriod*Math.PI)*f.centerAmplitude;
}

export function fairwayDistance(x, z, geometry = CLOVER_SURFACES) {
  const f = geometry.fairway, clampedZ = Math.max(f.minZ, Math.min(f.maxZ, z));
  const width = f.width + Math.sin(clampedZ*f.waveFrequency)*f.waveAmplitude + Math.cos(clampedZ*f.rippleFrequency)*f.rippleAmplitude;
  const center = fairwayCenter(z, geometry);
  const end = (z - clampedZ) * f.endScale;
  if (!f.edges?.length) return Math.hypot(x - center, end) - width;

  const next = f.edges.findIndex(edge => edge.z >= clampedZ);
  const after = f.edges[next < 0 ? f.edges.length - 1 : next];
  const before = f.edges[next > 0 ? next - 1 : next < 0 ? f.edges.length - 1 : 0];
  const t = after === before ? 0 : (clampedZ - before.z) / (after.z - before.z);
  const blend = t * t * (3 - 2 * t);
  const left = before.left + (after.left - before.left) * blend;
  const right = before.right + (after.right - before.right) * blend;
  return Math.hypot(x - center - (right - left) / 2, end) - (width + (left + right) / 2);
}

export function greenDistance(x, z, hole, geometry = CLOVER_SURFACES) {
  const { center = hole, radiusX, radiusZ } = geometry.green;
  return Math.hypot((x - center.x) / radiusX, (z - center.z) / radiusZ);
}
export const teeDistance = (x, z, tee, geometry = CLOVER_SURFACES) => Math.hypot((x - tee.x) / geometry.tee.radiusX, (z - tee.z) / geometry.tee.radiusZ);
export function bunkerDistance(x, z, bunker) {
  const dx = x - bunker.x, dz = z - bunker.z;
  const sin = Math.sin(bunker.rotation ?? 0), cos = Math.cos(bunker.rotation ?? 0);
  const u = (dx * cos + dz * sin) / bunker.rx, v = (dz * cos - dx * sin) / bunker.rz;
  // Curl both tips toward the green. The turf mask and ball contact share
  // this outline, including the open grass just inside the arc.
  if (bunker.shape === 'crescent') return Math.hypot(u, v - 1.65 * u * u);
  const angle = Math.atan2(v, u);
  return Math.hypot(u, v) + 0.09 * Math.sin(angle * 3) + 0.05 * Math.cos(angle * 2);
}

export function getSurfaceType(x, z, config) {
  const geometry = config.surfaceGeometry ?? CLOVER_SURFACES;
  for (const bunker of geometry.bunkers) if (bunkerDistance(x, z, bunker) < 0.94) return 'bunker';
  if (teeDistance(x, z, config.tee, geometry) < 1) return 'tee';
  if (greenDistance(x, z, config.hole, geometry) < 1) return 'green';
  return fairwayDistance(x, z, geometry) < 0 ? 'fairway' : 'rough';
}

export { getTerrainHeight as getCollisionHeight } from './terrainData.js';
