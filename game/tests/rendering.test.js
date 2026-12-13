import { getTerrainHeight } from '../course/terrainData.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CameraSystem } from '../systems/CameraSystem.js';
import { GameEngine } from '../core/GameEngine.js';
import { GolfGame } from '../core/GolfGame.js';
import { BallPresentation } from '../core/BallPresentation.js';
import { GolfBall } from '../entities/GolfBall.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { RENDER_CONFIG as R } from '../config/renderConfig.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { buildTerrainData, courseSurface, BUNKERS } from '../course/courseGeometry.js';
import { createGolfScene } from '../scenes/GolfScene.js';
import { CollisionDebugView } from '../scenes/CollisionDebugView.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';

function canvasStub() {
  const canvas = new EventTarget();
  canvas.width = canvas.clientWidth = 800; canvas.height = canvas.clientHeight = 600;
  canvas.focus = () => {};
  return canvas;
}

test('collider/visual transforms share metadata, and debug meshes/materials exist only while enabled', () => {
  const engine = new NullEngine(), world = createGolfScene(engine), registry = new ObstacleRegistry();
  const view = new CollisionDebugView(world.scene, registry);
  try {
    assert.equal(world.course.obstacleTransforms.length, registry.enabled.length);
    for (const visual of world.course.obstacleTransforms) {
      const collider = registry.enabled.find(o => o.id === visual.id);
      assert.deepEqual(visual.position, collider.position); assert.equal(visual.rotation, collider.rotation);
      const expected = collider.shape === 'box' ? Object.values(collider.dimensions) :
        [collider.radius * 2, collider.shape === 'capsule' ? collider.height : collider.radius * 2, collider.radius * 2];
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(visual.bounds[i] - expected[i]) < 0.05, `${visual.id} dimension ${i}`);
    }
    const meshes = world.scene.meshes.length, materials = world.scene.materials.length;
    assert.equal(view.meshes.length, 0);
    for (let i = 0; i < 3; i++) {
      view.setEnabled(true); assert.equal(view.meshes.length, 5);
      const count = world.scene.meshes.length;
      view.update({ count: 1, last: { point: { x: 4, y: 1, z: 14 }, normal: { x: 0, y: 0, z: -1 } } });
      assert.equal(world.scene.meshes.length, count, 'contact update must reuse meshes');
      view.setEnabled(false); assert.equal(world.scene.meshes.length, meshes);
      assert.equal(world.scene.materials.length, materials);
    }
  } finally { view.dispose(); world.scene.dispose(); engine.dispose(); }
});

test('continuous course has upward-facing triangles, shared elevation, and bounded geometry', () => {
  const data = buildTerrainData();
  assert.ok(data.positions.length / 3 < 25000);
  assert.equal(data.uvs.length, data.positions.length / 3 * 2, 'grass UVs cover every cutout vertex');
  assert.ok(data.uvs.every(Number.isFinite));
  assert.ok(data.indices.length / 3 < 50000);
  const computedNormals = [];
  VertexData.ComputeNormals(data.positions, data.indices, computedNormals);
  for (let i = 1; i < data.positions.length; i += 3) {
    assert.equal(data.positions[i], getTerrainHeight(data.positions[i - 1], data.positions[i + 1]), 'render surface must match shared physics height');
    const surface = courseSurface(data.positions[i - 1], data.positions[i + 1]).kind;
    const minimumUp = surface === 'rough' ? 0.90 : 0.95;
    assert.ok(computedNormals[i] > minimumUp, 'terrain and outer skirt must face up');
  }
  assert.equal(courseSurface(C.tee.x, C.tee.z).kind, 'tee');
  assert.equal(courseSurface(C.hole.x, C.hole.z).kind, 'green');
  assert.equal(courseSurface(0, 30).kind, 'fairway');
  assert.equal(courseSurface(60, 30).kind, 'rough');
  for (const bunker of BUNKERS) assert.equal(courseSurface(bunker.x, bunker.z).kind, 'sand');
});

