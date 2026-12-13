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
  constructor(config = GAME_CONFIG, terrain = new TerrainSystem(config), collisions = new CollisionSystem(new ObstacleRegistry(config.obstacles, config.vegetationPhysics ? terrain : null))) {
    this.config = config;
    this.hole = new HolePhysics(config, terrain);
    this.terrain = Object.assign(Object.create(terrain), { cup: this.hole.data });
    this.collisions = collisions;
    this.groundContact = ball => this.resolveGround(ball);
  }

  step(ball, dt) {
    if (ball.holed || ball.motionState === 'UNPLAYABLE' ||
        (!ball.moving && ball.holeState === 'RESTING_AT_LIP') || this.hole.advanceBeam(ball, dt)) return;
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
      // Once gravity breaks static hold, rolling resistance cannot pin the
      // ball to the slope while the stop condition still requires motion.
      const rollingResistance = drive > hold ? Math.min(resistance, hold) : resistance;
      const next = Math.max(0, speed - rollingResistance * dt);
      if (speed > 0) { v.x *= next / speed; v.y *= next / speed; v.z *= next / speed; }
    }
    if (airborne) {
      // Arcade quadratic air resistance. The update cannot reverse the velocity.
      if (ball.airDrag > 0) {
        const retention = 1 / (1 + ball.airDrag * Math.hypot(v.x, v.y, v.z) * dt);
        v.x *= retention;
        v.y *= retention;
        v.z *= retention;
      }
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
    const priorLimits = this.collisions.limitHits;
    const startX = p.x, startY = p.y, startZ = p.z;
    this.collisions.move(ball, dt, c.ballRadius, this.terrain, this.groundContact, null, this.hole, this.hazards);
    if (this.hazards?.hit || ball.holeState === 'BEAM_CAPTURE') return;
    // A constrained ball cannot keep retrying an unresolved solid contact
    // under gravity. Leave its lie in place for the player to take relief.
    if (this.collisions.limitHits > priorLimits &&
        (this.collisions.penetrating(p, c.ballRadius) ||
          this.collisions.last?.tick === this.collisions.tick && Math.hypot(p.x - startX, p.y - startY, p.z - startZ) < 1e-5 ||
          terrainContact(this.terrain, p, c.ballRadius).gap < -.002)) {
      ball.moving = false; ball.motionState = 'UNPLAYABLE';
      ball.spin.vertical = 0; ball.spin.horizontal = 0;
      return;
    }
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
    // A putt can leave the ground at the cup lip. Keep its original contact profile.
    const normalLanding = ball.putting ? undefined : surface.normalLanding;
    // Apply the Green's landing profile to the powered contact as well;
    // its pull/surge direction and the putting profile stay independent.
    const greenPowerLanding = (ball.specialLanding === 'backspin' || ball.specialLanding === 'topspin') &&
      this.terrain.surfaceAt(contact.point.x, contact.point.z) === 'green' ? normalLanding : undefined;
    const shallowLanding = (ball.shortGameLanding ? surface.shallowLanding : undefined) ??
      (ball.flightLanding && ball.shotType === 'normal' ? surface.flightLanding : undefined);
    const reboundFactor = c.restitution * (normalLanding?.restitution ?? surface.restitution);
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
        const pullLimit = greenPowerLanding ? c.spin.landingImpulse * greenPowerLanding.retention : 4.0;
        const pull = pullLimit * impactStrength * surface.spinGrip;
        v.x = -h.x * pull; v.y = 0; v.z = -h.z * pull;
        projectTangent(v, n);
        ball.specialLanding = null;
        const backRebound = impact * c.restitution * (greenPowerLanding?.restitution ?? surface.restitution) * 0.24;
        const bounce = backRebound > c.bounceThreshold ? backRebound : 0;
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        // On a tuned green the pull consumes the powered vertical spin.
        ball.spin.vertical = greenPowerLanding ? 0 : -1;
        ball.spin.horizontal *= 0.4;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      if (special === 'topspin') {
        // Full-range Power Topspin releases forward without an extended fairway rollout.
        const h = ball.heading;
        const impactStrength = Math.min(1, impact / 9);
        const flightTop = ball.flightLanding ? c.powerTopLanding?.[this.terrain.surfaceAt(contact.point.x, contact.point.z)] : undefined;
        const retention = greenPowerLanding?.retention ?? flightTop?.retention ?? surface.landingRetention;
        const boost = (flightTop?.boost ?? 5.2) * impactStrength * Math.max(0.45, surface.spinGrip) * (greenPowerLanding?.retention ?? 1);
        v.x = v.x * retention + h.x * boost;
        v.z = v.z * retention + h.z * boost;
        projectTangent(v, n);
        ball.specialLanding = null;
        const topRebound = impact * c.restitution * (greenPowerLanding?.restitution ?? surface.restitution) * 0.45;
        const bounce = topRebound > c.bounceThreshold ? topRebound : 0;
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        ball.spin.vertical = greenPowerLanding ? 0 : 1;
        ball.spin.horizontal *= 0.4;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      if (special === 'chip') {
        // PangYa short-wedge (SW 10m/20m) soft landing: controlled check with gentle roll.
        v.x *= 0.45; v.y *= 0.45; v.z *= 0.45;
        ball.specialLanding = null;
        const chipRebound = impact * c.restitution * surface.restitution * 0.42;
        const bounce = this.landingRebound(chipRebound, shallowLanding);
        v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
        ball.spin.vertical *= 0.55; ball.spin.horizontal *= 0.55;
        ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
        return;
      }
      const strength = Math.min(1, impact / c.spin.maxLandingImpact);
      let retention = normalLanding?.retention ?? surface.landingRetention;
      if (shallowLanding) {
        // Bound the tangential impulse by the load at this contact. As a
        // skip approaches a graze, its forward speed loss approaches zero.
        const tangentSpeed = Math.hypot(v.x, v.y, v.z);
        const friction = ball.motionState === 'BOUNCING' ? shallowLanding.skipFriction : shallowLanding.checkFriction;
        retention = tangentSpeed > 0
          ? Math.max(shallowLanding.minimumRetention, 1 - impact * friction / tangentSpeed)
          : 1;
      }
      v.x *= retention; v.y *= retention; v.z *= retention;
      transferSpin(ball, n, c, c.spin.landingImpulse * strength * surface.spinGrip,
        c.spin.sideLandingImpulse * strength * surface.spinGrip,
        surface.dynamicFriction * impact * (1 + reboundFactor));
      ball.spin.vertical *= surface.spinRetention; ball.spin.horizontal *= surface.spinRetention;
    }
    const rebound = impact * reboundFactor;
    const bounce = this.landingRebound(rebound, shallowLanding);
    v.x += n.x * bounce; v.y += n.y * bounce; v.z += n.z * bounce;
    ball.motionState = bounce ? 'BOUNCING' : 'ROLLING';
  }

  landingRebound(rebound, shallowLanding) {
    // A short skip grows continuously from zero at the transition to rolling.
    const threshold = this.config.bounceThreshold;
    return shallowLanding ? Math.max(0, rebound - threshold) : rebound > threshold ? rebound : 0;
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
