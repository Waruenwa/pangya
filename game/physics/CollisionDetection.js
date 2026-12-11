import { COLLISION_CONFIG as C } from '../config/collisionConfig.js';

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = a => Math.hypot(a.x, a.y, a.z);
const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const at = (p, v, t) => ({ x: p.x + v.x * t, y: p.y + v.y * t, z: p.z + v.z * t });
function normal(delta, velocity, fallback = { x: 1, y: 0, z: 0 }) {
  const d = length(delta);
  if (d > C.epsilon) return scale(delta, 1 / d);
  const speed = length(velocity);
  return speed > C.epsilon ? scale(velocity, -1 / speed) : fallback;
}
function roots(a, b, c) {
  if (a < C.epsilon) return [];
  const discriminant = b * b - 4 * a * c;
  if (discriminant < -C.epsilon) return [];
  const sqrt = Math.sqrt(Math.max(0, discriminant));
  // Stable quadratic avoids cancellation for very fast, distant sweeps.
  const q = -0.5 * (b + (b >= 0 ? sqrt : -sqrt));
  if (Math.abs(q) < C.epsilon) return [-b / (2 * a)];
  return [q / a, c / q].sort((x, y) => x - y);
}
function valid(hit, velocity, maxTime) {
  return hit && hit.time >= -C.epsilon && hit.time <= maxTime + C.epsilon &&
    (hit.depth > C.epsilon || dot(velocity, hit.normal) < -C.epsilon);
}
function earliest(hits, velocity, maxTime) {
  let best = null;
  for (const hit of hits) if (valid(hit, velocity, maxTime) && (!best || hit.time < best.time - C.epsilon)) best = hit;
  return best;
}

export function sweepSphere(p, v, centre, radius, maxTime) {
  const delta = subtract(p, centre), distance = length(delta);
  if (distance < radius - C.epsilon) return { time: 0, depth: radius - distance, normal: normal(delta, v) };
  for (const time of roots(dot(v, v), 2 * dot(delta, v), dot(delta, delta) - radius * radius)) {
    if (time < -C.epsilon) continue;
    const hit = { time: Math.max(0, time), depth: 0, normal: normal(subtract(at(p, v, time), centre), v) };
    if (valid(hit, v, maxTime)) return hit;
  }
  return null;
}

// Analytic swept sphere against a line-segment capsule, including both end caps.
export function sweepCapsule(p, v, a, b, radius, maxTime) {
  const axis = subtract(b, a), height = length(axis);
  if (height < C.epsilon) return sweepSphere(p, v, a, radius, maxTime);
  const u = scale(axis, 1 / height), offset = subtract(p, a);
  const projection = dot(offset, u), axialSpeed = dot(v, u);
  const nearest = at(a, u, Math.max(0, Math.min(height, projection)));
  const delta = subtract(p, nearest), distance = length(delta);
  const perpendicularVelocity = subtract(v, scale(u, axialSpeed));
  if (distance < radius - C.epsilon) {
    const fallback = Math.abs(u.x) < 0.9 ? normal(subtract({ x: 1, y: 0, z: 0 }, scale(u, u.x)), { x: 0, y: 0, z: 0 }) : { x: 0, y: 1, z: 0 };
    return { time: 0, depth: radius - distance, normal: normal(delta, perpendicularVelocity, fallback) };
  }
  const perpendicularOffset = subtract(offset, scale(u, projection));
  const candidates = [sweepSphere(p, v, a, radius, maxTime), sweepSphere(p, v, b, radius, maxTime)];
  for (const time of roots(dot(perpendicularVelocity, perpendicularVelocity), 2 * dot(perpendicularOffset, perpendicularVelocity),
    dot(perpendicularOffset, perpendicularOffset) - radius * radius)) {
    if (time < -C.epsilon) continue;
    const axial = projection + axialSpeed * time;
    if (axial >= 0 && axial <= height) candidates.push({ time: Math.max(0, time), depth: 0,
      normal: normal(subtract(at(perpendicularOffset, perpendicularVelocity, time), { x: 0, y: 0, z: 0 }), v) });
  }
  return earliest(candidates, v, maxTime);
}

