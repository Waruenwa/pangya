import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ShotPrediction, previewCommand } from '../systems/ShotPrediction.js';
import { GolfGame } from '../core/GolfGame.js';
import { GOLFER_VISUAL } from '../config/golferVisual.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { LEGACY_CLOVER_CONFIG } from './fixtures/clover-v1.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CameraSystem } from '../systems/CameraSystem.js';
import { GameEngine } from '../core/GameEngine.js';

const close = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const command = (extra = {}) => ({ version: 1, clubId: 'iron', power: 0.8, accuracy: 0,
  aimAngle: 0, spin: { vertical: 0, horizontal: 0 }, ...extra });

for (const fixture of [
  { name: 'full-power calm', input: command({ power: 1 }), wind: { x: 0, z: 0 } },
  { name: 'low-power angled', input: command({ power: 0.25, aimAngle: -0.4 }), wind: { x: 0, z: 0 } },
  { name: 'crosswind and signed spin', input: command({ aimAngle: -0.2, accuracy: 0.3,
    spin: { vertical: -0.6, horizontal: 0.7 } }), wind: { x: 4, z: -2 } },
  { name: 'terrain hill', position: { x: -10, z: 25 }, input: command({ aimAngle: -0.25, power: 0.65 }) },
  { name: 'rock rebound', input: command({ aimAngle: 0.28, power: 0.45 }), wind: { x: 0, z: 0 } },
]) {
  test(`predicted first landing matches live 120-Hz impact within 1e-7 m: ${fixture.name}`, () => {
    const config = fixture.name === 'rock rebound' ? LEGACY_CLOVER_CONFIG : C;
    const g = new GolfGame(config);
    if (fixture.position) {
      Object.assign(g.ball.position, fixture.position);
      g.ball.position.y = g.terrain.heightAt(g.ball.position.x, g.ball.position.z) + C.ballRadius;
    }
    if (fixture.wind) g.wind = fixture.wind;
    const before = g.exportState();
    const predicted = new ShotPrediction(config).predict(g.ball, fixture.input, g.wind);
    assert.deepEqual(g.exportState(), before, 'preview must not mutate any authoritative state');
    assert.equal(predicted?.kind, 'landing');
    let impact;
    g.physics.groundContact = ball => { impact ??= { ...ball.position }; g.physics.resolveGround(ball); };
    assert.equal(g.executeShot(fixture.input), true);
    for (let i = 0; i < 3600 && !impact; i++) g.advance(C.fixedStep);
    assert.ok(impact, 'actual shot must reach terrain');
    for (const axis of ['x', 'y', 'z']) close(predicted.position[axis], impact[axis]);
    if (fixture.name === 'rock rebound') assert.ok(g.physics.collisions.count > 0, 'fixture must hit the rock before first landing');
    const atImpact = { ...impact };
    for (let i = 0; i < 7200 && g.ball.moving; i++) g.advance(C.fixedStep);
    assert.ok(Math.hypot(g.ball.position.x - atImpact.x, g.ball.position.z - atImpact.z) > 0.01,
      'first landing must be distinct from final resting position');
  });
}

test('preview follows aim, power, loft/speed config, lie, wind and spin; outputs are detached', () => {
  const g = new GolfGame(), predictor = new ShotPrediction(C), base = command();
  g.physics.collisions.count = 7; g.physics.hole.count = 3;
  const a = predictor.predict(g.ball, base, { x: 0, z: 0 });
  const turned = predictor.predict(g.ball, command({ aimAngle: -0.4 }), { x: 0, z: 0 });
  assert.ok(turned.position.x < a.position.x - 1);
  assert.ok(predictor.predict(g.ball, command({ power: 0.4 }), { x: 0, z: 0 }).distance < a.distance);
  assert.ok(predictor.predict(g.ball, base, { x: 4, z: 0 }).position.x > a.position.x + 1);
  assert.notDeepEqual(predictor.predict(g.ball, command({ spin: { vertical: 0.5, horizontal: 0.7 } }), { x: 0, z: 0 }).position, a.position);
  assert.notEqual(new ShotPrediction({ ...C, loft: 0.4, maxShotSpeed: 24 }).predict(g.ball, base, { x: 0, z: 0 }).distance, a.distance);
  const rough = structuredClone(g.ball); rough.position.x = 45;
  rough.position.y = g.terrain.heightAt(45, rough.position.z) + C.ballRadius;
  assert.ok(predictor.predict(rough, base, { x: 0, z: 0 }).distance < a.distance);
  a.position.x = 999;
  assert.notEqual(predictor.predict(g.ball, base, { x: 0, z: 0 }).position.x, 999);
  assert.equal(g.physics.collisions.count, 7); assert.equal(g.physics.hole.count, 3);
});

