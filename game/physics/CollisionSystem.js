import { terrainContact, sweepTerrain } from './TerrainContact.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { COLLISION_CONFIG as C } from '../config/collisionConfig.js';
import { detectCollision } from './CollisionDetection.js';
import { resolveObstacle } from './CollisionResponse.js';
import { boundsOverlap, integrateVegetation, sweptBounds } from './VegetationDrag.js';

// Equal-time contacts: solid obstacles, cup, hazard, then grass; ID breaks ties.
const priority = hit => hit.id.startsWith('@cup/') ? 1 : hit.id.startsWith('@hazard/') ? 2 : hit.id === '@ground' ? 3 : 0;
const earlier = (hit, best, epsilon) => hit && (!best || hit.time < best.time - epsilon ||
  (Math.abs(hit.time - best.time) <= epsilon && (priority(hit) < priority(best) ||
    (priority(hit) === priority(best) && hit.id < best.id))));

export class CollisionSystem {
  constructor(registry = new ObstacleRegistry(), config = C) {
    this.registry = registry; this.config = config; this.debugEnabled = false; this.reset();
  }
  reset() {
    this.count = 0; this.last = null; this.history = []; this.limitHits = 0; this.tick = 0;
    this.dragCount = 0; this.lastDrag = null;
  }
  setDebug(enabled) {
    this.debugEnabled = enabled;
    if (!enabled) { this.history.length = 0; this.lastDrag = null; }
  }
  penetrating(position, radius) {
    const still = { x: 0, y: 0, z: 0 };
    const overlaps = obstacle => detectCollision(position, still, radius, obstacle, 0);
    return this.registry.enabled.some(overlaps) || this.registry.branches.some(overlaps);
  }
  move(ball, seconds, radius, terrain, onGround, onSegment, hole, hazards) {
    // Optional external measurement hook; no clocks participate in simulation.
    const finish = this.onMeasure?.();
    try { return this.solve(ball, seconds, radius, terrain, onGround, onSegment, hole, hazards); }
    finally { finish?.(); }
  }
  solve(ball, seconds, radius, terrain, onGround, onSegment, hole, hazards) {
    const p = ball.position, v = ball.velocity, config = this.config;
    let remaining = seconds, iterations = 0;
    this.tick++;
    while (remaining > config.epsilon && !ball.holed && iterations++ < config.maxIterations) {
      const rolling = ball.motionState === 'ROLLING';
      let best = hazards?.sweep(p, v, radius, remaining, rolling) ?? null;
      const ground = rolling ? null : sweepTerrain(terrain, p, v, radius, Math.min(remaining, best?.time ?? remaining), config.epsilon);
      if (earlier(ground, best, config.epsilon)) best = ground;
      const finishHole = hole?.onMeasure?.();
      const cupHit = hole?.sweep(p, v, radius, remaining, rolling ? null : ball);
      finishHole?.();
      if (earlier(cupHit, best, config.epsilon)) best = cupHit;
      const sweep = sweptBounds(p, v, remaining, radius);
      for (const obstacle of this.registry.enabled) {
        if (!boundsOverlap(sweep, obstacle.bounds)) continue;
        const hit = detectCollision(p, v, radius, obstacle, remaining);
        if (earlier(hit, best, config.epsilon)) best = hit;
      }
      let volumes;
      for (const tree of this.registry.vegetation) {
        if (!boundsOverlap(sweep, tree.bounds)) continue;
        for (const branch of tree.branches) {
          if (!boundsOverlap(sweep, branch.bounds)) continue;
          const hit = detectCollision(p, v, radius, branch, remaining);
          if (earlier(hit, best, config.epsilon)) best = hit;
        }
        for (const volume of tree.volumes) {
          if (boundsOverlap(sweep, volume.bounds)) (volumes ??= []).push(volume);
        }
      }
      const duration = best ? Math.min(remaining, best.time) : remaining;
      const x = p.x, y = p.y, z = p.z;
      const drag = volumes && integrateVegetation(p, v, duration, remaining, volumes);
      const progress = drag ? drag.travelled / drag.speed : duration;
      p.x += v.x * progress; p.y += v.y * progress; p.z += v.z * progress;
      if (drag) {
        if (!drag.reached) best = null;
        if (drag.exposure.length) {
          const ratio = drag.outgoing / drag.speed;
          v.x *= ratio; v.y *= ratio; v.z *= ratio;
          this.dragCount++;
          if (this.debugEnabled || this.onVegetationDrag) {
            this.lastDrag = { tick: this.tick, entry: { x, y, z }, point: { ...p }, motion: ball.motionState,
              beforeSpeed: drag.speed, afterSpeed: drag.outgoing, exposure: drag.exposure };
            this.onVegetationDrag?.(this.lastDrag);
          }
        }
      }
      if (rolling) {
        const support = terrainContact(terrain, p, radius);
        if (support.gap !== Infinity) p.y = support.centerHeight;
        else ball.motionState = 'AIRBORNE';
      }
      if (onSegment?.(ball, x, y, z)) return;
      remaining -= drag?.elapsed ?? duration;
      if (!best) break;
      if (best.id.startsWith('@hazard/')) { hazards.hit = best; return; }
      if (best.id.startsWith('@cup/')) {
        hole.resolve(ball, best);
        if (best.type === 'BEAM' || ball.rimRoll) return;
      }
      else if (best.id === '@ground') {
        if (hazards?.registry.outside(p, radius)) { hazards.hit = hazards.ob(p); return; }
        p.y = terrainContact(terrain, p, radius).centerHeight; onGround?.(ball); }
      else {
        const point = { x: p.x - best.normal.x * radius, y: p.y - best.normal.y * radius, z: p.z - best.normal.z * radius };
        const beforeVelocity = { ...v };
        const beforeSpeed = Math.hypot(v.x, v.y, v.z);
        resolveObstacle(ball, best);
        if (rolling) {
          const n = terrainContact(terrain, p, radius).normal;
          ball.motionState = v.x * n.x + v.y * n.y + v.z * n.z > config.epsilon ? 'AIRBORNE' : 'ROLLING';
        }
        this.count++;
        this.last = { id: best.id, type: best.obstacle.type, shape: best.obstacle.shape,
          point, normal: { ...best.normal }, tick: this.tick, time: seconds - remaining,
          beforeSpeed, afterSpeed: Math.hypot(v.x, v.y, v.z), beforeVelocity, afterVelocity: { ...v }, penetration: best.depth };
        this.onObstacleContact?.(this.last);
        if (this.debugEnabled) { this.history.push(this.last); if (this.history.length > config.debugHistorySize) this.history.shift(); }
      }
    }
    // Fail closed if an extreme corner/corridor exhausts the budget: never move
    // the untested remainder through an obstacle, and never add energy.
    if (remaining > config.epsilon && iterations > config.maxIterations && !ball.holed) {
      v.x = v.y = v.z = 0; this.limitHits++;
    }
  }
}
