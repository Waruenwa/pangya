// Authoring validation only. No game, camera, gauge or runtime asset is modified.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import '@babylonjs/loaders/glTF/index.js';
import { readRuntimeAsset } from '../../../scripts/lib/runtime-assets.mjs';

const dir = new URL('../candidates/phase2b/', import.meta.url);
const source = JSON.parse(readFileSync(new URL('animation-validation.json', dir)));
const bytes = readFileSync(new URL('golfer_male_01_animated.candidate.glb', dir));
const hash = createHash('sha256').update(bytes).digest('hex');
assert.equal(hash, source.candidate_sha256);
readRuntimeAsset('golfer');readRuntimeAsset('driver');
const engine = new NullEngine(), scene = new Scene(engine);
const report = { phase: 'PR #3.2 Phase 2B', babylon: NullEngine.Version, candidateSha256: hash, clips: [] };

function matrixError(a, b) { return Math.max(...a.asArray().map((v, i) => Math.abs(v - b.asArray()[i]))); }
function matrixPosition(m) { return new Vector3(m.m[12], m.m[13], m.m[14]); }
function rotationError(a, b) {
  // Both world matrices include glTF's handedness reflection. Compare their
  // proper relative rotation rather than decomposing a reflected world basis.
  const relative = a.clone().invert().multiply(b);
  const q = Quaternion.FromRotationMatrix(relative).normalize();
  return 2 * Math.acos(Math.min(1, Math.abs(q.w)));
}

