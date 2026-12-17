import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { RoiEffects } from './RoiEffects.js';

// Adjacent Blender strips share a boundary pose at 30 fps.
const opening = { entrance: 0, intro: 12 / 30, takeClub: 26 / 30, address: 38 / 30 };
const readyAt = 54 / 30;
const finish = A.durations.Impact - A.contactSeconds + A.durations.FollowThrough;
const ease = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
// Presentation never owns a shot clock. Leaving IDLE always wins over an intro.
export class RoiFlow {
  constructor(short = false) {
    this.intro = short ? opening.takeClub : 0;
    this.phase = 'loading';
    this.age = 0;
  }
  skip() {
    this.intro = readyAt;
  }
  tick(dt, { state, putting, hazard, holed, result, postTime, feedback, visible }) {
    if (state !== 'IDLE' || putting || hazard || holed || !visible) this.skip();
    let phase = 'ready';
    if (holed) phase = result || 'done';
    else if (hazard) phase = hazard;
    else if (!visible) phase = 'hidden';
    else if (state === 'BALL_MOVING') {
      const missed = feedback === 'MISS' && postTime < finish + 1.15;
      phase = !putting && postTime >= finish ? (missed ? 'miss' : 'watch') : 'swing';
    } else if (state !== 'IDLE' || postTime != null) phase = 'swing';
    else if (putting) phase = 'putt';
    else if (this.intro < readyAt) {
      this.intro = Math.min(readyAt, this.intro + dt);
      if (this.intro < opening.intro) phase = 'entrance';
      else if (this.intro < opening.takeClub) phase = 'intro';
      else if (this.intro < opening.address) phase = 'takeClub';
      else if (this.intro < readyAt) phase = 'address';
    }
    this.age = phase === this.phase ? this.age + dt : 0;
    this.phase = phase;
    return phase;
  }
}

const actions = {
  entrance: 'Entrance',
  intro: 'Intro',
  takeClub: 'TakeClub',
  address: 'Address',
  ready: 'Ready',
  watch: 'WatchBall',
  par: 'Par',
  birdie: 'Birdie',
  eagle: 'Eagle',
  albatross: 'Eagle',
  ace: 'HoleInOne',
  bogey: 'Bogey',
  other: 'Bogey',
  miss: 'Miss',
  WATER: 'Water',
  OB: 'OB',
};

// Apply only during rendering. Save exact local transforms, including those already
// solved by the club/putt system. No animation track, parent or key is edited.
export class RoiPresentation {
  constructor(view, canvas, short) {
    this.view = view;
    this.flow = new RoiFlow(short);
    this.fx = new RoiEffects(canvas);
    this.saved = [];
    this.loading = true;
    this.ready = this.loadActions();
  }

  async loadActions() {
    const v = this.view;
    try {
      await v.ready;
      if (!v.swingAxis || this.disposed) return false;
      const library = await v.load('/assets/characters/roi_experience.glb', v.scene, {
        pluginExtension: '.glb',
        pluginOptions: { gltf: { animationStartMode: 0 } },
      });
      if (this.disposed) {
        library.dispose();
        return false;
      }
      this.library = library;
      const group = v.animation.groups.get('FullSwing');
      const nodes = new Map(group.targetedAnimations.map(({ target }) => [target.name, target]));
      const clips = new Map();
      for (const name of new Set(Object.values(actions))) {
        const clip = library.animationGroups.find((g) => g.name === 'ROI_' + name);
        if (!clip?.targetedAnimations.length) throw Error('Missing ROI action ' + name);
        const tracks = clip.targetedAnimations.map(({ target, animation }) => {
          const joint = nodes.get(target.name);
          const property = animation.targetProperty;
          if (
            !joint ||
            !/^(Golf_Club_CTRL|J_Bip_([LR]_|C_(Hips|Spine|Chest|UpperChest)$))/.test(target.name) ||
            !['position', 'rotationQuaternion'].includes(property)
          )
            throw Error('Unexpected track ' + target.name);
          return { joint, property, animation };
        });
        clips.set(name, { tracks, duration: (clip.to - clip.from) / tracks[0].animation.framePerSecond });
      }
      this.clips = clips;
      return true;
    } catch (error) {
      this.library?.dispose();
      this.library = null;
      if (!this.disposed) {
        console.warn('ROI actions unavailable', error);
        v.warning = 'ROI presentation unavailable · using original swing';
        v.onStatus();
      }
      return false;
    } finally {
      this.loading = false;
    }
  }

