import { Material } from '@babylonjs/core/Materials/material.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GolferView } from './GolferView.js';
import { createRoiWristRoll, createGripSolver, fitRoiCuffs, prepareRoiPutt, prepareRoiSwing } from './RoiSwing.js';
import { RoiExpression } from './RoiExpression.js';
import { fitRoiPuttGrip } from './RoiPuttGrip.js';
import { RoiHair } from './RoiHair.js';
import { GolferAnimation } from './GolferAnimation.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { GOLFERS, GOLFER_VISUAL as V } from '../config/golferVisual.js';

const frameRange = {
  Idle: [1, 1], Address: [1, 10], Backswing: [10, 34], Downswing: [34, 45],
  Impact: [45, 47], FollowThrough: [47, 90],
};

// The face stays on the ball through key 10. Finish this setup early,
// then lift at the same initial rate on both keyboard and touch gauges.
const setupSeconds = .10;
const liftKeysPerSecond = 11;
const backKeys = frameRange.Backswing[1] - frameRange.Backswing[0];
// Keep the club below the knees while the player chooses power. Use the
// first few takeaway keys as a waggle, independent of gauge speed.
const waggleStart = .44;
const waggleFrequency = 2 * Math.PI / 1.12;
function preparation(time) {
  if (time < waggleStart) {
    const t = time / waggleStart;
    // Hermite approach to key 13.6 with zero velocity at the first turn.
    return 3.6 * t * t * (3 - 2 * t) + liftKeysPerSecond * time * (1 - t) ** 2;
  }
  return 2.35 + 1.25 * Math.cos((time - waggleStart) * waggleFrequency);
}

