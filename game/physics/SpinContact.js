import { projectTangent } from './TerrainContact.js';

// Arcade spin stays normalized, not physical RPM. energySpeed maps its two
// signed channels to a finite rotational-energy reservoir per unit ball mass.
export const spinEnergy = (spin, config) => 0.5 * config.spin.energySpeed ** 2 *
  (spin.vertical ** 2 + spin.horizontal ** 2);

// Transfer a traction-limited tangent impulse; any increase in translational
// energy is deducted from BOTH spin channels proportionally. Braking dissipates
// energy rather than recharging spin. Decay/retention dissipate the remainder.
export function transferSpin(ball, normal, config, forward, side, tractionLimit) {
  const h = ball.heading, s = ball.spin, v = ball.velocity;
  const dv = { x: h.x * s.vertical * forward + h.z * s.horizontal * side,
    y: 0, z: h.z * s.vertical * forward - h.x * s.horizontal * side };
  projectTangent(dv, normal);
  const length = Math.hypot(dv.x, dv.y, dv.z);
  if (length === 0) return;
  const traction = Math.min(1, tractionLimit / length);
  dv.x *= traction; dv.y *= traction; dv.z *= traction;
  const energy = spinEnergy(s, config), dot = v.x * dv.x + v.y * dv.y + v.z * dv.z;
  const d2 = dv.x ** 2 + dv.y ** 2 + dv.z ** 2;
  if (d2 === 0) return;
  const gain = dot + 0.5 * d2;
  const fraction = gain > energy ? Math.min(1, (Math.sqrt(dot * dot + 2 * d2 * energy) - dot) / d2) : 1;
  const spent = Math.max(0, fraction * dot + 0.5 * fraction * fraction * d2);
  v.x += dv.x * fraction; v.y += dv.y * fraction; v.z += dv.z * fraction;
  const retain = energy > 0 ? Math.sqrt(Math.max(0, 1 - spent / energy)) : 0;
  s.vertical *= retain; s.horizontal *= retain;
}