try {
  const asset = await LoadAssetContainerAsync(new Uint8Array(bytes), scene, {
    pluginExtension: '.glb', pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  asset.addAllToScene();
  assert.equal(asset.skeletons.length, 1);assert.equal(asset.skeletons[0].bones.length, 21);
  assert.equal(asset.materials.length, 9);
  assert.deepEqual(asset.animationGroups.map(g => g.name).sort(), source.clips.map(c => c.name).sort());
  const meshes = asset.meshes.filter(m => m.getTotalVertices() > 0);
  assert.ok(meshes.every(m => m.skeleton === asset.skeletons[0]));
  assert.equal(meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0), 11845);
  const nodes = new Map(asset.skeletons[0].bones.map(b => [b.name, b.getTransformNode()]));
  const rest = new Map([...nodes].map(([name, node]) => [name, {
    position: node.position.clone(), rotation: node.rotationQuaternion.clone(), scaling: node.scaling.clone(),
    matrix: node.computeWorldMatrix(true).clone(),
  }]));
  const originalRoot = asset.meshes.find(m => m.name === '__root__').computeWorldMatrix(true).clone();
  const blenderPoint = (x, y, z) => Vector3.TransformCoordinates(new Vector3(x, z, -y), originalRoot);
  const faceRest = blenderPoint(.86, -.2033333333, .075);
  const impactTarget = blenderPoint(.86, -.0833333333 - .22 / 3, .0733333333);
  const legMeshes = meshes.filter(m => /Leg_/.test(m.name));
  assert.ok(legMeshes.length > 0);
  const soleVertices = [];
  for (const mesh of legMeshes) {
    const data = mesh.getPositionData(true), matrix = mesh.computeWorldMatrix(true);
    for (let i = 0; i < data.length; i += 3) {
      const point = Vector3.TransformCoordinates(Vector3.FromArray(data, i), matrix);
      if (point.y < .12) soleVertices.push({ mesh, index: i, point, right: /Near/.test(mesh.name) });
    }
  }
  assert.ok(soleVertices.length > 100);
  const rightToeCandidates = soleVertices.filter(v => v.right && v.point.y < .012);
  const frontX = Math.min(...rightToeCandidates.map(v => v.point.x));
  const toeGroup = rightToeCandidates.filter(v => v.point.x < frontX + .0001);
  assert.ok(toeGroup.length > 0);
  const toeRest = toeGroup.reduce((p, v) => p.add(v.point), Vector3.Zero()).scale(1 / toeGroup.length);
  const toeLocal = Vector3.TransformCoordinates(toeRest, rest.get('foot.R').matrix.clone().invert());
  const endpoints = new Map();
  let contactError = null;
  for (const clip of source.clips) {
    for (const [name, node] of nodes) {
      const value = rest.get(name);
      node.position.copyFrom(value.position);node.rotationQuaternion.copyFrom(value.rotation);node.scaling.copyFrom(value.scaling);
    }
    const group = asset.animationGroups.find(g => g.name === clip.name);
    const duration = (group.to - group.from) / group.targetedAnimations[0].animation.framePerSecond;
    assert.ok(Math.abs(duration - clip.seconds) < 1e-5, clip.name + ': duration changed');
    group.start(false, 1);group.pause();
    const steps = Math.round(clip.seconds * 60) * 2;
    let handError = 0, handAngle = 0, plantedError = 0, toeError = 0, minimumSole = Infinity;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      group.goToFrame(group.from + (group.to - group.from) * t);
      scene.incrementRenderId();
      for (const node of nodes.values()) node.computeWorldMatrix(true);
      asset.skeletons[0].prepare(true);
      const socket = nodes.get('ClubSocket.R').computeWorldMatrix(true);
      const delta = rest.get('ClubSocket.R').matrix.clone().invert().multiply(socket);
      for (const side of ['R', 'L']) {
        const expected = rest.get('hand.' + side).matrix.multiply(delta);
        const actual = nodes.get('hand.' + side).computeWorldMatrix(true);
        handError = Math.max(handError, Vector3.Distance(matrixPosition(expected), matrixPosition(actual)));
        handAngle = Math.max(handAngle, rotationError(expected, actual));
      }
      const foot = nodes.get('foot.R').computeWorldMatrix(true);
      toeError = Math.max(toeError, Vector3.Distance(Vector3.TransformCoordinates(toeLocal, foot), toeRest));
      const data = new Map(legMeshes.map(m => [m, m.getPositionData(true)]));
      for (const v of soleVertices) {
        const point = Vector3.TransformCoordinates(Vector3.FromArray(data.get(v.mesh), v.index), v.mesh.computeWorldMatrix(true));
        minimumSole = Math.min(minimumSole, point.y);
        if (!v.right || clip.name !== 'FollowThrough' || t <= .12) {
          plantedError = Math.max(plantedError, Vector3.Distance(point, v.point));
        }
      }
      if (clip.name === 'Impact' && i === steps / 2) {
        contactError = Vector3.Distance(Vector3.TransformCoordinates(faceRest, delta), impactTarget);
      }
      if (i === 0 || i === steps) {
        endpoints.set(clip.name + ':' + (i === 0 ? 'start' : 'end'), new Map([...nodes].map(([n, node]) => [n, node.computeWorldMatrix(true).clone()])));
      }
    }
    assert.ok(handError < .003, `${clip.name}: hands separated from shared club frame: ${handError}`);
    assert.ok(handAngle < .02, `${clip.name}: grip orientation drift: ${handAngle}`);
    assert.ok(plantedError < .003, `${clip.name}: feet slide: ${plantedError}`);
    assert.ok(toeError < .003, `${clip.name}: trailing toe slides: ${toeError}`);
    assert.ok(minimumSole > -.002, `${clip.name}: ground penetration: ${minimumSole}`);
    report.clips.push({ name: clip.name, durationSeconds: duration, sampledPoses: steps + 1,
      maximumHandPositionErrorM: handError, maximumHandOrientationErrorRadians: handAngle,
      maximumPlantedSoleDisplacementM: plantedError, maximumTrailingToeDisplacementM: toeError,
      minimumSoleHeightM: minimumSole });
    group.stop();
  }
  assert.ok(contactError !== null && contactError < .00002, 'Impact missed contact target: ' + contactError);
  report.transitions = source.clips.slice(1).map((clip, i) => {
    const previous = source.clips[i].name;
    const a = endpoints.get(previous + ':end'), b = endpoints.get(clip.name + ':start');
    const difference = Math.max(...[...a].map(([n, m]) => matrixError(m, b.get(n))));
    assert.ok(difference < .00002, `Discontinuous ${previous} -> ${clip.name}: ${difference}`);
    return { from: previous, to: clip.name, maximumBoneMatrixError: difference };
  });
  const idleStart = endpoints.get('Idle:start'), idleEnd = endpoints.get('Idle:end');
  report.idleLoopMatrixError = Math.max(...[...idleStart].map(([name, matrix]) => matrixError(matrix, idleEnd.get(name))));
  assert.ok(report.idleLoopMatrixError < .00002);
  report.impactContactErrorM = contactError;
  report.skeletons = 1;report.bones = 21;report.materials = 9;report.skinnedPrimitives = meshes.length;
  report.runtimeFallbackHashesVerified = true;
  report.status = 'PASS';
} finally { scene.dispose();engine.dispose(); }
writeFileSync(new URL('babylon-animation-validation.json', dir), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
