import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { GameEngine } from '../core/GameEngine.js';
import { GreenGridView } from '../scenes/GreenGridView.js';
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

    // Horizontal finger drag right moves ground right under red center line -> rotates aim left (negative)
    canvas.dispatchEvent(pointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientX: 200, clientY: 400 }));
    canvas.dispatchEvent(pointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 250, clientY: 402 }));
    canvas.dispatchEvent(pointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 250, clientY: 402 }));
    assert.ok(adapter.game.shot.aim < initialAim - 0.005, 'horizontal drag should rotate aim smoothly');
    assert.equal(lastSnap.aimToPin?.direction, 'left');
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
    assert.equal(adapter.camera.zoomRadius, 15);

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
    Object.assign(g.ball.position, { x: 0, z: 64 });
    g.ball.position.y = g.terrain.heightAt(0, 64) + C.ballRadius;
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

    // Linear 1:1 putting gauge: 50% on PT 10m rolls ~5.0m (not 2.5m)
    g.shot.power = 0.5;
    const cmd = g.shot.command(g.ball);
    assert.ok(cmd.power > 0.65 && cmd.power < 0.75, `expected sqrt-mapped speed power ~0.69, got ${cmd.power}`);
  } finally {
    adapter?.dispose();
    Object.assign(globalThis, saved);
  }
});
