import { gaugePowerPeriod, gaugeSettleSeconds } from '../systems/ShotTiming.js';
import { ShotAudio } from '../systems/ShotAudio.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import { HoleDebugView } from '../scenes/HoleDebugView.js';
import { spinEnergy } from '../physics/SpinContact.js';
import { TerrainDebugView } from '../scenes/TerrainDebugView.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import '@babylonjs/core/Culling/ray.js';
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
import { GreenGridView } from '../scenes/GreenGridView.js';
import { PangyaHitVFX, isPangyaHit } from '../systems/PangyaHitVFX.js';
import { PowerSpinVFX } from '../systems/PowerSpinVFX.js';
import { TomahawkVFX, isTomahawkShot } from '../systems/TomahawkVFX.js';
import { FullSwingGolferView } from '../scenes/FullSwingGolferView.js';
import { SpriteGolferView } from '../scenes/SpriteGolferView.js';
import { clubById, launchProperties, PUTT_RANGES, recommendedChipRange, recommendedPuttRange } from '../config/clubSet.js';
import { GOLFER_VISUAL } from '../config/golferVisual.js';

const activeCanvases = new WeakSet();
const createEngine = canvas => new Engine(canvas, true, { stencil: true });

export class GameEngine {
  constructor(canvas, onUpdate, onDebugUpdate = () => {}, engineFactory = createEngine, onGaugeFrame = () => {}, config = C) {
    this.config = config;
    if (activeCanvases.has(canvas)) throw new Error('This canvas already has an active golf engine.');
    this.canvas = canvas; this.onUpdate = onUpdate; this.keys = new Set(); this.pointerAim = 0; this.pointerHoldDelay = 0; this.disposed = false;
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
      this.game = new GolfGame(config, ball => this.presentation.capture(ball), undefined, { wallClockGauge: true });
      this.predictor = new ShotPrediction(config);
      this.targetView = new AimTargetView(this.world.scene, this.game.terrain, config.ballRadius, this.world.aim);
      this.targetView.showPinBeacon = this.world.hole.beam.mode !== 'DISABLED';
      this.predictionTime = R.predictionInterval;
      const onLaunch = this.game.shot.onLaunch;
      this.game.shot.onLaunch = (ball, command, number) => {
        onLaunch(ball, command, number);
        const club = clubById(this.config, command.clubId);
        const isPutt = club?.mode === 'putt' || command.clubId === 'putter';
        // Capture the address before ShotSystem marks the ball moving, even if
        // the visual import is still pending or no preparation frame has run.
        this.golfer?.captureLaunch(ball, command.aimAngle, number, isPutt, club?.visualId);
        this.spriteGolfer?.captureLaunch(ball, command.aimAngle, number);
        const pangyaHit = !isPutt && isPangyaHit(command.accuracy, this.config);
        if (isTomahawkShot(command.shotType)) {
          // The launch callback runs before ShotSystem resolves special-shot eligibility.
          this.tomahawkLaunch = { position: { ...ball.position }, pangyaHit };
        } else if (pangyaHit) {
          this.world.ball.sync(ball.position, ball, 0);
          this.pangyaVfx?.triggerPangyaHit(ball.position, this.world.ball);
        } else {
          this.pangyaVfx?.clearActiveEffects();
        }
        this.prediction = this.predictor.predict(ball, command, this.game.wind);
        this.predictionBasis = 'Final shot'; this.predictionKey = null;
        this.marker = null; this.caliperPower = null;
        this.camera.setMode('behind', command.aimAngle);
        if (!isPutt && this.characterMode === '3d' && this.golfer?.swingAxis) this.camera.startSwingView(ball.position);
      };
      this.terrainView = new TerrainDebugView(this.world.scene);
      this.holeView = new HoleDebugView(this.world.scene, this.game.physics.hole.data, this.game.terrain);
      this.collisionView = new CollisionDebugView(this.world.scene, this.game.registry);
      this.greenGridView = new GreenGridView(this.world.scene, this.game.terrain, config);
      this.pangyaVfx = new PangyaHitVFX(this.world.scene);
      this.tomahawkVfx = new TomahawkVFX(this.world.scene, (x,z) => this.game.terrain.heightAt(x,z));
      this.powerSpinVfx = new PowerSpinVFX(this.world.scene, this.game.terrain);
      this.presentation = new BallPresentation(this.game.ball);
      this.golfer = new FullSwingGolferView(this.world.scene, this.game.terrain, this.world.shadows, { characterUrl:GOLFER_VISUAL.roiUrl, fallbackUrl:GOLFER_VISUAL.url, onStatus:() => { if (!this.disposed) this.publish(); } });
      this.characterMode = '3d';
      this.instrumentation = new SceneInstrumentation(this.world.scene);
      this.inputRoot = canvas.parentElement ?? canvas;
      this.keydown = (event) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target !== canvas && !this.inputRoot.contains?.(event.target)) return;
        if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        if (!['Space', 'KeyA', 'KeyD', 'KeyV', 'Digit0', 'KeyZ', 'KeyX', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) return;
        if (event.code === 'KeyZ' || event.code === 'KeyX') {
          event.preventDefault();
          this.nudgeCaliper(event.code === 'KeyZ' ? -0.025 : 0.025);
          return;
        }
        const inspect = this.camera.mode === 'target' &&
          (['ArrowLeft', 'ArrowRight'].includes(event.code) || event.shiftKey && ['ArrowUp', 'ArrowDown'].includes(event.code));
        if (['ArrowLeft', 'ArrowRight'].includes(event.code) && !inspect) return;
        if (event.code === 'Space') {
          // Preserve keyboard activation on focused interface controls.
          if (event.target !== canvas) return;
          event.preventDefault();
          if (this.inputRoot.querySelector?.('[data-shot-settings-open="true"]')) return;
        }
        if (this.camera.mode === 'landing' && !['KeyV', 'Digit0', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown'].includes(event.code)) return;
        event.preventDefault();
        if (event.repeat) return;
        if (inspect) { this.keys.add(event.code); return; }
        if (event.code === 'ArrowUp' || event.code === 'ArrowDown') { this.cycleClub(event.code === 'ArrowUp' ? -1 : 1); return; }
        if (['KeyV', 'Digit0'].includes(event.code)) { this.toggleCamera(); return; }
        this.keys.add(event.code);
        if (event.code === 'Space') {
          // Match the compact HUD's shot timing when the canvas has keyboard focus.
          const compact = window.matchMedia?.('(max-width: 700px), (any-pointer: coarse)')?.matches ?? this.camera.mobile;
          this.pressShot(compact ? 'touch' : 'classic');
        }
      };
      this.zoomPanDir = 0;
      this.marker = null;
      this.caliperPower = null;
      this.zoomPointers = new Map();
      this.zoomGestureAxis = null;
      this.zoomPinchDist = 0;
      this.zoomDidAimDrag = false;
      const canDragAim = () =>
        !this.game.ball.moving &&
        !this.game.ball.holed &&
        (this.camera.mode === 'landing' || (this.camera.mode === 'behind' && this.camera.putting));
      this.onCanvasPointerDown = event => {
        if (!canDragAim()) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        canvas.setPointerCapture?.(event.pointerId);
        this.zoomPointers.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
          startX: event.clientX,
          startY: event.clientY,
        });
        if (this.zoomPointers.size === 1) {
          this.zoomGestureAxis = this.camera.mode === 'behind' ? 'aim' : null;
          this.zoomPinchDist = 0;
          this.zoomDidAimDrag = false;
        } else if (this.zoomPointers.size === 2 && this.camera.mode === 'landing') {
          const pts = [...this.zoomPointers.values()];
          this.zoomPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          this.zoomGestureAxis = 'pinch';
          this.camera.zoomDragging = false;
        }
      };
      this.onCanvasPointerMove = event => {
        if (!canDragAim() || !this.zoomPointers.has(event.pointerId)) return;
        const entry = this.zoomPointers.get(event.pointerId);
        const dx = event.clientX - entry.x;
        const dy = event.clientY - entry.y;
        entry.x = event.clientX;
        entry.y = event.clientY;
        if (this.zoomPointers.size >= 2 && this.camera.mode === 'landing') {
          const pts = [...this.zoomPointers.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (this.zoomPinchDist > 8 && dist > 8) {
            this.camera.zoomByScale(this.zoomPinchDist / dist);
          }
          this.zoomPinchDist = dist;
          return;
        }
        if (!this.zoomGestureAxis) {
          const totalX = Math.abs(entry.x - entry.startX);
          const totalY = Math.abs(entry.y - entry.startY);
          if (Math.hypot(totalX, totalY) < 5) return;
          this.zoomGestureAxis = totalX >= totalY * 0.75 ? 'aim' : 'pan';
        }
        const viewHeight = Math.max(200, canvas.clientHeight || 600);
        const metersPerPixel = (2 * this.camera.camera.radius * Math.tan(this.camera.camera.fov / 2)) / viewHeight;
        if (this.zoomGestureAxis === 'aim') {
          let deltaAim;
          if (this.camera.mode === 'behind') {
            // Smooth fine putting aim drag directly on the green
            deltaAim = (dx / Math.max(240, canvas.clientWidth || 393)) * 0.42;
          } else {
            const camT = this.camera.camera.target;
            const ballPos = this.game.ball.position;
            const targetDist = Math.max(10, Math.hypot(camT.x - ballPos.x, camT.z - ballPos.z));
            deltaAim = (dx * metersPerPixel) / targetDist;
          }
          if (Number.isFinite(deltaAim) && Math.abs(deltaAim) > 0) {
            this.camera.zoomDragging = true;
            this.zoomDidAimDrag = true;
            this.game.nudgeAim(deltaAim);
          }
        } else if (this.zoomGestureAxis === 'pan' && this.camera.mode === 'landing') {
          this.camera.panAlongAim(dy * metersPerPixel, this.game.shot.aim);
        }
      };
      this.onCanvasPointerUp = event => {
        if (!this.zoomPointers.has(event.pointerId)) return;
        this.zoomPointers.delete(event.pointerId);
        if (this.zoomPointers.size < 2) this.zoomPinchDist = 0;
        if (this.zoomPointers.size === 0) {
          const finishedAim = this.zoomDidAimDrag;
          this.zoomGestureAxis = null;
          this.zoomDidAimDrag = false;
          this.camera.zoomDragging = false;
          if (finishedAim) {
            if (this.camera.mode === 'landing') this.refreshPrediction(true, true);
            else if (this.camera.putting) this.refreshPrediction(true);
            this.publish();
          }
        }
      };
      this.onCanvasWheel = event => {
        if (this.camera.mode !== 'landing') return;
        event.preventDefault();
        if (Math.abs(event.deltaY) > 0) this.camera.zoomStep(event.deltaY > 0 ? 1 : -1);
      };
      canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
      canvas.addEventListener('pointermove', this.onCanvasPointerMove);
      canvas.addEventListener('pointerup', this.onCanvasPointerUp);
      canvas.addEventListener('pointercancel', this.onCanvasPointerUp);
      canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
      this.keyup = (event) => this.keys.delete(event.code);
      this.blur = () => {
        this.keys.clear();
        this.pointerAim = 0;
        this.pointerHoldDelay = 0;
        this.zoomPanDir = 0;
        this.zoomPointers.clear();
        this.zoomGestureAxis = null;
        this.zoomPinchDist = 0;
        this.zoomDidAimDrag = false;
        this.camera.zoomDragging = false;
        this.game.shot.cancelGauge();
      };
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
        if (document.hidden) this.audio.setTomahawk(null);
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
    if (this.game.ball.moving || this.game.ball.holed) { this.pointerAim = 0; this.pointerHoldDelay = 0; this.zoomPanDir = 0; }
    if (this.zoomPanDir !== 0 && this.camera.mode === 'landing') {
      this.camera.panAlongAim(this.zoomPanDir * Math.max(18, this.camera.camera.radius * 0.9) * dt, this.game.shot.aim);
    }
    if (this.pointerHoldDelay > 0) this.pointerHoldDelay = Math.max(0, this.pointerHoldDelay - dt);
    const activePointerAim = this.pointerHoldDelay > 0 ? 0 : this.pointerAim;
    const aimScale = this.camera.mode === 'landing' || this.camera.putting ? 0.18 : this.camera.mode === 'target' ? 0.45 : 1;
    const rawAim = Math.max(-1, Math.min(1, activePointerAim * aimScale + Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))));
    if (!document.hidden) {
      this.syncShotClock();
      this.game.advance(dt, rawAim);
    }
    const { ball, shot } = this.game;
    // PangYa dynamic short-game gauge: auto-pick comfortable 10m/20m scale when settling near the hole.
    if (this.wasBallMoving && !ball.moving && !ball.holed && shot.state === 'IDLE') {
      const snap = this.game.snapshot();
      if (snap.putting && shot.puttRange === null) this.game.setPuttRange(recommendedPuttRange(snap.distance));
      else if (snap.clubId === 'SW' && shot.chipRange === null) this.game.setChipRange(recommendedChipRange(snap.distance, snap.lie));
    }
    this.wasBallMoving = ball.moving;
    this.predictionTime += dt;
    if (!document.hidden) this.refreshPrediction();
    if (this.lastRecoveryVersion !== this.game.recoveryVersion) {
      this.presentation.reset(ball);
      this.world.ball.clearTrail?.();
      this.pangyaVfx?.clearActiveEffects();
      this.tomahawkVfx.clear();
      this.powerSpinVfx.clear();
      this.audio.setPowerSpin(null);
      if (this.lastRecoveryVersion !== undefined) { this.blur(); this.camera.recover(ball); this.golfer.resetAnimation(); this.spriteGolfer?.resetAnimation(); }
      this.lastRecoveryVersion = this.game.recoveryVersion;
    }
    if (this.tomahawkLaunch && !document.hidden) {
      const { position, pangyaHit } = this.tomahawkLaunch;
      this.tomahawkLaunch = null;
      if (isTomahawkShot(this.game.ball.shotType)) {
        this.pangyaVfx.clearActiveEffects();
        this.world.ball.sync(position);
        this.world.ball.suppressTrail();
        this.tomahawkVfx.start(this.world.ball.mesh, position, this.game.ball.shotType);
      } else if (pangyaHit) {
        this.world.ball.sync(position);
        this.pangyaVfx.triggerPangyaHit(position, this.world.ball);
      } else {
        this.pangyaVfx.clearActiveEffects();
      }
    }
    this.onGaugeFrame(shot.gaugePosition, powerGaugePosition(shot.power, this.config), this.config.gauge.perfectPosition);
    const position = this.presentation.sample(ball, this.game.runner.accumulator / this.config.fixedStep);
    this.world.ball.sync(position, ball, document.hidden ? 0 : dt);
    this.pangyaVfx?.update(ball, document.hidden ? 0 : dt, Boolean(this.game.hazardRules.pending));
    this.tomahawkVfx.update(ball, document.hidden ? 0 : dt, Boolean(this.game.hazardRules.pending), shot);
    this.audio.setTomahawk(document.hidden ? null : this.tomahawkVfx.phase);
    this.powerSpinVfx.update(ball, document.hidden ? 0 : dt, document.hidden || Boolean(this.game.hazardRules.pending));
    this.audio.setPowerSpin(this.powerSpinVfx.activeMode);
    this.refreshShadows(position);
    const distance = this.prediction?.distance ?? Math.min(this.game.clubDistances[shot.resolveClub(ball)],
      Math.hypot(this.config.hole.x - ball.position.x, this.config.hole.z - ball.position.z));
    const putting = clubById(this.config, shot.resolveClub(ball))?.mode === 'putt';
    const relief = this.game.hazardRules.relief;
    this.targetView.update(relief ? { ...ball, moving: true } : ball, shot.aim, this.prediction, distance,
      this.camera.mode, this.game.config.hole, this.predictionBasis, putting ? this.puttPath : null);
    const onGreenPutt = Boolean(putting && !ball.moving && !ball.holed && this.game.terrain.surfaceAt(ball.position.x, ball.position.z) === 'green');
    // Keep the physical cup visible as the primary putting target.
    if (this.world.hole.flagstickEnabled && this.world.hole.beam.flagVisible) {
      const showFlag = !onGreenPutt;
      if (this.world.pole.isEnabled() !== showFlag) {
        this.world.pole.setEnabled(showFlag);
        this.world.flag.setEnabled(showFlag);
      }
    }
    this.camera.putting = onGreenPutt;
    this.camera.inspectInput(this.keys, dt);
    const compactView = this.canvas.clientWidth < this.canvas.clientHeight * .55 ? 'portrait' : 'mobile';
    const address = this.characterMode === '3d' && this.golfer.swingAxis && !putting && !ball.moving && !ball.holed
      ? GOLFER_VISUAL.addressCamera[this.camera.mobile ? compactView : 'desktop'] : null;
    this.camera.setAddressCamera(address);
    this.camera.preparationLift = this.golfer.status === 'ready' || this.spriteGolfer?.status === 'ready' ? GOLFER_VISUAL.preparationLift : 0;
    this.camera.preparationAzimuth = (this.golfer.variant === 'animated' || this.characterMode === '2d') && !ball.moving && !ball.holed
      ? GOLFER_VISUAL.preparationAzimuth * (this.camera.mobile ? .33 : 1) : 0;
    // The cup cavity is below the terrain mesh used by camera boom collision.
    // Track the surface over the cup while the ball itself continues its fall.
    const trackingCup = ball.holed || ['FALLING_INTO_CUP', 'CAPTURED', 'BEAM_CAPTURE'].includes(ball.holeState);
    const cameraPosition = trackingCup ? {
      x: position.x, z: position.z,
      y: Math.max(position.y, this.game.terrain.heightAt(position.x, position.z) + this.config.ballRadius),
    } : position;
    this.camera.update(ball, shot.aim, dt, cameraPosition, relief?.position ?? this.prediction?.position, distance);
    this.world.beamView.update(ball, onGreenPutt || (ball.putting && ball.moving), document.hidden ? 0 : dt,
      this.camera.camera.position);
    const contactTime = timeToPerfect(shot.power, this.config, shot.impactProfile);
    this.golfer.updateAnimation(document.hidden ? 0 : dt, { state:shot.state, elapsed:shot.elapsed,
      aim:shot.aim, orbit:this.camera.mode === 'behind' ? this.camera.camera.alpha + Math.PI / 2 + shot.aim : 0,
      flightPitch:ball.moving ? Math.atan2(ball.velocity.y, Math.hypot(ball.velocity.x, ball.velocity.z)) : 0,
      powerPeak: gaugePowerPeriod(this.config, shot.timingProfile) / 2, contactTime, putting, blocked:ball.holed || Boolean(this.game.hazardRules.pending) });
    this.golfer.sync(ball, shot.aim, this.camera.mode, Boolean(this.game.hazardRules.pending),
      clubById(this.config, shot.resolveClub(ball))?.visualId);
    if (this.spriteGolfer) {
      this.spriteGolfer.updateAnimation(document.hidden ? 0 : dt, { state:shot.state, elapsed:shot.elapsed,
        contactTime, putting, blocked:ball.holed || Boolean(this.game.hazardRules.pending) });
      this.spriteGolfer.sync(ball, shot.aim, this.camera.mode, Boolean(this.game.hazardRules.pending));
      this.applyCharacterMode();
    }
    this.terrainView.update(ball, this.game.terrain, this.config.ballRadius);
    this.collisionView.update(this.game.physics.collisions);
    this.holeView.update(this.game.physics.hole);
    this.greenGridView?.update(ball, putting, document.hidden ? 0 : dt, this.camera.mode,
      relief?.position ?? this.marker, Boolean(relief?.position));
    this.world.foliageCutaway.target.copyFrom(this.camera.camera.target);
    this.world.foliageCutaway.radius = this.camera.mode === 'behind' ? 5 : 0;
    if (this.world.waterTexture && !document.hidden) {
      this.world.waterTexture.uOffset = (this.world.waterTexture.uOffset + dt * 0.022) % 1;
      this.world.waterTexture.vOffset = (this.world.waterTexture.vOffset + dt * 0.014) % 1;
    }
    this.world.scene.render();
    this.hudTime += dt;
    if (this.hudTime >= R.hudInterval) {
      this.hudTime = 0;
      const digest = this.hudDigest();
      if (digest !== this.lastHudDigest) {
        this.lastHudDigest = digest;
        this.publish();
      }
    }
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
  hudDigest() {
    const g = this.game, s = g.shot, b = g.ball;
    const dist = b.holed ? 0 : Math.hypot(b.position.x - this.config.hole.x, b.position.z - this.config.hole.z);
    const inZone = s.state === 'ACCURACY' && Math.abs(s.accuracy) <= 0.05;
    const activeFeedback = s.state === 'ACCURACY'
      ? (s.elapsed < gaugeSettleSeconds(this.config, s.impactProfile) ? 'L' :
        s.timingProfile === 'touch' ? (inZone ? 'T' : 'W') : Math.round(s.accuracy * 20))
      : s.feedback;
    return [
      s.state, b.moving ? 1 : 0, b.holed ? 1 : 0, s.strokes,
      Math.round(s.power * 100), activeFeedback, inZone ? 1 : 0,
      dist.toFixed(1), Math.round(s.aim * 1000),
      s.clubId, s.shotType, s.puttRange, s.chipRange,
      this.camera.mode, this.camera.zoomFocus, this.characterMode, this.golfer?.status,
      this.marker ? `${this.marker.x.toFixed(1)},${this.marker.z.toFixed(1)}` : '',
      this.caliperPower != null ? Math.round(this.caliperPower * 1000) : '',
      this.predictionKey ?? '', g.hazardRules.noticeTime > 0 ? 1 : 0,
      g.hazardRules.pending ? 1 : 0,
    ].join('|');
  }
  publish() {
    this.lastHudDigest = this.hudDigest();
    const activePred = this.prediction;
    let pinOffset = null;
    if (activePred?.position && this.config.hole && !this.game.ball.holed) {
      const aim = this.game.shot.aim;
      const fx = Math.sin(aim), fz = Math.cos(aim);
      const rx = Math.cos(aim), rz = -Math.sin(aim);
      const dx = activePred.position.x - this.config.hole.x;
      const dz = activePred.position.z - this.config.hole.z;
      const b = this.game.ball.position;
      const refX = b.x + fx * activePred.distance, refZ = b.z + fz * activePred.distance;
      const wx = activePred.position.x - refX, wz = activePred.position.z - refZ;
      pinOffset = {
        lateral: dx * rx + dz * rz,
        depth: dx * fx + dz * fz,
        windLateral: wx * rx + wz * rz,
      };
    }
    const snap = this.game.snapshot();
    let puttingBreak = null;
    if (snap.putting && !this.game.ball.holed && this.config.hole) {
      const b = this.game.ball.position, h = this.config.hole;
      const dist = Math.hypot(h.x - b.x, h.z - b.z);
      if (dist > 0.25) {
        const fx = (h.x - b.x) / dist, fz = (h.z - b.z) / dist;
        const rx = fz, rz = -fx; // World right perpendicular to ball->hole line (+X right, +Z forward)
        let latSum = 0, fwdSum = 0;
        const samples = 6;
        for (let i = 1; i <= samples; i++) {
          const t = i / (samples + 1);
          const n = this.game.terrain.normalAt(b.x + (h.x - b.x) * t, b.z + (h.z - b.z) * t);
          latSum += n.x * rx + n.z * rz;
          fwdSum += n.x * fx + n.z * fz;
        }
        const lat = latSum / samples;
        const fwd = fwdSum / samples;
        const breakChannels = Math.abs(lat) * dist * 2.2;
        puttingBreak = {
          direction: Math.abs(lat) < 0.008 ? 'straight' : lat > 0 ? 'right' : 'left',
          channels: Math.round(breakChannels * 10) / 10,
          grade: Math.abs(fwd) < 0.008 ? 'flat' : fwd > 0 ? 'downhill' : 'uphill',
          lateralSlope: lat,
          forwardSlope: fwd,
        };
      }
    }
    let lieTilt = null;
    if (!snap.putting && !this.game.ball.moving && !this.game.ball.holed && snap.lie?.normal) {
      const aim = this.game.shot.aim;
      const rx = Math.cos(aim), rz = -Math.sin(aim);
      const lat = snap.lie.normal.x * rx + snap.lie.normal.z * rz;
      const deg = (Math.asin(Math.max(-1, Math.min(1, lat))) * 180) / Math.PI;
      if (Math.abs(deg) >= 1.5) {
        lieTilt = { direction: deg > 0 ? 'right' : 'left', degrees: Math.round(Math.abs(deg) * 10) / 10 };
      }
    }
    let aimToPin = null;
    if (this.config.hole && !this.game.ball.holed) {
      const b = this.game.ball.position, h = this.config.hole;
      const pinDist = Math.hypot(h.x - b.x, h.z - b.z);
      if (pinDist > 0.05) {
        const pinAngle = Math.atan2(h.x - b.x, h.z - b.z);
        const deltaRad = Math.atan2(Math.sin(this.game.shot.aim - pinAngle), Math.cos(this.game.shot.aim - pinAngle));
        const degrees = (deltaRad * 180) / Math.PI;
        const lateral = Math.abs(Math.sin(deltaRad) * pinDist);
        const aligned = Math.abs(degrees) < 0.15 || lateral < 0.08;
        aimToPin = {
          aligned,
          direction: aligned ? 'center' : degrees < 0 ? 'left' : 'right',
          degrees: Math.abs(degrees),
          lateral,
        };
      }
    }
    this.onUpdate({ ...snap, cameraMode: this.camera.mode, characterMode:this.characterMode ?? '3d',
      soundEnabled:this.audio?.enabled ?? true,
      sceneLoading: this.golfer?.status === 'loading',
      spriteStatus:this.spriteGolfer?.status ?? 'idle',
      assetWarning:this.characterMode === '2d' ? this.spriteGolfer?.warning ?? null : this.golfer?.warning ?? null,
      inspectionPrediction: this.camera.mode === 'landing' ? this.prediction : null,
      pinOffset,
      aimToPin,
      puttingBreak,
      lieTilt,
      hasMarker: Boolean(this.marker),
      caliperPower: this.caliperPower,
      prediction: this.prediction ? { ...this.prediction, basis: this.predictionBasis, gaugePower: this.predictionGaugePower } : null });
  }
  refreshPrediction(force = false, withRoll = false) {
    const g = this.game;
    if (g.ball.moving || g.ball.holed) return;
    const aiming = this.pointerAim !== 0 || this.camera.zoomDragging || this.keys.has('KeyA') || this.keys.has('KeyD');
    const interval = this.camera.putting && aiming
      ? 1 / 30
      : aiming
        ? 1 / 12
        : R.predictionInterval;
    if (!force && this.predictionTime < interval) return;
    this.predictionTime = 0;
    const command = previewCommand(g);
    const locked = g.shot.state === 'ACCURACY';
    const needRoll = withRoll || !aiming;
    const isPutt = command.clubId === 'putter' || clubById(this.config, command.clubId)?.mode === 'putt';
    // During the sweep, aim can change but preview power stays at the planning value.
    let gaugePower = locked ? g.shot.power : this.caliperPower ?? 1;
    if (isPutt && !locked) {
      const pinDist = Math.hypot(this.config.hole.x - g.ball.position.x, this.config.hole.z - g.ball.position.z);
      const elev = g.terrain.heightAt(this.config.hole.x, this.config.hole.z) - g.terrain.heightAt(g.ball.position.x, g.ball.position.z);
      const adjDist = Math.max(0.25, pinDist + elev * 5);
      const range = command.puttRange ?? 30;
      const frac = Math.min(1, Math.max(0.03, (adjDist / range) * 1.04));
      const props = launchProperties(command, this.config);
      gaugePower = this.caliperPower ?? frac;
      command.power = props && props.maxSpeed > props.minSpeed
        ? Math.min(1, Math.max(0.05, (Math.sqrt(gaugePower) * props.maxSpeed - props.minSpeed) / (props.maxSpeed - props.minSpeed)))
        : Math.min(1, Math.max(0.12, Math.sqrt(gaugePower)));
    } else if (!locked) {
      command.power = gaugePower;
    }
    const key = JSON.stringify([g.ball.position, command, g.wind, needRoll, locked, gaugePower]);
    if (key === this.predictionKey) return;
    this.predictionKey = key;
    this.predictionGaugePower = gaugePower;
    this.predictionBasis = locked ? 'Locked power / centred timing'
      : gaugePower === 1 ? 'Reference 100% power' : 'Preview power / centred timing';
    const forecast = this.predictor.predict(g.ball, command, g.wind, { includeRoll: needRoll });
    // A rollout hazard should never move the first-landing marker to the hazard.
    this.prediction = forecast?.firstLanding ? {
      kind: 'landing', position: forecast.firstLanding, origin: forecast.origin, power: forecast.power,
      distance: Math.hypot(forecast.firstLanding.x - forecast.origin.x, forecast.firstLanding.z - forecast.origin.z),
      contacts: forecast.contacts,
      risk: { kind: forecast.kind, distance: forecast.distance },
    } : forecast;
    this.puttPath = isPutt && this.prediction?.kind === 'roll'
      ? this.predictor.predictPuttPath(g.ball, command, g.wind) : null;
  }
  toggleCamera() {
    if (this.game.ball.moving || this.game.ball.holed) return;
    this.stopAim(); this.stopZoomPan();
    if (this.camera.mode === 'behind') {
      this.camera.setMode('landing', this.game.shot.aim);
      this.refreshPrediction(true, true);
    } else {
      this.camera.setMode('behind', this.game.shot.aim);
      this.refreshPrediction(true);
    }
    this.publish(); this.focusCourse();
  }
  syncShotClock(now = performance.now()) {
    const previous = this.shotClock ?? now;
    this.shotClock = now;
    const shot = this.game.shot;
    if (shot.state === 'POWER' || shot.state === 'ACCURACY') {
      shot.advanceGauge(Math.max(0, now - previous) / 1000);
    }
  }
  pressShot(profile = this.camera.mobile ? 'touch' : 'classic') {
    if (document.hidden || this.camera.mode !== 'behind' || this.game.hazardRules.pending) return;
    const previous = this.game.shot.state;
    this.syncShotClock();
    if (previous !== this.game.shot.state) {
      this.publish();
      return;
    }
    this.stopAim(); this.keys.clear();
    if (this.game.shot.state === 'IDLE') this.game.shot.setTimingProfile(profile);
    const before = this.game.shot.state;
    this.game.press();
    const after = this.game.shot.state;
    if (after === 'ACCURACY' && before === 'POWER') this.refreshPrediction(true, true);
    if (before !== after) this.audio.play(before === 'IDLE' ? 'start' : before === 'POWER' ? 'lock' :
      this.game.snapshot().feedback === 'PERFECT' ? 'perfect' : this.game.snapshot().feedback === 'MISS' ? 'miss' : 'strike');
    this.publish();
  }
  setSoundEnabled(enabled) { this.audio.setEnabled(enabled); this.publish(); }
  requestRelief() {
    this.stopAim(); this.stopZoomPan(); this.keys.clear();
    if (this.game.hazardRules.requestRelief() && this.game.hazardRules.relief.position) {
      this.reliefCameraMode = this.camera.mode;
      this.camera.setMode('landing', this.game.shot.aim);
    }
    this.publish();
  }
  finishRelief(id, confirm) {
    const rules = this.game.hazardRules;
    if (confirm ? rules.confirmRelief(id) : rules.cancelRelief(id)) {
      this.camera.setMode(confirm ? 'behind' : this.reliefCameraMode ?? this.camera.mode, this.game.shot.aim);
      this.reliefCameraMode = null;
      this.focusCourse();
    }
    this.publish();
  }
  previewLanding() {
    if (this.game.ball.moving || this.game.ball.holed || this.game.shot.state !== 'IDLE' || this.game.hazardRules.pending) return;
    this.stopAim(); this.keys.clear();
    if (this.camera.mode === 'landing') this.camera.setMode('behind', this.game.shot.aim);
    else {
      this.camera.setMode('landing', this.game.shot.aim);
      this.refreshPrediction(true, true);
    }
    this.publish(); this.focusCourse();
  }
  focusCourse() { this.canvas.focus({ preventScroll: true }); }
  nudgeAim(direction) {
    const step = this.camera.mode === 'landing' || this.camera.putting ? Math.PI / 360 : this.camera.mode === 'target' ? Math.PI / 120 : Math.PI / 36;
    this.game.nudgeAim(direction * step);
    if (this.camera.mode === 'landing' || this.camera.putting) this.refreshPrediction(true);
    this.publish();
  }
  startAim(direction) {
    if (this.game.ball.moving || this.game.ball.holed) return;
    this.pointerAim = direction;
    this.pointerHoldDelay = 0.14;
    this.nudgeAim(direction);
  }
  stopAim() {
    const wasAiming = this.pointerAim !== 0;
    this.pointerAim = 0;
    this.pointerHoldDelay = 0;
    if (wasAiming && (this.camera.mode === 'landing' || this.camera.putting)) {
      this.refreshPrediction(true, this.camera.mode === 'landing');
      this.publish();
    }
  }
  resetAim() {
    this.stopAim();
    if (this.game.resetAim()) this.refreshPrediction(true);
    this.publish(); this.focusCourse();
  }
  setSpin(axis, value) {
    if (this.game.setSpin(axis, value)) this.refreshPrediction(true);
    this.publish();
  }
  setShotType(type) {
    if (this.game.setShotType(type)) this.refreshPrediction(true);
    this.publish();
  }
  setPuttRange(range) {
    if (this.game.setPuttRange(range)) this.refreshPrediction(true);
    this.publish();
  }
  setChipRange(range) {
    if (this.game.setChipRange(range)) this.refreshPrediction(true);
    this.publish();
  }
  zoomCamera(delta) {
    this.camera.zoomStep(delta);
    this.publish();
  }
  startZoomPan(direction) {
    if (this.camera.mode !== 'landing') return;
    this.zoomPanDir = direction;
    this.camera.panAlongAim(direction * 6, this.game.shot.aim);
  }
  stopZoomPan() {
    this.zoomPanDir = 0;
  }
  panZoomStep(direction) {
    if (this.camera.mode !== 'landing') return;
    this.camera.panAlongAim(direction * 10, this.game.shot.aim);
  }
  focusGreen() {
    if (this.camera.mode !== 'landing') return;
    this.stopZoomPan();
    this.camera.focusGreen();
    this.publish();
  }
  toggleMarker() {
    if (this.game.ball.moving || this.game.ball.holed) return;
    const b = this.game.ball.position;
    const aim = this.game.shot.aim;
    const putting = clubById(this.config, this.game.shot.resolveClub(this.game.ball))?.mode === 'putt';
    const hole = this.config.hole;
    const pinDist = hole ? Math.hypot(hole.x - b.x, hole.z - b.z) : 10;
    const dist = putting ? pinDist : (this.prediction?.distance ?? Math.min(this.game.clubDistances[this.game.shot.resolveClub(this.game.ball)], pinDist));
    const pt = putting
      ? { x: b.x + Math.sin(aim) * dist, z: b.z + Math.cos(aim) * dist }
      : (this.prediction?.position ? { x: this.prediction.position.x, z: this.prediction.position.z } : { x: b.x + Math.sin(aim) * dist, z: b.z + Math.cos(aim) * dist });
    if (this.marker && Math.hypot(this.marker.x - pt.x, this.marker.z - pt.z) < 0.45) {
      this.marker = null;
    } else {
      this.marker = pt;
    }
    this.publish();
  }
  nudgeCaliper(delta) {
    if (this.game.ball.moving || this.game.ball.holed || !Number.isFinite(delta)) return;
    const snap = this.game.snapshot();
    if (this.caliperPower == null) {
      const range = snap.putting ? Math.max(1, snap.puttRange ?? 10) : Math.max(1, snap.clubNominalDistance ?? 100);
      const base = snap.putting
        ? Math.sqrt(Math.max(0.05, Math.min(1, snap.distance / range)))
        : Math.sqrt(Math.max(0.05, Math.min(1, snap.distance / range)));
      this.caliperPower = Math.max(0.05, Math.min(1, base));
    }
    this.caliperPower = Math.max(0.05, Math.min(1, this.caliperPower + delta));
    this.refreshPrediction(true, true);
    this.publish();
  }
  setClub(clubId) {
    if (this.game.setClub(clubId)) this.refreshPrediction(true);
    this.publish();
  }
  cycleClub(direction) {
    // Authentic PangYa green rule: while putting on the green, club up/down cycles PT 10m <-> 20m <-> 30m
    // instead of switching away from PT to SW/irons.
    const snap = this.game.snapshot();
    if (snap.putting && snap.surface === 'green' && !snap.controlsLocked) {
      const idx = PUTT_RANGES.indexOf(snap.puttRange);
      const nextIdx = idx >= 0 ? idx - direction : -1; // direction -1 = longer (up), +1 = shorter (down)
      if (nextIdx >= 0 && nextIdx < PUTT_RANGES.length) {
        if (this.game.setPuttRange(PUTT_RANGES[nextIdx])) this.refreshPrediction(true);
        this.publish();
      }
      return;
    }
    if (this.game.cycleClub(direction)) this.refreshPrediction(true);
    this.publish();
  }
  setWindEnabled(enabled) {
    if (this.game.setWindEnabled(enabled)) this.refreshPrediction(true);
    this.publish();
  }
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
    this.reliefCameraMode = null;
    this.game.reset(); this.golfer.resetAnimation(); this.spriteGolfer?.resetAnimation(); this.lastRecoveryVersion = this.game.recoveryVersion; this.blur();
    this.presentation.reset(this.game.ball);
    this.world.ball.clearTrail?.();
    this.pangyaVfx?.clearActiveEffects();
    this.tomahawkLaunch = null;
    this.audio.setTomahawk(null);
    this.tomahawkVfx.clear();
    this.powerSpinVfx.clear();
    this.audio.setPowerSpin(null);
    this.marker = null; this.caliperPower = null;
    this.camera.reset(); this.predictionKey = null; this.refreshPrediction(true); this.publish(); this.canvas.focus();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.renderFrame) this.engine.stopRenderLoop(this.renderFrame);
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
    this.canvas.removeEventListener('pointerup', this.onCanvasPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onCanvasPointerUp);
    this.canvas.removeEventListener('wheel', this.onCanvasWheel);
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
    window.removeEventListener('blur', this.blur);
    this.inputRoot?.removeEventListener('focusout', this.focusout);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('resize', this.resize);
    this.resizeObserver?.disconnect(); this.keys.clear(); this.audio?.dispose();
    this.tomahawkVfx?.dispose();
    this.powerSpinVfx?.dispose();
    this.world?.ball?.dispose?.();
    this.pangyaVfx?.dispose();
    this.spriteGolfer?.dispose(); this.golfer?.dispose(); this.camera?.dispose(); this.targetView?.dispose(); this.greenGridView?.dispose(); this.instrumentation?.dispose(); this.collisionView?.dispose(); this.terrainView?.dispose(); this.holeView?.dispose();
    this.world?.scene.dispose(); this.engine.dispose();
    activeCanvases.delete(this.canvas);
  }
}
