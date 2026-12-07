import { ShotAudio } from '../systems/ShotAudio.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import { HoleDebugView } from '../scenes/HoleDebugView.js';
import { spinEnergy } from '../physics/SpinContact.js';
import { TerrainDebugView } from '../scenes/TerrainDebugView.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import { createGolfScene } from '../scenes/GolfScene.js';
import { CameraSystem } from '../systems/CameraSystem.js';
import { GolfGame } from './GolfGame.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { RENDER_CONFIG as R } from '../config/renderConfig.js';
import { BallPresentation } from './BallPresentation.js';
import { powerGaugePosition, timeToPerfect } from '../systems/ShotGauge.js';
import { CollisionDebugView } from '../scenes/CollisionDebugView.js';
import { ShotPrediction, previewCommand } from '../systems/ShotPrediction.js';
import { AimTargetView } from '../scenes/AimTargetView.js';
import { GolferView } from '../scenes/GolferView.js';
import { SpriteGolferView } from '../scenes/SpriteGolferView.js';
import { clubById } from '../config/clubSet.js';
import { GOLFER_VISUAL } from '../config/golferVisual.js';

const activeCanvases = new WeakSet();
const createEngine = canvas => new Engine(canvas, true, { stencil: true });

export class GameEngine {
  constructor(canvas, onUpdate, onDebugUpdate = () => {}, engineFactory = createEngine, onGaugeFrame = () => {}, config = C) {
    this.config = config;
    if (activeCanvases.has(canvas)) throw new Error('This canvas already has an active golf engine.');
    this.canvas = canvas; this.onUpdate = onUpdate; this.keys = new Set(); this.pointerAim = 0; this.disposed = false;
    this.onDebugUpdate = onDebugUpdate;
    this.onGaugeFrame = onGaugeFrame;
    this.audio = new ShotAudio();
    this.debugEnabled = false; this.debugTime = 0; this.debugFrames = 0;
    this.hazardFrameMs = 0;
    this.finishHazardTiming = () => { this.hazardFrameMs += performance.now() - this.hazardStart; };
    this.beginHazardTiming = () => { this.hazardStart = performance.now(); return this.finishHazardTiming; };
    this.holeFrameMs = 0;
    this.finishHoleTiming = () => { this.holeFrameMs += performance.now() - this.holeStart; };
    this.beginHoleTiming = () => { this.holeStart = performance.now(); return this.finishHoleTiming; };
    this.collisionDebugEnabled = false; this.collisionFrameMs = 0;
    this.finishCollisionTiming = () => { this.collisionFrameMs += performance.now() - this.collisionStart; };
    this.beginCollisionTiming = () => { this.collisionStart = performance.now(); return this.finishCollisionTiming; };
    this.engine = engineFactory(canvas);
    activeCanvases.add(canvas);
    try {
      this.world = createGolfScene(this.engine, config);
      this.camera = new CameraSystem(this.world.scene, canvas, config);
      this.game = new GolfGame(config, ball => this.presentation.capture(ball));
      this.predictor = new ShotPrediction(config);
      this.targetView = new AimTargetView(this.world.scene, this.game.terrain, config.ballRadius, this.world.aim);
      this.predictionTime = R.predictionInterval;
      const onLaunch = this.game.shot.onLaunch;
      this.game.shot.onLaunch = (ball, command, number) => {
        onLaunch(ball, command, number);
        // Capture the address before ShotSystem marks the ball moving, even if
        // the visual import is still pending or no preparation frame has run.
        this.golfer?.captureLaunch(ball, command.aimAngle, number, clubById(this.config, command.clubId)?.mode === 'putt' || command.clubId === 'putter');
        this.spriteGolfer?.captureLaunch(ball, command.aimAngle, number);
        this.prediction = this.predictor.predict(ball, command, this.game.wind);
        this.predictionBasis = 'Final shot'; this.predictionKey = null;
        this.camera.setMode('behind', command.aimAngle);
      };
      this.terrainView = new TerrainDebugView(this.world.scene);
      this.holeView = new HoleDebugView(this.world.scene, this.game.physics.hole.data, this.game.terrain);
      this.collisionView = new CollisionDebugView(this.world.scene, this.game.registry);
      this.presentation = new BallPresentation(this.game.ball);
      this.golfer = new GolferView(this.world.scene, this.game.terrain, this.world.shadows, { onStatus:() => { if (!this.disposed) this.publish(); } });
      this.characterMode = '3d';
      this.instrumentation = new SceneInstrumentation(this.world.scene);
      this.inputRoot = canvas.parentElement ?? canvas;
      this.keydown = (event) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target !== canvas && !this.inputRoot.contains?.(event.target)) return;
        if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        if (!['Space', 'KeyA', 'KeyD', 'KeyV', 'Digit0', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) return;
        const inspect = this.camera.mode === 'target' &&
          (['ArrowLeft', 'ArrowRight'].includes(event.code) || event.shiftKey && ['ArrowUp', 'ArrowDown'].includes(event.code));
        if (['ArrowLeft', 'ArrowRight'].includes(event.code) && !inspect) return;
        // A/D works from game HUD buttons; Space retains native button activation.
        if (event.code === 'Space' && event.target !== canvas) return;
        if (this.camera.mode === 'landing' && !['KeyV', 'Digit0'].includes(event.code)) return;
        event.preventDefault();
        if (event.repeat) return;
        if (inspect) { this.keys.add(event.code); return; }
        if (event.code === 'ArrowUp' || event.code === 'ArrowDown') { this.cycleClub(event.code === 'ArrowUp' ? -1 : 1); return; }
        if (['KeyV', 'Digit0'].includes(event.code)) { this.toggleCamera(); return; }
        this.keys.add(event.code);
        if (event.code === 'Space') {
          if (this.game.shot.state === 'IDLE') this.game.shot.setTimingProfile('classic');
          this.pressShot('classic');
        }
      };
      this.keyup = (event) => this.keys.delete(event.code);
      this.blur = () => { this.keys.clear(); this.pointerAim = 0; this.game.shot.cancelGauge(); };
      this.focusout = event => {
        // Safari touch focus changes can omit relatedTarget even between our own
        // controls. Window blur/visibility handle leaving the app; only cancel
        // here when an explicit destination is outside the game.
        if (event.relatedTarget && !this.inputRoot.contains?.(event.relatedTarget)) this.blur();
      };
      window.addEventListener('keydown', this.keydown);
      window.addEventListener('keyup', this.keyup);
      window.addEventListener('blur', this.blur);
      this.inputRoot.addEventListener('focusout', this.focusout);
      this.visibility = () => {
        this.blur(); this.game.runner.reset(); this.presentation.reset(this.game.ball);
        this.golfer?.resetAnimation();
        this.spriteGolfer?.resetAnimation();
        this.debugTime = 0; this.debugFrames = 0;
      };
      document.addEventListener('visibilitychange', this.visibility);
      this.resize = () => {
        const mobile = canvas.clientWidth <= 700;
        this.camera.setMobile(mobile);
        this.engine.setHardwareScalingLevel(mobile ? 1 / Math.min(globalThis.devicePixelRatio || 1, 1.5) : 1);
        this.engine.resize();
      };
      this.resize();
      window.addEventListener('resize', this.resize);
      this.resizeObserver = new ResizeObserver(this.resize); this.resizeObserver.observe(canvas);
      this.hudTime = 0;
      this.renderFrame = () => this.frame();
      this.engine.runRenderLoop(this.renderFrame);
      this.refreshPrediction(true);
      this.publish();
    } catch (error) { this.dispose(); throw error; }
  }
  frame() {
    if (this.disposed) return;
    const frameSeconds = this.engine.getDeltaTime() / 1000;
    const dt = Math.min(frameSeconds, this.config.maxFrameDelta);
    this.collisionFrameMs = 0; this.holeFrameMs = 0; this.hazardFrameMs = 0;
    if (this.game.ball.moving || this.game.ball.holed) this.pointerAim = 0;
    if (!document.hidden) this.game.advance(dt, Math.max(-1, Math.min(1, this.pointerAim + Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')))));
    const { ball, shot } = this.game;
    this.predictionTime += dt;
    if (!document.hidden) this.refreshPrediction();
    if (this.lastRecoveryVersion !== this.game.recoveryVersion) {
      this.presentation.reset(ball);
      if (this.lastRecoveryVersion !== undefined) { this.blur(); this.camera.recover(ball); this.golfer.resetAnimation(); this.spriteGolfer?.resetAnimation(); }
      this.lastRecoveryVersion = this.game.recoveryVersion;
    }
    this.onGaugeFrame(shot.gaugePosition, powerGaugePosition(shot.power, this.config), this.config.gauge.perfectPosition);
    const position = this.presentation.sample(ball, this.game.runner.accumulator / this.config.fixedStep);
    this.world.ball.sync(position);
    this.refreshShadows(position);
    const distance = this.prediction?.distance ?? Math.min(this.game.clubDistances[shot.resolveClub(ball)],
      Math.hypot(this.config.hole.x - ball.position.x, this.config.hole.z - ball.position.z));
    const visiblePrediction = this.camera.mode === 'landing' ? this.inspectionPrediction ?? this.prediction : this.prediction;
    this.targetView.update(ball, shot.aim, visiblePrediction, distance, this.camera.mode, this.game.config.hole, this.predictionBasis);
    this.camera.inspectInput(this.keys, dt);
    this.camera.preparationLift = this.golfer.status === 'ready' || this.spriteGolfer?.status === 'ready' ? GOLFER_VISUAL.preparationLift : 0;
    this.camera.preparationAzimuth = (this.golfer.variant === 'animated' || this.characterMode === '2d') && !ball.moving && !ball.holed
      ? GOLFER_VISUAL.preparationAzimuth * (this.camera.mobile ? .33 : 1) : 0;
    this.camera.update(ball, shot.aim, dt, position, visiblePrediction?.position, distance);
    const putting = clubById(this.config, shot.resolveClub(ball))?.mode === 'putt';
    this.golfer.updateAnimation(document.hidden ? 0 : dt, { state:shot.state, elapsed:shot.elapsed,
      contactTime:timeToPerfect(shot.power, this.config, shot.timingProfile), putting, blocked:ball.holed || Boolean(this.game.hazardRules.pending) });
    this.golfer.sync(ball, shot.aim, this.camera.mode, Boolean(this.game.hazardRules.pending),
      clubById(this.config, shot.resolveClub(ball))?.visualId);
    if (this.spriteGolfer) {
      this.spriteGolfer.updateAnimation(document.hidden ? 0 : dt, { state:shot.state, elapsed:shot.elapsed,
        contactTime:timeToPerfect(shot.power, this.config, shot.timingProfile), putting, blocked:ball.holed || Boolean(this.game.hazardRules.pending) });
      this.spriteGolfer.sync(ball, shot.aim, this.camera.mode, Boolean(this.game.hazardRules.pending));
      this.applyCharacterMode();
    }
    this.terrainView.update(ball, this.game.terrain, this.config.ballRadius);
    this.collisionView.update(this.game.physics.collisions);
    this.holeView.update(this.game.physics.hole);
    this.world.foliageCutaway.target.copyFrom(this.camera.camera.target);
    this.world.foliageCutaway.radius = this.camera.mode === 'behind' ? 5 : 0;
    this.world.scene.render();
    this.hudTime += dt;
    if (this.hudTime >= R.hudInterval) { this.publish(); this.hudTime = 0; }
    if ((this.debugEnabled || this.collisionDebugEnabled) && !document.hidden && frameSeconds > 0) {
      this.debugTime += frameSeconds; this.debugFrames++;
      if (this.debugTime >= R.debugInterval) {
        this.onDebugUpdate({ fps: this.debugFrames / this.debugTime,
          frameMs: this.debugTime * 1000 / this.debugFrames,
          renderMs: this.instrumentation.frameTimeCounter.current,
          drawCalls: this.instrumentation.drawCallsCounter.current,
          meshes: this.world.scene.getActiveMeshes().length,
          triangles: this.world.scene.getActiveIndices() / 3,
          terrain: { height: this.game.terrain.heightAt(ball.position.x, ball.position.z),
            slope: this.game.terrain.slopeAt(ball.position.x, ball.position.z) * 180 / Math.PI,
            surface: this.game.terrain.surfaceAt(ball.position.x, ball.position.z), motion: ball.motionState,
            contact: terrainContact(this.game.terrain, ball.position, this.config.ballRadius) },
          surfacePhysics: { lie: this.game.snapshot().lie, spin: { ...ball.spin },
            spinEnergy: spinEnergy(ball.spin, this.config), material: this.game.terrain.propertiesAt(
              terrainContact(this.game.terrain, ball.position, this.config.ballRadius).point.x,
              terrainContact(this.game.terrain, ball.position, this.config.ballRadius).point.z) },
          hazard: { state: this.game.snapshot().hazard, shotId: this.game.hazardRules.shotId, processingMs: this.hazardFrameMs },
          hole: { data: this.game.physics.hole.data, state: ball.holeState, count: this.game.physics.hole.count,
            last: this.game.physics.hole.last, speed: Math.hypot(ball.velocity.x, ball.velocity.y, ball.velocity.z), processingMs: this.holeFrameMs },
          loops: this.engine.activeRenderLoops.length, collisionMs: this.collisionFrameMs,
          colliders: this.game.registry.enabled.length, collisionCount: this.game.physics.collisions.count,
          lastCollision: this.game.physics.collisions.last, iterationLimitHits: this.game.physics.collisions.limitHits });
        this.debugTime = 0; this.debugFrames = 0;
      }
    }
  }
  refreshShadows(position) {
    // Sun/frustum and every course caster are static. The ball is the only
    // moving course caster. GolferView also invalidates the map while posing.
    const map = this.world.shadows.getShadowMap();
    if (!map) return;
    if (map.refreshRate !== RenderTargetTexture.REFRESHRATE_RENDER_ONCE)
      map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    const previous = this.shadowPosition;
    if (!previous || previous.x !== position.x || previous.y !== position.y || previous.z !== position.z) {
      map.resetRefreshCounter();
      if (!previous) this.shadowPosition = { ...position };
      else Object.assign(previous, position);
    }
  }
  setDebug(enabled) {
    this.debugEnabled = enabled;
    this.terrainView.setEnabled(enabled);
    this.holeView.setEnabled(enabled || this.collisionDebugEnabled);
    this.instrumentation.captureFrameTime = enabled || this.collisionDebugEnabled;
    this.game.physics.collisions.onMeasure = enabled || this.collisionDebugEnabled ? this.beginCollisionTiming : null;
    this.game.hazards.onMeasure = enabled || this.collisionDebugEnabled ? this.beginHazardTiming : null;
    this.game.physics.hole.onMeasure = enabled || this.collisionDebugEnabled ? this.beginHoleTiming : null;
    this.debugTime = 0; this.debugFrames = 0;
  }
  setCollisionDebug(enabled) {
    this.collisionDebugEnabled = enabled;
    this.instrumentation.captureFrameTime = enabled || this.debugEnabled;
    this.game.hazards.onMeasure = enabled || this.debugEnabled ? this.beginHazardTiming : null;
    this.game.physics.hole.onMeasure = enabled || this.debugEnabled ? this.beginHoleTiming : null;
    this.game.physics.collisions.setDebug(enabled);
    this.collisionView.setEnabled(enabled);
    this.holeView.setEnabled(enabled || this.debugEnabled);
    this.game.physics.collisions.onMeasure = enabled || this.debugEnabled ? this.beginCollisionTiming : null;
    this.debugTime = 0; this.debugFrames = 0;
  }
  publish() {
    this.onUpdate({ ...this.game.snapshot(), cameraMode: this.camera.mode, characterMode:this.characterMode ?? '3d',
      soundEnabled:this.audio?.enabled ?? true,
      spriteStatus:this.spriteGolfer?.status ?? 'idle',
      assetWarning:this.characterMode === '2d' ? this.spriteGolfer?.warning ?? null : this.golfer?.warning ?? null,
      inspectionPrediction: this.camera.mode === 'landing' ? this.inspectionPrediction : null,
      prediction: this.prediction ? { ...this.prediction, basis: this.predictionBasis } : null });
  }
  refreshPrediction(force = false) {
    const g = this.game;
    if (g.ball.moving || g.ball.holed) return;
    if (!force && this.predictionTime < R.predictionInterval) return;
    this.predictionTime = 0;
    const command = previewCommand(g);
    const key = JSON.stringify([g.ball.position, command, g.wind]);
    this.predictionBasis = g.shot.state === 'IDLE' ? 'Reference 100% power' :
      g.shot.state === 'POWER' ? 'Current power / centred timing' : 'Locked power / centred timing';
    if (key === this.predictionKey) return;
    this.predictionKey = key;
    this.prediction = this.predictor.predict(g.ball, command, g.wind);
  }
  toggleCamera() {
    if (this.game.ball.moving || this.game.ball.holed) return;
    this.refreshPrediction(true);
    this.camera.setMode(this.camera.mode === 'behind' ? 'target' : 'behind', this.game.shot.aim);
    this.publish(); this.focusCourse();
  }
  pressShot(profile = this.camera.mobile ? 'touch' : 'classic') {
    if (this.camera.mode !== 'behind' || this.game.hazardRules.pending) return;
    this.stopAim(); this.keys.clear();
    if (this.game.shot.state === 'IDLE') this.game.shot.setTimingProfile(profile);
    const before = this.game.shot.state;
    this.game.press();
    const after = this.game.shot.state;
    if (before !== after) this.audio.play(before === 'IDLE' ? 'start' : before === 'POWER' ? 'lock' :
      this.game.snapshot().feedback === 'PERFECT' ? 'perfect' : this.game.snapshot().feedback === 'MISS' ? 'miss' : 'strike');
    this.publish();
  }
  setSoundEnabled(enabled) { this.audio.setEnabled(enabled); this.publish(); }
  previewLanding() {
    if (this.game.ball.moving || this.game.ball.holed || this.game.shot.state !== 'IDLE' || this.game.hazardRules.pending) return;
    this.stopAim(); this.keys.clear();
    if (this.camera.mode === 'landing') this.camera.setMode('behind', this.game.shot.aim);
    else {
      this.refreshPrediction(true);
      this.inspectionPrediction = this.predictor.predict(this.game.ball, previewCommand(this.game), this.game.wind, { includeRoll: true });
      this.camera.setMode('landing', this.game.shot.aim);
    }
    this.publish(); this.focusCourse();
  }
  focusCourse() { this.canvas.focus({ preventScroll: true }); }
  nudgeAim(direction) { this.game.nudgeAim(direction * Math.PI / 36); this.publish(); }
  startAim(direction) {
    if (this.game.ball.moving || this.game.ball.holed) return;
    this.nudgeAim(direction); this.pointerAim = direction;
  }
  stopAim() { this.pointerAim = 0; }
  resetAim() { this.stopAim(); this.game.resetAim(); this.publish(); this.focusCourse(); }
  setSpin(axis, value) { this.game.setSpin(axis, value); this.publish(); }
  setClub(clubId) {
    if (this.game.setClub(clubId)) this.refreshPrediction(true);
    this.publish();
  }
  cycleClub(direction) {
    if (this.game.cycleClub(direction)) this.refreshPrediction(true);
    this.publish();
  }
  setWindEnabled(enabled) { this.game.setWindEnabled(enabled); this.publish(); }
  setCharacterMode(mode) {
    if (this.disposed || !['2d','3d'].includes(mode) || this.config.courseId !== C.courseId || this.config.holeId !== C.holeId) return false;
    if (mode === '2d' && !this.spriteGolfer) {
      this.spriteGolfer = new SpriteGolferView(this.world.scene, this.game.terrain, {
        clubSource:() => this.golfer.club, shadows:this.world.shadows,
        onStatus:() => { if (!this.disposed) { this.applyCharacterMode(); this.publish(); } },
      });
      // Create at the current pose, even when switching during a live shot.
      this.spriteGolfer.sync(this.game.ball, this.game.shot.aim, this.camera.mode);
      if (this.golfer.launchRecord && (this.game.ball.moving || this.golfer.animation?.following)) {
        this.spriteGolfer.position.copyFrom(this.golfer.root.position);
        this.spriteGolfer.position.y = this.game.terrain.heightAt(this.spriteGolfer.position.x,this.spriteGolfer.position.z);
        this.spriteGolfer.root.position.copyFrom(this.spriteGolfer.position);
        this.spriteGolfer.aim = this.golfer.aim;
        this.spriteGolfer.right.copyFrom(this.golfer.right); this.spriteGolfer.forward.copyFrom(this.golfer.forward);
        const n = this.game.terrain.normalAt(this.spriteGolfer.position.x,this.spriteGolfer.position.z);
        this.spriteGolfer.up.set(n.x,n.y,n.z).normalize();
        const last=this.game.hazardRules.lastShot?.position;
        if (last) this.spriteGolfer.addressBall.set(last.x,last.y,last.z);
        this.spriteGolfer.updateContactShadow();
      }
      if (this.golfer.animation) {
        const source=this.golfer.animation, target=this.spriteGolfer.animation;
        for (const key of ['following','launchId','state','idleTime','address','back','postTime','freshLaunch','phase','seconds'])
          target[key]=source[key];
        target.prep=source.prep && {...source.prep};
        this.spriteGolfer.launchId=source.launchId;
      } else if (this.golfer.launchRecord && this.game.ball.moving) {
        this.spriteGolfer.animation.launch(this.golfer.launchRecord.id);
        this.spriteGolfer.launchId=this.golfer.launchRecord.id;
        this.spriteGolfer.animation.freshLaunch=false;
        this.spriteGolfer.animation.postTime=this.golfer.launchRecord.age;
        this.spriteGolfer.updateAnimation(0,{state:this.game.shot.state});
      }
    }
    this.characterMode = mode; this.applyCharacterMode(); this.publish(); return true;
  }
  applyCharacterMode() {
    const sprite = this.characterMode === '2d' && this.spriteGolfer?.status === 'ready';
    this.spriteGolfer?.setEnabled(sprite);
    if (this.golfer) this.golfer.root.setEnabled(!sprite && this.golfer.visible !== false && this.golfer.status === 'ready');
    if (this.renderedSprite !== sprite) { this.golfer?.refreshShadow?.(); this.renderedSprite = sprite; }
  }
  reset() {
    this.game.reset(); this.golfer.resetAnimation(); this.spriteGolfer?.resetAnimation(); this.lastRecoveryVersion = this.game.recoveryVersion; this.blur();
    this.presentation.reset(this.game.ball);
    this.camera.reset(); this.predictionKey = null; this.refreshPrediction(true); this.publish(); this.canvas.focus();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.renderFrame) this.engine.stopRenderLoop(this.renderFrame);
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
    window.removeEventListener('blur', this.blur);
    this.inputRoot?.removeEventListener('focusout', this.focusout);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('resize', this.resize);
    this.resizeObserver?.disconnect(); this.keys.clear(); this.audio?.dispose();
    this.spriteGolfer?.dispose(); this.golfer?.dispose(); this.camera?.dispose(); this.targetView?.dispose(); this.instrumentation?.dispose(); this.collisionView?.dispose(); this.terrainView?.dispose(); this.holeView?.dispose();
    this.world?.scene.dispose(); this.engine.dispose();
    activeCanvases.delete(this.canvas);
  }
}