test('reference/locked power uses centred timing; final shot prediction uses actual accuracy', () => {
  const g = new GolfGame();
  assert.equal(previewCommand(g).power, 1);
  g.press(); g.advance(0.1); assert.equal(previewCommand(g).power, g.shot.power);
  g.press(); const power = g.shot.power; g.advance(0.02);
  assert.equal(previewCommand(g).power, power); assert.equal(previewCommand(g).accuracy, 0);
  assert.notEqual(g.shot.command(g.ball).accuracy, 0);
});

test('locked putt preview retains the launch command conversion from the linear gauge', () => {
  const game = new GolfGame();
  const { x, z } = C.hole;
  const greenZ = z - 5;
  Object.assign(game.ball.position, { x, z: greenZ, y: game.terrain.heightAt(x, greenZ) + C.ballRadius });
  game.press();
  game.advance(.1);
  game.press();
  const preview = previewCommand(game);
  assert.equal(preview.clubId, 'PT');
  assert.equal(preview.power, game.shot.command(game.ball).power);
  assert.notEqual(preview.power, game.shot.power);
  assert.equal(preview.accuracy, 0);
});

test('rollout OB reports its entry separately from a playable first landing', () => {
  const config = { ...C, hazards: { ...C.hazards, boundary: { ...C.hazards.boundary, maxZ: 165 } } };
  const game = new GolfGame(config);
  const predictor = new ShotPrediction(config);
  const input = command({ version: 2, clubSetId: C.clubSet.id, clubId: '1W', power: .55, aimAngle: .17 });
  const calm = { x: 0, z: 0 };
  const carry = predictor.predict(game.ball, input, calm);
  const rollout = predictor.predict(game.ball, input, calm, { includeRoll: true });
  assert.equal(carry.kind, 'landing');
  assert.equal(rollout.kind, 'out-of-bounds');
  assert.deepEqual(rollout.firstLanding, carry.position);
  assert.ok(rollout.distance > carry.distance);
  assert.equal(rollout.total, undefined);
});

test('water and OB previews report hazard entry; putts report roll end instead of a fake landing', () => {
  const g = new GolfGame(); g.wind = { x: 0, z: 0 };
  const predictor = new ShotPrediction(C);
  assert.equal(predictor.predict(g.ball, command({ power: 0.35, aimAngle: 116.3 * Math.PI / 180 }), g.wind)?.kind, 'water');
  assert.equal(predictor.predict(g.ball, command({ version: 2, clubSetId: C.clubSet.id, clubId: '1W', power: 1, aimAngle: Math.PI / 2 }), g.wind)?.kind, 'out-of-bounds');
  const greenZ = C.hole.z - 5;
  Object.assign(g.ball.position, { x: C.hole.x, z: greenZ });
  g.ball.position.y = g.terrain.heightAt(C.hole.x, greenZ) + C.ballRadius;
  const putt = command({ clubId: 'putter', power: 0.3, aimAngle: -0.8 });
  const predicted = predictor.predict(g.ball, putt, g.wind);
  assert.equal(predicted?.kind, 'roll');
  g.executeShot(putt);
  for (let i = 0; i < 7200 && g.ball.moving; i++) g.advance(C.fixedStep);
  for (const axis of ['x', 'y', 'z']) close(predicted.position[axis], g.ball.position[axis]);
});

test('prediction returns unavailable on bounded timeout instead of inventing a target', () => {
  const config = { ...C, hazards: { ...C.hazards, safety: { ...C.hazards.safety, maxShotSeconds: 0.01 } } };
  const g = new GolfGame(config);
  assert.equal(new ShotPrediction(config).predict(g.ball, command(), g.wind), null);
});

