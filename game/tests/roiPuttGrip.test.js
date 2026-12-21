import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GolferView } from '../scenes/GolferView.js';
import { FullSwingGolferView } from '../scenes/FullSwingGolferView.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { GolfGame } from '../core/GolfGame.js';

const load = (url, scene, options) => LoadAssetContainerAsync(
  new Uint8Array(readFileSync(new URL('../../public' + url, import.meta.url))), scene, options);

function face(view) {
  return Vector3.TransformCoordinates(view.club.sockets.Socket_Face_Center,
    view.attachment.computeWorldMatrix(true).multiply(view.root.computeWorldMatrix(true).clone().invert()));
}

// Project the actual skin into putter space. Joint origins alone can pass
// a grip-lock test with the fingers still open or embedded in the rubber.
function checkPads(view, skin) {
  const inverse = view.attachment.computeWorldMatrix(true).clone().invert();
  const bones = [];
  for (const bone of skin.skeleton.bones) {
    const node = bone.getTransformNode();
    if (!node || !/^J_Bip_[LR]_(LowerArm|Hand|Thumb|Index|Middle|Ring|Little)/.test(node.name)) continue;
    bones[bone.getIndex()] = {
      matrix: bone.getAbsoluteInverseBindMatrix().multiply(node.computeWorldMatrix(true)).multiply(inverse),
      digit: node.name.match(/([LR]_(?:Thumb|Index|Middle|Ring|Little))/)?.[1],
    };
  }
  const positions = skin.getVerticesData('position');
  const indices = skin.getVerticesData('matricesIndices');
  const weights = skin.getVerticesData('matricesWeights');
  const narrow = view.club.meshes.some(m => m.material.name.includes('Deep_Blue_Rubber'));
  const gaps = new Map();
  const leadIndex = [], trailPads = [];
  for (let i = 0; i < positions.length / 3; i++) {
    let dominant = 4*i;
    for (let j = dominant + 1; j < 4*i + 4; j++) if (weights[j] > weights[dominant]) dominant = j;
    const digit = bones[indices[dominant]]?.digit;
    if (!digit) continue;
    const point = Vector3.FromArray(positions, i*3);
    const pad = Vector3.Zero();
    for (let j = 4*i; j < 4*i + 4; j++) {
      if (!weights[j]) continue;
      pad.addInPlace(Vector3.TransformCoordinates(point, bones[indices[j]].matrix).scale(weights[j]));
    }
    if (digit === 'L_Index') leadIndex.push(pad);
    if (digit === 'R_Little' || digit === 'R_Ring') trailPads.push(pad);
    // Taper and centre line measured on the two V02 grip meshes.
    const { x, y, z } = pad;
    const gap = narrow ? Math.hypot(x + .02*y, z) - (.0084 + .009*y)
      : Math.hypot(x, z) - (.0163 + .019*y);
    gaps.set(digit, Math.min(gap, gaps.get(digit) ?? Infinity));
  }
  assert.equal(gaps.size, 10);
  // In reverse overlap the lead index rests on the trail fingers.
  assert.ok(gaps.get('L_Index') > .01);
  assert.ok(leadIndex.some(a => trailPads.some(b => Vector3.DistanceSquared(a, b) < .005 ** 2)));
  gaps.delete('L_Index');
  for (const [digit, gap] of gaps) assert.ok(gap >= 0 && gap < .002, digit + ' gap ' + gap);
}

