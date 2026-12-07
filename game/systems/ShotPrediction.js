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
    return null;
  }

  result(kind, position, origin, command) {
    return { kind, position: { ...position }, origin, power: command.power,
      distance: Math.hypot(position.x - origin.x, position.z - origin.z) };
  }
}

// Before locking power, show a full-power reference. Accuracy remains unknown
// until the third press; it is explicitly assumed centred in both gauge phases.
export function previewCommand(game) {
  return { ...game.shot.command(game.ball),
    power: game.shot.state === 'IDLE' ? 1 : game.shot.power, accuracy: 0 };
}
