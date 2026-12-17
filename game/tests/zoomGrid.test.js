import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { GameEngine } from '../core/GameEngine.js';
import { GreenGridView } from '../scenes/GreenGridView.js';
import { PangyaHitVFX, isPangyaHit } from '../systems/PangyaHitVFX.js';
import { GolfBall } from '../entities/GolfBall.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';

function pointerEvent(type, props) {
  const event = new Event(type, { cancelable: true });
  Object.defineProperties(event, Object.fromEntries(Object.entries(props).map(([k, v]) => [k, { value: v }])));
  return event;
}

test('top-down zoom supports touch drag-to-aim, vertical pan, green snap, and zoom controls', () => {
  const saved = { window: globalThis.window, document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const root = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 393,
    clientHeight: 852,
    width: 393,
    height: 852,
    parentElement: root,
    focus() {},
    setPointerCapture() {},
  });
  root.contains = target => target === canvas;
  const engine = new NullEngine();
  let lastSnap = null;
  let adapter;
  try {
    adapter = new GameEngine(canvas, snap => { lastSnap = snap; }, () => {}, () => engine);
    engine.getDeltaTime = () => 1000 / 60;

    // toggleCamera switches directly to unified top-down zoom ('landing'), not separate map mode
    adapter.toggleCamera();
    assert.equal(adapter.camera.mode, 'landing');
    assert.equal(lastSnap.aimToPin?.aligned, true);

    for (let i = 0; i < 30; i++) adapter.frame();
    const initialAim = adapter.game.shot.aim;

    const cam = adapter.camera.camera;
    const ball = adapter.game.ball.position;
    const dragAngle = 50 * 2 * cam.radius * Math.tan(cam.fov / 2) / canvas.clientHeight /
      Math.hypot(cam.target.x - ball.x, cam.target.z - ball.z);
    // Horizontal finger drag right rotates aim line right (positive, natural aiming direction)
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: 200, clientY: 400 }));
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 250, clientY: 402 }));
    canvas.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 250, clientY: 402 }));
    assert.ok(Math.abs(adapter.game.shot.aim - initialAim - dragAngle) < 1e-6, 'horizontal drag right should rotate aim right smoothly');
    assert.equal(lastSnap.aimToPin?.direction, 'right');
    assert.ok(lastSnap.aimToPin?.degrees > 0.1);

    // Vertical finger drag pans camera forward/backward along aim without changing aim angle
    const aimAfterDrag = adapter.game.shot.aim;
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0, clientX: 200, clientY: 400 }));
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 201, clientY: 460 }));
    canvas.dispatchEvent(pointerEvent('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 201, clientY: 460 }));
    assert.equal(adapter.game.shot.aim, aimAfterDrag, 'vertical pan must not drift aim');
    assert.equal(adapter.camera.zoomFocus, 'along');

    // Green button focuses tightly on the hole
    adapter.focusGreen();
    assert.equal(adapter.camera.zoomFocus, 'green');
    assert.equal(adapter.camera.zoomRadius, 12);
    adapter.setClub('2W');
    assert.equal(adapter.camera.zoomFocus, 'auto');
    assert.equal(adapter.camera.zoomRadius, 20);
    adapter.zoomCamera(-1);
    const manual = adapter.camera.zoomRadius;
    adapter.setClub('4I');
    adapter.previewPower(.85);
    assert.equal(adapter.camera.zoomRadius, manual);
    adapter.focusGreen();
    adapter.cycleClub(1);
    assert.equal(adapter.camera.zoomRadius, manual);
    adapter.camera.zoomByScale(.01);
    assert.equal(adapter.camera.zoomRadius, 7);
    adapter.focusGreen();

    // Zoom in / zoom out adjust zoomRadius within bounds
    const r0 = adapter.camera.zoomRadius;
    adapter.zoomCamera(-5);
    assert.ok(adapter.camera.zoomRadius < r0, 'zoom in shrinks radius');
    adapter.zoomCamera(5);
    adapter.zoomCamera(5);
    assert.ok(adapter.camera.zoomRadius > r0, 'zoom out expands radius');
  } finally {
    adapter?.dispose();
    Object.assign(globalThis, saved);
  }
});

