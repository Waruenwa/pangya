// Standalone Phase 2A candidate check; deliberately does not load it in the game.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import '@babylonjs/loaders/glTF/index.js';
import { readRuntimeAsset } from '../../../scripts/lib/runtime-assets.mjs';

const directory = new URL('../candidates/phase2a/', import.meta.url);
const candidateBytes = readFileSync(new URL('golfer_male_01_rigged.candidate.glb', directory));
const engine = new NullEngine();
const scenes = [];
const report = { phase: 'PR #3.2 Phase 2A', babylon: NullEngine.Version,
  candidateSha256: createHash('sha256').update(candidateBytes).digest('hex') };

async function load(bytes) {
  const scene = new Scene(engine);
  scenes.push(scene);
  const container = await LoadAssetContainerAsync(new Uint8Array(bytes), scene, { pluginExtension: '.glb' });
  container.addAllToScene();
  return { scene, container, meshes: container.meshes.filter(mesh => mesh.getTotalVertices() > 0) };
}

function positions(asset) {
  for (const skeleton of asset.container.skeletons) skeleton.prepare(true);
  return asset.meshes.flatMap(mesh => {
    const world = mesh.computeWorldMatrix(true);
    const data = mesh.getPositionData(Boolean(mesh.skeleton));
    return Array.from({ length: data.length / 3 }, (_, i) => ({
      mesh: mesh.name, point: Vector3.TransformCoordinates(Vector3.FromArray(data, i * 3), world),
    }));
  });
}

function maximumNearestError(from, to) {
  let maximum = 0;
  for (const a of from) {
    let nearest = Infinity;
    for (const b of to) nearest = Math.min(nearest, Vector3.DistanceSquared(a.point, b.point));
    maximum = Math.max(maximum, nearest);
  }
  return Math.sqrt(maximum);
}

try {
  const original = await load(readRuntimeAsset('golfer').bytes);
  readRuntimeAsset('driver');
  const candidate = await load(candidateBytes);
  assert.equal(candidate.container.skeletons.length, 1);
  assert.equal(candidate.container.animationGroups.length, 0);
  assert.equal(candidate.container.materials.length, 9);
  assert.deepEqual(candidate.container.materials.map(m => m.name).sort(), original.container.materials.map(m => m.name).sort());
  const skeleton = candidate.container.skeletons[0];
  const required = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'ClubSocket.R',
    ...['L', 'R'].flatMap(side => ['shoulder', 'upper_arm', 'forearm', 'hand', 'thigh', 'shin', 'foot'].map(name => name + '.' + side))];
  assert.equal(skeleton.bones.length, 21);
  for (const name of required) assert.ok(skeleton.bones.some(b => b.name === name), 'Missing bone: ' + name);
  for (const mesh of candidate.meshes) {
    assert.equal(mesh.skeleton, skeleton);
    assert.ok(mesh.isVerticesDataPresent('matricesIndices'));
    assert.ok(mesh.isVerticesDataPresent('matricesWeights'));
  }
  const before = positions(candidate);
  const baseline = positions(original);
  const error = Math.max(maximumNearestError(baseline, before), maximumNearestError(before, baseline));
  assert.ok(error < 1e-5, 'Candidate bind pose differs from runtime: ' + error);
  const socket = skeleton.bones.find(b => b.name === 'ClubSocket.R').getTransformNode();
  const grip = candidate.container.transformNodes.find(node => node.name === 'Club_Grip_Anchor');
  socket.computeWorldMatrix(true);grip.computeWorldMatrix(true);
  const socketBefore = socket.getAbsolutePosition().clone();
  const socketError = Vector3.Distance(socketBefore, grip.getAbsolutePosition());
  assert.ok(socketError < 1e-5);
  const forearm = skeleton.bones.find(b => b.name === 'forearm.R').getTransformNode();
  const rest = forearm.rotationQuaternion.clone();
  forearm.rotationQuaternion = rest.multiply(Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI / 6));
  const after = positions(candidate);
  let maximumDisplacement = 0, footDisplacement = 0, legVertexCount = 0;
  for (let i = 0; i < before.length; i++) {
    const displacement = Vector3.Distance(before[i].point, after[i].point);
    maximumDisplacement = Math.max(maximumDisplacement, displacement);
    if (/(?:Leg_|Trousers)/.test(before[i].mesh)) {
      footDisplacement = Math.max(footDisplacement, displacement);
      legVertexCount++;
    }
  }
  socket.computeWorldMatrix(true);
  const socketMotion = Vector3.Distance(socketBefore, socket.getAbsolutePosition());
  assert.ok(maximumDisplacement > .05, 'Babylon skin did not deform');
  assert.ok(socketMotion > .01, 'Babylon socket did not follow forearm');
  assert.ok(legVertexCount > 0, 'Leg comparison selected no vertices');
  assert.ok(footDisplacement < 1e-6, 'Upper-body probe moved legs');
  forearm.rotationQuaternion = rest;
  positions(candidate);
  Object.assign(report, { status: 'PASS', skeletons: 1, bones: required, materials: 9,
    animationGroups: 0, skinnedPrimitives: candidate.meshes.length,
    maximumBindPoseErrorM: error, socketGripErrorM: socketError,
    forearmProbeDegrees: 30, maximumVertexDisplacementM: maximumDisplacement,
    socketDisplacementM: socketMotion, legDisplacementM: footDisplacement, legVerticesCompared: legVertexCount,
    runtimeFallbackHashesVerified: true });
} finally {
  for (const scene of scenes) scene.dispose();
  engine.dispose();
}
writeFileSync(new URL('babylon-validation.json', directory), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
