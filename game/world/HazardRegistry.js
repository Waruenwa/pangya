const freeze = object => { for (const value of Object.values(object)) if (value && typeof value === 'object') freeze(value); return Object.freeze(object); };
const finite = value => typeof value === 'number' && Number.isFinite(value);

export class HazardRegistry {
  constructor(config) {
    const data = JSON.parse(JSON.stringify(config));
    if (data.version !== 1 || typeof data.enabled !== 'boolean' || !Array.isArray(data.waters)) throw new Error('Invalid hazard configuration');
    for (const key of ['recoveryDelay', 'notificationSeconds']) if (!finite(data[key]) || data[key] < 0) throw new Error(`Invalid ${key}`);
    const ids = new Set();
    for (const water of data.waters) {
      if (typeof water.id !== 'string' || !water.id || ids.has(water.id) || water.shape !== 'ellipse' || water.type !== 'WATER' ||
          typeof water.enabled !== 'boolean' || !finite(water.position?.x) || !finite(water.position?.z) || !finite(water.surfaceHeight) ||
          ![water.radiusX, water.radiusZ, water.depth, water.shore].every(value => finite(value) && value > 0)) throw new Error('Invalid/duplicate water hazard');
      ids.add(water.id);
    }
    const b = data.boundary, safety = data.safety;
    for (const box of [b, safety]) for (const axis of box === safety ? ['X', 'Y', 'Z'] : ['X', 'Z'])
      if (!finite(box?.[`min${axis}`]) || !finite(box?.[`max${axis}`]) || box[`min${axis}`] >= box[`max${axis}`]) throw new Error('Invalid hazard boundary/safety box');
    if (b.shape !== 'rectangle' || typeof b.id !== 'string' || !b.id || ids.has(b.id) ||
        safety.minX >= b.minX || safety.maxX <= b.maxX || safety.minZ >= b.minZ || safety.maxZ <= b.maxZ ||
        !finite(safety.maxShotSeconds) || safety.maxShotSeconds <= 0) throw new Error('Invalid playable/safety boundary');
    for (const rule of Object.values(data.rules ?? {})) if (!Number.isSafeInteger(rule.penalty) || rule.penalty < 0 || rule.recovery !== 'LAST_SHOT') throw new Error('Invalid penalty rule');
    for (const hazard of [...data.waters, b]) if (typeof hazard.ruleId !== 'string' || !Object.hasOwn(data.rules ?? {}, hazard.ruleId)) throw new Error('Unknown penalty rule');
    data.waters.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    this.data = freeze(data); this.waters = data.enabled ? data.waters.filter(water => water.enabled) : [];
    Object.freeze(this.waters);
  }
  outside(p, radius = 0) {
    if (!this.data.enabled) return false;
    const b = this.data.boundary;
    const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX), dz = Math.max(b.minZ - p.z, 0, p.z - b.maxZ);
    // A line touching any part of the ball is in bounds.
    return Math.hypot(dx, dz) > radius + 1e-8;
  }
}
