import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { HolePhysics } from '../physics/HolePhysics.js';
import { transferSpin } from '../physics/SpinContact.js';
import { terrainContact, projectTangent } from '../physics/TerrainContact.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { TerrainSystem } from './TerrainSystem.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';

export function createBallState(config = GAME_CONFIG) {
  const position = { x: config.tee.x, y: 0, z: config.tee.z };
  position.y = terrainContact(new TerrainSystem(config), position, config.ballRadius).centerHeight;
  return { version: 3, holeState: 'APPROACHING', cupRestTime: 0, motionState: 'RESTING', specialLanding: null, shotType: 'normal', terrainVersion: (config.terrain ?? GAME_CONFIG.terrain).version, position,
    velocity: { x: 0, y: 0, z: 0 }, spin: { vertical: 0, horizontal: 0 },
    wind: { x: 0, z: 0 }, heading: { x: 0, z: 1 }, moving: false, holed: false };
}

// Pure simulation: metres, seconds, plain serializable data. No rendering imports.
export class PhysicsSystem {
  constructor(config = GAME_CONFIG, terrain = new TerrainSystem(config), collisions = new CollisionSystem(new ObstacleRegistry(config.obstacles))) {
    this.config = config;
    this.hole = new HolePhysics(config, terrain);
    this.terrain = Object.assign(Object.create(terrain), { cup: this.hole.data });
    this.collisions = collisions;
    this.groundContact = ball => this.resolveGround(ball);
  }

  step(ball, dt) {
    if (ball.holed || (!ball.moving && ball.holeState === 'RESTING_AT_LIP')) return;
    const c = this.config;
    const p = ball.position, v = ball.velocity;
    let contact = terrainContact(this.terrain, p, c.ballRadius);
    const n = contact.normal;
    const material = this.terrain.propertiesAt(contact.point.x, contact.point.z);
    const resistance = c.rollingFriction * material.rolling;
    const hold = c.gravity * n.y * (material.staticFriction ?? resistance / c.gravity);
    const spinDrive = Math.hypot(ball.spin.vertical * c.spin.groundCoupling,
      ball.spin.horizontal * c.spin.sideGroundCoupling) * material.spinGrip;
    const gravityTangent = { x: c.gravity * n.y * n.x, y: c.gravity * (n.y * n.y - 1), z: c.gravity * n.y * n.z };
    const drive = Math.hypot(gravityTangent.x, gravityTangent.y, gravityTangent.z);
    const normalSpeed = v.x * n.x + v.y * n.y + v.z * n.z;
    const airborne = contact.gap > 0.00001 || normalSpeed > 0.00001;
    if (!ball.moving && !this.hole.nearby(p) && (airborne || drive + spinDrive <= hold)) return;
    if (!ball.moving && !airborne && drive + spinDrive <= hold) return;
    ball.moving = true;
    ball.motionState = airborne ? (ball.motionState === 'BOUNCING' ? 'BOUNCING' : 'AIRBORNE') : 'ROLLING';
    if (!airborne) {
      p.y = contact.centerHeight; projectTangent(v, n);
      v.x += gravityTangent.x * dt; v.y += gravityTangent.y * dt; v.z += gravityTangent.z * dt;
      transferSpin(ball, n, c, c.spin.groundCoupling * material.spinGrip * dt,
        c.spin.sideGroundCoupling * material.spinGrip * dt, material.dynamicFriction * c.gravity * n.y * dt);
      const speed = Math.hypot(v.x, v.y, v.z);
      const next = Math.max(0, speed - resistance * dt);
      if (speed > 0) { v.x *= next / speed; v.y *= next / speed; v.z *= next / speed; }
    }
    if (airborne) {
      const horizontalSpeed = Math.hypot(v.x, v.z);
      // Arcade wind acceleration (m/s²) from immutable per-shot wind velocity.
      // Zero wind adds zero acceleration, preserving the calm baseline.
      v.x += ball.wind.x * c.wind.coefficient * dt;
      v.z += ball.wind.z * c.wind.coefficient * dt;
      const side = ball.spin.horizontal * c.spin.sideAir;
      const oldX = v.x, oldZ = v.z;
      v.x += oldZ * side * dt;
      v.z -= oldX * side * dt;
      v.y -= (c.gravity + ball.spin.vertical * c.spin.verticalAir * horizontalSpeed) * dt;
    }
    // Acceleration is integrated once, then CCD orders ground/obstacle TOIs
    // along each remaining linear segment of the existing 120 Hz step.
    this.collisions.move(ball, dt, c.ballRadius, this.terrain, this.groundContact, null, this.hole, this.hazards);
    if (this.hazards?.hit) return;
    this.hole.update(ball, dt);
    if (ball.holed) return;
    contact = terrainContact(this.terrain, p, c.ballRadius);
    const grounded = contact.gap !== Infinity && (ball.motionState === 'ROLLING' || (contact.gap <= 1e-8 &&
      v.x * contact.normal.x + v.y * contact.normal.y + v.z * contact.normal.z <= 1e-8));
    if (grounded) {
      p.y = contact.centerHeight; projectTangent(v, contact.normal);
      ball.motionState = 'ROLLING';
    }
    const finalMaterial = this.terrain.propertiesAt(contact.point.x, contact.point.z);
    const decay = Math.exp(-(grounded ? c.spin.groundDecay * finalMaterial.spinDecay : c.spin.airDecay) * dt);
    ball.spin.vertical *= decay; ball.spin.horizontal *= decay;
    const finalNormal = contact.normal;
    const finalDrive = c.gravity * Math.hypot(finalNormal.x, finalNormal.z);
    const finalSpinDrive = Math.hypot(ball.spin.vertical * c.spin.groundCoupling,
      ball.spin.horizontal * c.spin.sideGroundCoupling) * finalMaterial.spinGrip;
    const finalHold = c.gravity * finalNormal.y * (finalMaterial.staticFriction ?? c.rollingFriction * finalMaterial.rolling / c.gravity);
    if (grounded && finalDrive + finalSpinDrive <= finalHold && Math.hypot(v.x, v.y, v.z) < c.stopSpeed) {
      Object.assign(v, { x: 0, y: 0, z: 0 });
      ball.moving = false; ball.motionState = 'RESTING';
    }
    if (!ball.moving) { ball.spin.vertical = 0; ball.spin.horizontal = 0; }
  }

