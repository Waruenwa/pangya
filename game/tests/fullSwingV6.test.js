import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { FullSwingGolferView } from '../scenes/FullSwingGolferView.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { GolfGame } from '../core/GolfGame.js';

test('v6 plays the authored contact and finish frames and hands putting back to the existing rig', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled: true, characterUrl: V.roiUrl,
    load: (url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    assert.equal(view.warning, null);
    assert.equal(view.animation.group.name, 'FullSwing');
    view.captureLaunch(game.ball, 0, 1);
    const group = view.animation.group;
    const frame = () => 1 + Math.round(89 * (group.getCurrentFrame() - group.from) / (group.to - group.from));
    assert.equal(frame(), 46);
    view.updateAnimation(0, {state:'BALL_MOVING'});
    view.updateAnimation(1.6, {state:'BALL_MOVING'});
    assert.equal(frame(), 90);
    view.updateAnimation(.016, {state:'IDLE'});
    view.updateAnimation(.016, {state:'IDLE', putting:true});
    assert.equal(view.swingAxis.isEnabled(), false);
    assert.equal(view.animation.group.name, 'PuttImpact');
    await view.setClubVisual('azure-putter');
    const rig = view.character.container;
    for (const mesh of rig.meshes.filter(m => m.material?.name.includes('Tops_01_CLOTH'))) {
      const points = mesh.getVerticesData('position');
      for (const index of mesh.getIndices()) assert.ok(Math.abs(points[3*index+2]) < .69);
    }
    for (const phase of ['PuttImpact', 'PuttBackswing', 'PuttFollowThrough']) {
      view.animation.seek(phase, 0);
      const grip = view.attachment.computeWorldMatrix(true).clone().invert();
      for (const side of ['L', 'R']) {
        const thumb = rig.transformNodes.find(n => n.name === 'J_Bip_' + side + '_Thumb3');
        const tip = thumb.computeWorldMatrix(true).multiply(grip).getTranslation();
        const axis = view.club.sockets.Socket_Face_Center.normalizeToNew();
        assert.ok(Vector3.Cross(axis, tip).length() < .05, phase + ' thumb near grip');
      }
    }
    view.updateAnimation(.016, {state:'IDLE', putting:false});
    assert.equal(view.swingAxis.isEnabled(), true);
    assert.equal(frame(), 1);
  } finally {
    view.dispose();
    assert.equal(scene.animationGroups.length, 0);
    assert.equal(scene.skeletons.length, 0);
    scene.dispose(); engine.dispose();
  }
});

test('V02 uses one visible club, preserves both anchors for all 90 frames and reuses each category', () => checkClubFit(V.roiUrl));
test('RED uses one visible club, preserves both anchors for all 90 frames and reuses each category', () => checkClubFit(V.maleUrl));

async function checkClubFit(characterUrl) {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const requests = [];
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled: true, characterUrl,
    load: (url, target, options) => {
      requests.push(url);
      return LoadAssetContainerAsync(new Uint8Array(readFileSync(new URL('../../public' + url, import.meta.url))), target, options);
    },
  });
  try {
    assert.equal(await view.ready, 'ready');
    const marker = scene.getTransformNodeByName('Club_Face_Point');
    const assets = new Set();
    for (const category of ['wood', 'iron', 'wedge', 'putter', 'iron', 'wood']) {
      const putting = category === 'putter';
      view.updateAnimation(.016, { state:'IDLE', putting });
      await view.setClubVisual('azure-' + category);
      assets.add(view.club);
      assert.equal(view.clubUrl, '/assets/clubs/v02/' + category + '.glb');
      assert.equal(view.warning, null);
      assert.equal(view.embeddedClub.length, 3);
      assert.ok(view.embeddedClub.every(m => !m.isEnabled()));
      for (const asset of assets) assert.ok(asset.meshes.every(m => m.isEnabled() === (asset === view.club)));
      assert.equal(view.attachment.parent, putting ? view.socket : view.swingShaft);
      if (putting) continue;
      const group = view.animation.group;
      const grip = category === 'wood' ? new Vector3(-.003, -.04, -.00425) : new Vector3(0, -.04, 0);
      for (let i = 0; i < 90; i++) {
        group.goToFrame(group.from + i * (group.to - group.from) / 89);
        const world = view.attachment.computeWorldMatrix(true);
        const held = Vector3.TransformCoordinates(view.club.sockets.Socket_Grip_Center, world);
        const face = Vector3.TransformCoordinates(view.club.sockets.Socket_Face_Center, world);
        assert.ok(Vector3.Distance(held, Vector3.TransformCoordinates(grip, view.swingShaft.getWorldMatrix())) < .00001);
        assert.ok(Vector3.Distance(face, marker.computeWorldMatrix(true).getTranslation()) < .00001, category + ' frame ' + (i+1));
      }
    }
    assert.equal(assets.size, 4);
    assert.equal(requests.filter(url => url.includes('/clubs/')).length, 4);
  } finally {
    view.dispose();
    scene.dispose(); engine.dispose();
  }
}

