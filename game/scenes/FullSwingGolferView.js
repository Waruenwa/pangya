import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GolferView } from './GolferView.js';
import { createGripSolver, fitRoiCuffs, prepareRoiPutt, prepareRoiSwing } from './RoiSwing.js';
import { RoiExpression } from './RoiExpression.js';
import { RoiHair } from './RoiHair.js';
import { GolferAnimation } from './GolferAnimation.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';

const frameRange = {
  Idle: [1, 1], Address: [1, 10], Backswing: [10, 34], Downswing: [34, 45],
  Impact: [45, 47], FollowThrough: [47, 90],
};

// The face stays on the ball through key 10. Finish this setup early,
// then lift at the same initial rate on both keyboard and touch gauges.
const setupSeconds = .10;
const liftKeysPerSecond = 11;
const backKeys = frameRange.Backswing[1] - frameRange.Backswing[0];
const backAtPeak = .57;

// Monotone cubic time maps. Each knot is [input, authored key, slope].
// The club passes through a short, slow wrist hinge at 27–29. Spend fewer
// clock ticks there and ease into the top instead of stalling mid-lift.
const lift = [[16,16,1], [21.5,22,.92], [23.68,23.68,.74],
  [26.9,26.25,.97], [28.75,29.6,1.24],
  [32,32.35,.84], [34,34,.67]];
// Give the elbow transition (39–42) room and carry speed into delivery.
// The last 0.24 key is reserved for accepted input, including late hits.
const delivery = [[0,34,13], [.23,38.5,15], [.51,41.65,11.5],
  [.75,45.03,7], [1,45.76,1.1]];
function sampleKeys(knots, x) {
  for (let i = 1; i < knots.length; i++) {
    const [b, end, exit] = knots[i];
    if (x > b) continue;
    const [a, start, entry] = knots[i-1];
    const t = (x-a)/(b-a);
    return start + (end-start)*t*t*(3-2*t)
      + (b-a)*t*(1-t)*(entry*(1-t)-exit*t);
  }
  return knots.at(-1)[1];
}

// Use the existing shot clock. Accepted impact is the midpoint of Impact (frame 46).
class FullSwingAnimation extends GolferAnimation {
  constructor(groups, container) {
    prepareRoiSwing(groups.find(g => g.name === 'FullSwing'));
    super(groups);
    fitRoiCuffs(container);
    this.solveGrip = createGripSolver(container);
    this.expression = new RoiExpression(container);
    this.hair = new RoiHair(container);
    this.hair.apply(1, this.idleTime);
    // Only transform nodes participate in the between-shot pose blend.
    this.targets = this.targets.filter(node => node.position && node.scaling);
  }

  reset() {
    this.powerTime = 0;
    this.expression?.reset();
    super.reset();
  }

  advancePose(dt, state) {
    this.expression.track(dt, state);
    if (this.putting || state.blocked) return super.advancePose(dt, state);
    if (state.state === 'POWER') {
      this.powerTime = state.elapsed ?? 0;
      if (state.elapsed <= setupSeconds) {
        return super.advancePose(dt, { ...state, elapsed: A.durations.Address * state.elapsed / setupSeconds });
      }
      const peak = Math.max(setupSeconds + .01, state.powerPeak ?? 2.15);
      const span = peak - setupSeconds;
      const t = Math.min(1, (state.elapsed - setupSeconds) / span);
      // The added term fades to zero at peak power. Preserve the remaining
      // wind-up for accuracy and for players locking on the return sweep.
      const boost = Math.max(0, Math.min(2, liftKeysPerSecond * span / (backAtPeak * backKeys) - 1));
      const back = state.elapsed <= peak
        ? backAtPeak * t * (1 + boost * (1 - t) ** 2)
        : backAtPeak + .21 * (state.elapsed - peak) / peak;
      const elapsed = A.durations.Address + A.durations.Backswing * back;
      return super.advancePose(dt, { ...state, elapsed });
    }
    if (state.state === 'ACCURACY') {
      // Give long touch sweeps more time to unwind. Only remap the pose clock.
      const contact = state.contactTime ?? A.durations.Downswing;
      const down = Math.min(.56, Math.max(.4, contact * .30));
      const remaining = contact - state.elapsed;
      const late = Math.max(0, -remaining);
      this.lateRelease = .2 * (1 - Math.exp(-late / .16));
      if (contact > down) {
        const elapsed = remaining > down
          ? state.elapsed * (contact - A.durations.Downswing) / (contact - down)
          : contact - remaining * A.durations.Downswing / down;
        return super.advancePose(dt, { ...state, elapsed });
      }
    }
    return super.advancePose(dt, state);
  }