  resolveGround(ball) {
    const c = this.config, p = ball.position, v = ball.velocity;
    const contact = terrainContact(this.terrain, p, c.ballRadius), n = contact.normal;
    const surface = this.terrain.propertiesAt(contact.point.x, contact.point.z);
    const impact = Math.max(0, -(v.x * n.x + v.y * n.y + v.z * n.z));
    projectTangent(v, n);
    if (impact > 0) {
      const special = ball.specialLanding;
      if (special === 'tomahawk' || special === 'tomahawk_backspin' || special === 'tomahawk_topspin') {
        // PangYa Tomahawk impact: steep drop with optional Backspin reverse pull or Topspin surge.
        const h = ball.heading;
        const impactStrength = Math.min(1, impact / 10);
        if (special === 'tomahawk_backspin') {
          const pull = 3.2 * impactStrength * surface.spinGrip;
          v.x = -h.x * pull; v.y = 0; v.z = -h.z * pull;
          projectTangent(v, n);
          ball.spin.vertical = -0.9; ball.spin.horizontal *= 0.2;
        } else if (special === 'tomahawk_topspin') {
          const surge = 5.4 * impactStrength * Math.max(0.4, surface.spinGrip);
          v.x = v.x * 0.22 + h.x * surge; v.y = 0; v.z = v.z * 0.22 + h.z * surge;
          projectTangent(v, n);
          ball.spin.vertical = 0.9; ball.spin.horizontal *= 0.2;
        } else {
          v.x *= 0.14; v.y *= 0.14; v.z *= 0.14;
          ball.spin.vertical *= 0.35; ball.spin.horizontal *= 0.25;
        }
        ball.specialLanding = null;
        const tomahawkRebound = impact * c.restitution * surface.restitution * 0.12;
        const bounce = tomahawkRebound > c.bounceThreshold ? tomahawkRebound : 0;
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      if (special === 'backspin') {
        // PangYa Power Backspin (non-Tomahawk): bites hard on landing and spins backward toward the hole!
        const h = ball.heading;
        const impactStrength = Math.min(1, impact / 9);
        const pull = 4.0 * impactStrength * surface.spinGrip;
        v.x = -h.x * pull; v.y = 0; v.z = -h.z * pull;
        projectTangent(v, n);
        ball.specialLanding = null;
        const backRebound = impact * c.restitution * surface.restitution * 0.24;
        const bounce = backRebound > c.bounceThreshold ? backRebound : 0;
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        ball.spin.vertical = -1.0; ball.spin.horizontal *= 0.4;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      if (special === 'topspin') {
        // PangYa Power Topspin (non-Tomahawk): surges forward aggressively upon landing!
        const h = ball.heading;
        const impactStrength = Math.min(1, impact / 9);
        const boost = 5.2 * impactStrength * Math.max(0.45, surface.spinGrip);
        v.x = v.x * surface.landingRetention + h.x * boost;
        v.z = v.z * surface.landingRetention + h.z * boost;
        projectTangent(v, n);
        ball.specialLanding = null;
        const topRebound = impact * c.restitution * surface.restitution * 0.45;
        const bounce = topRebound > c.bounceThreshold ? topRebound : 0;
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        ball.spin.vertical = 1.0; ball.spin.horizontal *= 0.4;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      if (special === 'chip') {
        // PangYa short-wedge (SW 10m/20m) soft landing: controlled check with gentle roll.
        v.x *= 0.45; v.y *= 0.45; v.z *= 0.45;
        ball.specialLanding = null;
        const chipRebound = impact * c.restitution * surface.restitution * 0.42;
        const bounce = chipRebound > c.bounceThreshold ? chipRebound : 0;
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        ball.spin.vertical *= 0.55; ball.spin.horizontal *= 0.55;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      const strength = Math.min(1, impact / c.spin.maxLandingImpact);
      v.x *= surface.landingRetention; v.y *= surface.landingRetention; v.z *= surface.landingRetention;
      transferSpin(ball, n, c, c.spin.landingImpulse * strength * surface.spinGrip,
        c.spin.sideLandingImpulse * strength * surface.spinGrip,
        surface.dynamicFriction * impact * (1 + c.restitution * surface.restitution));
      ball.spin.vertical *= surface.spinRetention; ball.spin.horizontal *= surface.spinRetention;
    }
    const rebound = impact * c.restitution * surface.restitution;
    const bounce = rebound > c.bounceThreshold ? rebound : 0;
    v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
    ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
  }


}

export class FixedStepRunner {
  constructor(step, config = GAME_CONFIG) {
    this.step = step; this.config = config; this.accumulator = 0;
  }
  advance(seconds) {
    if (!Number.isFinite(seconds)) throw new RangeError('Frame delta must be finite');
    this.accumulator += Math.min(Math.max(seconds, 0), this.config.maxFrameDelta);
    while (this.accumulator + 1e-10 >= this.config.fixedStep) {
      this.step(this.config.fixedStep);
      this.accumulator -= this.config.fixedStep;
    }
  }
  reset() { this.accumulator = 0; }
}
