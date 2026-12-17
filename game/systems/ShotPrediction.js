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
  constructor(config, getStrokes = null) {
    this.getStrokes = getStrokes;
    this.config = config;
    this.terrain = new TerrainSystem(config);
    this.physics = new PhysicsSystem(config, this.terrain);
    this.shot = new ShotSystem(config, this.terrain);
    this.hazards = new HazardDetection(new HazardRegistry(config.hazards ?? HAZARD_CONFIG));
    this.physics.hazards = this.hazards;
    this.physics.groundContact = ball => {
      this.contacts.ground ??= { position: { ...ball.position },
        point: terrainContact(this.physics.terrain, ball.position, config.ballRadius).point };
      this.physics.resolveGround(ball);
    };
    this.physics.collisions.onObstacleContact = hit => {
      this.contacts.obstacle ??= { id: hit.id, type: hit.type, point: { ...hit.point } };
    };
    const resolve = this.physics.hole.resolve.bind(this.physics.hole);
    this.physics.hole.resolve = (ball, hit) => {
      const position = { ...ball.position };
      resolve(ball, hit);
      this.contacts.cup ??= { type: hit.type, position, point: { ...this.physics.hole.last.point } };
    };
  }

  predict(source, command, wind, { includeRoll = false, carryOnly = false } = {}) {
    const ball = structuredClone(source), origin = { ...ball.position }, c = this.config;
    this.contacts = {};
    this.shot.reset(); this.physics.collisions.reset(); this.physics.hole.reset(); this.hazards.reset();
    // Resetting the preview simulator must not grant another hole-in-one attempt.
    this.shot.strokes = this.getStrokes?.() ?? source.beamStroke ?? 0;
    if (!this.shot.launch(ball, command, wind)) return null;
    // The gauge flag and aiming ring measure unassisted carry to the pin plane. Only the
    // full shot preview and live shot should divert the ball into the beam.
    if (carryOnly) delete ball.beamStroke;
    const putting = isPuttingCommand(command, c);
    // Bound unusual future configurations; never invent a landing on timeout.
    const maxSeconds = this.hazards.registry.data.safety.maxShotSeconds;
    const cup = carryOnly && !putting ? this.terrain.cup : null;
    const plane = cup && cup.position.y + c.ballRadius;
    for (let tick = 0; tick < Math.ceil(maxSeconds / c.fixedStep); tick++) {
      const { x, y, z } = ball.position;
      this.physics.step(ball, c.fixedStep);
      // A direct flight can pass through the opening before hitting a wall
      // or lip. Measure carry at green height, before any rebound.
      if (cup && !this.contacts.ground && y > plane && !this.hazards.hit) {
        const end = this.contacts.cup?.position ?? ball.position;
        if (end.y <= plane) {
          const t = (y - plane) / (y - end.y);
          const point = { x: x + t * (end.x - x), y: plane, z: z + t * (end.z - z) };
          if (Math.hypot(point.x - cup.position.x, point.z - cup.position.z) <= cup.radius)
            return this.result('cup', point, origin, command);
        }
      }
      const landing = this.contacts.ground?.position;
      const hit = this.hazards.hit;
      if (hit && (!landing || putting || includeRoll)) {
        const hazard = this.result(hit.type === 'WATER' ? 'water' : 'out-of-bounds', hit.position, origin, command);
        return landing && !putting ? { ...hazard, firstLanding: { ...landing } } : hazard;
      }
      if (!includeRoll && !putting && landing) return this.result('landing', landing, origin, command);
      // Match GolfGame's grounded OB check after a fixed tick.
      if (this.hazards.registry.data.enabled && this.hazards.registry.outside(ball.position, c.ballRadius) &&
          terrainContact(this.terrain, ball.position, c.ballRadius).gap <= 1e-5) {
        const hazard = this.result('out-of-bounds', ball.position, origin, command);
        return landing && !putting ? { ...hazard, firstLanding: { ...landing } } : hazard;
      }
      if (!ball.moving || ball.holed) {
        const kind = putting ? 'roll' : landing ? 'landing' : this.contacts.cup ? 'cup' : null;
        if (!kind) return null;
        const position = putting ? ball.position : landing ?? this.contacts.cup.position;
        const result = this.result(kind, position, origin, command);
        if (putting) result.holed = Boolean(ball.holed);
        if (!includeRoll) return result;
        const total = Math.hypot(ball.position.x - origin.x, ball.position.z - origin.z);
        const distanceBreakdown = kind === 'cup' ? null : {
          carry: putting ? 0 : result.distance,
          roll: putting ? total : total - result.distance,
        };
        return { ...result, ...distanceBreakdown, total, endPosition: { ...ball.position } };
      }
    }
    // A carry estimate can survive a rollout timeout. Report total only at rest.
    return this.contacts.ground && !putting ? this.result('landing', this.contacts.ground.position, origin, command) : null;
  }

  result(kind, position, origin, command) {
    return { kind, position: { ...position }, contacts: { ...this.contacts }, origin, power: command.power,
      distance: Math.hypot(position.x - origin.x, position.z - origin.z) };
  }

  // Simulates the true curved putting roll path along the green's slope for PangYa visual lineup.
  predictPuttPath(source, command, wind, maxPoints = 32) {
    const ball = structuredClone(source), origin = { ...ball.position }, c = this.config;
    this.contacts = {};
    this.shot.reset(); this.physics.collisions.reset(); this.physics.hole.reset(); this.hazards.reset();
    // Resetting the preview simulator must not grant another hole-in-one attempt.
    this.shot.strokes = this.getStrokes?.() ?? source.beamStroke ?? 0;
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
    ...(game.shot.state === 'IDLE' ? { power: 1 } : {}),
    accuracy: 0 };
}
