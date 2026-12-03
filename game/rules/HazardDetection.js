// Exact distance from a point to the filled ellipse (fixed-iteration root solve).
export function waterDistance(p, water) {
  const x = Math.abs(p.x - water.position.x), z = Math.abs(p.z - water.position.z);
  const a = water.radiusX, b = water.radiusZ;
  let horizontal = 0;
  if ((x / a) ** 2 + (z / b) ** 2 > 1) {
    let low = 0, high = Math.max(a * x, b * z, 1);
    const equation = t => (a * x / (t + a * a)) ** 2 + (b * z / (t + b * b)) ** 2;
    while (equation(high) > 1) high *= 2;
    for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (equation(mid) > 1) low = mid; else high = mid; }
    horizontal = Math.hypot(x - a * a * x / (high + a * a), z - b * b * z / (high + b * b));
  }
  return Math.hypot(horizontal, Math.max(0, p.y - water.surfaceHeight));
}

export class HazardDetection {
  constructor(registry) { this.registry = registry; this.hit = null; }
  reset() { this.hit = null; }
  event(type, hazard, time, p) { return { id: `@hazard/${hazard.id}`, type, hazardId: hazard.id, ruleId: hazard.ruleId, time, position: { ...p } }; }
  ob(p, time = 0, reason = 'GROUND') {
    return { ...this.event('OB', this.registry.data.boundary, time, p), reason };
  }
  sweep(p, v, radius, seconds, rolling) {
    if (!this.registry.data.enabled) return null;
    const finish = this.onMeasure?.();
    try {
      const at = t => ({ x: p.x + v.x * t, y: p.y + v.y * t, z: p.z + v.z * t });
      let best = null;
      const choose = hit => { if (hit && (!best || hit.time < best.time - 1e-9 || (Math.abs(hit.time - best.time) <= 1e-9 && hit.id < best.id))) best = hit; };
      const safety = this.registry.data.safety;
      for (const axis of ['x', 'y', 'z']) {
        const suffix = axis.toUpperCase(), min = safety[`min${suffix}`], max = safety[`max${suffix}`];
        let time = null;
        if (p[axis] < min || p[axis] > max) time = 0;
        else if (v[axis] > 0 && p[axis] + v[axis] * seconds > max) time = (max - p[axis]) / v[axis];
        else if (v[axis] < 0 && p[axis] + v[axis] * seconds < min) time = (min - p[axis]) / v[axis];
        if (time !== null) choose(this.ob(at(time), time, 'WORLD_SAFETY'));
      }
      if (rolling && this.registry.outside(at(seconds), radius)) {
        let low = 0, high = seconds;
        if (!this.registry.outside(p, radius)) for (let i = 0; i < 40; i++) {
          const mid = (low + high) / 2; if (this.registry.outside(at(mid), radius)) high = mid; else low = mid;
        } else high = 0;
        choose(this.ob(at(high), high, 'ROLLING_EXIT'));
      }
      const speed = Math.hypot(v.x, v.y, v.z);
      for (const water of this.registry.waters) {
        const end = at(Math.min(seconds, best?.time ?? seconds));
        // Swept sphere AABB rejects distant ponds without an ellipse distance solve.
        if (Math.min(p.x, end.x) - radius > water.position.x + water.radiusX || Math.max(p.x, end.x) + radius < water.position.x - water.radiusX ||
            Math.min(p.z, end.z) - radius > water.position.z + water.radiusZ || Math.max(p.z, end.z) + radius < water.position.z - water.radiusZ ||
            Math.min(p.y, end.y) - radius > water.surfaceHeight) continue;
        let time = 0, iterations = 0;
        for (; iterations < 160 && time <= seconds + 1e-10 && time <= (best?.time ?? seconds) + 1e-10; iterations++) {
          const q = at(time), gap = waterDistance(q, water) - radius;
          if (gap <= 1e-7) { choose(this.event('WATER', water, Math.min(time, seconds), q)); break; }
          if (speed <= 1e-12) break;
          time += Math.max(1e-10, gap / speed);
        }
        if (iterations === 160 && time <= Math.min(seconds, best?.time ?? seconds)) {
          // A horizontal tangent converges slowly under conservative advancement.
          // Distance to this convex water volume is convex along a straight sweep:
          // bracket its minimum, then find the first radius contact deterministically.
          let low = time, high = Math.min(seconds, best?.time ?? seconds);
          for (let i = 0; i < 64; i++) {
            const a = low + (high - low) / 3, b = high - (high - low) / 3;
            if (waterDistance(at(a), water) < waterDistance(at(b), water)) high = b; else low = a;
          }
          const minimum = (low + high) / 2;
          if (waterDistance(at(minimum), water) <= radius + 1e-7) {
            low = time; high = minimum;
            for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (waterDistance(at(mid), water) <= radius + 1e-7) high = mid; else low = mid; }
            choose(this.event('WATER', water, high, at(high)));
          }
        }
      }
      return best;
    } finally { finish?.(); }
  }
}
