import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { GolfGame } from '../core/GolfGame.js';
import { GOLFER_VISUAL } from '../config/golferVisual.js';
import { FullSwingGolferView } from '../scenes/FullSwingGolferView.js';
import { RoiFlow, RoiPresentation } from '../scenes/RoiPresentation.js';

const idle = { state: 'IDLE', visible: true };
test('ROI opening advances once, accepts immediate input and supports a short next hole', () => {
  const flow = new RoiFlow();
  for (const [dt, phase] of [
    [0, 'entrance'],
    [0.45, 'intro'],
    [0.5, 'takeClub'],
    [0.4, 'address'],
    [0.5, 'ready'],
  ]) {
    assert.equal(flow.tick(dt, idle), phase);
  }
  assert.equal(new RoiFlow(true).tick(0, idle), 'takeClub');
  for (const time of [0.2, 0.65, 1.15, 1.65]) {
    const f = new RoiFlow();
    f.tick(time, idle);
    assert.equal(f.tick(0, { ...idle, state: 'POWER' }), 'swing');
    assert.equal(f.tick(0.01, idle), 'ready');
  }
  const skip = new RoiFlow();
  skip.skip();
  assert.equal(skip.tick(0.01, idle), 'ready');
});

test('ROI waits for finish before reaction, then prioritizes hazards and authoritative hole results', () => {
  const f = new RoiFlow();
  const shot = { ...idle, state: 'BALL_MOVING', feedback: 'MISS', postTime: 1.4 };
  assert.equal(f.tick(0.1, shot), 'swing');
  shot.postTime = 1.5;
  assert.equal(f.tick(0.1, shot), 'miss');
  assert.equal(f.tick(0.1, { ...shot, postTime: 3 }), 'swing');
  assert.equal(f.tick(0.1, { ...shot, putting: true }), 'swing');
  for (const hazard of ['WATER', 'OB']) assert.equal(f.tick(0.1, { ...shot, hazard }), hazard);
  for (const result of ['par', 'birdie', 'eagle', 'ace', 'bogey', 'albatross', 'other']) {
    assert.equal(f.tick(0.1, { ...shot, hazard: 'OB', holed: true, result }), result);
  }
  assert.equal(f.tick(0.1, { ...shot, holed: true }), 'done');
  assert.equal(f.tick(0.1, idle), 'ready');
});

test('ROI restores the exact rig, club, camera and frame after every presentation including putt results', () => checkPresentation(GOLFER_VISUAL.roiUrl));
test('RED restores the exact rig, club, camera and frame after every presentation including putt results', () => checkPresentation(GOLFER_VISUAL.maleUrl));