test('GreenGridView builds dark-green PangYa grid & beads for putting and zoom, and cleans up cleanly', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const terrain = new TerrainSystem(C);
  const grid = new GreenGridView(scene, terrain, C);
  try {
    const ball = { position: { x: C.hole.x, y: terrain.heightAt(C.hole.x, C.hole.z) + C.ballRadius, z: C.hole.z - 4 }, moving: false, holed: false };
    assert.equal(scene.meshes.length, 0);

    // Putting on the green creates static grid + cup beam + dynamic beads
    grid.update(ball, true, 1 / 60, 'behind');
    assert.equal(grid.active, true);
    assert.ok(grid.gridMesh && grid.beadMesh, 'putting builds grid and slope beads');
    assert.ok(grid.beads.length > 20, 'green grid populates slope beads along grid edges');
    assert.equal(scene.meshes.length, 2);

    // Top-down zoom rebuilds cleanly without leaking meshes
    grid.update(ball, false, 1 / 60, 'landing');
    assert.equal(grid.active, true);
    assert.equal(scene.meshes.length, 2);

    // Moving ball clears grid meshes completely
    ball.moving = true;
    grid.update(ball, true, 1 / 60, 'behind');
    assert.equal(grid.active, false);
    assert.equal(scene.meshes.length, 0);
  } finally {
    grid.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('on the green, club up/down cycles PT 10m/20m/30m without leaving PT, and gauge power maps 1:1 to roll meters', () => {
  const saved = { window: globalThis.window, document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const root = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 393,
    clientHeight: 852,
    width: 393,
    height: 852,
    parentElement: root,
    focus() {},
    setPointerCapture() {},
  });
  root.contains = target => target === canvas;
  const engine = new NullEngine();
  let adapter;
  try {
    adapter = new GameEngine(canvas, () => {}, () => {}, () => engine);
    const g = adapter.game;
    const greenZ = C.hole.z - 6;
    Object.assign(g.ball.position, { x: C.hole.x, z: greenZ });
    g.ball.position.y = g.terrain.heightAt(C.hole.x, greenZ) + C.ballRadius;
    g.setPuttRange(10);
    assert.equal(g.snapshot().clubId, 'PT');
    assert.equal(g.snapshot().puttRange, 10);

    // On green: '>' (-1) steps 10 -> 20 -> 30 and stays on PT; '<' (+1) steps 30 -> 20 -> 10
    adapter.cycleClub(-1);
    assert.equal(g.snapshot().clubId, 'PT');
    assert.equal(g.snapshot().puttRange, 20);
    adapter.cycleClub(-1);
    assert.equal(g.snapshot().clubId, 'PT');
    assert.equal(g.snapshot().puttRange, 30);
    adapter.cycleClub(-1); // stays clamped at 30m, never jumps to SW
    assert.equal(g.snapshot().clubId, 'PT');
    assert.equal(g.snapshot().puttRange, 30);
    adapter.cycleClub(1);
    assert.equal(g.snapshot().puttRange, 20);
    adapter.cycleClub(1);
    assert.equal(g.snapshot().puttRange, 10);

    // Linear 1:1 putting gauge: 50% on PT 10m rolls ~5.0m (not 2.5m), while HUD locked power stays 50%
    g.press();
    g.shot.update(C.powerPeriod / 4);
    assert.ok(Math.abs(g.shot.power - 0.5) < 1e-6);
    g.press();
    const cmd = g.shot.command(g.ball);
    assert.ok(cmd.power > 0.65 && cmd.power < 0.75, `expected sqrt-mapped speed power ~0.69, got ${cmd.power}`);
    g.press();
    assert.ok(Math.abs(g.shot.power - 0.5) < 1e-6, 'HUD locked gauge power must stay 50% instead of jumping to 69%');
  } finally {
    adapter?.dispose();
    Object.assign(globalThis, saved);
  }
});

test('on-green nudgeAim uses fine 0.5-degree putting steps and Tomahawk can repeat at any power with PangYa impact', () => {
  const saved = { window: globalThis.window, document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const root = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 402,
    clientHeight: 874,
    width: 402,
    height: 874,
    parentElement: root,
    focus() {},
    setPointerCapture() {},
  });
  root.contains = target => target === canvas;
  const engine = new NullEngine();
  let adapter;
  try {
    adapter = new GameEngine(canvas, () => {}, () => {}, () => engine);
    engine.getDeltaTime = () => 1000 / 60;
    const g = adapter.game;

    assert.equal(g.setShotType('tomahawk'), true);
    g.press();
    g.shot.power = 0.9;
    g.shot.state = 'ACCURACY';
    g.shot.accuracy = 0.12; // GREAT, not PERFECT
    assert.equal(g.press(), true);
    assert.equal(g.ball.shotType, 'normal', 'Tomahawk without PangYa! must fizzle into normal shot');
    assert.equal(g.snapshot().specialOutcome, 'MISSED_PANGYA');
    adapter.reset();
    assert.equal(g.setShotType('tomahawk'), true);
    g.press();
    g.shot.power = 0.88;
    g.shot.state = 'ACCURACY';
    g.shot.accuracy = 0; // PERFECT = PangYa!
    assert.equal(g.press(), true);
    assert.equal(g.ball.shotType, 'tomahawk');
    assert.equal(g.snapshot().specialOutcome, 'TOMAHAWK');
    for (let i = 0; i < 7200 && g.ball.moving; i++) g.advance(C.fixedStep);

    // A second special shot is playable immediately without earning a charge.
    assert.equal(g.setShotType('tomahawk_backspin'), true);
    g.press();
    g.shot.power = 0.8;
    g.shot.state = 'ACCURACY';
    g.shot.accuracy = 0;
    assert.equal(g.press(), true);
    assert.equal(g.ball.shotType, 'tomahawk_backspin');
    assert.equal(g.snapshot().specialOutcome, 'TOMAHAWK');

    for (const [type, outcome] of [['tomahawk_topspin', 'TOMAHAWK'], ['normal', null]]) {
      adapter.reset();
      assert.equal(g.setShotType(type), true);
      g.press();
      g.shot.power = 0.79;
      g.shot.state = 'ACCURACY';
      g.shot.accuracy = 0;
      assert.equal(g.press(), true);
      assert.equal(g.ball.shotType, type);
      assert.equal(g.snapshot().specialOutcome, outcome);
      assert.equal('pangyaGauge' in g.snapshot(), false);
    }

    adapter.reset();
    const greenZ = C.hole.z - 6;
    Object.assign(g.ball.position, { x: C.hole.x, z: greenZ });
    g.ball.position.y = g.terrain.heightAt(C.hole.x, greenZ) + C.ballRadius;
    adapter.frame();
    assert.equal(adapter.camera.putting, true);
    const aim0 = g.shot.aim;
    adapter.startAim(1);
    adapter.frame(); // Quick tap spanning 1-2 frames (< 140ms) must stay at exact 0.5 deg step without hold drift
    adapter.stopAim();
    assert.ok(Math.abs((g.shot.aim - aim0) - Math.PI / 360) < 1e-6, 'putting tap must be exact 0.5 deg step without hold drift');
  } finally {
    adapter?.dispose();
    Object.assign(globalThis, saved);
  }
});

