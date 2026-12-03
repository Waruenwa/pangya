import { recoverBall, recoveryPosition } from './BallRecovery.js';

// Owns lifecycle/idempotency, while ShotSystem remains the only stroke counter.
export class HazardRules {
  constructor(game) { this.game = game; this.reset(); }
  reset() { this.shotId = 0; this.lastShot = null; this.appliedShot = -1; this.pending = null; this.lastEvent = null; this.noticeTime = 0; this.shotTime = 0; this.events = []; }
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
    this.lastEvent = event; this.noticeTime = g.hazardRegistry.data.notificationSeconds;
    this.events.push(event); if (this.events.length > 16) this.events.shift();
    return true;
  }
  update(dt) {
    this.noticeTime = Math.max(0, this.noticeTime - dt);
    if (!this.pending) return false;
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
