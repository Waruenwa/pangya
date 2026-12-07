import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { GameEngine } from '../core/GameEngine.js';

test('Safari null focus destinations preserve each touch gauge phase; real external focus still cancels', () => {
  const saved = { window:globalThis.window, document:globalThis.document, ResizeObserver:globalThis.ResizeObserver };
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget(); document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const root = new EventTarget(), button = {}, outside = {};
  let focuses = 0;
  const canvas = Object.assign(new EventTarget(), { clientWidth:393, clientHeight:852, width:393, height:852,
    parentElement:root, focus() { focuses++; } });
  root.contains = target => target === canvas || target === button;
  const engine = new NullEngine(); let adapter;
  const focusout = relatedTarget => {
    const event = new Event('focusout');
    Object.defineProperty(event, 'relatedTarget', { value:relatedTarget }); root.dispatchEvent(event);
  };
  try {
    adapter = new GameEngine(canvas, () => {}, () => {}, () => engine);
    adapter.pressShot(); assert.equal(adapter.game.shot.state,'POWER');
    focusout(null); assert.equal(adapter.game.shot.state,'POWER');
    focusout(button); assert.equal(adapter.game.shot.state,'POWER');
    adapter.game.advance(.3); adapter.pressShot(); assert.equal(adapter.game.shot.state,'ACCURACY');
    focusout(null); assert.equal(adapter.game.shot.state,'ACCURACY');
    adapter.pressShot(); assert.equal(adapter.game.shot.strokes,1);
    assert.equal(focuses,0,'touch shots must not force the canvas focus back from the button');
    adapter.pressShot(); assert.equal(adapter.game.shot.strokes,1,'no extra shot during flight');
    adapter.reset(); adapter.pressShot(); focusout(outside);
    assert.equal(adapter.game.shot.state,'IDLE');
    adapter.pressShot(); window.dispatchEvent(new Event('blur'));
    assert.equal(adapter.game.shot.state,'IDLE');
  } finally { adapter?.dispose(); Object.assign(globalThis,saved); }
});