const canvasStub = () => Object.assign(new EventTarget(), {
  width: 800, height: 600, clientWidth: 800, clientHeight: 600, focus() {},
});

test('camera boom shortens before a supported static obstacle without touching gameplay', () => {
  const config = { ...C, obstacles: [{ id: 'camera-rock', type: 'rock', shape: 'sphere',
    position: { x: 0, y: 2, z: -8 }, radius: 2, restitution: 0.2, friction: 0.5, collisionEnabled: true }] };
  const engine = new NullEngine(), scene = new Scene(engine), camera = new CameraSystem(scene, canvasStub(), config);
  try {
    const before = camera.camera.radius;
    camera.camera.onAfterCheckInputsObservable.notifyObservers(camera.camera);
    assert.ok(camera.camera.radius < before - 1);
    assert.ok(camera.camera.radius > 0);
    assert.equal(camera.mode, 'behind');
  } finally { camera.dispose(); scene.dispose(); engine.dispose(); }
});

test('behind-ball camera follows heading smoothly; target/return preserves aim and shot in every gauge phase', () => {
  const engine = new NullEngine(), scene = new Scene(engine), canvas = canvasStub();
  const camera = new CameraSystem(scene, canvas), g = new GolfGame();
  try {
    for (const phase of ['IDLE', 'POWER', 'ACCURACY']) {
      g.shot.state = phase; g.nudgeAim(0.4);
      const state = g.exportState(), target = { x: -15, y: 1, z: 35 };
      camera.setMode('target', g.shot.aim);
      const before = camera.camera.target.clone();
      camera.update(g.ball, g.shot.aim, 1 / 60, g.ball.position, target, 40);
      assert.ok(camera.camera.target.z > before.z && camera.camera.target.z < target.z);
      for (let i = 0; i < 180; i++) camera.update(g.ball, g.shot.aim, 1 / 60, g.ball.position, target, 40);
      assert.ok(Math.hypot(camera.camera.target.x-target.x,camera.camera.target.z-target.z)<40);
      assert.ok(camera.camera.beta < .11); assert.ok(camera.camera.radius <= 58);
      camera.setMode('behind', g.shot.aim);
      for (let i = 0; i < 180; i++) camera.update(g.ball, g.shot.aim, 1 / 60);
      close(camera.camera.target.z, g.ball.position.z, 1e-6);
      close(camera.camera.alpha, -Math.PI / 2 - g.shot.aim, 0.002);
      assert.deepEqual(g.exportState(), state);
    }
    camera.setMode('target', g.shot.aim);
    for (let i = 0; i < 180; i++) camera.update(g.ball, g.shot.aim, 1 / 60, g.ball.position, null, 42);
    assert.ok(Math.hypot(camera.camera.target.x-g.ball.position.x,camera.camera.target.z-g.ball.position.z)<30);
    const state=g.exportState(); camera.onPointer(); camera.camera.target.x+=5;
    const panX=camera.camera.target.x;
    for(let i=0;i<60;i++)camera.update(g.ball,g.shot.aim,1/60);
    close(camera.camera.target.x,panX); assert.deepEqual(g.exportState(),state);
    g.ball.moving = true; camera.update(g.ball, g.shot.aim, 1 / 60);
    assert.equal(camera.mode, 'behind');
    camera.reset(); assert.equal(camera.mode, 'behind');
  } finally { camera.dispose(); scene.dispose(); engine.dispose(); }
});