  seek(name, seconds) {
    if (name.startsWith('Putt')) return super.seek(name, seconds);
    const group = this.groups.get('FullSwing');
    if (this.group !== group) {
      this.transition = null;
      this.group?.stop();
      group.start(false); group.pause();
      this.group = group;
    }
    this.phase = name;
    this.seconds = Math.max(0, Math.min(A.durations[name], seconds));
    const [first, last] = frameRange[name];
    let t = this.seconds / A.durations[name];
    // Keep the impact window exact. Accelerate through release, then settle.
    if (name === 'FollowThrough') {
      // Match the impact exit rate before accelerating over the shoulder.
      t += .85 * t * (1 - t) ** 3 * (1 - Math.exp(-t * 21));
    }
    // Reach the delivery position before the scoring window. Keep approaching
    // the ball on late input, reserving key 46 exclusively for launch.
    let frame = first + (last - first) * t;
    if (name === 'Backswing' && frame > lift[0][0]) frame = sampleKeys(lift, frame);
    if (name === 'Downswing') frame = sampleKeys(delivery, t) + (this.lateRelease ?? 0);
    group.goToFrame(group.from + (group.to - group.from) * (frame - 1) / 89);
    this.solveGrip?.();
    // Let the glance settle across the first lift keys instead of snapping
    // the head down during the shortened setup. Key progress survives a lock.
    if (name === 'Address' || name === 'Backswing') {
      const glanceTime = name === 'Address' ? setupSeconds * t
        : setupSeconds + (frame - first) / liftKeysPerSecond;
      this.expression?.apply('Address', this.idleTime, Math.max(this.powerTime, glanceTime));
    } else {
      this.expression?.apply(name, this.idleTime, this.seconds);
    }
    this.hair?.apply(frame, this.idleTime);
  }
}

// Match the Blender review's shaft axis and projected face normal (+Z in glTF).
function clubBasis(axis) {
  const z = axis.normalizeToNew();
  const y = Vector3.Cross(z, Vector3.Forward()).normalize();
  return Matrix.FromXYZAxesToRef(Vector3.Cross(y, z), y, z, Matrix.Identity());
}

export class FullSwingGolferView extends GolferView {
  fitAnimatedClub(asset, visualId) {
    if (!this.swingShaft || visualId === 'azure-putter') return super.fitAnimatedClub();

    // Static batches already contain Babylon's X reflection. Undo it once
    // under the animated glTF hierarchy, whose root applies the same reflection.
    const grip = visualId === 'azure-wood' ? new Vector3(-.003, -.04, -.00425) : new Vector3(0, -.04, 0);
    const from = asset.sockets.Socket_Face_Center.clone();
    from.x *= -1;
    const to = this.swingFace.subtract(grip);
    const rotation = clubBasis(from).invert().multiply(clubBasis(to));
    const scale = to.length() / from.length();
    this.attachment.parent = this.swingShaft;
    this.attachment.position.copyFrom(grip);
    this.attachment.scaling.set(-scale, scale, scale);
    Quaternion.FromRotationMatrixToRef(rotation, this.attachment.rotationQuaternion);
    for (const mesh of this.embeddedClub) mesh.setEnabled(false);
  }

