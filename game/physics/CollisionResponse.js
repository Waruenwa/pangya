import { COLLISION_CONFIG as C } from '../config/collisionConfig.js';

export function resolveObstacle(ball, hit) {
  const p = ball.position, v = ball.velocity, n = hit.normal, obstacle = hit.obstacle;
  const correction = hit.depth + C.separation;
  p.x += n.x * correction; p.y += n.y * correction; p.z += n.z * correction;
  const vn = v.x * n.x + v.y * n.y + v.z * n.z;
  if (vn >= 0) return; // overlap correction while exiting must not bounce back inside
  const energy = v.x * v.x + v.y * v.y + v.z * v.z;
  const restitution = -vn < C.restSpeed ? 0 : obstacle.restitution;
  const tx = v.x - vn * n.x, ty = v.y - vn * n.y, tz = v.z - vn * n.z;
  const tangentSpeed = Math.hypot(tx, ty, tz);
  const retain = tangentSpeed > C.epsilon ? Math.max(0, 1 - obstacle.friction * (1 + restitution) * -vn / tangentSpeed) : 0;
  // Spin contributes only tangentially; an energy cap prevents arcade transfer
  // from creating kinetic energy at a passive obstacle.
  const spin = ball.spin ?? { vertical: 0, horizontal: 0 }, heading = ball.heading ?? { x: 0, z: 1 };
  const sx = (heading.x * spin.vertical + heading.z * spin.horizontal) * C.spinInfluence * -vn;
  const sz = (heading.z * spin.vertical - heading.x * spin.horizontal) * C.spinInfluence * -vn;
  const alongNormal = sx * n.x + sz * n.z;
  v.x = -restitution * vn * n.x + tx * retain + sx - alongNormal * n.x;
  v.y = -restitution * vn * n.y + ty * retain - alongNormal * n.y;
  v.z = -restitution * vn * n.z + tz * retain + sz - alongNormal * n.z;
  const after = v.x * v.x + v.y * v.y + v.z * v.z;
  if (after > energy) { const factor = Math.sqrt(energy / after); v.x *= factor; v.y *= factor; v.z *= factor; }
  spin.vertical *= C.spinRetention; spin.horizontal *= C.spinRetention;
}
