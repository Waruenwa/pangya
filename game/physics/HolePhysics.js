import { createHoleData, rimPoint } from '../course/holeData.js';
import { sweepCapsule } from './CollisionDetection.js';
import { resolveObstacle } from './CollisionResponse.js';

const dot = (v, n) => v.x * n.x + v.y * n.y + v.z * n.z;
// Swept sphere/cup contacts join the existing ordered obstacle/ground solver.
// Conservative advancement uses a distance bound; it cannot step over the rim.
export class HolePhysics {
  constructor(config, terrain) { this.config = config; this.terrain = terrain; this.data = createHoleData(config, terrain); this.reset(); }
  reset() { this.count = 0; this.last = null; this.captureCount = 0; }
  nearby(p, v = { x: 0, z: 0 }, seconds = 0) {
    const h = this.data, reach = h.radius + this.config.ballRadius + Math.hypot(v.x, v.z) * seconds + 0.05;
    return Math.hypot(p.x - h.position.x, p.z - h.position.z) <= reach;
  }
  surface(p, radius) {
    const h = this.data, dx = p.x - h.position.x, dz = p.z - h.position.z;
    const radial = Math.hypot(dx, dz), angle = Math.atan2(dz, dx), rim = rimPoint(h, this.terrain, angle);
    const bottom = h.position.y - h.depth;
    // Nearest point on the inner wall, including its circular top edge.
    const wallY = Math.max(bottom, Math.min(rim.y, p.y));
    const delta = { x: p.x - rim.x, y: p.y - wallY, z: p.z - rim.z };
    const length = Math.hypot(delta.x, delta.y, delta.z);
    let normal = length > 1e-12 ? { x: delta.x / length, y: delta.y / length, z: delta.z / length } : { x: -1, y: 0, z: 0 };
    let gap = length - radius;
    // A centre outside the inner cylinder below the rim is penetrating solid.
    if (p.y < rim.y && radial > h.radius) { gap = h.radius - radial - radius; normal = { x: -dx / radial, y: 0, z: -dz / radial }; }
    return { gap, normal, type: p.y >= rim.y ? 'LIP' : 'WALL', point: { x: rim.x, y: wallY, z: rim.z } };
  }