async function checkPresentation(characterUrl) {
  const engine = new NullEngine(),
    scene = new Scene(engine),
    game = new GolfGame();
  const camera = new FreeCamera('test', new Vector3(0, 3, -10), scene);
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled: true,
    characterUrl,
    load: (url, s, options) =>
      LoadAssetContainerAsync(
        new Uint8Array(readFileSync(new URL('../../public' + url, import.meta.url))),
        s,
        options,
      ),
  });
  const roi = new RoiPresentation(view, null, false);
  try {
    await view.ready;
    assert.ok(view.swingAxis);
    if (characterUrl === GOLFER_VISUAL.maleUrl) {
      for (const axis of [view.swingAxis, view.characterAxis]) {
        const skin = axis.getChildMeshes().find(m => m.material?.name.includes('Red_Body_00_SKIN'));
        assert.ok(skin?.skeleton, 'RED skin bound on ' + axis.name);
      }
    }
    assert.equal(await roi.ready, true);
    const storyboard = characterUrl === GOLFER_VISUAL.roiUrl;
    assert.equal(roi.clips.size, storyboard ? 15 : 14);
    assert.equal(roi.clips.has('WatchBall'), false);
    assert.equal(roi.clips.has('HoleOut'), storyboard);
    assert.ok(roi.clips.has('Albatross'));
    for (const key of ['blink', 'smile', 'frown']) assert.ok(roi.expressions[key].length, key);
    const matchEndpoint = (name, end) => {
      const { tracks, duration } = roi.clips.get(name);
      for (const { joint, property, animation } of tracks) {
        if (/_(Head|Neck)$/.test(joint.name)) continue; // live gaze overlays the frame
        const sample = animation.evaluate(end ? duration * animation.framePerSecond : 0);
        const value = joint[property];
        const error = property === 'position' ? Vector3.Distance(sample, value) : 1 - Math.abs(sample.dot(value));
        assert.ok(error < 0.0001, name + ' endpoint ' + joint.name + ' ' + property + ' ' + error);
      }
    };
    matchEndpoint('Address', true);
    matchEndpoint('Ready', false);
    matchEndpoint('Ready', true);
    // Validate every exported key and ensure the takes leave face, hair and eye animation to v6.
    for (const [name, { tracks, duration }] of roi.clips) {
      assert.ok(duration > 0 && duration <= 4);
      let moving = false;
      for (const { joint, animation } of tracks) {
        assert.doesNotMatch(joint.name, storyboard ? /Eye|Hair/ : /Head|Eye|Hair|Neck/);
        const keys = animation.getKeys();
        for (const { value } of keys) {
          assert.ok(value.asArray().every(Number.isFinite));
          if (!value.equalsWithEpsilon(keys[0].value, 0.0001)) moving = true;
        }
      }
      assert.ok(moving, name + ' should contain motion');
    }
    const nodes = [
      view.root,
      view.attachment,
      view.swingAxis,
      view.characterAxis,
      ...view.containers.flatMap((c) => c.transformNodes),
    ];
    const node = (name) => nodes.find((n) => n.name === name && n.isDescendantOf(view.swingAxis));
    const worldPoint = (name) => node(name).computeWorldMatrix(true).getTranslation();
    const feet = ['J_Bip_L_Foot', 'J_Bip_R_Foot'].map(worldPoint);
    for (const phase of ['entrance', 'intro', 'takeClub', 'address', 'ready']) {
      const clip = roi.clips.get(
        { entrance: 'Entrance', intro: 'Intro', takeClub: 'TakeClub', address: 'Address', ready: 'Ready' }[phase],
      );
      for (let frame = 0; frame <= Math.round(clip.duration * 60); frame++) {
        try {
          roi.sample(phase, frame / 60);
          for (const [i, side] of ['L', 'R'].entries()) {
            if (storyboard && ['entrance', 'intro', 'takeClub'].includes(phase)) {
              if (phase === 'entrance' && side === 'R') {
                const scale = view.root.scaling.x;
                const ankle = worldPoint('J_Bip_R_Foot');
                const support = worldPoint('J_Bip_L_Foot');
                const knee = worldPoint('J_Bip_R_LowerLeg');
                assert.ok((ankle.y - support.y) / scale > .43, 'raised foot during wave');
                assert.ok(Math.abs(knee.z - support.z) / scale < .18, 'wave knee stays close');
                if (frame === 12) assert.ok(worldPoint('J_Bip_R_Hand').y > worldPoint('J_Bip_C_Head').y);
              }
              if (phase === 'intro' && frame === 28 && side === 'L') {
                const width = Vector3.Distance(worldPoint('J_Bip_R_Foot'), worldPoint('J_Bip_L_Foot'));
                assert.ok(width / view.root.scaling.x < .39, 'relaxed ready stance');
              }
              if (side === 'L' || phase === 'entrance') continue;
              const distance = Vector3.Distance(worldPoint('Grip_R'), worldPoint('J_Bip_R_Hand'));
              assert.ok(distance / view.root.scaling.x < (frame % 2 ? .005 : .001), phase + ' grip ' + frame);
              continue;
            }
            const drift = Vector3.Distance(feet[i], worldPoint('J_Bip_' + side + '_Foot')) / view.root.scaling.x;
            assert.ok(drift < 0.001, phase + ' sliding foot ' + side + ' ' + drift);
            if (side === 'R' && !['address', 'ready'].includes(phase)) continue;
            const error =
              Vector3.Distance(worldPoint('Grip_' + side), worldPoint('J_Bip_' + side + '_Hand')) /
              view.root.scaling.x;
            assert.ok(error < 0.001, phase + ' grip ' + side + ' ' + error);
          }
        } finally {
          roi.restore();
        }
      }
    }
    if (storyboard) {
      // Validate the baked tracks on the actual skin, including the airborne grip.
      const measure = (phase, frame) => {
        try {
          roi.sample(phase, frame / 30);
          const height = name => worldPoint('J_Bip_' + name).y / view.root.scaling.x;
          const hand = ['birdie', 'albatross'].includes(phase) ? 'R' : 'L';
          const gap = Vector3.Distance(worldPoint('Grip_' + hand), worldPoint('J_Bip_' + hand + '_Hand'));
          assert.ok(gap / view.root.scaling.x < .002, phase + ' grip at ' + frame + ' gap ' + gap);
          return { left: height('L_Foot'), right: height('R_Foot'), palm: height('R_Hand'),
            hip: height('C_Hips'), head: height('C_Head') };
        } finally {
          roi.restore();
        }
      };
      for (const [phase, length] of Object.entries({ par:42, birdie:57, eagle:70, albatross:80, ace:84, bogey:38 })) {
        for (let f = 0; f <= length; f++) measure(phase, f);
      }
      const start = measure('eagle', 6), load = measure('eagle', 16);
      const apex = measure('eagle', 29), strike = measure('eagle', 43);
      assert.ok(start.palm > start.head && load.hip < start.hip - .12);
      for (const foot of ['left','right']) {
        assert.ok(apex[foot] > start[foot] + .4);
        assert.ok(Math.abs(strike[foot] - start[foot]) < .035);
      }
      assert.ok(strike.palm < .16, 'landing palm at ' + strike.palm);
      assert.ok(measure('ace', 15).left > .38 && measure('ace', 28).palm < .19);
      for (const phase of ['albatross','birdie']) {
        const finish = measure(phase, 50);
        assert.ok(Math.min(finish.left, finish.right) > .32);
      }
    }
    const snapshot = () =>
      nodes.map((n) => [
        n.isEnabled(false),
        ...n.position.asArray(),
        ...n.scaling.asArray(),
        ...(n.rotationQuaternion ?? n.rotation).asArray(),
      ]);
    const check = (dt, expected) => {
      const parent = view.attachment.parent;
      const targets = Object.values(roi.expressions).flat();
      const influences = targets.map(t => t.influence);
      const before = snapshot(),
        cameraBefore = camera.position.clone();
      const frame = view.animation.group.getCurrentFrame();
      roi.render(dt, game, '3d', camera, () => {
        assert.equal(roi.flow.phase, expected);
        assert.ok(
          snapshot()
            .flat()
            .every((v) => typeof v === 'boolean' || Number.isFinite(v)),
        );
        if (expected === 'swing') assert.deepEqual(snapshot(), before);
        if (expected === 'ace') {
          assert.equal(view.attachment.parent, view.swingShaft);
          assert.ok(view.attachment.isEnabled());
          assert.equal(view.swingAxis.isEnabled(), true);
          assert.equal(view.characterAxis.isEnabled(), false);
        }
      });
      assert.equal(view.attachment.parent, parent);
      assert.deepEqual(targets.map(t => t.influence), influences);
      assert.deepEqual(snapshot(), before);
      assert.equal(view.animation.group.getCurrentFrame(), frame);
      assert.deepEqual(camera.position, cameraBefore);
    };
    check(0.5, 'entrance');
    assert.equal(roi.flow.intro, 0);
    const rate = storyboard ? .68 : 1;
    check(0.2 / rate, 'entrance');
    check(0.4 / rate, 'intro');
    check(0.4 / rate, 'takeClub');
    check(0.5 / rate, 'address');
    check(0.4 / rate, 'ready');
    check(1, 'ready');
    view.captureLaunch(game.ball, 0, 1);
    game.shot.state = 'BALL_MOVING';
    const group = view.animation.group;
    check(0, 'swing');
    assert.equal(Math.round(1 + (89 * (group.getCurrentFrame() - group.from)) / (group.to - group.from)), 46);
    view.updateAnimation(0, { state: 'BALL_MOVING' });
    view.updateAnimation(1.5, { state: 'BALL_MOVING' });
    // Keep the swing rig at the tee, without a portrait during ball flight.
    check(0, 'swing');
    check(0.7, 'swing');
    check(1.2, 'swing');
    view.resetAnimation();
    view.updateAnimation(0.1, { state: 'IDLE', putting: true });
    game.shot.state = 'IDLE';
    check(0.1, 'putt');
    game.ball.holed = true;
    for (const result of ['par', 'birdie', 'eagle', 'albatross', 'bogey', 'ace']) {
      roi.result = result;
      check(0.1, result);
      check(0.35, result);
      check(0.55, result);
      check(0.7, result);
    }
    const before = snapshot();
    assert.throws(
      () =>
        roi.render(0.1, game, '3d', camera, () => {
          throw Error('interrupted');
        }),
      /interrupted/,
    );
    assert.deepEqual(snapshot(), before);
  } finally {
    roi.dispose();
    view.dispose();
    scene.dispose();
    engine.dispose();
  }
}

test('ROI discards a late motion library after disposal', async () => {
  let deliver,
    releases = 0;
  const view = {
    ready: Promise.resolve(),
    swingAxis: {},
    load: () =>
      new Promise((resolve) => {
        deliver = resolve;
      }),
  };
  const roi = new RoiPresentation(view, null, false);
  await view.ready;
  roi.dispose();
  deliver({
    dispose() {
      releases++;
    },
  });
  assert.equal(await roi.ready, false);
  assert.equal(releases, 1);
  assert.equal(roi.clips, undefined);
});
