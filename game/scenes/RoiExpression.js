import { Quaternion } from '@babylonjs/core/Maths/math.vector.js';

function ease(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function blink(t) {
  return ease(t / .075) * (1 - ease((t - .09) / .115));
}

// Add local offsets after the FullSwing clip has supplied this frame's pose.
// Only bind v6 nodes, since the putting rig has many of the same names.
export class RoiExpression {
  constructor(container) {
    const bone = name => container.transformNodes.find(n => n.name === name);
    this.head = bone('J_Bip_C_Head');
    this.neck = bone('J_Bip_C_Neck');
    this.leftFringe = bone('J_Sec_Hair1_02');
    this.rightFringe = bone('J_Sec_Hair1_03');
    const managers = new Set(container.meshes.map(m => m.morphTargetManager).filter(Boolean));
    const targets = name => [...managers].map(m => m.getTargetByName(name)).filter(Boolean);
    this.eyelids = targets('Fcl_EYE_Close');
    this.lips = targets('Fcl_MTH_Up');
    this.smile = targets('Fcl_MTH_Fun');
    this.eyeBones = ['L', 'R'].map(side => bone('J_Adj_' + side + '_FaceEye'));
    this.offset = Quaternion.Identity();
    this.reset();
  }

  reset() {
    this.aim = null;
    this.lookTime = this.look = this.turn = this.flightPitch = 0;
  }

  track(dt, { state, aim, orbit = 0, putting, blocked, flightPitch = 0 }) {
    if (putting || blocked) return this.reset();
    if (state === 'BALL_MOVING') {
      this.flightPitch += (Math.max(-.15, Math.min(.42, flightPitch)) - this.flightPitch) * (1 - Math.exp(-9 * dt));
    } else this.flightPitch = 0;
    // Freeze the glance on the first input so Address can fade it out.
    if (state !== 'IDLE') { this.aim = null; return; }
    if (this.aim != null && Math.abs(aim - this.aim) > .0001) this.lookTime = .55;
    this.aim = aim;
    this.lookTime = Math.max(0, this.lookTime - dt);
    this.look += ((this.lookTime ? 1 : 0) - this.look) * (1 - Math.exp(-7 * dt));
    this.turn += (Math.sin(orbit) * .085 - this.turn) * (1 - Math.exp(-6 * dt));
  }

  rotate(node, yaw, pitch, roll) {
    if (!node?.rotationQuaternion) return;
    Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, this.offset);
    node.rotationQuaternion.multiplyInPlace(this.offset);
  }

  apply(phase, idleTime, seconds) {
    if (phase === 'FollowThrough') {
      const lift = ease(seconds / .48) * this.flightPitch;
      this.rotate(this.head, 0, -.45 * lift, 0);
      for (const eye of this.eyeBones) this.rotate(eye, 0, -.3 * lift, 0);
      return;
    }
    // Hold the last idle expression at first input, then release it before
    // backswing. A quick commit seeks the original impact pose directly.
    const weight = phase === 'Idle' ? 1 : phase === 'Address' ? 1 - ease(seconds / .3) : 0;
    if (!weight) return;
    const t = idleTime % 8.6;
    const field = Math.max(this.look, ease((t - 2.35) / .78) - ease((t - 4.1) / .9));
    const down = (1 - field) * (ease((t - 4.1) / 1.05) - ease((t - 5.9) / .85));
    const pitch = (-.72 - .06 * field + .52 * down) * weight;
    const rest = -.64 + this.turn;
    const yaw = (rest + (.53 - rest) * field + (-.08 - rest) * down) * weight;
    const level = (1 - down) * weight;
    this.rotate(this.neck, .17 * yaw, .3 * pitch, -.03 * level);
    this.rotate(this.head, 0, .7 * pitch, -.04 * level);
    this.rotate(this.head, .83 * yaw, 0, 0);
    for (const eye of this.eyeBones) {
      this.rotate(eye, (-.11 + .29 * field + .11 * down) * weight, .10 * down * weight, 0);
    }
    this.rotate(this.leftFringe, 0, 0, -.14 * weight);
    this.rotate(this.rightFringe, 0, 0, .14 * weight);

    const eyes = (blink(t - 1.35) + blink(t - 4.22) + blink(t - 7.64)) * weight;
    const smile = (.42 - .26 * field - .36 * down) * weight;
    for (const target of this.eyelids) target.influence = eyes;
    for (const target of this.lips) target.influence = smile;
    for (const target of this.smile) target.influence = smile * .45;
  }
}