test('visual interpolation uses adjacent fixed ticks without modifying physics', () => {
  const game = new GolfGame(C, ball => presentation.capture(ball));
  const presentation = new BallPresentation(game.ball);
  game.ball.velocity.z = 8; game.ball.moving = true;
  game.advance(C.fixedStep * 1.5);
  const authoritative = { ...game.ball.position };
  const position = presentation.sample(game.ball, game.runner.accumulator / C.fixedStep);
  assert.ok(Math.abs(position.z - authoritative.z / 2) < 1e-9);
  assert.deepEqual(game.ball.position, authoritative);
  assert.strictEqual(presentation.sample(game.ball, 0.75), position, 'reuse output');
  game.reset(); presentation.reset(game.ball);
  assert.deepEqual(presentation.sample(game.ball, 0), game.ball.position);
});

test('airborne ball renders signed spin independently of forward speed and ground roll', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const visual = new GolfBall(scene, null, C.ballRadius);
  const position = { x: 0, y: 1, z: 1 };
  const velocity = Object.freeze({ x: 0, y: 10, z: 25 });
  const heading = Object.freeze({ x: 0, z: 1 });
  const orientation = visual.mesh.rotationQuaternion;
  const state = (vertical, motionState) => Object.freeze({
    velocity, heading, motionState, moving: true, spin: Object.freeze({ vertical, horizontal: 0 }),
  });
  try {
    visual.sync(position, state(0, 'AIRBORNE'), 1 / 60);
    assert.deepEqual(orientation.asArray(), [0, 0, 0, 1]);
    visual.sync(position, state(-1, 'AIRBORNE'), 1 / 60);
    assert.ok(orientation.x < 0);
    orientation.copyFromFloats(0, 0, 0, 1);
    visual.sync(position, state(1, 'AIRBORNE'), 1 / 60);
    assert.ok(orientation.x > 0);
    orientation.copyFromFloats(0, 0, 0, 1);
    visual.sync(position, state(0, 'ROLLING'), 1 / 60);
    assert.ok(orientation.x > 0);
  } finally {
    visual.dispose();
    engine.dispose();
  }
});

test('camera follow preserves orbit and aim, returns smoothly, clamps above ground, disposes observer', () => {
  const engine = new NullEngine(); const scene = new Scene(engine);
  const system = new CameraSystem(scene, canvasStub());
  try {
    const game = new GolfGame(); const c = system.camera;
    c.alpha = 0.7; c.beta = 1.1; c.radius = 22;
    game.ball.moving = true; game.ball.position.z = 10;
    const target = c.target;
    system.update(game.ball, game.shot.aim, 1 / 60);
    assert.strictEqual(c.target, target);
    assert.equal(c.alpha, 0.7); assert.equal(c.beta, 1.1); assert.equal(c.radius, 22);
    assert.equal(game.shot.aim, 0);
    assert.ok(c.target.z > 0 && c.target.z < 10);
    game.ball.moving = false;
    system.update(game.ball, 0, 1 / 60);
    assert.ok(c.alpha < 0.7 && c.alpha > -Math.PI / 2, 'smooth return, not a snap');
    system.onPointer(); const alpha = c.alpha;
    system.update(game.ball, 0, 1 / 60); assert.equal(c.alpha, alpha, 'orbit cancels return');
    c.target.y = 0; c.radius = R.minRadius; c.beta = 1.56;
    c.onAfterCheckInputsObservable.notifyObservers(c);
    assert.ok(c.target.y + c.radius * Math.cos(c.beta) >= R.cameraClearance - 1e-9);
    const count = c.onAfterCheckInputsObservable.observers.length;
    system.dispose();
    // Observable removal can be deferred by Babylon, but the observer is marked.
    assert.ok(c.onAfterCheckInputsObservable.observers.length < count || system.inputObserver._willBeUnregistered);
  } finally { scene.dispose(); engine.dispose(); }
});