test('ROI putt locks both hands to the grip and preserves the original face path between keys', async () => {
  const engine = new NullEngine(), scene = new Scene(engine), game = new GolfGame();
  const options = { enabled: true, characterUrl: V.roiUrl, load };
  const view = new FullSwingGolferView(scene, game.terrain, null, options);
  const original = new GolferView(scene, game.terrain, null, options);
  try {
    for (const golfer of [view, original]) {
      await golfer.ready;
      assert.equal(golfer.warning, null);
      await golfer.setClubVisual('azure-putter');
      golfer.updateAnimation(.3, { putting: true, state: 'IDLE' });
    }
    const skin = view.character.meshes.find(m => m.material.name.includes('Body_00_SKIN'));
    assert.equal(skin.material.needAlphaBlending(), false);
    const faceSkin = view.character.meshes.find(m => m.material.name.includes('Face_00_SKIN'));
    assert.equal(faceSkin.material.needAlphaBlending(), false);
    for (const part of ['_CLOTH', '_EYE']) {
      const surfaces = view.character.meshes.filter(m => m.material.name.includes(part));
      assert.ok(surfaces.length > 0, part);
      for (const mesh of surfaces) assert.equal(mesh.material.needAlphaBlending(), false, mesh.material.name);
    }
    const joint = name => view.character.container.transformNodes.find(n => n.name === 'J_Bip_' + name);
    const head = joint('C_Head'), left = joint('L_Foot'), right = joint('R_Foot');
    const rootInverse = view.root.computeWorldMatrix(true).clone().invert();
    const relative = node => node.computeWorldMatrix(true).multiply(rootInverse);
    // At address the shaft, wrists and torso should share one centre line.
    // Inspect in golfer space so moving the camera cannot change this test.
    const at = name => relative(joint(name)).getTranslation();
    const center = (at('L_Foot').z + at('R_Foot').z) / 2;
    for (const part of ['Hips', 'Chest', 'Neck', 'Head']) {
      assert.ok(Math.abs(at('C_' + part).z - center) < .01, part + ' centred');
    }
    const shoulders = at('L_UpperArm').subtract(at('R_UpperArm'));
    // Check alignment at the clavicle pivots. The upper arms account for
    // the higher left hand, so forcing them level would fold the lead elbow.
    const pivots = at('L_Shoulder').subtract(at('R_Shoulder'));
    assert.ok(Math.abs(pivots.y) < .012 && Math.abs(pivots.x) < .012, 'square clavicles');
    assert.ok(shoulders.y > 0 && shoulders.y < .06 && Math.abs(shoulders.x) < .025, 'small lead lift');
    assert.ok(Math.abs((at('L_Hand').z + at('R_Hand').z) / 2 - center) < .01, 'centred wrists');
    const shaft = relative(view.attachment).getTranslation().subtract(face(view));
    assert.ok(shaft.z > 0 && shaft.z < .1 * shaft.y, 'slight forward lean');
    const fingers = view.character.container.transformNodes.filter(n =>
      /^J_Bip_[LR]_(Hand|(?:Thumb|Index|Middle|Ring|Little)[123])$/.test(n.name));
    assert.equal(fingers.length, 32);
    const rest = new Map(), axes = new Map();
    const arms = ['L', 'R'].map(side => ['UpperArm', 'LowerArm', 'Hand'].map(part =>
      view.character.container.transformNodes.find(n => n.name === 'J_Bip_' + side + '_' + part)));
    function checkGrip() {
      // Check the elbow in golfer space. The old forward bend left the
      // forearm almost vertical while still passing all hand-lock tests.
      const toGolfer = view.root.computeWorldMatrix(true).clone().invert();
      for (const arm of arms) {
        const [shoulder, elbow, wrist] = arm.map(node =>
          node.computeWorldMatrix(true).multiply(toGolfer).getTranslation());
        const upper = elbow.subtract(shoulder), lower = wrist.subtract(elbow);
        assert.ok(Math.abs(upper.length() - .251991) < .0001, 'upper arm length');
        assert.ok(Math.abs(lower.length() - .286424) < .0001, 'forearm length');
        const bend = Vector3.Dot(upper.normalize(), lower.normalize());
        assert.ok(bend > Math.cos(40 * Math.PI / 180) && bend < Math.cos(12 * Math.PI / 180),
          'elbow stays slightly flexed throughout the stroke');
        assert.ok(shoulder.y - elbow.y > .20, 'upper arm hangs down');
        assert.ok(wrist.x - elbow.x > .09, 'elbow remains behind the wrist');
      }
      const inverse = view.attachment.computeWorldMatrix(true).clone().invert();
      for (const node of fingers) {
        const local = node.computeWorldMatrix(true).multiply(inverse);
        const point = local.getTranslation();
        // A fixed origin alone would miss a twisting palm or fingertip.
        if (!axes.has(node.name)) axes.set(node.name, local);
        const basis = axes.get(node.name).m;
        for (const offset of [0, 1, 2, 4, 5, 6, 8, 9, 10]) {
          assert.ok(Math.abs(local.m[offset] - basis[offset]) < .001, node.name + ' rotation');
        }
        if (!rest.has(node.name)) rest.set(node.name, point);
        assert.ok(Vector3.Distance(point, rest.get(node.name)) < .0001, node.name);
      }
    }
    checkGrip();
    const grip = part => rest.get('J_Bip_' + part);
    assert.ok(grip('L_Hand').y > grip('R_Hand').y + .08);
    assert.ok(grip('R_Thumb3').y < grip('R_Thumb2').y - .03);
    assert.ok(Math.abs(grip('L_Index2').y - grip('R_Little2').y) < .005);
    assert.ok(Math.abs(grip('L_Index3').y - grip('R_Ring2').y) < .005);
    for (const digit of ['Middle', 'Ring', 'Little']) {
      const lead = rest.get('J_Bip_L_' + digit + '2');
      const trail = rest.get('J_Bip_R_' + digit + '2');
      assert.ok(lead.y > trail.y + .08 && lead.y < .116 && trail.y > -.114);
    }
    for (const phase of ['PuttBackswing', 'PuttImpact', 'PuttFollowThrough']) {
      const count = Math.ceil(A.durations[phase] * 240);
      for (let i = 0; i <= count; i++) {
        const seconds = A.durations[phase] * i / count;
        view.animation.seek(phase, seconds);
        original.animation.seek(phase, seconds);
        checkGrip();
        // In ROI's head frame +Z points out of the face. Keep a downward
        // pitch without folding the chin into the chest.
        const gaze = Vector3.TransformNormal(Vector3.Forward(), relative(head)).normalize();
        assert.ok(gaze.y < -.25 && gaze.y > -.55, phase + ' head pitch');
        const stance = relative(left).getTranslation().subtract(relative(right).getTranslation());
        assert.ok(stance.z > .64 && stance.x > .1 && stance.x < .12, phase + ' stance');
        checkPads(view, skin);
        assert.ok(Vector3.Distance(face(view), face(original)) < .0001, phase);
      }
    }
    view.animation.seek('PuttImpact', 0);
    for (const state of ['POWER', 'ACCURACY']) {
      for (let i = 0; i <= 42; i++) {
        view.updateAnimation(1/60, { putting: true, state, elapsed: i/60, contactTime: .7 });
        checkGrip();
      }
    }
    view.launch(1, true, 'azure-putter');
    assert.equal(view.animation.phase, 'PuttImpact');
    checkGrip();
    for (let i = 0; i <= 34; i++) {
      view.updateAnimation(1/60, { putting: true, state: 'BALL_MOVING' });
      checkGrip();
    }
  } finally {
    view.dispose();
    original.dispose();
    scene.dispose();
    engine.dispose();
  }
});
