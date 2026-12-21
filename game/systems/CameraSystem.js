import { getTerrainHeight } from '../course/terrainData.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { RENDER_CONFIG as R } from '../config/renderConfig.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { detectCollision } from '../physics/CollisionDetection.js';
import { sweepTerrain } from '../physics/TerrainContact.js';
import { TerrainSystem } from './TerrainSystem.js';

const MAP_RADIUS = 20, GREEN_RADIUS = 12, MIN_RADIUS = 7, MAX_RADIUS = 105;
const blend = (rate, dt) => 1 - Math.exp(-rate * dt);
const smoothStep = t => t * t * (3 - 2 * t);
const shortestAngle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class CameraSystem {
  constructor(scene, canvas, config = C) {
    this.config = config;
    this.obstacles = new ObstacleRegistry(config.obstacles);
    this.terrain = new TerrainSystem(config);
    this.camera = new ArcRotateCamera('golf-camera', -Math.PI / 2, this.config.cameraBeta, this.config.cameraRadius,
      new Vector3(this.config.tee.x, R.targetHeight, this.config.tee.z), scene);
    const c = this.camera;
    c.minZ = R.nearClip; c.maxZ = R.farClip;
    c.lowerBetaLimit = R.minBeta; c.upperBetaLimit = R.maxBeta;
    c.lowerRadiusLimit = R.minRadius; c.upperRadiusLimit = R.maxRadius;
    c.panningSensibility = 0;
    c.wheelDeltaPercentage = 0.015;
    c.inertia = 0.75;
    c.attachControl(canvas, false);
    c.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
    this.wasMoving = false;
    this.returnTime = 0;
    this.returnAlpha = c.alpha;
    this.mode = 'behind';
    this.lastAim = null;
    // An uninitialized azimuth must not start an orbit return during flight.
    this.lastPreparationAzimuth = 0;
    this.behindOrbit = { beta: config.cameraBeta, radius: config.cameraRadius };
    this.overviewManual = false;
    this.zoomRadius = this.mapRadius = MAP_RADIUS;
    this.zoomFocus = 'auto';
    this.zoomAlongOffset = 0;
    this.zoomDragging = false;
    this.lastBallPos = null;
    this.lastLandingPt = null;
    this.putting = false;
    this.wasPutting = false;
    this.onPointer = () => { this.returnTime = 0; if (this.mode === 'target') this.overviewManual = true; };
    this.canvas = canvas;
    canvas.addEventListener('pointerdown', this.onPointer);
    canvas.addEventListener('wheel', this.onPointer, { passive: true });
    // Run after wheel/orbit inertia and before the view matrix is calculated.
    this.inputObserver = c.onAfterCheckInputsObservable.add(() => {
      const height = c.target.y + c.radius * Math.cos(c.beta);
      const x = c.target.x + c.radius * Math.sin(c.beta) * Math.cos(c.alpha);
      const z = c.target.z + c.radius * Math.sin(c.beta) * Math.sin(c.alpha);
      const floor = getTerrainHeight(x, z, this.config.terrain) + R.cameraClearance;
      if (height < floor) {
        c.beta = Math.acos(Math.max(-1, Math.min(1, (floor - c.target.y) / c.radius)));
        c.inertialBetaOffset = 0;
      }
      // Reuse static course collision shapes for the camera boom as well.
      // This only constrains presentation; it never moves the ball or aim.
      const reach = c.radius, sinBeta = Math.sin(c.beta);
      const ray = { x: reach * sinBeta * Math.cos(c.alpha), y: reach * Math.cos(c.beta),
        z: reach * sinBeta * Math.sin(c.alpha) };
      let hit = sweepTerrain(this.terrain, c.target, ray, R.nearClip, 1, 1e-7);
      for (const obstacle of this.obstacles.enabled) {
        const contact = detectCollision(c.target, ray, R.nearClip, obstacle, 1);
        if (contact && (!hit || contact.time < hit.time)) hit = contact;
      }
      if (hit && hit.time > 1e-7) {
        c.radius = Math.max(R.nearClip * 2, reach * hit.time - R.nearClip);
        c.inertialRadiusOffset = 0;
      }
      const finalX = c.target.x + c.radius * Math.sin(c.beta) * Math.cos(c.alpha);
      const finalZ = c.target.z + c.radius * Math.sin(c.beta) * Math.sin(c.alpha);
      const finalFloor = getTerrainHeight(finalX, finalZ, this.config.terrain) + R.cameraClearance;
      if (c.target.y + c.radius * Math.cos(c.beta) < finalFloor) {
        c.beta = Math.acos(Math.max(-1, Math.min(1, (finalFloor - c.target.y) / c.radius)));
        c.inertialBetaOffset = 0;
      }
    });
  }
  startSwingView(position) {
    // Keep both endpoints in view while the club releases. The ball simulation
    // and the gauge continue on their original clocks.
    this.swingView = { origin: { ...position }, age: 0, alpha: this.camera.alpha, height: this.camera.target.y, beta: this.camera.beta };
  }
  setAddressCamera(profile) {
    if (this.addressCamera === profile) return;
    this.addressCamera = profile;
    this.restoredOrbit = null;
    this.savedOrbit = null;
    if (this.mode === 'behind') this.lastPreparationAzimuth = null;
  }
  update(ball, aim, dt, position = ball.position, target = null, fallbackDistance = 0) {
    const c = this.camera;
    if (ball.moving || ball.holed) this.setMode('behind', aim);
    const address = this.mode === 'behind' ? this.addressCamera : null;
    const azimuth = this.mode === 'behind' ? address?.azimuth ?? this.preparationAzimuth ?? 0 : 0;
    // Keep the existing terrain/obstacle constraints. Ease back from the lower
    // portrait angle instead of clipping beta on the first flight frame.
    c.upperBetaLimit = Math.max(R.maxBeta, address?.beta ?? 0, c.beta);
    if ((!ball.moving && this.lastAim !== aim) || this.lastPreparationAzimuth !== azimuth) {
      this.overviewManual = false;
      this.returnAlpha = this.behindAlpha(aim);
      this.returnTime = R.returnDuration;
      this.clearInertia();
    }
    this.lastAim = aim; this.lastPreparationAzimuth = azimuth;
    const overview = this.mode !== 'behind';
    const landing = this.mode === 'landing';
    const puttingView = !overview && this.putting && !ball.moving && !ball.holed;
    // Reserve space above the head for the range display, and keep the
    // left shoe on screen even when the viewport narrows during a putt.
    const aspect = puttingView && this.mobile ? c.getEngine().getAspectRatio(c) : 1;
    const portraitPutt = aspect < 1;
    const puttRadius = portraitPutt ? Math.min(24, Math.max(16, 8.6 / aspect)) : this.mobile ? 13.4 : 13;
    if (puttingView && this.wasPutting && this.lastPuttRadius !== puttRadius) {
      this.returnAlpha = this.behindAlpha(aim);
      this.returnTime = R.returnDuration;
    }
    this.lastPuttRadius = puttRadius;
    if (puttingView !== this.wasPutting) {
      this.wasPutting = puttingView;
      this.syncControl();
      if (!overview) {
        this.returnAlpha = this.behindAlpha(aim);
        this.returnTime = R.returnDuration;
        this.clearInertia();
      }
    }
    c.lowerBetaLimit = overview ? .05 : Math.min(R.minBeta, c.beta);
    c.lowerRadiusLimit = puttingView ? 6 : landing ? MIN_RADIUS : R.minRadius;
    c.upperRadiusLimit = overview ? 115 : Math.max(R.maxRadius, c.radius);
    c.panningSensibility = overview && !landing ? 90 : 0;
    let destination = position, overviewRadius = R.targetRadius;
    const hole = this.config.hole;
    if (puttingView) {
      // Authentic PangYa close-up over-the-shoulder putting framing:
      // golfer on left foreground, big crisp 1m grid filling center, cup & yellow ring upper-center.
      const pinDist = hole ? Math.hypot(hole.x - position.x, hole.z - position.z) : 8;
      const ahead = Math.min(1.6, Math.max(0.8, pinDist * 0.22));
      const sideShift = this.mobile ? -0.4 : -0.3;
      const fx = Math.sin(aim), fz = Math.cos(aim);
      const rx = fz, rz = -fx;
      destination = {
        x: position.x + fx * ahead + rx * sideShift,
        z: position.z + fz * ahead + rz * sideShift,
      };
    }
    if (overview && !landing) {
      const ref = { x: position.x + Math.sin(aim) * fallbackDistance, z: position.z + Math.cos(aim) * fallbackDistance };
      const contact = target ?? ref;
      if (this.mobile) {
        // Mobile Full-Hole Top View: frame ball, target/landing, and pin together above the bottom HUD dock.
        const points = [position, contact];
        if (hole) points.push(hole);
        const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
        const minZ = Math.min(...points.map(p => p.z)), maxZ = Math.max(...points.map(p => p.z));
        const span = Math.max(maxX - minX, maxZ - minZ, 12);
        const hudShift = Math.min(8, span * 0.08);
        destination = {
          x: (minX + maxX) / 2 - Math.sin(aim) * hudShift,
          z: (minZ + maxZ) / 2 - Math.cos(aim) * hudShift,
        };
        const halfExtent = Math.max(...points.map(p => Math.hypot(p.x - destination.x, p.z - destination.z)));
        overviewRadius = Math.max(20, Math.min(110, (halfExtent / Math.tan(c.fov / 2)) * 1.55));
      } else {
        const centre = { x: (ref.x + contact.x) / 2, z: (ref.z + contact.z) / 2 };
        if (fallbackDistance <= 45) {
          destination = { x: (position.x + centre.x) / 2, z: (position.z + centre.z) / 2 };
          const extent = Math.max(...[position, ref, contact].map(p => Math.hypot(p.x - destination.x, p.z - destination.z)));
          overviewRadius = Math.max(16, Math.min(58, (extent / Math.tan(c.fov / 2)) * 1.15));
        } else {
          const tail = Math.min(12, fallbackDistance * 0.15);
          destination = { x: centre.x - Math.sin(aim) * tail, z: centre.z - Math.cos(aim) * tail };
          overviewRadius = 48;
        }
      }
    }
    if (landing) {
      // Authentic PangYa Top-Down 90° Zoom ('มุมบน'): straight down over landing/pin,
      // rotated with aim so the red aim line stays vertical in the center of the screen.
      const landingPt = target ?? { x: position.x + Math.sin(aim) * fallbackDistance, z: position.z + Math.cos(aim) * fallbackDistance };
      // Keep the landing in view while leaving room for the aim line on narrow screens.
      const side = (landingPt.x - position.x) * Math.cos(aim) - (landingPt.z - position.z) * Math.sin(aim);
      const halfWidth = this.zoomRadius * Math.tan(c.fov / 2) * c.getEngine().getAspectRatio(c);
      const offset = this.putting ? 0 : Math.sign(side) * Math.min(Math.abs(side) * .4, halfWidth * .45);
      const focus = { x: landingPt.x - offset * Math.cos(aim), z: landingPt.z + offset * Math.sin(aim) };
      this.lastBallPos = { x: position.x, z: position.z };
      this.lastLandingPt = { x: landingPt.x, z: landingPt.z };
      if ((this.zoomFocus === 'green' || (this.putting && this.zoomFocus === 'auto')) && hole) {
        destination = this.zoomFocus === 'green' ? this.greenTarget() : hole;
      } else if (this.zoomFocus === 'along') {
        destination = {
          x: focus.x + Math.sin(aim) * this.zoomAlongOffset,
          z: focus.z + Math.cos(aim) * this.zoomAlongOffset,
        };
      } else {
        destination = focus;
      }
      overviewRadius = this.zoomRadius;
    }
    if (!ball.moving || ball.holed || this.putting) this.swingView = null;
    const swing = this.swingView;
    let mix = 1;
    if (swing) {
      swing.age += dt;
      const t = Math.min(1, swing.age / .68);
      mix = smoothStep(t);
      destination = {
        x: swing.origin.x + (position.x - swing.origin.x) * mix,
        z: swing.origin.z + (position.z - swing.origin.z) * mix,
      };
      if (t === 1) this.swingView = null;
    }
    // Hold the cup still in frame while the ball circles it. Resume the
    // normal follow orbit on escape or during the hole-out celebration.
    const rimCloseup = ball.rimRoll || (this.followingRim && ball.moving &&
      ['FALLING_INTO_CUP', 'CAPTURED'].includes(ball.holeState));
    if (rimCloseup) {
      destination = this.config.hole;
      this.followingRim = true;
    } else if (this.followingRim) {
      this.followingRim = false;
      this.returnTime = R.returnDuration;
      this.returnAlpha = this.behindAlpha(aim);
    }
    const targetY = overview ? getTerrainHeight(destination.x, destination.z, this.config.terrain) + R.targetHeight
      : puttingView ? Math.max(R.targetHeight, position.y) + (portraitPutt ? 1.8 : this.mobile ? 1.35 : 1.75)
      : Math.max(R.targetHeight, position.y) + (!ball.moving && !ball.holed ? address?.lift ?? this.preparationLift ?? 0 : 0);
    const weight = (landing || puttingView) && this.zoomDragging ? 1 : blend(R.followRate, dt);
    // Preserve the target vector: its setter rebuilds the camera orbit.
    if (!overview || !this.overviewManual) {
      c.target.x += (destination.x-c.target.x)*weight;
      // Keep the golfer's shoulders in frame while the ball climbs.
      const climb = swing ? Math.min(1, swing.age / (this.mobile ? .35 : .49)) : 1;
      const height = swing ? swing.height + (targetY - swing.height) * smoothStep(climb) : targetY;
      c.target.y += (height-c.target.y)*weight;
      c.target.z += (destination.z-c.target.z)*weight;
    }
    if (overview && !this.overviewManual && this.returnTime <= 0) {
      c.radius += (overviewRadius-c.radius)*weight;
    }
    if (this.wasMoving && !ball.moving) {
      this.returnTime = R.returnDuration;
      this.returnAlpha = this.behindAlpha(aim);
      this.clearInertia();
    }
    if (rimCloseup) {
      this.returnTime = 0;
      c.radius += (7 - c.radius) * weight;
      c.beta += (.62 - c.beta) * weight;
    }
    const puttBeta = portraitPutt ? 1.12 : this.mobile ? 1.30 : 1.27;
    if ((landing || puttingView) && this.zoomDragging) {
      c.alpha = this.behindAlpha(aim);
      c.beta = landing ? 0.08 : puttBeta;
      const desiredR = landing ? overviewRadius : puttRadius;
      c.radius += (desiredR - c.radius) * blend(R.followRate, dt);
      this.returnTime = 0;
    } else if (this.returnTime > 0) {
      const amount = blend(R.returnRate, dt);
      const orbit = this.restoredOrbit?.aim === aim ? this.restoredOrbit : address ?? this.behindOrbit;
      const targetBeta = landing ? .08 : overview ? .1 : puttingView ? puttBeta : orbit.beta;
      const targetRadius = overview ? overviewRadius : puttingView ? puttRadius : orbit.radius;
      // Release a manually rotated view gently instead of snapping on contact.
      if (swing) c.alpha = swing.alpha + shortestAngle(swing.alpha, this.returnAlpha) * mix;
      else c.alpha += shortestAngle(c.alpha, this.returnAlpha) * amount;
      const pitch = swing ? swing.beta + (targetBeta - swing.beta) * mix : targetBeta;
      const pullback = swing ? 3 * Math.sin(Math.PI * mix) : 0;
      c.beta += (pitch - c.beta) * amount;
      c.radius += (targetRadius + pullback - c.radius) * amount;
      this.returnTime = Math.max(0, this.returnTime - dt);
      if (this.returnTime === 0) {
        c.beta = targetBeta;
        c.radius = targetRadius;
      }
    }
    this.wasMoving = ball.moving;
  }
  behindAlpha(aim) {
    if (this.mode === 'behind' && this.restoredOrbit?.aim === aim && !this.putting) return this.restoredOrbit.alpha;
    const az = this.mode === 'behind' ? (this.putting ? 0.04 : this.addressCamera?.azimuth ?? this.preparationAzimuth ?? 0) : 0;
    return -Math.PI / 2 - aim + az;
  }
  syncControl() {
    if (this.mode === 'landing' || (this.mode === 'behind' && this.wasPutting)) {
      this.camera.detachControl();
    } else {
      this.camera.attachControl(this.canvas, false);
    }
  }
  setMode(mode, aim = this.lastAim ?? 0) {
    if (!['behind', 'target', 'landing'].includes(mode) || mode === this.mode) return;
    if (this.mode === 'behind' && mode !== 'behind') {
      const orbit = { beta: this.camera.beta, radius: this.camera.radius };
      if (!this.addressCamera && !this.putting) this.behindOrbit = orbit;
      this.savedOrbit = { aim, alpha: this.camera.alpha, ...orbit };
    }
    this.restoredOrbit = this.mode === 'landing' && mode === 'behind' ? this.savedOrbit : null;
    if (mode === 'landing') {
      this.followLanding();
      this.zoomAlongOffset = 0;
      this.zoomDragging = false;
    } else {
      this.zoomDragging = false;
    }
    this.mode = mode; this.overviewManual = false;
    this.syncControl();
    this.returnAlpha = this.behindAlpha(aim);
    this.returnTime = R.returnDuration;
    this.clearInertia();
  }
  followLanding() {
    this.zoomFocus = 'auto';
    this.zoomAlongOffset = 0;
    this.zoomRadius = this.mapRadius;
  }
  zoomStep(delta) {
    this.zoomByScale(delta < 0 ? .78 : 1.28);
  }
  zoomByScale(scale) {
    if (this.mode !== 'landing' || !Number.isFinite(scale) || scale <= 0) return;
    this.zoomRadius = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, this.zoomRadius * scale));
    if (this.zoomFocus !== 'green') this.mapRadius = this.zoomRadius;
    this.overviewManual = false;
  }
  panAlongAim(deltaMeters, aim = this.lastAim ?? 0) {
    if (this.mode !== 'landing' || !Number.isFinite(deltaMeters)) return;
    const hole = this.config.hole;
    const ball = this.lastBallPos ?? this.config.tee;
    const landing = this.lastLandingPt ?? ball;
    if (this.zoomFocus !== 'along') {
      const anchor = this.zoomFocus === 'green' && hole ? this.greenTarget() : landing;
      const dx = anchor.x - landing.x, dz = anchor.z - landing.z;
      this.zoomAlongOffset = dx * Math.sin(aim) + dz * Math.cos(aim);
      this.zoomFocus = 'along';
    }
    const baseDist = Math.hypot(landing.x - ball.x, landing.z - ball.z);
    const pinDist = hole ? Math.hypot(hole.x - ball.x, hole.z - ball.z) : baseDist;
    const minOffset = -baseDist;
    const maxOffset = Math.max(25, pinDist - baseDist + 25);
    this.zoomAlongOffset = Math.max(minOffset, Math.min(maxOffset, this.zoomAlongOffset + deltaMeters));
    this.overviewManual = false;
  }
  // Show the pin in context first, then converge on the cup as the player zooms in.
  greenTarget() {
    const { hole, surfaceGeometry } = this.config;
    const center = surfaceGeometry.green.center;
    if (!center || this.zoomRadius <= GREEN_RADIUS) return hole;
    const t = Math.min(1, (this.zoomRadius - GREEN_RADIUS) / (this.greenOverviewRadius - GREEN_RADIUS));
    return { x: hole.x + (center.x - hole.x) * t, z: hole.z + (center.z - hole.z) * t };
  }
  focusGreen() {
    if (this.mode !== 'landing') return;
    this.zoomFocus = 'green';
    this.zoomAlongOffset = 0;
    const green = this.config.surfaceGeometry.green;
    const c = this.camera;
    const halfSpan = Math.max(green.radiusX, green.radiusZ) * 1.2;
    const aspect = c.getEngine().getAspectRatio(c);
    this.greenOverviewRadius = green.center
      ? Math.min(MAX_RADIUS, halfSpan / (Math.tan(c.fov / 2) * Math.min(1, aspect)))
      : GREEN_RADIUS;
    this.zoomRadius = this.greenOverviewRadius;
    this.overviewManual = false;
  }
  inspectInput(keys, dt) {
    if (this.mode === 'behind') return;
    const side = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const zoom = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
    if (!side && !zoom) return;
    if (this.mode === 'landing') {
      if (zoom) this.panAlongAim(zoom * Math.max(12, this.camera.radius * 0.75) * dt);
      return;
    }
    this.onPointer();
    const c = this.camera, step = side * c.radius * .5 * dt;
    c.target.x -= Math.sin(c.alpha) * step;
    c.target.z += Math.cos(c.alpha) * step;
    c.radius = Math.max(8, Math.min(90, c.radius * Math.exp(-zoom * dt)));
  }
  setMobile(enabled) {
    if (this.mobile === enabled) return;
    this.mobile = enabled;
    this.behindOrbit = { beta: enabled ? 1.32 : this.config.cameraBeta, radius: enabled ? 23 : this.config.cameraRadius };
    if (this.mode === 'behind') {
      this.camera.beta = this.behindOrbit.beta; this.camera.radius = this.behindOrbit.radius;
    }
  }
  recover(ball) {
    this.followingRim = false;
    this.swingView = null;
    this.clearInertia(); this.returnTime = 0; this.wasMoving = false;
    this.mode = 'behind'; this.lastAim = null; this.overviewManual = false; this.restoredOrbit = null;
    this.zoomDragging = false;
    this.syncControl();
    this.camera.target.set(ball.position.x, Math.max(R.targetHeight, ball.position.y), ball.position.z);
  }
  clearInertia() {
    const c = this.camera;
    c.inertialAlphaOffset = c.inertialBetaOffset = c.inertialRadiusOffset = 0;
    c.inertialPanningX = c.inertialPanningY = 0;
  }
  reset() {
    this.followingRim = false;
    this.swingView = null;
    const c = this.camera;
    c.target.set(this.config.tee.x, R.targetHeight, this.config.tee.z);
    c.alpha = -Math.PI / 2; c.beta = this.config.cameraBeta; c.radius = this.config.cameraRadius;
    this.clearInertia();
    this.wasMoving = false; this.returnTime = 0;
    this.mode = 'behind'; this.lastAim = null; this.overviewManual = false; this.restoredOrbit = null;
    this.zoomFocus = 'auto'; this.zoomAlongOffset = 0; this.zoomRadius = this.mapRadius = MAP_RADIUS; this.zoomDragging = false;
    this.putting = false; this.wasPutting = false;
    this.syncControl();
    this.behindOrbit = { beta: this.mobile ? 1.32 : this.config.cameraBeta, radius: this.mobile ? 23 : this.config.cameraRadius };
    c.beta = this.behindOrbit.beta; c.radius = this.behindOrbit.radius;
  }
  dispose() {
    this.camera.onAfterCheckInputsObservable.remove(this.inputObserver);
    this.canvas.removeEventListener('pointerdown', this.onPointer);
    this.canvas.removeEventListener('wheel', this.onPointer);
    this.camera.detachControl();
  }
}
