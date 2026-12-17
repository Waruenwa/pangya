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
  assert.equal(f.tick(0.1, { ...shot, postTime: 3 }), 'watch');
  assert.equal(f.tick(0.1, { ...shot, putting: true }), 'swing');
  for (const hazard of ['WATER', 'OB']) assert.equal(f.tick(0.1, { ...shot, hazard }), hazard);
  for (const result of ['par', 'birdie', 'eagle', 'ace', 'bogey', 'albatross', 'other']) {
    assert.equal(f.tick(0.1, { ...shot, hazard: 'OB', holed: true, result }), result);
  }
  assert.equal(f.tick(0.1, { ...shot, holed: true }), 'done');
  assert.equal(f.tick(0.1, idle), 'ready');
});

test('ROI restores the exact rig, club, camera and frame after every presentation including putt results', () => checkPresentation(GOLFER_VISUAL.roiUrl));
test('Men restores the exact rig, club, camera and frame after every presentation including putt results', () => checkPresentation(GOLFER_VISUAL.maleUrl));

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
        const skin = axis.getChildMeshes().find(m => m.material?.name.includes('Accessory_Tie'));
        assert.ok(skin?.skeleton, 'Men skin bound on ' + axis.name);
      }
    }
    assert.equal(await roi.ready, true);
    assert.equal(roi.clips.size, 14);
    const matchEndpoint = (name, end) => {
      const { tracks, duration } = roi.clips.get(name);
      for (const { joint, property, animation } of tracks) {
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
        assert.doesNotMatch(joint.name, /Head|Eye|Hair|Neck/);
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
    const snapshot = () =>
      nodes.map((n) => [
        n.isEnabled(false),
        ...n.position.asArray(),
        ...n.scaling.asArray(),
        ...(n.rotationQuaternion ?? n.rotation).asArray(),
      ]);
    const check = (dt, expected) => {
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
          assert.equal(view.swingAxis.isEnabled(), true);
          assert.equal(view.characterAxis.isEnabled(), false);
        }
      });
      assert.deepEqual(snapshot(), before);
      assert.equal(view.animation.group.getCurrentFrame(), frame);
      assert.deepEqual(camera.position, cameraBefore);
    };
    check(0.5, 'entrance');
    assert.equal(roi.flow.intro, 0);
    check(0.2, 'entrance');
    check(0.4, 'intro');
    check(0.4, 'takeClub');
    check(0.5, 'address');
    check(0.4, 'ready');
    check(1, 'ready');
    view.captureLaunch(game.ball, 0, 1);
    game.shot.state = 'BALL_MOVING';
    const group = view.animation.group;
    check(0, 'swing');
    assert.equal(Math.round(1 + (89 * (group.getCurrentFrame() - group.from)) / (group.to - group.from)), 46);
    view.updateAnimation(0, { state: 'BALL_MOVING' });
    view.updateAnimation(1.5, { state: 'BALL_MOVING' });
    matchEndpoint('WatchBall', false);
    check(0, 'watch');
    check(0.7, 'watch');
    view.resetAnimation();
    view.updateAnimation(0.1, { state: 'IDLE', putting: true });
    game.shot.state = 'IDLE';
    check(0.1, 'putt');
    game.ball.holed = true;
    for (const result of ['par', 'birdie', 'eagle', 'ace']) {
      roi.result = result;
      check(0.1, result);
      check(0.55, result);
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
