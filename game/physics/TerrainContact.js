// Closest sphere support approximation: solve centerXZ = contactXZ + radius * normalXZ.
// Four fixed iterations suit the course's smooth gentle curvature. Exact on planes.
// Corrections change position only; they never inject velocity/energy.
export function normalAt(terrain, x, z) {
  if (terrain.normalAt) return terrain.normalAt(x, z);
  const e = 0.001;
  const dx = (terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z)) / (2 * e);
  const dz = (terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e)) / (2 * e);
  const l = Math.hypot(dx, 1, dz);
  return { x: -dx / l, y: 1 / l, z: -dz / l };
}
export function terrainContact(terrain, p, radius) {
  let x = p.x, z = p.z;
  for (let i = 0; i < 4; i++) {
    const n = normalAt(terrain, x, z);
    x = p.x - radius * n.x; z = p.z - radius * n.z;
  }
  const sample = terrain.sample?.(x, z);
  const normal = sample?.normal ?? normalAt(terrain, x, z), height = sample?.height ?? terrain.heightAt(x, z);
  const centerHeight = height + radius * normal.y;
  return { point: { x, y: height, z }, normal, centerHeight,
    gap: terrain.cup && Math.hypot(x - terrain.cup.position.x, z - terrain.cup.position.z) < terrain.cup.radius
      ? Infinity : (p.y - centerHeight) * normal.y };
}
export function sweepTerrain(terrain, p, v, radius, seconds, epsilon) {
  const at = t => terrainContact(terrain, { x: p.x + v.x * t, y: p.y + v.y * t, z: p.z + v.z * t }, radius);
  const start = at(0);
  if (start.gap < -epsilon || (start.gap <= epsilon && v.x * start.normal.x + v.y * start.normal.y + v.z * start.normal.z < -epsilon))
    return { id: '@ground', time: 0 };
  // Subdivide the swept path, then bracket the first crossing. This catches
  // rising terrain and high-speed landings without a frozen starting floor.
  const count = Math.max(1, Math.ceil(Math.hypot(v.x, v.z) * seconds / 0.25));
  let low = 0;
  for (let i = 1; i <= count; i++) {
    let high = seconds * i / count;
    const end = at(high);
    if (end.gap < -epsilon || (end.gap <= epsilon &&
      v.x * end.normal.x + v.y * end.normal.y + v.z * end.normal.z < -epsilon)) {
      for (let j = 0; j < 30; j++) {
        const mid = (low + high) / 2;
        if (at(mid).gap > 0) low = mid; else high = mid;
      }
      return { id: '@ground', time: high };
    }
    low = high;
  }
  return null;
}
export function projectTangent(v, n) {
  const dot = v.x * n.x + v.y * n.y + v.z * n.z;
  v.x -= dot * n.x; v.y -= dot * n.y; v.z -= dot * n.z;
  return dot;
}