test('PangYa follows the configured PERFECT band, excluding GREAT on either side', () => {
  assert.equal(isPangyaHit(0), true);
  for (const sign of [-1, 1]) {
    assert.equal(isPangyaHit(sign * .05), true);
    assert.equal(isPangyaHit(sign * .05001), false);
    assert.equal(isPangyaHit(sign * .18), false);
  }
  assert.equal(isPangyaHit(NaN), false);
  assert.equal(isPangyaHit(.04, {accuracyFeedback:[{max:.03, label:'PERFECT'}]}), false);
  assert.equal(isPangyaHit(0.25), false);
});

test('PangYa leaves text to HUD, follows ball through long frames and clears on reset', () => {

  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ball = new GolfBall(scene, null, C.ballRadius);
  const vfx = new PangyaHitVFX(scene);
  try {
    // Lazy initialization creates zero meshes or glow layers before a PangYa hit
    assert.equal(vfx.glowLayer, null);
    assert.equal(scene.meshes.length, 1); // only golf-ball sphere

    vfx.triggerPangyaHit({ x: 0, y: 0.2, z: 0 }, ball);
    assert.ok(vfx.glowLayer, 'glow layer lazily created on hit');
    assert.equal(ball.trailSuppressed, true, 'standard ribbon trail suppressed during PangYa flight');
    assert.equal(vfx._flashes.length, 1);
    assert.equal(vfx._rings.length, 3);
    assert.equal(vfx._particles.length, 3);
    assert.equal(scene.getMeshByName('pangya-text'), null);
    assert.equal(vfx._ballTrails.length, 2);

    const moving = {moving:true, spin:{vertical:1}};
    ball.sync({x:3,y:2,z:9}, moving, .1);
    vfx.update(moving, .1);
    for (const mesh of vfx._ballTrails) {
      const positions = mesh.getVerticesData('position');
      const center = [0,0,0];
      // The last ring has eight vertices plus a repeated seam vertex.
      for (let j = positions.length - 27; j < positions.length - 3; j++) center[j%3] += positions[j]/8;
      assert.ok(Math.hypot(center[0]-3, center[1]-2, center[2]-9) < 1e-5);
    }
    const age = vfx.age;
    vfx.update(moving, 0);
    assert.equal(vfx.age, age);
    vfx.update(moving, 1.6);
    assert.equal(vfx._rings.length, 0);
    assert.equal(vfx._flashes.length, 0);
    assert.equal(scene.particleSystems.length, 0);
    assert.equal(vfx._ballTrails.length, 2);
    const rolling = {...moving, motionState:'ROLLING'};
    vfx.update(rolling, .12);
    for (const mesh of vfx._ballTrails) assert.equal(mesh.material.alpha, mesh.metadata.peakAlpha / 2);
    vfx.update(rolling, .12);
    assert.equal(vfx._ballTrails.length, 0);
    assert.equal(ball.trailSuppressed, false);

    vfx.triggerPangyaHit(ball.mesh.position, ball);
    // When ball stops moving, update() clears the flight trails and GolfBall un-suppresses its ribbon trail
    ball.sync({ x: 0, y: 0.2, z: 10 }, { moving: false }, 1 / 60);
    vfx.update({ moving: false });
    assert.equal(vfx._ballTrails.length, 0);
    assert.equal(ball.trailSuppressed, false);

    for (const blocked of [true, false]) {
      vfx.triggerPangyaHit(ball.mesh.position, ball);
      if (blocked) vfx.update(moving, .016, true);
      else vfx.clearActiveEffects();
      assert.equal(scene.meshes.length, 1);
      assert.equal(scene.particleSystems.length, 0);
      assert.equal(vfx.glowLayer.isEnabled, false);
      assert.equal(ball.trailSuppressed, false);
    }
    vfx.dispose();
    assert.equal(scene.transformNodes.length, 0);
    assert.equal(vfx._particles.length, 0);
    assert.equal(scene.meshes.length, 1);
  } finally {
    vfx.dispose();
    ball.dispose();
    scene.dispose();
    engine.dispose();
  }
});
