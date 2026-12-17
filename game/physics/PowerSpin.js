import { projectTangent } from './TerrainContact.js';

const TOMAHAWK_GROUND_DELAY = .72;
const BACKSPIN_GROUND_DELAY = .12;
const TOPSPIN_REST_DELAY = .18;

export function armPowerSpin(ball, direction, amount, tomahawk) {
  ball.powerSpin = {
    direction, strength: amount > 0 ? .38 + .62 * amount : 1, tomahawk,
    phase: 'approach', bounces: 0, contacts: 0, age: 0, groundedFor: 0, restFor: 0,
    activeFor: 0, duration: 0, speed: 0, angularSpeed: 0, distance: 0,
  };
}

export function registerPowerContact(spin, impact, bounce) {
  if (!spin || spin.phase === 'ended') return;
  spin.contacts++;
  if (bounce > 0) spin.bounces++;
  if (spin.firstImpact === undefined) {
    spin.firstImpact = impact;
    spin.landedAt = spin.age;
  }
  if (spin.phase === 'approach') spin.phase = 'waiting';
}

export function endPowerSpin(spin, reason) {
  if (!spin || spin.phase === 'ended') return;
  spin.phase = 'ended';
  spin.angularSpeed = 0;
  spin.endReason = reason;
}

function startPowerSpin(ball, material, speed) {
  const spin = ball.powerSpin;
  const traction = Math.min(1.2, material.spinGrip);
  const landingEnergy = Math.max(.45, Math.min(1, spin.firstImpact / 10));
  const peak = spin.direction < 0 ? 3.65 : 4.4;
  spin.speed = peak * landingEnergy * spin.strength * Math.sqrt(traction);
  spin.duration = (.42 + .5 * spin.strength) * (.6 + .4 * traction);
  spin.phase = 'active';
  spin.activationAge = spin.age;
  spin.activationSpeed = speed;
  ball.spin.vertical = 0;
  ball.spin.horizontal *= .25;
}

export function stepPowerSpin(ball, normal, material, dt, grounded, config) {
  const spin = ball.powerSpin;
  if (!spin || spin.phase === 'ended') return;
  spin.age += dt;
  // A long iron can roll for more than 12s on a fast green before the
  // forward drive starts. Keep the shorter Tomahawk and reverse limits.
  const waitLimit = spin.direction < 0 ? 6 : spin.tomahawk ? 12 : 18;
  if (spin.phase === 'waiting' && spin.age - spin.landedAt > waitLimit) {
    endPowerSpin(spin, 'no-rest');
    return;
  }
  if (!grounded) {
    spin.groundedFor = spin.restFor = 0;
    if (spin.phase === 'active') endPowerSpin(spin, 'airborne');
    return;
  }
  if (spin.phase === 'approach') return;
  if (ball.holeState !== 'APPROACHING' && ball.holeState !== 'LIP_CONTACT') {
    endPowerSpin(spin, 'cup');
    return;
  }
  spin.groundedFor += dt;
  const v = ball.velocity;
  const speed = Math.hypot(v.x, v.y, v.z);

  if (spin.phase === 'waiting') {
    const groundDelay = spin.tomahawk ? TOMAHAWK_GROUND_DELAY : BACKSPIN_GROUND_DELAY;
    if (spin.direction < 0 && spin.groundedFor >= groundDelay) {
      // Check the rollout before starting the reverse drive. Contacts and
      // tangential motion remain with the existing solver.
      const remaining = Math.max(0, speed - (12 + 9 * material.spinGrip) * dt);
      if (speed > 0) {
        v.x *= remaining / speed; v.y *= remaining / speed; v.z *= remaining / speed;
      }
      if (remaining <= .22) startPowerSpin(ball, material, remaining);
    } else if (spin.direction > 0) {
      // Topspin starts only once the ordinary forward run has settled.
      spin.restFor = speed <= config.stopSpeed * 2 ? spin.restFor + dt : 0;
      if (spin.groundedFor >= groundDelay && spin.restFor >= TOPSPIN_REST_DELAY) {
        startPowerSpin(ball, material, speed);
      }
    }
    if (spin.phase !== 'active') return;
  }

  spin.activeFor += dt;
  if (spin.activeFor >= spin.duration) {
    endPowerSpin(spin, 'spent');
    return;
  }
  const axis = { x: ball.heading.x * spin.direction, y: 0, z: ball.heading.z * spin.direction };
  projectTangent(axis, normal);
  const length = Math.hypot(axis.x, axis.y, axis.z);
  if (length < 1e-6) return endPowerSpin(spin, 'steep-contact');
  axis.x /= length; axis.y /= length; axis.z /= length;
  const envelope = Math.min(spin.activeFor / .19, 1, (spin.duration - spin.activeFor) / .29);
  const target = spin.speed * envelope;
  const along = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  const traction = material.dynamicFriction * config.gravity * normal.y;
  const limit = (7 + traction * 2) * dt;
  const delta = Math.max(-limit, Math.min(limit, target - along));
  v.x += delta * axis.x; v.y += delta * axis.y; v.z += delta * axis.z;
  spin.angularSpeed = spin.direction * target * 9;
}

export function keepPowerSpinMoving(spin) {
  return spin?.phase === 'waiting' || spin?.phase === 'active';
}
