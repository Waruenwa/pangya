import { recoverBall, recoveryPosition, restingLieIssue } from './BallRecovery.js';
import { dropPosition, proposeRelief } from './UnplayableBall.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { ballLieAt } from '../systems/BallLie.js';

// Owns lifecycle/idempotency, while ShotSystem remains the only stroke counter.
export class HazardRules {
  constructor(game) {
    this.game = game; this.reliefId = 0;
    this.reliefRule = Object.freeze({ ...GAME_CONFIG.unplayable, ...game.config.unplayable });
    const { penalty, minDistance, maxDistance, step } = this.reliefRule;
    if (!Number.isSafeInteger(penalty) || penalty < 0 || ![minDistance, maxDistance, step].every(Number.isFinite) ||
        minDistance <= 0 || step <= 0 || maxDistance < minDistance || (maxDistance - minDistance) / step > 256)
      throw new Error('Invalid unplayable ball rule');
    this.reset();
  }
  reset() { this.shotId = 0; this.lastShot = null; this.appliedShot = -1; this.pending = null; this.relief = null; this.lastEvent = null; this.noticeTime = 0; this.shotTime = 0; this.events = []; }
  canRequestRelief() {
    const { ball, shot } = this.game;
    return !ball.moving && !ball.holed && shot.state === 'IDLE' && !this.pending && !this.relief &&
      (shot.strokes > 0 || Boolean(restingLieIssue(this.game)));
  }
  requestRelief() {
    if (!this.canRequestRelief()) return false;
    const g = this.game, origin = { ...g.ball.position };
    const drop = proposeRelief(g, origin, this.reliefRule);
    this.relief = { id: ++this.reliefId, origin, penalty: this.reliefRule.penalty, ...drop,
      surface: drop ? ballLieAt(g.terrain, drop.position, g.config.ballRadius).surface : null };
    return true;
  }
  cancelRelief(id) {
    if (this.relief?.id !== id || !this.relief) return false;
    this.relief = null; return true;
  }
  confirmRelief(id) {
    const g = this.game, relief = this.relief;
    if (!relief || relief.id !== id || g.ball.holed || g.ball.moving || this.pending || g.shot.state !== 'IDLE') return false;
    if (!['x', 'y', 'z'].every(axis => g.ball.position[axis] === relief.origin[axis])) return false;
    const position = dropPosition(g, relief.position, relief.origin);
    if (!position) return false;
    const recovered = recoverBall(g, { position, aimAngle: relief.method === 'LAST_SHOT' ? this.lastShot.aimAngle : undefined });
    this.relief = null;
    g.shot.addPenalty(relief.penalty);
    this.record({ eventId: `${g.physics.hole.data.id}:relief:${id}`, shotId: this.shotId, type: 'UNPLAYABLE',
      reason: relief.method, entry: relief.origin, recoveryPosition: { ...recovered }, penalty: relief.penalty,
      surface: relief.surface, phase: 'RECOVERED', recovered: true });
    return true;
  }
  record(event) {
    this.lastEvent = event; this.noticeTime = this.game.hazardRegistry.data.notificationSeconds;
    this.events.push(event); if (this.events.length > 16) this.events.shift();
  }
  shotStarted(ball, command, shotNumber) {
    this.shotId++; this.shotTime = 0; this.noticeTime = 0;
    const valid = recoveryPosition(ball.position, this.game);
    this.lastShot = { position: valid ?? { ...this.game.config.tee, y: 0 }, aimAngle: command.aimAngle,
      clubId: command.clubId, surfaceType: this.game.terrain.surfaceAt(ball.position.x, ball.position.z), shotNumber, shotId: this.shotId };
    this.game.hazards.reset();
  }
  begin(hit) {
    const g = this.game;
    if (!hit || g.ball.holed || this.pending || this.appliedShot === this.shotId) return false;
    const rule = g.hazardRegistry.data.rules[hit.ruleId];
    const event = { eventId: `${g.physics.hole.data.id}:${this.shotId}:${hit.hazardId}`, shotId: this.shotId,
      type: hit.type, hazardId: hit.hazardId, ruleId: hit.ruleId, reason: hit.reason ?? 'WATER_CONTACT',
      entry: { ...g.ball.position }, penalty: rule.penalty, phase: 'HAZARD', recovered: false };
    g.shot.addPenalty(rule.penalty); this.appliedShot = this.shotId;
    Object.assign(g.ball.velocity, { x: 0, y: 0, z: 0 }); g.ball.moving = true;
    g.shot.state = 'BALL_MOVING';
    this.pending = { event, remaining: g.hazardRegistry.data.recoveryDelay };
    this.record(event);
    return true;
  }
  update(dt) {
    this.noticeTime = Math.max(0, this.noticeTime - dt);
    if (!this.pending) return Boolean(this.relief);
    this.pending.remaining -= dt;
    if (this.pending.remaining <= 1e-9) {
      const event = this.pending.event;
      event.recoveryPosition = { ...recoverBall(this.game, this.lastShot) };
      event.recovered = true; event.phase = 'RECOVERED';
      this.pending = null; this.noticeTime = this.game.hazardRegistry.data.notificationSeconds;
    }
    return true;
  }
}
