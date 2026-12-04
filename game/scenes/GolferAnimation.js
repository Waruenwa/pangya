import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';

const clamp = x => Math.max(0, Math.min(1, x));

// Presentation clock only. This controller never launches a shot or owns a timer.
// Paused Babylon groups are sought by the existing game render loop, so hidden
// tabs, reset and disposal cannot leave asynchronous swing callbacks behind.
export class GolferAnimation {
  constructor(groups) {
    this.groups = new Map(groups.map(g => [g.name, g]));
    this.targets = [...new Set(groups.flatMap(g => g.targetedAnimations.map(a => a.target)))];
    this.reset();
  }

  seek(name, seconds) {
    const group = this.groups.get(name);
    if (this.group !== group) {
      this.group?.stop();
      group.start(false, 1); group.pause(); this.group = group;
    }
    this.phase = name; this.seconds = Math.max(0, Math.min(A.durations[name], seconds));
    group.goToFrame(group.from + (group.to - group.from) * this.seconds / A.durations[name]);
  }

  reset() {
    this.following = false; this.launchId = null; this.state = 'IDLE';
    this.idleTime = 0; this.address = 0; this.back = 0; this.recovery = null;
    this.seek('Idle', 0);
  }

  launch(id) {
    if (this.launchId === id) return false;
    this.launchId = id; this.following = true; this.postTime = 0;
    this.freshLaunch = true; this.recovery = null;
    // The authoritative launch has already been accepted. Contact is displayed
    // synchronously here, even for an early click or a replay without a gauge.
    this.seek('Impact', A.contactSeconds);
    return true;
  }

  beginRecovery() {
    this.recovery = this.targets.map(node => ({ node, position: node.position.clone(),
      rotation: node.rotationQuaternion?.clone(), scaling: node.scaling.clone() }));
    this.recoveryTime = 0;
  }

  update(dt, { state = 'IDLE', elapsed = 0, contactTime = .4, blocked = false } = {}) {
    if (blocked) { if (this.following || this.state !== 'IDLE') this.reset(); return; }
    // A new preparation can interrupt a short shot's unfinished follow-through.
    if (state === 'POWER' && this.state !== 'POWER') {
      this.following = false; this.address = 0; this.back = 0; this.recovery = null;
    }
    if (this.following) {
      if (this.freshLaunch) this.freshLaunch = false;
      else this.postTime += dt;
      const impactTail = A.durations.Impact - A.contactSeconds;
      if (this.postTime < impactTail) this.seek('Impact', A.contactSeconds + this.postTime);
      else this.seek('FollowThrough', this.postTime - impactTail);
      if (this.postTime >= impactTail + A.durations.FollowThrough && state === 'IDLE') {
        this.following = false; this.beginRecovery(); this.idleTime = 0;
      } else { this.state = state; return; }
    }
    if (state === 'POWER') {
      this.address = clamp(elapsed / A.durations.Address);
      this.back = clamp((elapsed - A.durations.Address) / A.durations.Backswing);
      if (this.address < 1) this.seek('Address', this.address * A.durations.Address);
      else this.seek('Backswing', this.back * A.durations.Backswing);
    } else if (state === 'ACCURACY') {
      if (this.state !== 'ACCURACY') {
        const remainingAddress = (1 - this.address) * A.durations.Address;
        const remainingBack = (1 - this.back) * A.durations.Backswing;
        const budget = Math.max(0, contactTime - A.durations.Downswing);
        this.prep = { address: this.address, back: this.back, budget,
          addressTime: budget * remainingAddress / (remainingAddress + remainingBack || 1),
          downTime: Math.min(A.durations.Downswing, contactTime) };
      }
      const p = this.prep;
      if (elapsed < p.addressTime) {
        this.seek('Address', (p.address + (1 - p.address) * elapsed / p.addressTime) * A.durations.Address);
      } else if (elapsed < p.budget) {
        this.seek('Backswing', (p.back + (1 - p.back) * (elapsed - p.addressTime) /
          (p.budget - p.addressTime)) * A.durations.Backswing);
      } else {
        // Hold just before contact until the real third input commits the shot.
        this.seek('Downswing', clamp((elapsed - p.budget) / (p.downTime || 1e-6)) * A.durations.Downswing);
      }
    } else if (state === 'IDLE') {
      if (this.state !== 'IDLE' && !this.recovery) { this.beginRecovery(); this.idleTime = 0; }
      this.idleTime += dt; this.seek('Idle', this.idleTime % A.durations.Idle);
      if (this.recovery) {
        this.recoveryTime += dt; const t = clamp(this.recoveryTime / .3), eased = t * t * (3 - 2 * t);
        for (const { node, position, rotation, scaling } of this.recovery) {
          Vector3.LerpToRef(position, node.position, eased, node.position);
          Vector3.LerpToRef(scaling, node.scaling, eased, node.scaling);
          if (rotation && node.rotationQuaternion) Quaternion.SlerpToRef(rotation, node.rotationQuaternion, eased, node.rotationQuaternion);
        }
        if (t === 1) this.recovery = null;
      }
    }
    this.state = state;
  }

  dispose() { for (const group of this.groups.values()) group.stop(); this.recovery = null; }
}