function sweepBox(p, v, half, radius, maxTime) {
  const nearest = { x: Math.max(-half.x, Math.min(half.x, p.x)), y: Math.max(-half.y, Math.min(half.y, p.y)), z: Math.max(-half.z, Math.min(half.z, p.z)) };
  const delta = subtract(p, nearest), distance = length(delta);
  if (distance < radius - C.epsilon) {
    if (distance > C.epsilon) return { time: 0, depth: radius - distance, normal: scale(delta, 1 / distance) };
    const axis = ['x', 'y', 'z'].reduce((best, a) => half[a] - Math.abs(p[a]) < half[best] - Math.abs(p[best]) ? a : best, 'x');
    const n = { x: 0, y: 0, z: 0 }; n[axis] = p[axis] < 0 ? -1 : 1;
    return { time: 0, depth: half[axis] - Math.abs(p[axis]) + radius, normal: n };
  }
  const hits = [], axes = ['x', 'y', 'z'];
  // Six face planes plus twelve rounded edges. Edge capsule endpoints also
  // cover all eight rounded corners: exact Minkowski sum, not expanded-AABB corners.
  for (const axis of axes) {
    if (Math.abs(v[axis]) > C.epsilon) for (const sign of [-1, 1]) {
      const time = (sign * (half[axis] + radius) - p[axis]) / v[axis];
      const q = at(p, v, time);
      if (axes.every(other => other === axis || Math.abs(q[other]) <= half[other] + C.epsilon)) {
        const n = { x: 0, y: 0, z: 0 }; n[axis] = sign;
        hits.push({ time, depth: 0, normal: n });
      }
    }
    const others = axes.filter(other => other !== axis);
    for (const signA of [-1, 1]) for (const signB of [-1, 1]) {
      const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
      a[axis] = -half[axis]; b[axis] = half[axis];
      a[others[0]] = b[others[0]] = signA * half[others[0]];
      a[others[1]] = b[others[1]] = signB * half[others[1]];
      hits.push(sweepCapsule(p, v, a, b, radius, maxTime));
    }
  }
  return earliest(hits, v, maxTime);
}

export function detectCollision(position, velocity, ballRadius, obstacle, maxTime) {
  if (!obstacle.collisionEnabled) return null;
  const offset = subtract(position, obstacle.position);
  // Cheap swept bounds rejection before allocating detailed feature candidates.
  const reach = Math.hypot(velocity.x, velocity.y, velocity.z) * maxTime + ballRadius;
  const bound = obstacle.shape === 'sphere' ? obstacle.radius : obstacle.shape === 'capsule' ? obstacle.height / 2 + obstacle.radius :
    Math.hypot(obstacle.dimensions.x, obstacle.dimensions.y, obstacle.dimensions.z) / 2;
  if (Math.abs(offset.x) > bound + reach || Math.abs(offset.y) > bound + reach || Math.abs(offset.z) > bound + reach) return null;
  let hit;
  if (obstacle.shape === 'sphere') hit = sweepSphere(position, velocity, obstacle.position, obstacle.radius + ballRadius, maxTime);
  else if (obstacle.shape === 'capsule') {
    const h = obstacle.height / 2 - obstacle.radius;
    const axis = obstacle.axis ?? { x: 0, y: 1, z: 0 };
    hit = sweepCapsule(position, velocity, at(obstacle.position, axis, -h),
      at(obstacle.position, axis, h), obstacle.radius + ballRadius, maxTime);
  } else {
    const c = Math.cos(obstacle.rotation), s = Math.sin(obstacle.rotation);
    const p = { x: c * offset.x - s * offset.z, y: offset.y, z: s * offset.x + c * offset.z };
    const v = { x: c * velocity.x - s * velocity.z, y: velocity.y, z: s * velocity.x + c * velocity.z };
    hit = sweepBox(p, v, { x: obstacle.dimensions.x / 2, y: obstacle.dimensions.y / 2, z: obstacle.dimensions.z / 2 }, ballRadius, maxTime);
    if (hit) hit.normal = { x: c * hit.normal.x + s * hit.normal.z, y: hit.normal.y, z: -s * hit.normal.x + c * hit.normal.z };
  }
  return hit ? { ...hit, obstacle, id: obstacle.id } : null;
}