  async initialize(characterUrl) {
    const status = await super.initialize(characterUrl);
    if (status !== 'ready' || !this.character.animated) return status;
    try {
      const container = await this.load('/assets/characters/roi_fullswing_v6.glb', this.scene, {
        pluginExtension: '.glb', pluginOptions: { gltf: { animationStartMode: 0 } },
      });
      if (this.disposed) { container.dispose(); return 'disposed'; }
      const group = container.animationGroups.find(g => g.name === 'FullSwing');
      const shaft = container.transformNodes.find(n => n.name === 'Golf_Club_Mesh');
      const face = container.transformNodes.find(n => n.name === 'Club_Face_Point');
      if (!group || !shaft || !face) { container.dispose(); throw new Error('Missing FullSwing anchors'); }
      if (this.socket.parent?.name === 'J_Bip_R_Hand') {
        fitRoiCuffs(this.character.container, true);
        // The closed body skin has overlapping back faces at the knees
        // and sock seams. Keep the double-sided jacket and skirt unchanged.
        for (const mesh of this.character.container.meshes) {
          if (mesh.material?.name.includes('Body_00_SKIN')) mesh.material.backFaceCulling = true;
        }
        // Fold each thumb in along the handle in the hand's local frame.
        // Edit clip keys once so seeking never accumulates wrist offsets.
        for (const clip of this.character.groups) {
          if (!clip.name.startsWith('Putt')) continue;
          prepareRoiPutt(clip);
          for (const { target, animation } of clip.targetedAnimations) {
            const side = /^J_Bip_([LR])_Thumb1$/.exec(target.name)?.[1];
            if (!side || animation.targetProperty !== 'rotationQuaternion') continue;
            const sign = side === 'L' ? 1 : -1;
            const tuck = Quaternion.RotationYawPitchRoll(sign * .64, 0, sign * .14);
            for (const key of animation.getKeys()) key.value = tuck.multiply(key.value);
          }
        }
      }
      this.containers.push(container);
      container.addAllToScene();
      this.swingAxis = new TransformNode('v6-ground-alignment', this.scene);
      this.swingAxis.parent = this.root;
      this.swingAxis.rotation.y = Math.PI / 2;
      // Metres in the yaw-corrected Blender pose. Plant the soles and place the
      // measured frame-46 face on the back surface of the arcade-sized ball.
      const height = .045, radius = V.ballAnchor.y;
      const contactDepth = Math.sqrt(radius ** 2 - (radius - height) ** 2);
      this.swingAxis.position.set(V.ballAnchor.x - .820, 0, V.ballAnchor.z - contactDepth - .0276);
      for (const node of container.rootNodes) node.parent = this.swingAxis;
      this.swingShaft = shaft;
      this.swingFace = Vector3.TransformCoordinates(face.computeWorldMatrix(true).getTranslation(),
        shaft.computeWorldMatrix(true).clone().invert());
      this.embeddedClub = container.meshes.filter(m => m.name === 'Golf_Club_Head' || m.isDescendantOf(shaft));
      if (this.club) this.fitAnimatedClub(this.club, this.equippedVisualId);
      for (const mesh of container.meshes) {
        mesh.isPickable = false; mesh.checkCollisions = false; mesh.receiveShadows = true;
        if (mesh.getTotalVertices() && mesh.isEnabled(false)) this.shadows?.addShadowCaster(mesh);
      }
      const following = this.animation.following;
      this.animation.dispose();
      this.animation = new FullSwingAnimation([...this.character.groups, group], container);
      if (this.launchRecord && (following || this.lastState?.state === 'BALL_MOVING')) {
        this.animation.putting = this.launchRecord.putting;
        this.animation.launch(this.launchRecord.id);
        this.animation.freshLaunch = false;
        this.animation.postTime = this.launchRecord.age;
      }
      const state = following ? { ...this.lastState, state: 'BALL_MOVING' } : this.lastState;
      this.updateAnimation(0, state ?? {});
    } catch {
      if (this.disposed) return 'disposed';
      this.warning = 'Full swing unavailable · using backup golfer';
      this.onStatus();
    }
    return status;
  }

  updateAnimation(dt, state) {
    super.updateAnimation(dt, state);
    if (!this.swingAxis || this.disposed) return;
    const full = !this.animation.putting;
    this.swingAxis.setEnabled(full);
    this.characterAxis.setEnabled(!full);
  }
}