test('real Babylon adapter owns exactly one loop and releases engine/scenes on repeated mounts', () => {
  const originalWindow = globalThis.window, originalDocument = globalThis.document;
  const originalResizeObserver = globalThis.ResizeObserver;
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget(); globalThis.document.hidden = false;
  let connected = 0;
  globalThis.ResizeObserver = class {
    observe() { connected++; }
    disconnect() { connected--; }
  };
  const canvas = canvasStub();
  let adapter;
  try {
    for (let i = 0; i < 3; i++) {
      const engine = new NullEngine();
      const metrics = [];
      const gaugeFrames = [];
      adapter = new GameEngine(canvas, () => {}, value => metrics.push(value), () => engine,
        (position, powerPosition) => gaugeFrames.push({ position, powerPosition }));
      engine.getDeltaTime = () => 1000 / 60;
      assert.equal(engine.activeRenderLoops.length, 1);
      assert.ok(adapter.world.scene.meshes.filter(mesh => mesh !== adapter.world.beamView.mesh).length <= 17, 'static decorations are batched');
      const triangles = adapter.world.scene.meshes.reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0);
      assert.ok(triangles < 110000, `scene geometry budget exceeded: ${triangles}`);
      assert.throws(() => new GameEngine(canvas, () => {}), /already has an active/);
      const editableKey = new Event('keydown', { cancelable: true });
      Object.defineProperties(editableKey, {
        code: { value: 'Space' }, target: { value: { closest: () => ({ tagName: 'INPUT' }) } },
      });
      adapter.keydown(editableKey);
      assert.equal(editableKey.defaultPrevented, false);
      assert.equal(adapter.game.shot.state, 'IDLE', 'typing must not start the gauge');
      adapter.game.advance(0.1, 1); adapter.frame();
      assert.equal(adapter.world.aim.rotation.y, adapter.game.shot.aim);
      assert.ok(Math.abs(adapter.world.aim.position.x - adapter.game.ball.position.x) < 1e-9);
      assert.deepEqual(adapter.targetView.predictionPosition, adapter.prediction.position);
      assert.equal(adapter.world.aim.rotation.x, 0, 'guidance retains terrain-relative orientation');
      assert.equal(gaugeFrames.length, 1);
      assert.equal(gaugeFrames[0].position, adapter.game.snapshot().gauge.position);
      adapter.game.reset(); gaugeFrames.length = 0;
      adapter.game.ball.moving = true; adapter.game.ball.velocity.z = 2;
      adapter.frame(); adapter.setDebug(true);
      for (let frame = 0; frame < 16; frame++) adapter.frame();
      assert.equal(gaugeFrames.length, 17, 'cursor receives every existing render frame, not another loop');
      assert.equal(metrics.length, 1);
      assert.ok(Math.abs(metrics[0].fps - 60) < 0.01);
      assert.ok(Math.abs(metrics[0].frameMs - 1000 / 60) < 0.01);
      assert.equal(metrics[0].loops, 1);
      adapter.setDebug(false); adapter.frame(); assert.equal(metrics.length, 1);
      adapter.setCollisionDebug(true);
      assert.equal(adapter.instrumentation.captureFrameTime, true, 'collision-only overlay measures render CPU too');
      assert.equal(engine.activeRenderLoops.length, 1);
      adapter.setCollisionDebug(false);
      assert.equal(adapter.instrumentation.captureFrameTime, false);
      adapter.reset();
      assert.deepEqual(adapter.game.snapshot(), new GolfGame().snapshot());
      adapter.dispose(); adapter.dispose();
      const key = new Event('keydown', { cancelable: true });
      Object.defineProperty(key, 'code', { value: 'Space' });
      canvas.dispatchEvent(key);
      assert.equal(key.defaultPrevented, false, 'canvas keyboard handler was removed');
      let resizeCalls = 0;
      engine.resize = () => { resizeCalls++; };
      globalThis.window.dispatchEvent(new Event('resize'));
      assert.equal(resizeCalls, 0, 'window resize handler was removed');
      assert.equal(engine.activeRenderLoops.length, 0);
      assert.equal(engine.scenes.length, 0);
      // NullEngine._releaseTexture is deliberately a no-op. Its cache retains
      // bookkeeping entries, so check live references rather than cache length.
      assert.ok(engine.getLoadedTexturesCache().every(texture => texture._references === 0));
      assert.equal(connected, 0);
    }
  } finally {
    adapter?.dispose();
    globalThis.window = originalWindow; globalThis.document = originalDocument;
    globalThis.ResizeObserver = originalResizeObserver;
  }
});