function windupCurve(start, rate, top, duration) {
  // Bound the incoming velocity on short taps, including a returning club.
  const slope = Math.max(-2 * start / duration, Math.min(rate, 2 * (top - start) / duration));
  return [[0,start,slope],[duration,top,0]];
}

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
// Takeaway progress (keys since address) to normalized delivery time.
const shortDelivery = [[0,.88,-.018], [6,.74,-.019], [12,.63,-.019],
  [16,.54,-.026], [20,.41,-.043], [24,0,-.12]];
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
  constructor(groups, container, fittedCuffs, storyboard) {
    prepareRoiSwing(groups.find(g => g.name === 'FullSwing'), storyboard);
    super(groups);
    if (!fittedCuffs) fitRoiCuffs(container);
    this.solveGrip = createGripSolver(container);
    if (storyboard) this.rollWrists = createRoiWristRoll(container);
    this.expression = new RoiExpression(container);
    this.hair = new RoiHair(container);
    this.hair.apply(1, this.idleTime);
    // Only transform nodes participate in the between-shot pose blend.
    this.targets = this.targets.filter(node => node.position && node.scaling);
  }

  reset() {
    this.powerTime = 0;
    this.windup = null;
    this.lateRelease = 0;
    this.expression?.reset();
    super.reset();
  }

  advancePose(dt, state) {
    this.expression.track(dt, state);
    if (this.putting || state.blocked) return super.advancePose(dt, state);
    if (state.state === 'POWER') {
      this.windup = null;
      this.powerTime = state.elapsed ?? 0;
      if (state.elapsed <= setupSeconds) {
        return super.advancePose(dt, { ...state, elapsed: A.durations.Address * state.elapsed / setupSeconds });
      }
      const back = preparation(state.elapsed - setupSeconds) / backKeys;
      const elapsed = A.durations.Address + A.durations.Backswing * back;
      return super.advancePose(dt, { ...state, elapsed });
    }
    if (state.state === 'ACCURACY') {
      const contact = state.contactTime ?? A.durations.Downswing;
      const elapsed = state.elapsed ?? 0;
      if (this.state !== 'ACCURACY' || !this.windup) {
        // Fit the active swing to the end of the gauge. Extra time stays
        // in preparation, never in a stretched lift or a frozen apex.
        const power = state.power ?? Math.min(1, this.powerTime / (state.powerPeak ?? 2.15));
        const top = Math.min(backKeys, Math.max(4, backKeys * power / .75));
        const down = Math.min(contact * .52, .36 + .20 * top / backKeys);
        const duration = Math.max(.001, contact - down);
        const liftTime = Math.min(duration, .55 + .5 * top / backKeys);
        const wait = duration - liftTime;
        const clock = Math.max(0, this.powerTime - setupSeconds);
        const turn = clock + wait;
        const start = preparation(turn);
        const rate = turn < waggleStart
          ? (1 - turn / waggleStart) * (liftKeysPerSecond +
              (6 * 3.6 / waggleStart - 3 * liftKeysPerSecond) * turn / waggleStart)
          : -1.25 * waggleFrequency * Math.sin((turn - waggleStart) * waggleFrequency);
        this.windup = { duration, down, top, clock, wait,
          curve: windupCurve(start, rate, top, liftTime) };
        this.state = 'ACCURACY';
      }
      const w = this.windup;
      // Very small taps approach the ball more closely so the head does
      // not rise again while returning from a waist-low (or lower) apex.
      const close = .19 * Math.max(0, 1 - w.top / 6);
      this.lateRelease = close + (.2 - close) * (1 - Math.exp(-Math.max(0, elapsed - contact) / .16));
      if (elapsed < w.duration) {
        const key = elapsed < w.wait ? preparation(w.clock + elapsed) : sampleKeys(w.curve, elapsed - w.wait);
        this.seek('Backswing', A.durations.Backswing * key / backKeys);
        return;
      }
      // Begin unwinding earlier on long swings. Keep the final approach
      // moving until confirmation, with frame 46 reserved for launch.
      const u = Math.min(1, (elapsed - w.duration) / w.down);
      const t = u + .82 * u * (1 - u) * Math.max(0, (w.top - 16) / 8);
      if (w.top === backKeys) {
        this.seek('Downswing', A.durations.Downswing * t);
        return;
      }
      // Match the shorter arc to the descending shaft at a similar height.
      // Blend from the exact apex even when a render skips the turnaround.
      const mix = Math.min(1, t / .55);
      if (mix < 1 && !w.pose) {
        this.seek('Backswing', A.durations.Backswing * w.top / backKeys);
        w.pose = this.capturePose();
      }
      const entry = sampleKeys(shortDelivery, w.top);
      this.seek('Downswing', A.durations.Downswing * (entry + (1 - entry) * t));
      if (mix < 1) {
        this.blendPose(w.pose, mix * mix * (3 - 2 * mix));
        this.solveGrip();
      }
      return;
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
    this.rollWrists?.(frame);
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
      this.roiStoryboard = characterUrl === V.roiUrl;
      const swingUrl = GOLFERS.find(g => g.url === characterUrl)?.swing ?? GOLFERS[0].swing;
      const container = await this.load(swingUrl, this.scene, {
        pluginExtension: '.glb', pluginOptions: { gltf: { animationStartMode: 0 } },
      });
      if (this.disposed) { container.dispose(); return 'disposed'; }
      const group = container.animationGroups.find(g => g.name === 'FullSwing');
      const shaft = container.transformNodes.find(n => n.name === 'Golf_Club_Mesh');
      const face = container.transformNodes.find(n => n.name === 'Club_Face_Point');
      if (!group || !shaft || !face) { container.dispose(); throw new Error('Missing FullSwing anchors'); }
      if (this.socket.parent?.name === 'J_Bip_R_Hand') {
        if (characterUrl !== V.maleUrl) fitRoiCuffs(this.character.container, true);
        // The closed body skin has overlapping back faces at the knees
        // and sock seams. Keep the double-sided jacket and skirt unchanged.
        for (const mesh of this.character.container.meshes) {
          // Keep the back hair behind the face when ROI looks down to putt.
          if (characterUrl === V.roiUrl && mesh.material?.name.includes('Face_00_SKIN')) {
            mesh.material.transparencyMode = Material.MATERIAL_ALPHATEST;
          }
          if (!mesh.material?.name.includes('Body_00_SKIN')) continue;
          mesh.material.backFaceCulling = true;
          // The VRM exports opaque hands as blended skin. Write depth so
          // the skirt, cuffs and far fingers cannot draw over a nearer hand.
          if (characterUrl === V.roiUrl) mesh.material.transparencyMode = Material.MATERIAL_ALPHATEST;
        }
        // Keep the legacy thumb tuck for the other golfer.
        // Edit clip keys once so seeking never accumulates wrist offsets.
        for (const clip of this.character.groups) {
          if (!clip.name.startsWith('Putt')) continue;
          prepareRoiPutt(clip, this.roiStoryboard);
          for (const { target, animation } of clip.targetedAnimations) {
            const side = /^J_Bip_([LR])_Thumb1$/.exec(target.name)?.[1];
            if (!side || characterUrl === V.roiUrl || animation.targetProperty !== 'rotationQuaternion') continue;
            const sign = side === 'L' ? 1 : -1;
            const tuck = Quaternion.RotationYawPitchRoll(sign * .64, 0, sign * .14);
            for (const key of animation.getKeys()) key.value = tuck.multiply(key.value);
          }
          if (characterUrl === V.roiUrl) fitRoiPuttGrip(clip, this.clubVisuals['azure-putter']);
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
      this.animation = new FullSwingAnimation([...this.character.groups, group], container, characterUrl === V.maleUrl, this.roiStoryboard);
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