test('real adapter caches preview, reuses mesh/loop, recomputes final command and hides guides during flight', () => {
  const saved = { window: globalThis.window, document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget(); document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const engine = new NullEngine(); let adapter;
  try {
    adapter = new GameEngine(canvasStub(), () => {}, () => {}, () => engine);
    engine.getDeltaTime = () => 1000 / 60;
    adapter.frame(); const preview = adapter.prediction, mesh = adapter.targetView.mesh;
    for (let i = 0; i < 20; i++) adapter.frame();
    assert.strictEqual(adapter.prediction, preview); assert.strictEqual(adapter.targetView.mesh, mesh);
    assert.equal(engine.activeRenderLoops.length, 1);
    adapter.toggleCamera(); adapter.game.nudgeAim(-0.2); adapter.refreshPrediction(true);
    assert.notDeepEqual(adapter.prediction.position, preview.position);
    const before = adapter.game.exportState();
    adapter.toggleCamera(); assert.deepEqual(adapter.game.exportState(), before);
    adapter.toggleCamera(); adapter.game.press(); adapter.game.advance(0.1); adapter.game.press();
    const expected = adapter.predictor.predict(adapter.game.ball, adapter.game.shot.command(adapter.game.ball), adapter.game.wind);
    adapter.game.press(); assert.equal(adapter.predictionBasis, 'Final shot'); assert.deepEqual(adapter.prediction, expected);
    assert.equal(adapter.camera.mode, 'behind'); adapter.frame();
    assert.equal(mesh.isEnabled(), false); assert.equal(adapter.world.aim.isEnabled(), false);
    adapter.reset(); assert.equal(adapter.camera.mode, 'behind'); assert.equal(adapter.predictionBasis, 'Reference 100% power');
  } finally { adapter?.dispose(); Object.assign(globalThis, saved); }
});


test('landing inspection stays close for Driver and short putts; manual inspection resets on return and aim change',()=>{
 const engine=new NullEngine(),scene=new Scene(engine),camera=new CameraSystem(scene,canvasStub()),g=new GolfGame();
 try {
  const before=g.exportState();camera.setMode('target',0);
  for(let i=0;i<180;i++)camera.update(g.ball,0,1/60,g.ball.position,{x:4,y:1,z:140},140);
  assert.ok(camera.camera.radius<49);assert.ok(Math.hypot(camera.camera.target.x-4,camera.camera.target.z-140)<15);
  camera.inspectInput(new Set(['ArrowRight']),.5);const pan=camera.camera.target.x;
  camera.update(g.ball,0,1/60,g.ball.position,{x:4,y:1,z:140},140);assert.equal(camera.camera.target.x,pan);
  assert.deepEqual(g.exportState(),before);
  camera.setMode('behind',0);assert.equal(camera.overviewManual,false);
  camera.setMode('target',0);camera.onPointer();assert.equal(camera.overviewManual,true);
  camera.update(g.ball,.2,1/60,g.ball.position,{x:20,y:1,z:90},90);assert.equal(camera.overviewManual,false);
  camera.reset();assert.equal(camera.overviewManual,false);
  camera.setMode('target',0);for(let i=0;i<180;i++)camera.update(g.ball,0,1/60,g.ball.position,{x:0,y:1,z:5},5);
  assert.ok(camera.camera.radius<17);assert.ok(camera.camera.target.z>2&&camera.camera.target.z<3);
 }finally{camera.dispose();scene.dispose();engine.dispose();}
});

test('detailed preview simulates through rest, preserves first contact and never mutates the live game', () => {
  const g = new GolfGame(), predictor = new ShotPrediction(C);
  g.wind = { x: 0, z: 0 };
  const input = command({ power: 0.45, aimAngle: -0.2 });
  const before = g.exportState();
  const first = predictor.predict(g.ball, input, g.wind);
  const detail = predictor.predict(g.ball, input, g.wind, { includeRoll: true });
  assert.deepEqual(g.exportState(), before);
  assert.deepEqual(detail.position, first.position);
  close(detail.carry, first.distance);
  g.executeShot(input);
  for (let i = 0; i < 7200 && g.ball.moving; i++) g.advance(C.fixedStep);
  assert.equal(g.ball.moving, false);
  for (const axis of ['x', 'y', 'z']) close(detail.endPosition[axis], g.ball.position[axis]);
  close(detail.total, Math.hypot(g.ball.position.x - before.ball.position.x, g.ball.position.z - before.ball.position.z));
  close(detail.carry + detail.roll, detail.total);
});

test('mobile landing camera returns to the saved orbit and never changes game state', () => {
  const engine = new NullEngine(), scene = new Scene(engine), camera = new CameraSystem(scene, canvasStub()), g = new GolfGame();
  try {
    camera.setMobile(true);
    camera.preparationLift = 2.8; camera.preparationAzimuth = .36;
    for (let i = 0; i < 180; i++) camera.update(g.ball, g.shot.aim, 1 / 60);
    camera.camera.alpha += .4;
    const orbit = { alpha:camera.camera.alpha, beta:camera.camera.beta, radius:camera.camera.radius };
    const before = g.exportState(), target = { x:C.hole.x+8, y:1, z:C.hole.z+20 };
    camera.setMode('landing', g.shot.aim);
    for (let i = 0; i < 180; i++) camera.update(g.ball, g.shot.aim, 1 / 60, g.ball.position, target, 90);
    // Follow the carry even within 38 m of the cup, preserving the range along the aim line.
    const aim = g.shot.aim;
    close((camera.camera.target.z - target.z) * Math.cos(aim) +
      (camera.camera.target.x - target.x) * Math.sin(aim), 0, 1e-4);
    close(camera.camera.radius, 20, 1e-4);
    assert.ok(Math.abs(camera.camera.beta - .08) < .002);
    camera.setMode('behind', g.shot.aim);
    for (let i = 0; i < 180; i++) camera.update(g.ball, g.shot.aim, 1 / 60);
    for (const key of ['alpha','beta','radius']) close(camera.camera[key], orbit[key], .01);
    assert.deepEqual(g.exportState(), before);
    camera.reset(); assert.equal(camera.camera.radius,23);
    camera.setMobile(false); assert.equal(camera.camera.radius,C.cameraRadius);
  } finally { camera.dispose(); scene.dispose(); engine.dispose(); }
});

test('touch adapter uses the existing three-press gauge and rejects shots during inspection or flight', () => {
  const saved = { window:globalThis.window, document:globalThis.document, ResizeObserver:globalThis.ResizeObserver };
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget(); document.hidden = false;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const engine = new NullEngine(); let adapter;
  try {
    adapter = new GameEngine(canvasStub(), () => {}, () => {}, () => engine);
    const before = adapter.game.exportState();
    adapter.previewLanding(); assert.equal(adapter.camera.mode,'landing');
    adapter.pressShot(); assert.deepEqual(adapter.game.exportState(),before);
    adapter.previewLanding(); assert.equal(adapter.camera.mode,'behind');
    adapter.pressShot(); assert.equal(adapter.game.shot.state,'POWER');
    adapter.game.advance(.2);
    adapter.previewLanding(); assert.equal(adapter.camera.mode,'behind');
    adapter.pressShot(); assert.equal(adapter.game.shot.state,'ACCURACY');
    adapter.pressShot(); assert.equal(adapter.game.shot.strokes,1);
    const inFlight = adapter.game.exportState();
    adapter.pressShot(); assert.deepEqual(adapter.game.exportState(),inFlight);
  } finally { adapter?.dispose(); Object.assign(globalThis,saved); }
});

test('ROI looks down the fairway, restores inspection and releases the orbit on launch', () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  const camera = new CameraSystem(scene, canvasStub()), game = new GolfGame();
  const aim = .24, c = camera.camera;
  const settle = () => {
    for (let i = 0; i < 120; i++) camera.update(game.ball, aim, 1/60, game.ball.position, C.hole, 120);
  };
  try {
    for (const mobile of [false, true]) {
      camera.setMobile(mobile);
      camera.reset();
      const profile = GOLFER_VISUAL.addressCamera[mobile ? 'mobile' : 'desktop'];
      const radius = c.radius, beta = c.beta;
      camera.setAddressCamera(profile);
      settle();
      close(c.alpha, -Math.PI/2 - aim, .002);
      close(c.beta, profile.beta);
      close(c.radius, profile.radius);
      assert.ok(c.radius < radius && c.beta > beta);
      c.radius += .75;
      camera.setMode('landing', aim);
      settle();
      camera.setMode('behind', aim);
      settle();
      close(c.radius, profile.radius + .75);
      game.ball.moving = true;
      camera.setAddressCamera(null);
      settle();
      close(c.alpha, -Math.PI/2 - aim, .002);
      close(c.radius, radius);
      close(c.beta, beta);
      game.ball.moving = false;
      camera.putting = true;
      settle();
      close(c.radius, mobile ? 13.4 : 13);
      close(c.alpha, -Math.PI/2 - aim + .04, .002);
    }
  } finally { camera.dispose(); scene.dispose(); engine.dispose(); }
});

