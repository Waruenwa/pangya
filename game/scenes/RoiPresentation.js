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
      const missed = !putting && feedback === 'MISS' && postTime >= finish && postTime < finish + 1.15;
      phase = missed ? 'miss' : 'swing';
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
  holeOut: 'HoleOut',
  entrance: 'Entrance',
  intro: 'Intro',
  takeClub: 'TakeClub',
  address: 'Address',
  ready: 'Ready',
  par: 'Par',
  birdie: 'Birdie',
  eagle: 'Eagle',
  albatross: 'Albatross',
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
      const file = v.roiStoryboard ? 'roi_storyboard' : 'red_experience';
      const library = await v.load(`/assets/characters/${file}.glb`, v.scene, {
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
        if (name === 'HoleOut' && !v.roiStoryboard) continue;
        const prefix = v.roiStoryboard ? 'ROI_' : 'RED_';
        const clip = library.animationGroups.find((g) => g.name === prefix + name);
        if (!clip?.targetedAnimations.length) throw Error('Missing golfer action ' + name);
        const tracks = clip.targetedAnimations.map(({ target, animation }) => {
          const joint = nodes.get(target.name);
          const property = animation.targetProperty;
          if (
            !joint ||
            !/^(Golf_Club_CTRL|J_Bip_([LR]_|C_(Hips|Spine|Chest|UpperChest|Head|Neck)$))/.test(target.name) ||
            !['position', 'rotationQuaternion'].includes(property)
          )
            throw Error('Unexpected track ' + target.name);
          return { joint, property, animation };
        });
        clips.set(name, { tracks, duration: (clip.to - clip.from) / tracks[0].animation.framePerSecond });
      }
      // Both skins use the same joint names, but ROI splits facial shapes across materials.
      const faces = new Set(v.swingAxis.getChildMeshes().map(m => m.morphTargetManager).filter(Boolean));
      const targets = (...names) => [...faces].flatMap(face =>
        names.map(name => face.getTargetByName(name)).filter(Boolean));

      this.hem = [...nodes.values()].filter(n => /^J_Sec_[LR]_Skirt(Front|Side|Back)_01$/.test(n.name));
      this.expressions = {
        frown: targets('Red_Frown', 'Fcl_MTH_Sorrow'),
        smile: targets('Fcl_MTH_Fun'),
        blink: targets('Fcl_EYE_Close'),
        lips: targets('Fcl_MTH_Up'),
      };
      this.clips = clips;
      return true;
    } catch (error) {
      this.library?.dispose();
      this.library = null;
      if (!this.disposed) {
        console.warn('Golfer actions unavailable', error);
        v.warning = 'Golfer presentation unavailable · using original swing';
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
      if (typeof old === 'number') target.influence = old;
      else if (typeof old === 'boolean') target.setEnabled(old);
      else target.copyFrom(old);
    }
    if (this.previousParent) {
      this.view.attachment.parent = this.previousParent;
      this.previousParent = null;
    }
    this.saved.length = 0;
  }
  // Use the current view basis to stage the result like a HUD portrait. No camera
  // changes. Only the selected swing rig is visible, even for a hole finished by putter.
  portrait(camera, phase, t) {
    const v = this.view,
      root = v.root;
    this.enable(root, true);
    this.enable(v.characterAxis, false);
    this.enable(v.swingAxis, true);
    const held = v.club && ['holeOut','par','birdie','eagle','albatross','ace','bogey','other'].includes(phase);
    this.enable(v.attachment, Boolean(held));
    if (held) {
      const disappointed = phase === 'bogey' || phase === 'other';
      const smile = ease(t/.32);
      const eyes = disappointed || phase === 'holeOut' || phase === 'birdie' || phase === 'ace';
      const relax = v.roiStoryboard && (phase === 'par' || disappointed) ? ease((t-.83)/.22) : 0;
      const { frown, smile: grin, blink, lips } = this.expressions;
      for (const [targets, value] of [[frown, disappointed ? smile * (1-relax) : 0],
        [grin, disappointed ? .5*relax : smile], [blink, Math.max(relax, eyes ? smile*(1-ease((t-.76)/.25)) : 0)], [lips, 0]]) {
        for (const target of targets) {
          this.saved.push([target,target.influence]);
          target.influence = value;
        }
      }
      const head = v.animation.expression.head.rotationQuaternion;
      if (!v.roiStoryboard) this.save(head).multiplyInPlace(Quaternion.RotationYawPitchRoll(0,disappointed ? .72 : .48,0));
      if (v.attachment.parent !== v.swingShaft) {
        // Temporarily fit the putter to the celebration rig, then return it to the putt socket.
        this.previousParent = v.attachment.parent;
        this.save(v.attachment.position);
        this.save(v.attachment.scaling);
        this.save(v.attachment.rotationQuaternion);
        v.fitAnimatedClub(v.club, 'celebration');
        if (phase === 'holeOut') {
          // Lift the putter by the middle of its shaft on the jump.
          const lift = ease(t/.32)*(1-ease((t-.5)/.23));
          v.attachment.position.subtractInPlace(v.swingFace.scale(.34*lift));
        }
      }
    }
    this.sample(phase, t);
    if (v.roiStoryboard) {
      // Let the pleats fall over the bent thigh during high steps and lunges.
      const knee = phase === 'holeOut' ? ease(t/.31)*(1-ease((t-.5)/.23)) :
        phase === 'ace' ? ease((t-.18)/.3) :
        phase === 'birdie' ? ease(t/.3)*(1-ease((t-.43)/.35)) :
        phase === 'eagle' ? ease((t-1.04)/.36) :
        phase === 'albatross' ? 1-ease((t-.5)/.38) : 0;
      if (knee) for (const n of this.hem) {
        const offset = this.save(n.position);
        offset.y += .093*knee;
        if (n.name.includes('Front')) offset.z -= .062*knee;
      }
    }
    const aspect = v.scene.getEngine().getAspectRatio(camera);
    const narrow = aspect < 1.06;
    const depth = Math.max(0.85, camera.minZ * 4);
    const height = (2 * depth) / camera.getProjectionMatrix().m[5];
    const size = height * Math.min(narrow ? .19 : .265, aspect*.39);
    const x = narrow ? .5 : .305,
      y = narrow ? .795 : .8;
    const inv = camera.getViewMatrix().clone().invert();
    const landing = v.roiStoryboard && (phase === 'eagle' || phase === 'ace') ?
      ease((t - (phase === 'ace' ? .62 : 1.07))/.33) : 0;
    const facing = Quaternion.RotationYawPitchRoll(1.22, -.07*landing, 0);
    this.save(root.rotationQuaternion).copyFrom(Quaternion.FromRotationMatrix(inv).multiply(facing));
    const pop = v.roiStoryboard ? 1 : .68 + .32 * ease(t/.24);
    this.save(root.scaling).setAll(size * pop);
    this.save(root.position).copyFrom(
      Vector3.TransformCoordinates(
        new Vector3((x - 0.5) * aspect * height + size * 0.16, (0.5 - y) * height + size * .135 * landing, depth),
        inv,
      ),
    );
    this.fx.draw(phase, t, x, y, size / height, v.roiStoryboard);
  }
  body(phase, t) {
    const v = this.view;
    const clock = this.flow.intro;
    this.sample(phase, phase in opening ? clock - opening[phase] : t);
    if (v.roiStoryboard && clock < opening.address) {
      this.enable(v.attachment, clock >= .67);
      const greeting = 1 - ease((clock-.4)/.31);
      for (const target of this.expressions.smile) {
        this.saved.push([target,target.influence]);
        target.influence = .82*greeting + .18;
      }
      const turn = 1 - ease((clock-.78)/.48);
      this.save(v.root.rotationQuaternion).multiplyInPlace(Quaternion.RotationYawPitchRoll(1.22*turn,0,0));
    }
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
    const pace = v.roiStoryboard && this.flow.intro < readyAt && !game.ball.holed ? .68 : 1;
    const phase = this.flow.tick(this.flow.phase === 'loading' ? 0 : dt * pace, {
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
        const age = this.flow.age;
        const jump = v.roiStoryboard && game.ball.holed && a.putting &&
          phase === 'par';
        // Only Par needs the short putt cheer. The other scores have their own jump or reaction.
        if (jump && age < .55) this.portrait(camera, 'holeOut', age * (22 / 30) / .55);
        else this.portrait(camera, phase, jump ? (age - .55) * 1.18 : age);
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