test('ROI idle looks up, blinks, scans the field and releases the face before the swing', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled: true, characterUrl: V.roiUrl,
    load: (url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    assert.equal(view.warning, null);
    const animation = view.animation;
    const { head, neck, leftFringe, rightFringe, eyelids, lips } = animation.expression;
    const nodes = [head, neck, leftFringe, rightFringe];
    const rotations = () => nodes.map(n => n.rotationQuaternion.clone());
    const matches = pose => nodes.every((n,i) => n.rotationQuaternion.equalsWithEpsilon(pose[i], 1e-5));
    const grip = () => view.attachment.computeWorldMatrix(true).getTranslation();
    const initial = rotations(), hand = grip(), state = game.exportState();
    assert.ok(eyelids.length && lips.length);
    assert.ok(lips.every(t => t.influence > .3));
    for (let i = 0; i < 60; i++) view.updateAnimation(1/60, { state:'IDLE' });
    assert.ok(matches(initial), 'constant idle offsets must not accumulate');
    view.updateAnimation(.43, { state:'IDLE' });
    assert.ok(eyelids.every(t => t.influence > .99));
    view.updateAnimation(.20, { state:'IDLE' });
    assert.ok(eyelids.every(t => t.influence === 0));
    view.updateAnimation(1.8, { state:'IDLE' });
    assert.ok(!matches(initial));
    assert.ok(Vector3.Distance(grip(), hand) < 1e-6);
    const field = rotations();
    view.updateAnimation(0, { state:'POWER', elapsed:0 });
    assert.ok(matches(field));
    view.updateAnimation(.5, { state:'POWER', elapsed:.5 });
    assert.ok([...lips,...eyelids].every(t => t.influence === 0));
    view.resetAnimation();
    assert.ok(matches(initial));
    view.updateAnimation(1.43, { state:'IDLE' });
    view.captureLaunch(game.ball, 0, 1);
    assert.equal(animation.phase, 'Impact');
    assert.ok([...lips,...eyelids].every(t => t.influence === 0));
    assert.deepEqual(game.exportState(), state);
  } finally {
    view.dispose(); scene.dispose(); engine.dispose();
  }
});

