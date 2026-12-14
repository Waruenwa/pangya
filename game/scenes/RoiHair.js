import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';

// v6 long locks use the upper chest as a reference, so looking around does
// not drag the lower hair through the jacket. Bangs retain the head animation.
export class RoiHair {
  constructor(container) {
    const nodes = new Map(container.transformNodes.map(n => [n.name, n]));
    this.head = nodes.get('J_Bip_C_Head');
    this.neck = nodes.get('J_Bip_C_Neck');
    this.locks = ['07','09','11','10'].map(id => ({
      outer: id === '07' || id === '10', right: id === '10',
      root: nodes.get('J_Sec_Hair1_' + id), mid: nodes.get('J_Sec_Hair2_' + id),
      end: nodes.get('J_Sec_Hair3_' + id),
    }));
    this.sides = ['06','08','12','13'].map(id => nodes.get('J_Sec_Hair1_' + id)).filter(Boolean);
    this.offset = new Vector3();
  }

  apply(frame, idleTime) {
    if (!this.head || !this.neck) return;
    const head = this.neck.rotationQuaternion.multiply(this.head.rotationQuaternion);
    const yaw = head.y * Math.sign(head.w);
    const turn = Math.max(0, Math.min(1, (yaw - .16) * 4));
    for (const side of this.sides) {
      side.scaling.scaleInPlace(.72);
      if (side.position.x < 0) side.position.y += turn * .065;
    }
    const idle = Math.max(0, 1 - (frame - 1) / 9);
    const sway = idle * (.04 * Math.sin(idleTime * 2) + .055 * yaw) + .15 * Math.sin((frame - 1) / 89 * 4 * Math.PI);
    for (const {outer, right, root, mid, end} of this.locks) {
      if (!root || !mid || !end) continue;
      const rest = Quaternion.RotationYawPitchRoll(-.07, outer ? .82 : .42, 0);
      const fall = Quaternion.Slerp(rest, head, .12);
      const correction = head.conjugate().multiply(fall);
      root.position.rotateByQuaternionToRef(correction, this.offset);
      root.position.copyFrom(this.offset);
      if (right) root.position.y += Math.max(0, yaw - .3) * .245;
      root.rotationQuaternion.copyFrom(correction.multiply(root.rotationQuaternion));
      let basis = head.multiply(root.rotationQuaternion);
      for (const joint of [mid,end]) {
        const pitch = joint === mid ? (outer ? -.12 : -.17) : (outer ? -.49 : -.26);
        const bend = Quaternion.RotationYawPitchRoll(0, pitch, sway * .5);
        const next = bend.multiply(basis).multiply(joint.rotationQuaternion);
        joint.rotationQuaternion.copyFrom(basis.conjugate().multiply(next));
        basis = next;
      }
    }
  }
}
