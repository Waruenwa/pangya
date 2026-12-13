import test from 'node:test';
import assert from 'node:assert/strict';
import { GolfGame } from '../core/GolfGame.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { GameEngine } from '../core/GameEngine.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('aim nudges cover every quadrant and return through a full circle without changing ball state', () => {
  const game = new GolfGame(), before = structuredClone(game.ball);
  for (let i = 0; i < 72; i++) assert.equal(game.nudgeAim(Math.PI / 36), true);
  close(game.shot.aim, 0); assert.deepEqual(game.ball, before);
  game.nudgeAim(-Math.PI / 2); close(game.shot.aim, -Math.PI / 2);
  assert.equal(game.nudgeAim(NaN), false); assert.equal(game.nudgeAim(Infinity), false);
});

test('reset aim points from the current elevated lie to the cup without resetting score or settings', () => {
  const game = new GolfGame(); Object.assign(game.ball.position, { x: -10, y: 3, z: 24 });
  game.shot.strokes = 3; game.setSpin('horizontal', 0.5); game.nudgeAim(2);
  assert.equal(game.resetAim(), true); close(game.shot.aim, Math.atan2(C.hole.x - game.ball.position.x, C.hole.z - game.ball.position.z));
  assert.equal(game.shot.strokes, 3); assert.equal(game.shot.spinSettings.horizontal, 0.5);
  assert.deepEqual(game.ball.position, { x: -10, y: 3, z: 24 });
});

test('aim controls lock during flight and hole completion, retaining the existing gauge phases', () => {
  const game = new GolfGame();game.press();assert.equal(game.nudgeAim(0.1), true);
  game.press();assert.equal(game.nudgeAim(0.1), true);game.press();
  const angle = game.shot.aim; assert.equal(game.nudgeAim(1), false);assert.equal(game.resetAim(), false);
  close(game.shot.aim, angle);game.ball.moving = false;game.ball.holed = true;
  assert.equal(game.nudgeAim(1), false);assert.equal(game.resetAim(), false);
});

test('held aim remains time based across frame rates and launch uses the aim plus existing timing error', () => {
  for (const fps of [30, 60, 144]) {
    const game = new GolfGame();for (let i = 0; i < fps * 10; i++) game.advance(1 / fps, 1);
    close(game.shot.aim, C.aimSpeed * 10);
    const command = { ...game.shot.command(game.ball), power: 0.4, accuracy: 0.25 };
    game.executeShot(command);
    close(Math.atan2(game.ball.heading.x, game.ball.heading.z), Math.atan2(Math.sin(command.aimAngle + 0.25 * C.accuracySpread), Math.cos(command.aimAngle + 0.25 * C.accuracySpread)));
  }
});

test('scoped keyboard and pointer aim survive HUD focus, ignore editors, and clear on blur/dispose', () => {
  const saved = { window: globalThis.window, document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget();globalThis.document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const canvas = new EventTarget(), root = new EventTarget(), button = {}, outside = {};
  Object.assign(canvas, { width: 800, height: 600, clientWidth: 800, clientHeight: 600, focus() {}, parentElement: root });
  root.contains = target => target === canvas || target === button;
  const engine = new NullEngine();let adapter;
  const key = (code, target, extra = {}) => { const event = new Event('keydown', { cancelable: true });
    Object.defineProperties(event, { code: { value: code }, target: { value: target }, ...Object.fromEntries(Object.entries(extra).map(([k,v]) => [k, { value: v }])) });
    window.dispatchEvent(event);return event; };
  try {
    adapter = new GameEngine(canvas, () => {}, () => {}, () => engine);engine.getDeltaTime = () => 1000 / 60;
    assert.equal(key('KeyD', button).defaultPrevented, true);
    for (let i=0;i<60;i++) adapter.frame();close(adapter.game.shot.aim, C.aimSpeed);
    const up = new Event('keyup');Object.defineProperty(up,'code',{value:'KeyD'});window.dispatchEvent(up);
    const angle=adapter.game.shot.aim;adapter.frame();close(adapter.game.shot.aim,angle);
    assert.equal(key('Space',button).defaultPrevented,false);assert.equal(adapter.game.shot.state,'IDLE');
    assert.equal(key('KeyA',outside).defaultPrevented,false);
    button.closest = () => ({});assert.equal(key('KeyA',button).defaultPrevented,false);delete button.closest;
    assert.equal(key('KeyA',button,{ctrlKey:true}).defaultPrevented,false);
    adapter.startAim(-1);adapter.frame();assert.ok(adapter.game.shot.aim<angle);
    window.dispatchEvent(new Event('blur'));assert.equal(adapter.pointerAim,0);assert.equal(adapter.keys.size,0);
    adapter.frame();const still=adapter.game.shot.aim;adapter.frame();close(adapter.game.shot.aim,still);
    let compact = false;
    window.matchMedia = () => ({ matches: compact });
    key('Space', canvas);assert.equal(adapter.game.shot.timingProfile, 'classic');
    compact = true;
    key('Space', canvas);assert.equal(adapter.game.shot.state, 'ACCURACY');
    assert.equal(adapter.game.shot.timingProfile, 'classic', 'resizing preserves a gauge already in progress');
    window.dispatchEvent(new Event('blur'));
    key('Space', canvas);assert.equal(adapter.game.shot.state, 'POWER');
    assert.equal(adapter.game.shot.timingProfile, 'touch');
    adapter.dispose();assert.equal(key('KeyD',button).defaultPrevented,false);
  } finally { adapter?.dispose();Object.assign(globalThis,saved); }
});