test('ROI swing camera keeps the opening drive in frame through the transition to flight', () => {
  for (const [width, height, mode] of [[412, 892, 'portrait'], [500, 625, 'mobile'], [1280, 800, 'desktop']]) {
    const engine = new NullEngine({ renderWidth:width, renderHeight:height });
    const scene = new Scene(engine);
    const camera = new CameraSystem(scene, Object.assign(canvasStub(), { width, height }));
    camera.setMobile(mode !== 'desktop');
    const view = camera.camera, viewport = view.viewport.toGlobal(width, height);
    const project = point => Vector3.Project(point, Matrix.Identity(), scene.getTransformMatrix(), viewport);
    try {
      for (const power of [.3, .6, .9, 1]) {
        const game = new GolfGame();
        game.setClub('1W');
        camera.reset();
        camera.setAddressCamera(GOLFER_VISUAL.addressCamera[mode]);
        for (let i = 0; i < 120; i++) camera.update(game.ball, 0, 1/60);
        camera.startSwingView(game.ball.position);
        camera.setAddressCamera(null);
        game.executeShot({ ...previewCommand(game), power, shotType:power >= .8 ? 'tomahawk' : 'normal' });
        for (let i = 1; i <= 60; i++) {
          game.advance(1/60);
          camera.update(game.ball, 0, 1/60);
          view.getViewMatrix(true);
          scene.updateTransformMatrix(true);
          close(view.alpha, -Math.PI/2, .002);
          const { x, y, z } = game.ball.position;
          const p = project(new Vector3(x, y, z));
          assert.ok(p.x > 0 && p.x < width && p.y > 0 && p.y < height && p.z > 0 && p.z < 1,
            mode + ' power ' + power + ' frame ' + i);
          if (i === 16) {
            // Approximate head position at the first tee during follow-through.
            const head = project(new Vector3(-2.3, 4.3, 0));
            assert.ok(head.x > .1 * width && head.y < .8 * height);
          }
        }
      }
    } finally { scene.dispose(); engine.dispose(); }
  }
});