  // Sample the Blender NLA take without starting a second clock or mounting a second skeleton.
  sample(phase, time) {
    const { tracks, duration } = this.clips.get(actions[phase]);
    const seconds = phase === 'ready' ? time % duration : Math.min(duration, Math.max(0, time));
    for (const { joint, property, animation } of tracks) {
      this.save(joint[property]).copyFrom(animation.evaluate(seconds * animation.framePerSecond));
    }
  }

  save(value) {
    this.saved.push([value, value.clone()]);
    return value;
  }
  enable(node, on) {
    if (node.isEnabled(false) === on) return;
    this.saved.push([node, !on]);
    node.setEnabled(on);
  }
  restore() {
    for (let i = this.saved.length - 1; i >= 0; i--) {
      const [target, old] = this.saved[i];
      if (typeof old === 'boolean') target.setEnabled(old);
      else target.copyFrom(old);
    }
    this.saved.length = 0;
  }
  // Use the current view basis to stage the result like a HUD portrait. No camera
  // changes. Only the real ROI rig is visible, even for a hole finished by putter.
  portrait(camera, phase, t) {
    const v = this.view,
      root = v.root;
    this.enable(root, true);
    this.enable(v.characterAxis, false);
    this.enable(v.swingAxis, true);
    this.enable(v.attachment, false);
    this.sample(phase, t);
    const aspect = v.scene.getEngine().getAspectRatio(camera);
    const narrow = aspect < 1.06;
    const depth = Math.max(0.85, camera.minZ * 4);
    const height = (2 * depth) / camera.getProjectionMatrix().m[5];
    const size = height * Math.min(narrow ? 0.19 : 0.265, aspect * 0.39);
    const x = narrow ? 0.5 : 0.305,
      y = narrow ? 0.795 : 0.8;
    const inv = camera.getViewMatrix().clone().invert();
    const facing = Quaternion.RotationYawPitchRoll(1.22, 0, 0);
    this.save(root.rotationQuaternion).copyFrom(Quaternion.FromRotationMatrix(inv).multiply(facing));
    this.save(root.scaling).setAll(size * (0.68 + 0.32 * ease(t / 0.24)));
    this.save(root.position).copyFrom(
      Vector3.TransformCoordinates(
        new Vector3((x - 0.5) * aspect * height + size * 0.16, (0.5 - y) * height, depth),
        inv,
      ),
    );
    this.fx.draw(phase, t, x, y, size / height);
  }
  body(phase, t) {
    const v = this.view;
    const clock = this.flow.intro;
    this.sample(phase, phase in opening ? clock - opening[phase] : t);
    if (phase === 'ready' || phase === 'address') v.animation.solveGrip();
    if (clock < 0.86) this.fx.entrance(v, clock);
  }
  render(dt, game, mode, camera, draw) {
    const v = this.view;
    this.fx.clear();
    // The backup skin loads first. Avoid showing it for one frame before the entrance.
    if (this.loading && mode === '3d' && game.shot.state === 'IDLE' && this.flow.intro === 0) {
      try {
        this.enable(v.root, false);
        return draw();
      } finally {
        this.restore();
      }
    }
    if (!this.clips || !v.swingAxis || mode !== '3d') {
      if (mode !== '3d' || game.shot.state !== 'IDLE' || !this.loading) this.flow.skip();
      return draw();
    }

    const a = v.animation;
    // Asset loading can consume several frames. Start on the first pose even on slow GPUs.
    const phase = this.flow.tick(this.flow.phase === 'loading' ? 0 : dt, {
      state: game.shot.state,
      putting: a.putting,
      visible: v.visible !== false,
      postTime: a.following ? a.postTime : null,
      hazard: game.hazardRules.pending?.event.type,
      holed: game.ball.holed,
      result: this.result,
      feedback: game.shot.feedback,
    });
    try {
      if (!Object.hasOwn(actions, phase)) return draw();
      if ((this.result && game.ball.holed) || ['OB', 'WATER', 'miss'].includes(phase)) {
        this.portrait(camera, phase, this.flow.age);
      } else if (!a.recovery) {
        this.body(phase, this.flow.age);
      }
      return draw();
    } finally {
      this.restore();
    }
  }
  dispose() {
    this.disposed = true;
    this.library?.dispose();
    this.fx.dispose();
  }
}
