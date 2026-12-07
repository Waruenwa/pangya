import { getTerrainHeight } from '../course/terrainData.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { RENDER_CONFIG as R } from '../config/renderConfig.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { detectCollision } from '../physics/CollisionDetection.js';
import { sweepTerrain } from '../physics/TerrainContact.js';
import { TerrainSystem } from './TerrainSystem.js';

const blend = (rate, dt) => 1 - Math.exp(-rate * dt);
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
    this.onPointer = () => { this.returnTime = 0; if (this.mode !== 'behind') this.overviewManual = true; };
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
  update(ball, aim, dt, position = ball.position, target = null, fallbackDistance = 0) {
    const c = this.camera;
    if (ball.moving || ball.holed) this.setMode('behind', aim);
    const azimuth = this.mode === 'behind' ? this.preparationAzimuth ?? 0 : 0;
    if ((!ball.moving && this.lastAim !== aim) || this.lastPreparationAzimuth !== azimuth) {
      this.overviewManual = false;
      this.returnAlpha = this.behindAlpha(aim);
      this.returnTime = R.returnDuration;
      this.clearInertia();
    }
    this.lastAim = aim; this.lastPreparationAzimuth = azimuth;
    const overview = this.mode !== 'behind';
    const landing = this.mode === 'landing';
    c.lowerBetaLimit = overview ? .05 : Math.min(R.minBeta, c.beta);
    c.upperRadiusLimit = overview ? 90 : Math.max(R.maxRadius, c.radius);
    c.panningSensibility = overview ? 90 : 0;
    let destination = position, overviewRadius = R.targetRadius;
    if (overview) {
      const ref = {x:position.x+Math.sin(aim)*fallbackDistance,z:position.z+Math.cos(aim)*fallbackDistance};
      const contact = target ?? ref;
      const centre = { x:(ref.x+contact.x)/2, z:(ref.z+contact.z)/2 };
      if (fallbackDistance <= 45) {
        // Chips/putts retain the ball and local target. Long shots deliberately
        // inspect the landing area, rather than fitting the entire hole.
        destination = { x:(position.x+centre.x)/2, z:(position.z+centre.z)/2 };
        const extent = Math.max(...[position,ref,contact].map(p=>Math.hypot(p.x-destination.x,p.z-destination.z)));
        overviewRadius = Math.max(16, Math.min(58, extent/Math.tan(c.fov/2)*1.15));
      } else {
        const tail = Math.min(12, fallbackDistance*.15);
        destination = { x:centre.x-Math.sin(aim)*tail, z:centre.z-Math.cos(aim)*tail };
        overviewRadius = 48;
      }
    }
    if (landing) {
      destination = target ?? { x:position.x+Math.sin(aim)*fallbackDistance, z:position.z+Math.cos(aim)*fallbackDistance };
      overviewRadius = 25;
    }
    const targetY = overview ? getTerrainHeight(destination.x, destination.z, this.config.terrain) + R.targetHeight
      : Math.max(R.targetHeight, position.y) + (!ball.moving && !ball.holed ? this.preparationLift ?? 0 : 0);
    const weight = blend(R.followRate, dt);
    // Preserve the target vector: its setter rebuilds the camera orbit.
    if (!overview || !this.overviewManual) {
      c.target.x += (destination.x-c.target.x)*weight;
      c.target.y += (targetY-c.target.y)*weight;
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
    if (this.returnTime > 0) {
      const amount = blend(R.returnRate, dt);
      c.alpha += shortestAngle(c.alpha, this.returnAlpha) * amount;
      c.beta += ((landing ? .85 : overview ? .1 : this.behindOrbit.beta) - c.beta) * amount;
      c.radius += ((overview ? overviewRadius : this.behindOrbit.radius) - c.radius) * amount;
      this.returnTime = Math.max(0, this.returnTime - dt);
    }
    this.wasMoving = ball.moving;
  }
  behindAlpha(aim) {
    if (this.mode === 'behind' && this.restoredOrbit?.aim === aim) return this.restoredOrbit.alpha;
    return -Math.PI / 2 - aim + (this.mode === 'behind' ? this.preparationAzimuth ?? 0 : 0); }
  setMode(mode, aim = this.lastAim ?? 0) {
    if (!['behind', 'target', 'landing'].includes(mode) || mode === this.mode) return;
    if (this.mode === 'behind' && mode !== 'behind') {
      this.behindOrbit = { beta: this.camera.beta, radius: this.camera.radius };
      this.savedOrbit = { aim, alpha: this.camera.alpha };
    }
    this.restoredOrbit = this.mode === 'landing' && mode === 'behind' ? this.savedOrbit : null;
    this.mode = mode; this.overviewManual = false;
    this.returnAlpha = this.behindAlpha(aim);
    this.returnTime = R.returnDuration;
    this.clearInertia();
  }
  inspectInput(keys, dt) {
    if (this.mode === 'behind') return;
    const side = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const zoom = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'));
    if (!side && !zoom) return;
    this.onPointer();
    const c = this.camera, step = side * c.radius * .5 * dt;
    c.target.x -= Math.sin(c.alpha) * step;
    c.target.z += Math.cos(c.alpha) * step;
    c.radius = Math.max(8, Math.min(90, c.radius * Math.exp(-zoom * dt)));
  }
  setMobile(enabled) {
    if (this.mobile === enabled) return;
    this.mobile = enabled;
    if (!enabled && this.mode === 'landing') this.setMode('behind');
    this.behindOrbit = { beta: enabled ? 1.32 : this.config.cameraBeta, radius: enabled ? 23 : this.config.cameraRadius };
    if (this.mode === 'behind') {
      this.camera.beta = this.behindOrbit.beta; this.camera.radius = this.behindOrbit.radius;
    }
  }
  recover(ball) {
    this.clearInertia(); this.returnTime = 0; this.wasMoving = false;
    this.mode = 'behind'; this.lastAim = null; this.overviewManual = false; this.restoredOrbit = null;
    this.camera.target.set(ball.position.x, Math.max(R.targetHeight, ball.position.y), ball.position.z);
  }
  clearInertia() {
    const c = this.camera;
    c.inertialAlphaOffset = c.inertialBetaOffset = c.inertialRadiusOffset = 0;
    c.inertialPanningX = c.inertialPanningY = 0;
  }
  reset() {
    const c = this.camera;
    c.target.set(this.config.tee.x, R.targetHeight, this.config.tee.z);
    c.alpha = -Math.PI / 2; c.beta = this.config.cameraBeta; c.radius = this.config.cameraRadius;
    this.clearInertia();
    this.wasMoving = false; this.returnTime = 0;
    this.mode = 'behind'; this.lastAim = null; this.overviewManual = false; this.restoredOrbit = null;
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
