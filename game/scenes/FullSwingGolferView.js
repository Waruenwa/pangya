import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { GolferView } from './GolferView.js';
import { GolferAnimation } from './GolferAnimation.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';

const frameRange = {
  Idle: [1, 1], Address: [1, 10], Backswing: [10, 34], Downswing: [34, 45],
  Impact: [45, 47], FollowThrough: [47, 90],
};

// Use the existing shot clock. Accepted impact is the midpoint of Impact (frame 46).
class FullSwingAnimation extends GolferAnimation {
  constructor(groups) {
    super(groups);
    // Morph influences remain in the imported clip. Only scene nodes have a
    // transform that can participate in the existing between-shot pose blend.
    this.targets = this.targets.filter(node => node.position && node.scaling);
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
    const frame = first + (last - first) * this.seconds / A.durations[name];
    group.goToFrame(group.from + (group.to - group.from) * (frame - 1) / 89);
  }
}

export class FullSwingGolferView extends GolferView {
  async initialize(characterUrl) {
    const status = await super.initialize(characterUrl);
    if (status !== 'ready' || !this.character.animated) return status;
    try {
      const container = await this.load('/assets/characters/roi_fullswing_v6.glb', this.scene, {
        pluginExtension: '.glb', pluginOptions: { gltf: { animationStartMode: 0 } },
      });
      if (this.disposed) { container.dispose(); return 'disposed'; }
      const group = container.animationGroups.find(g => g.name === 'FullSwing');
      if (!group) { container.dispose(); throw new Error('Missing FullSwing'); }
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
      for (const mesh of container.meshes) {
        mesh.isPickable = false; mesh.checkCollisions = false; mesh.receiveShadows = true;
        if (mesh.getTotalVertices()) this.shadows?.addShadowCaster(mesh);
      }
      const following = this.animation.following;
      this.animation.dispose();
      this.animation = new FullSwingAnimation([...this.character.groups, group]);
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