  sweep(p, v, radius, seconds) {
    if (!this.nearby(p, v, seconds)) return null;
    const h = this.data;
    let best = null;
    if (h.flagstickEnabled) {
      const a = { ...h.position, y: h.position.y - h.depth + h.flagstickRadius };
      const b = { ...h.position, y: h.position.y + h.flagstickHeight - h.flagstickRadius };
      const hit = sweepCapsule(p, v, a, b, radius + h.flagstickRadius, seconds);
      if (hit) best = { ...hit, id: '@cup/FLAGSTICK', type: 'FLAGSTICK' };
    }
    const bottomY = h.position.y - h.depth + radius;
    if (v.y < -1e-12 || p.y < bottomY - 1e-7) {
      const time = p.y < bottomY ? 0 : (bottomY - p.y) / v.y;
      const x = p.x + v.x * time, z = p.z + v.z * time;
      if (time >= 0 && time <= seconds && Math.hypot(x - h.position.x, z - h.position.z) <= h.radius) {
        const hit = { time, depth: Math.max(0, bottomY - p.y), normal: { x: 0, y: 1, z: 0 }, id: '@cup/BOTTOM', type: 'BOTTOM' };
        if (!best || time < best.time - 1e-8 || (Math.abs(time - best.time) <= 1e-8 && hit.id < best.id)) best = hit;
      }
    }
    const speed = Math.hypot(v.x, v.y, v.z);
    let time = 0, iterations = 0;
    for (; iterations < 256 && time <= seconds + 1e-10; iterations++) {
      const q = { x: p.x + v.x * time, y: p.y + v.y * time, z: p.z + v.z * time };
      const contact = this.surface(q, radius);
      if (contact.gap < -1e-7 || (contact.gap <= 1e-7 && dot(v, contact.normal) < -1e-7)) {
        const hit = { ...contact, time, depth: Math.max(0, -contact.gap), id: `@cup/${contact.type}` };
        if (!best || hit.time < best.time - 1e-8 || (Math.abs(hit.time - best.time) <= 1e-8 && hit.id < best.id)) best = hit;
        break;
      }
      if (speed < 1e-12) break;
      // Tangent/resting contacts are handled by gravity on the next fixed step.
      if (contact.gap <= 1e-7) break;
      time += Math.max(1e-9, contact.gap / (speed * 1.1));
    }
    // Fail closed if an extreme grazing path exhausts conservative advancement.
    if (iterations === 256 && time < seconds && (!best || time < best.time)) {
      const q = { x: p.x + v.x * time, y: p.y + v.y * time, z: p.z + v.z * time };
      const contact = this.surface(q, radius);
      if (contact.gap > 1e-7) return { ...contact, time, depth: 0, id: `@cup/${contact.type}` };
    }
    return best;
  }
  resolve(ball, hit) {
    const h = this.data;
    const restitution = hit.type === 'FLAGSTICK' ? h.flagstickRestitution : hit.type === 'BOTTOM' ? h.bottomRestitution : hit.type === 'WALL' ? h.wallRestitution : h.lipRestitution;
    const point = { x: ball.position.x - hit.normal.x * this.config.ballRadius,
      y: ball.position.y - hit.normal.y * this.config.ballRadius, z: ball.position.z - hit.normal.z * this.config.ballRadius };
    resolveObstacle(ball, { ...hit, obstacle: { restitution, friction: h.friction } });
    ball.motionState = 'AIRBORNE';
    ball.holeState = hit.type === 'LIP' ? 'LIP_CONTACT' : ball.position.y < h.position.y ? 'FALLING_INTO_CUP' : 'APPROACHING';
    this.count++; this.last = { type: hit.type, point, normal: { ...hit.normal } };
  }
  update(ball, dt) {
    if (ball.holed) return;
    const h = this.data, p = ball.position, r = this.config.ballRadius;
    const inside = Math.hypot(p.x - h.position.x, p.z - h.position.z) <= h.radius - r + 1e-5;
    if (inside && p.y < h.position.y) ball.holeState = 'FALLING_INTO_CUP';
    else if (!this.nearby(p)) ball.holeState = 'APPROACHING';
    const bottomY = h.position.y - h.depth + r;
    if (inside && p.y <= bottomY + 0.002 && Math.hypot(ball.velocity.x, ball.velocity.y, ball.velocity.z) < 0.12) {
      ball.cupRestTime += dt;
      ball.holeState = 'CAPTURED';
      // Completion requires a sustained bottom contact, never proximity alone.
      if (ball.cupRestTime >= 0.15) {
        p.y = bottomY; Object.assign(ball.velocity, { x: 0, y: 0, z: 0 });
        ball.spin.vertical = ball.spin.horizontal = 0;
        ball.holed = true; ball.moving = false; ball.motionState = 'RESTING';
        ball.holeState = 'HOLE_COMPLETE'; this.captureCount++;
      }
    } else {
      ball.cupRestTime = 0;
      const contact = this.nearby(p) ? this.surface(p, r) : null;
      if (contact?.type === 'LIP' && contact.gap < 0.002 && contact.normal.y > 0 &&
          Math.hypot(ball.velocity.x, ball.velocity.y, ball.velocity.z) < this.config.stopSpeed &&
          Math.hypot(contact.normal.x, contact.normal.z) <= h.friction * contact.normal.y &&
          Math.hypot(ball.spin.vertical, ball.spin.horizontal) < 0.01) {
        Object.assign(ball.velocity, { x: 0, y: 0, z: 0 }); ball.moving = false;
        ball.motionState = 'RESTING'; ball.holeState = 'RESTING_AT_LIP';
      }
    }
  }
}
