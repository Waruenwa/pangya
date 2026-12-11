const EPSILON = 1e-9;

export function sweptBounds(p, v, t, radius = 0) {
  const x = p.x + v.x * t, y = p.y + v.y * t, z = p.z + v.z * t;
  return {
    minX: Math.min(p.x, x) - radius, maxX: Math.max(p.x, x) + radius,
    minY: Math.min(p.y, y) - radius, maxY: Math.max(p.y, y) + radius,
    minZ: Math.min(p.z, z) - radius, maxZ: Math.max(p.z, z) + radius,
  };
}

export function boundsOverlap(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minY <= b.maxY && a.maxY >= b.minY && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}

function interval(p, ray, distance, volume) {
  const { position, radii } = volume;
  const x = (p.x - position.x) / radii.x, y = (p.y - position.y) / radii.y, z = (p.z - position.z) / radii.z;
  const dx = ray.x / radii.x, dy = ray.y / radii.y, dz = ray.z / radii.z;
  const a = dx * dx + dy * dy + dz * dz, b = x * dx + y * dy + z * dz;
  const c = x * x + y * y + z * z - 1;
  const discriminant = b * b - a * c;
  if (discriminant <= 0) return null;
  const root = Math.sqrt(discriminant);
  const start = Math.max(0, (-b - root) / a), end = Math.min(distance, (-b + root) / a);
  return end - start > EPSILON ? { start, end, volume } : null;
}

export function integrateVegetation(p, v, freeTime, budget, volumes) {
  if (!volumes.length || freeTime <= EPSILON) return null;
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed <= EPSILON) return null;
  const ray = { x: v.x / speed, y: v.y / speed, z: v.z / speed };
  const distance = speed * freeTime;
  const intervals = volumes.map(volume => interval(p, ray, distance, volume)).filter(Boolean);
  if (!intervals.length) return null;

  const boundaries = [0, distance, ...intervals.flatMap(i => [i.start, i.end])].sort((a, b) => a - b);
  let elapsed = 0, travelled = 0, outgoing = speed;
  const exposure = {};
  for (let i = 1; i < boundaries.length && elapsed < budget; i++) {
    const width = boundaries[i] - boundaries[i - 1];
    if (width <= EPSILON) continue;
    const middle = boundaries[i] - width / 2;
    // Canopy lobes overlap to create one visual mass: the densest lobe
    // governs shared space rather than charging again for the same metres.
    let dominant = null;
    for (const { start, end, volume } of intervals) {
      if (middle >= start && middle < end && (!dominant || volume.density > dominant.density)) dominant = volume;
    }
    const density = dominant?.density ?? 0;
    // dv/ds = -density*v. Solve time along the same CCD ray so that soft
    // drag can delay a solid hit, never move it ahead or leave a phantom hit.
    const needed = density ? Math.expm1(density * width) / (density * outgoing) : width / outgoing;
    const usable = budget - elapsed;
    const length = needed <= usable ? width : density ? Math.log1p(density * outgoing * usable) / density : outgoing * usable;
    travelled += length;
    elapsed += Math.min(usable, needed);
    if (dominant) {
      outgoing *= Math.exp(-density * length);
      const detail = exposure[dominant.id] ??= { id: dominant.id, type: dominant.type, meters: 0 };
      detail.meters += length;
    }
  }
  return {
    elapsed, travelled, speed, outgoing,
    reached: distance - travelled <= EPSILON,
    exposure: Object.values(exposure),
  };
}