test('manual portrait orbit eases back after launch and resets on the next lie', () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  const camera = new CameraSystem(scene, canvasStub()), game = new GolfGame();
  const c = camera.camera, profile = GOLFER_VISUAL.addressCamera.portrait;
  try {
    camera.setMobile(true);
    camera.setAddressCamera(profile);
    for (let i = 0; i < 90; i++) camera.update(game.ball, 0, 1/60);
    const manual = -Math.PI/2 + 1.02;
    c.alpha = manual;
    camera.startSwingView(game.ball.position);
    camera.setAddressCamera(null);
    game.ball.moving = true;
    camera.update(game.ball, 0, 1/30);
    close(c.alpha, manual, .01);
    for (let i = 0; i < 45; i++) camera.update(game.ball, 0, 1/30);
    close(c.alpha, -Math.PI/2);
    game.ball.moving = false;
    camera.setAddressCamera(profile);
    for (let i = 0; i < 90; i++) camera.update(game.ball, -.24, 1/60);
    close(c.alpha, -Math.PI/2 + .24, .002);
    close(c.radius, profile.radius);
  } finally { scene.dispose(); engine.dispose(); }
});

test('portrait putting reserves headroom and widens the frame on a tall phone', () => {
  for (const [width, height] of [[503, 628], [390, 844]]) {
    const engine = new NullEngine({ renderWidth:width, renderHeight:height });
    const scene = new Scene(engine);
    const camera = new CameraSystem(scene, canvasStub()), game = new GolfGame();
    try {
      camera.setMobile(true);
      camera.putting = true;
      for (let i = 0; i < 120; i++) camera.update(game.ball, 0, 1/60);
      assert.ok(camera.camera.radius >= 16);
      assert.ok(camera.camera.radius * width / height >= 8.59);
      assert.ok(camera.camera.beta < 1.2);
    } finally { camera.dispose(); scene.dispose(); engine.dispose(); }
  }
});
