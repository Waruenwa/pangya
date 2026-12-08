import { PhysicsSystem } from './PhysicsSystem.js';
import { ShotSystem } from './ShotSystem.js';
import { TerrainSystem } from './TerrainSystem.js';
import { HazardRegistry } from '../world/HazardRegistry.js';
import { HazardDetection } from '../rules/HazardDetection.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { HAZARD_CONFIG } from '../config/hazardConfig.js';
import { isPuttingCommand } from '../config/clubSet.js';

// Presentation-only simulation. Owns its terrain, CCD, cup and hazard state;
// never steps the live ball or invokes scoring/recovery callbacks.
// Future clubs supply the same launch config/command used by ShotSystem.
export class ShotPrediction {
  constructor(config) {
    this.config = config;
    this.terrain = new TerrainSystem(config);
    this.physics = new PhysicsSystem(config, this.terrain);
    this.shot = new ShotSystem(config, this.terrain);
    this.hazards = new HazardDetection(new HazardRegistry(config.hazards ?? HAZARD_CONFIG));
    this.physics.hazards = this.hazards;
    this.physics.groundContact = ball => {
      this.impact ??= { ...ball.position };
      this.physics.resolveGround(ball);
    };
    const resolve = this.physics.hole.resolve.bind(this.physics.hole);
    this.physics.hole.resolve = (ball, hit) => {
      if (hit.type === 'LIP' || hit.type === 'BOTTOM') this.impact ??= { ...ball.position };
      resolve(ball, hit);
    };
  }

  predict(source, command, wind, { includeRoll = false } = {}) {
    const ball = structuredClone(source), origin = { ...ball.position }, c = this.config;
    this.impact = null;
    this.shot.reset(); this.physics.collisions.reset(); this.physics.hole.reset(); this.hazards.reset();
    if (!this.shot.launch(ball, command, wind)) return null;
    const putting = isPuttingCommand(command, c);
    // Bound unusual future configurations; never invent a landing on timeout.
    const maxSeconds = this.hazards.registry.data.safety.maxShotSeconds;
    for (let tick = 0; tick < Math.ceil(maxSeconds / c.fixedStep); tick++) {
      this.physics.step(ball, c.fixedStep);
      const hit = this.hazards.hit;
      if (hit && (!this.impact || putting || includeRoll)) {
        return this.result(hit.type === 'WATER' ? 'water' : 'out-of-bounds', ball.position, origin, command);
      }
      if (!includeRoll && !putting && this.impact) return this.result('landing', this.impact, origin, command);
      // Match GolfGame's grounded OB check after a fixed tick.
      if (this.hazards.registry.data.enabled && this.hazards.registry.outside(ball.position, c.ballRadius) &&
          terrainContact(this.terrain, ball.position, c.ballRadius).gap <= 1e-5) {
        return this.result('out-of-bounds', ball.position, origin, command);
      }
      if (!ball.moving || ball.holed) {
        if (!includeRoll) return putting ? this.result('roll', ball.position, origin, command) : null;
        const landing = putting ? origin : this.impact;
        if (!landing) return null;
        const total = Math.hypot(ball.position.x - origin.x, ball.position.z - origin.z);
        const carry = putting ? 0 : Math.hypot(landing.x - origin.x, landing.z - origin.z);
        return { ...this.result(putting ? 'roll' : 'landing', putting ? ball.position : landing, origin, command),
          carry, roll: total - carry, total, endPosition: { ...ball.position } };
      }
    }
    // If a full-roll shot already landed and is barely creeping near rest on a critical slope at timeout,
    // return its settled position rather than reporting an unavailable estimate.
    if (includeRoll && this.impact && Math.hypot(ball.velocity.x, ball.velocity.y, ball.velocity.z) < 0.15) {
      const total = Math.hypot(ball.position.x - origin.x, ball.position.z - origin.z);
      const carry = Math.hypot(this.impact.x - origin.x, this.impact.z - origin.z);
      return { ...this.result('landing', this.impact, origin, command),
        carry, roll: total - carry, total, endPosition: { ...ball.position } };
    }
    return null;
  }

  result(kind, position, origin, command) {
    return { kind, position: { ...position }, origin, power: command.power,
      distance: Math.hypot(position.x - origin.x, position.z - origin.z) };
  }

  // Simulates the true curved putting roll path along the green's slope for PangYa visual lineup.
  predictPuttPath(source, command, wind, maxPoints = 32) {
    const ball = structuredClone(source), origin = { ...ball.position }, c = this.config;
    this.impact = null;
    this.shot.reset(); this.physics.collisions.reset(); this.physics.hole.reset(); this.hazards.reset();
    if (!this.shot.launch(ball, command, wind)) return null;
    const raw = [{ x: origin.x, y: origin.y, z: origin.z }];
    const maxTicks = Math.ceil(12 / c.fixedStep);
    for (let tick = 0; tick < maxTicks; tick++) {
      this.physics.step(ball, c.fixedStep);
      const last = raw[raw.length - 1];
      if (Math.hypot(ball.position.x - last.x, ball.position.z - last.z) >= 0.14) {
        raw.push({ x: ball.position.x, y: ball.position.y, z: ball.position.z });
      }
      if (!ball.moving || ball.holed || this.hazards.hit) break;
    }
    const end = { x: ball.position.x, y: ball.position.y, z: ball.position.z };
    if (Math.hypot(end.x - raw[raw.length - 1].x, end.z - raw[raw.length - 1].z) > 0.02) raw.push(end);
    if (raw.length < 2) return null;
    // Resample cleanly to at most maxPoints points so AimTargetView stays fixed-size.
    const points = [];
    const count = Math.min(maxPoints, raw.length);
    for (let i = 0; i < count; i++) {
      const idx = Math.round((i / (count - 1)) * (raw.length - 1));
      points.push(raw[idx]);
    }
    return {
      points,
      endPosition: end,
      holed: Boolean(ball.holed),
      distance: Math.hypot(end.x - origin.x, end.z - origin.z),
    };
  }
}

// Before locking power, show a full-power reference. Accuracy remains unknown
// until the third press; it is explicitly assumed centred in both gauge phases.
export function previewCommand(game) {
  return { ...game.shot.command(game.ball),
    power: game.shot.state === 'IDLE' ? 1 : game.shot.power, accuracy: 0 };
}
