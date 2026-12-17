import { rimPoint } from '../course/holeData.js';
import { stepPowerSpin, endPowerSpin } from './PowerSpin.js';
import { normalAt } from './TerrainContact.js';
import { transferSpin } from './SpinContact.js';

// Enter only on a real, shallow inward contact with the lip. Centre shots,
// airborne impacts and outside grazes stay with the swept collision solver.
export function beginRimRoll(ball, hole, config) {
  const { position: p, velocity: v } = ball;
  const dx = p.x - hole.position.x, dz = p.z - hole.position.z;
  const radius = Math.hypot(dx, dz);
  if (!hole.rimRoll || radius > hole.radius + .0001 || radius < hole.radius - config.ballRadius * .25 ||
      Math.abs(v.y) > .6 || ball.specialLanding) return false;
  const inward = -(dx * v.x + dz * v.z) / radius;
  const tangent = (dx * v.z - dz * v.x) / radius;
  if (inward < .08 || Math.abs(tangent) < Math.max(.5, inward * 1.1) ||
      Math.hypot(tangent, inward) > 6) return false;
  ball.rimRoll = { inward: inward * .34, elapsed: 0 };
  ball.holeState = 'LIP_CONTACT';
  ball.motionState = 'ROLLING';
  return true;
}

// Arcade rolling constraint. The centre travels on the circular cross-section
// of a ball touching the rim. Positive tilt goes down into the cup. Negative
// tilt releases onto turf. No preselected result, angle, or random roll.
export function stepRimRoll(ball, hole, terrain, config, dt) {
  const { position: p, velocity: v, rimRoll: roll } = ball;
  const r = config.ballRadius;
  const dx = p.x - hole.position.x, dz = p.z - hole.position.z;
  const radius = Math.hypot(dx, dz);
  const nx = dx / radius, nz = dz / radius;
  const tilt = Math.asin(Math.max(0, Math.min(1, (hole.radius - radius) / r)));
  const material = terrain.propertiesAt(p.x, p.z);
  const normal = normalAt(terrain, p.x, p.z);
  const prior = nx * v.x + nz * v.z;
  transferSpin(ball, normal, config, config.spin.groundCoupling * material.spinGrip * dt,
    config.spin.sideGroundCoupling * material.spinGrip * dt, material.dynamicFriction * config.gravity * dt);
  stepPowerSpin(ball, normal, material, dt, true, config);
  const decay = Math.exp(-config.spin.groundDecay * material.spinDecay * dt);
  ball.spin.vertical *= decay;
  ball.spin.horizontal *= decay;
  const along = nx * v.z - nz * v.x;
  const speed = Math.sign(along) * Math.max(0, Math.abs(along) - config.rollingFriction * material.rolling * dt);
  const angle = Math.atan2(dz, dx) + speed * dt / radius;
  const rim = rimPoint(hole, terrain, angle);
  const pull = config.gravity * Math.sin(tilt);
  const outward = speed * speed / radius * Math.cos(tilt);
  // Dampen cross-rim motion to keep a close call visible at arcade scale.
  roll.inward -= (nx * v.x + nz * v.z - prior) * .42;
  roll.inward += (pull - outward) * .12 * dt;
  roll.elapsed += dt;
  const next = Math.max(0, Math.min(Math.PI / 2, tilt + roll.inward * dt / r));
  const distance = hole.radius - r * Math.sin(next);
  const x = Math.cos(angle), z = Math.sin(angle);
  const radial = -roll.inward * Math.cos(next);
  const y = rim.y + r * Math.cos(next);
  Object.assign(v, { x: x * radial - z * speed, z: z * radial + x * speed, y: (y - p.y) / dt });
  Object.assign(p, { x: hole.position.x + distance * x, y, z: hole.position.z + distance * z });
  if (ball.powerSpin?.phase === 'active') ball.powerSpin.distance += Math.abs(speed) * dt;
  if (next === 0 || next === Math.PI / 2 || Math.abs(speed) < config.stopSpeed) {
    delete ball.rimRoll;
    if (next === 0) {
      ball.holeState = 'APPROACHING';
      v.y = -(v.x * normal.x + v.z * normal.z) / normal.y;
    } else {
      ball.motionState = 'AIRBORNE';
      if (next === Math.PI / 2) {
        ball.holeState = 'FALLING_INTO_CUP';
        endPowerSpin(ball.powerSpin, 'cup');
      }
    }
  }
}