test('ROI anchors both soles during heel lift and preserves wrist and club alignment', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const load = (url, target, options) => LoadAssetContainerAsync(new Uint8Array(
    readFileSync(new URL('../../public' + url, import.meta.url))), target, options);
  const view = new FullSwingGolferView(scene, game.terrain, null, { enabled:true, characterUrl:V.roiUrl, load });
  try {
    await view.ready;
    const original = await load('/assets/characters/roi_fullswing_v6.glb', scene,
      { pluginExtension:'.glb', pluginOptions:{ gltf:{ animationStartMode:0 } } });
    original.addAllToScene();
    for (const node of original.rootNodes) node.parent = view.swingAxis;
    const source = original.animationGroups[0], actual = view.animation.group;
    source.start(false); source.pause();
    const sample = container => {
      const nodes = new Map(container.transformNodes.map(node => [node.name, node]));
      return name => nodes.get(name).computeWorldMatrix(true).getTranslation();
    };
    const rig = view.containers.find(c => c.animationGroups.includes(actual));
    const old = sample(original), current = sample(rig);
    const shoe = rig.meshes.find(m => m.material?.name.includes('Shoes'));
    const anchors = {};
    let elbow;

    for (let frame = 1; frame <= 90; frame++) {
      for (const group of [source, actual]) group.goToFrame(group.from + (frame-1)*(group.to-group.from)/89);
      // Test actual skinned sole vertices, not ankle positions. The original
      // ankle trajectory pulled the rear contact point back 9 cm on impact.
      for (const node of rig.transformNodes) node.computeWorldMatrix(true);
      shoe.skeleton.prepare(true);
      const sole = shoe.getPositionData(true);
      const right = current('J_Bip_R_LowerArm');
      if (elbow) assert.ok(Vector3.Distance(right, elbow) / V.scale < .22, 'trail elbow at ' + frame);
      elbow = right;
      for (const side of ['L','R']) {
        const pad = Vector3.FromArray(sole, side === 'L' ? 1254 : 489);
        anchors[side] ??= pad;
        assert.ok(Vector3.Distance(pad, anchors[side]) < .0001, side + ' sole at ' + frame);
        const foot = 'J_Bip_' + side + '_Foot';
        if (frame === 1 || (side === 'R' && frame < 38) || (side === 'L' && frame >= 42)) {
          assert.ok(Vector3.Distance(old(foot), current(foot)) / V.scale < .00005, side + ' ankle at ' + frame);
        }
        const hand = 'J_Bip_' + side + '_Hand';
        const relative = pos => pos(hand).subtract(pos('Golf_Club_CTRL'));
        assert.ok(Vector3.Distance(relative(old), relative(current)) < 1e-5);
      }
      const shift = Vector3.Distance(old('J_Bip_C_Hips'), current('J_Bip_C_Hips'));
      if (frame === 1) {
        assert.ok(current('J_Bip_C_Hips').y > old('J_Bip_C_Hips').y + .02);
        assert.ok(Vector3.Distance(old('Club_Face_Point'), current('Club_Face_Point')) < 1e-5);
      }
      if (frame === 30 || frame === 64) assert.ok(shift > .01);
      if (frame === 46) {
        assert.ok(shift < 1e-6);
        assert.ok(Vector3.Distance(old('Club_Face_Point'), current('Club_Face_Point')) < 1e-6);
      }
    }
    original.dispose();
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI keeps winding up on gauge return and commits at frame 46 across power and timing profiles', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl:V.roiUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    await view.ready;
    const a = view.animation, g = a.group;
    const frame = () => 1 + 89 * (g.getCurrentFrame() - g.from) / (g.to - g.from);
    for (const powerPeak of [2.15, 2.85]) for (const power of [.3,.6,.9,1]) {
      let previous = 0;
      for (const timing of [-.1,0,.1]) {
        a.reset();
        a.update(0,{state:'POWER', elapsed:powerPeak*power, powerPeak});
        const locked = frame();
        const contactTime = powerPeak === 2.15 ? .18 + 2*power : .3 + .84/.26;
        a.update(0,{state:'ACCURACY', elapsed:contactTime-.62, contactTime, power});
        assert.ok(frame() > locked && frame() < 34);
        a.update(0,{state:'ACCURACY', elapsed:contactTime+timing, contactTime});
        assert.ok(frame() > previous && frame() < 46);
        assert.ok(46 - frame() < 1.01, 'club must be within one key of contact');
        previous = frame();
        a.launch(1);
        assert.ok(Math.abs(frame()-46) < .001);
        a.update(0,{state:'BALL_MOVING'});
        a.update(.26,{state:'BALL_MOVING'});
        assert.ok(frame() > 57 && frame() < 60);
      }
    }
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI keeps relaxed elbows at address and tracks both grip markers between swing keys', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl:V.roiUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    const animation = view.animation;
    const rig = view.containers.find(c => c.animationGroups.includes(animation.group));
    const nodes = new Map(rig.transformNodes.map(node => [node.name, node]));
    const point = name => nodes.get(name).computeWorldMatrix(true).getTranslation();
    const sleeves = rig.meshes.filter(m => m.material?.name.includes('Tops_01_CLOTH'));
    assert.equal(sleeves.length, 2);
    for (const mesh of sleeves) {
      const bones = new Set(mesh.skeleton.bones.filter(b => /_(Hand|Thumb|Little)/.test(b.name)).map(b => b.getIndex()));
      assert.ok(!mesh.getVerticesData('matricesIndices').some(index => bones.has(index)));
    }
    const turn = (a,b,c) => Math.acos(Vector3.Dot(b.subtract(a).normalize(), c.subtract(b).normalize())) * 180 / Math.PI;
    for (const side of ['L','R']) {
      const [arm, elbow, wrist, finger] = ['UpperArm','LowerArm','Hand','Middle1'].map(k => point('J_Bip_' + side + '_' + k));
      const flex = turn(arm, elbow, wrist);
      assert.ok(flex > 15 && flex < (side === 'L' ? 45 : 60));
      assert.ok(turn(elbow, wrist, finger) < 75);
    }
    for (const category of ['wood','iron','wedge']) {
      await view.setClubVisual('azure-' + category);
      for (const [phase, duration] of [['Address',.8], ['Backswing',1.2], ['Downswing',.4], ['Impact',1/15], ['FollowThrough',1.4]]) {
        for (let i = 0; i <= 50; i++) {
          animation.seek(phase, duration * i / 50);
          for (const side of ['L','R']) {
            const error = Vector3.Distance(point('J_Bip_' + side + '_Hand'), point('Grip_' + side)) / V.scale;
            assert.ok(error < .0002, category + ' ' + phase + ' ' + side + ' grip error ' + error);
          }
        }
      }
    }
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('long hair stays behind the shoulders during the field glance and resets without drift', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled: true, characterUrl: V.roiUrl,
    load: (url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    const animation = view.animation;
    const rig = view.containers.find(c => c.animationGroups.includes(animation.group));
    const nodes = new Map(rig.transformNodes.map(n => [n.name, n]));
    const strand = nodes.get('J_Sec_Hair1_06');
    const scale = strand.scaling.clone();
    for (const time of [0, 2.7, 3.5, 4.5, 5.5, 8.6, 3.5]) {
      animation.idleTime = time;
      animation.seek('Idle', 0);
      const inverse = nodes.get('J_Bip_C_UpperChest').computeWorldMatrix(true).clone().invert();
      for (const id of ['07', '09', '10', '11']) {
        const tip = nodes.get('J_Sec_Hair4_' + id).computeWorldMatrix(true).getTranslation();
        const local = Vector3.TransformCoordinates(tip, inverse);
        assert.ok(local.z < -.12, 'lock ' + id + ' crossed the shoulder at ' + time);
      }
      assert.ok(strand.scaling.equalsWithEpsilon(scale, 1e-5));
    }
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI waggles low through both power sweeps and completes a timed full swing after lock', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl:V.roiUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    const a = view.animation, group = a.group;
    const marker = scene.getTransformNodeByName('Club_Face_Point');
    const face = () => marker.computeWorldMatrix(true).getTranslation().scale(1 / V.scale);
    for (const powerPeak of [2.15, 2.85]) {
      a.reset();
      const initial = face();
      const frame = () => 1 + 89 * (group.getCurrentFrame() - group.from) / (group.to - group.from);
      const charge = elapsed => {
        a.update(1/120, {state:'POWER', powerPeak, elapsed});
        return face();
      };
      assert.ok(Vector3.Distance(charge(.15), initial) < .01);
      assert.ok(Vector3.Distance(charge(.20), initial) >= .01);
      let low = Infinity, high = 0;
      for (let i = 60; i <= (powerPeak + .15) * 120; i++) {
        const position = charge(i / 120);
        assert.ok(position.y - initial.y < .1, 'club should stay low during power selection');
        low = Math.min(low, frame());
        high = Math.max(high, frame());
      }
      assert.ok(low < 11.2 && high > 13.5, 'preparation must stay animated');
      const locked = face();
      const contactTime = powerPeak === 2.15 ? 2.04 : .3 + .84/.26;
      const sample = remaining => a.update(0, {state:'ACCURACY', elapsed:contactTime-remaining, contactTime, power:.93});
      sample(contactTime);
      assert.ok(Vector3.Distance(locked, face()) < .0001, 'lock must preserve the last pose');
      sample(1.61);
      assert.ok(frame() < 14);
      sample(1);
      assert.ok(frame() > 19 && frame() < 27);
      sample(.56);
      assert.ok(Math.abs(frame() - 34) < .001);
      sample(.25);
      assert.ok(frame() > 44.5 && frame() < 46);
      sample(.1);
      assert.ok(frame() > 45 && frame() < 46);
    }
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI turns toward the camera, glances downrange on aim and releases the gaze in 300 ms', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl:V.roiUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    await view.ready;
    const { head, eyeBones } = view.animation.expression;
    const yaw = () => {
      const world = head.computeWorldMatrix(true).multiply(view.root.computeWorldMatrix(true).clone().invert());
      const face = Vector3.TransformNormal(Vector3.Forward(), world);
      return Math.atan2(-face.z, face.x) * 180 / Math.PI;
    };
    const start = yaw();
    assert.ok(start > 29 && start < 31);
    const eye = eyeBones[0].rotationQuaternion.clone();
    view.updateAnimation(.5, {state:'IDLE', aim:0, orbit:Math.PI/2});
    assert.ok(yaw() >= 25 && yaw() < start);
    view.updateAnimation(.35, {state:'IDLE', aim:.06});
    assert.ok(yaw() < -20);
    assert.ok(!eyeBones[0].rotationQuaternion.equalsWithEpsilon(eye, .01));
    view.updateAnimation(.3, {state:'POWER', elapsed:.3});
    assert.ok(view.animation.expression.lips.every(target => target.influence === 0));
    view.resetAnimation();
    assert.ok(Math.abs(yaw() - start) < .001);
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI clears the fringe and advances continuously through the hinge and delivery', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl:V.roiUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    await view.ready;
    const a = view.animation, group = a.group;
    const rig = view.containers.find(c => c.animationGroups.includes(group));
    const hair = rig.meshes.filter(m => m.material?.name.includes('HAIR'));
    assert.ok(hair.length);
    const key = () => 1 + 89 * (group.getCurrentFrame() - group.from) / (group.to - group.from);
    let previous = 0;
    for (const [phase, seconds] of [['Backswing',1.2], ['Downswing',.4]]) {
      for (let i = 1; i <= 120; i++) {
        a.seek(phase, seconds*i/120);
        const frame = key();
        assert.ok(frame > previous && frame < 46, phase + ' at ' + frame);
        previous = frame;
        if (frame < 29 || frame > 39) continue;
        for (const node of rig.transformNodes) node.computeWorldMatrix(true);
        rig.skeletons[0].prepare(true);
        // Wood shaft centreline in the batched club's local coordinates.
        const inverse = view.attachment.computeWorldMatrix(true).clone().invert();
        const v = new Vector3();
        for (const mesh of hair) {
          const transform = mesh.computeWorldMatrix(true).multiply(inverse);
          const xyz = mesh.getPositionData(true);
          for (let j = 0; j < xyz.length; j += 3) {
            Vector3.TransformCoordinatesFromFloatsToRef(xyz[j], xyz[j+1], xyz[j+2], transform, v);
            if (v.y < -.16 && v.y > -.8) assert.ok(Math.hypot(v.x + .02*v.y, v.z) > .009);
          }
        }
      }
    }
    a.launch(1);
    assert.ok(Math.abs(key() - 46) < .001);
    a.seek('FollowThrough',1/30);
    assert.ok(key() > 48 && key() < 48.5);
    a.seek('FollowThrough',1.4);
    assert.ok(Math.abs(key() - 90) < .001);
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI putt keeps both shoes planted and the putter centred at contact', () => checkPutt(V.roiUrl));
test('RED putt keeps both shoes planted and the putter centred at contact', () => checkPutt(V.maleUrl));

async function checkPutt(characterUrl) {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    await view.ready;
    view.updateAnimation(.3, {state:'IDLE', putting:true});
    await view.setClubVisual('azure-putter');
    const inverse = view.root.computeWorldMatrix(true).clone().invert();
    const position = name => view.character.container.transformNodes.find(n => n.name === 'J_Bip_' + name)
      .computeWorldMatrix(true).multiply(inverse).getTranslation();
    const skin = view.character.container.meshes.find(m => m.material?.name.includes('Body_00_SKIN'));
    assert.equal(skin.material.backFaceCulling, true);
    const sole = ['L_Foot','R_Foot','L_ToeBase','R_ToeBase'].map(name => [name, position(name)]);
    assert.ok(position('L_Foot').x - position('R_Foot').x > .10);
    assert.ok(position('L_LowerLeg').x - position('R_LowerLeg').x > .025);
    for (const [phase, duration] of [['PuttBackswing',.6], ['PuttImpact',.05], ['PuttFollowThrough',.55]]) {
      for (let i = 0; i <= 12; i++) {
        view.animation.seek(phase, duration*i/12);
        for (const [name, start] of sole) assert.ok(Vector3.Distance(start, position(name)) < .0001, name);
      }
    }
    view.animation.seek('PuttImpact', 0);
    const face = Vector3.TransformCoordinates(view.club.sockets.Socket_Face_Center,
      view.attachment.computeWorldMatrix(true).multiply(inverse));
    const ball = new Vector3(V.ballAnchor.x, V.ballAnchor.y, V.ballAnchor.z);
    assert.ok(Vector3.Distance(face, ball.subtract(new Vector3(0,0,V.ballAnchor.y))) < .001);
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
}

test('ROI preserves lock pose, shortens low shots and keeps both hands on the club through reversal', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const view = new FullSwingGolferView(scene, game.terrain, null, {
    enabled:true, characterUrl:V.roiUrl,
    load:(url, target, options) => LoadAssetContainerAsync(new Uint8Array(
      readFileSync(new URL('../../public' + url, import.meta.url))), target, options),
  });
  try {
    assert.equal(await view.ready, 'ready');
    const a = view.animation, group = a.group;
    const rig = view.containers.find(c => c.animationGroups.includes(group));
    const nodes = new Map(rig.transformNodes.map(n => [n.name,n]));
    const point = name => nodes.get(name).computeWorldMatrix(true).getTranslation().scale(1 / V.scale);
    const frame = () => 1 + 89 * (group.getCurrentFrame() - group.from) / (group.to - group.from);
    for (const power of [.1, .2, .5, .8]) {
      a.reset();
      a.update(0, {state:'POWER', elapsed:2.15 * power, powerPeak:2.15});
      const locked = frame(), face = point('Club_Face_Point');
      const contactTime = .18 + 2 * power;
      const sample = elapsed => a.update(1/60, {state:'ACCURACY', elapsed, power, contactTime});
      sample(0);
      assert.ok(Math.abs(frame() - locked) < .001);
      assert.ok(Vector3.Distance(face, point('Club_Face_Point')) < .0001);
      sample(1/60);
      assert.ok(Math.abs(frame() - locked) < .4, 'locking during either waggle direction must be smooth');
      let top = frame(), previous = point('Club_Face_Point');
      for (let i = 2; i <= contactTime * 60; i++) {
        const lifting = a.phase === 'Backswing';
        sample(i / 60);
        const current = point('Club_Face_Point');
        if (a.phase === 'Backswing') top = frame();
        else if (lifting) assert.ok(Vector3.Distance(previous, current) < .08);
        previous = current;
        for (const side of ['L','R']) {
          assert.ok(Vector3.Distance(point('J_Bip_' + side + '_Hand'), point('Grip_' + side)) < .0002);
        }
      }
      assert.ok(power <= .2 ? top < 17 : power === .5 ? top < 27 : top > 33);
      assert.ok(frame() < 46);
      a.launch(1);
      assert.ok(Math.abs(frame() - 46) < .001);
    }
  } finally { view.dispose(); scene.dispose(); engine.dispose(); }
});
