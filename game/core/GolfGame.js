import { HazardRegistry } from '../world/HazardRegistry.js';
import { HazardDetection } from '../rules/HazardDetection.js';
import { HazardRules } from '../rules/HazardRules.js';
import { restingLieIssue } from '../rules/BallRecovery.js';
import { HAZARD_CONFIG } from '../config/hazardConfig.js';
import { terrainContact } from '../physics/TerrainContact.js';
import { ballLieAt } from '../systems/BallLie.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { PhysicsSystem, FixedStepRunner, createBallState } from '../systems/PhysicsSystem.js';
import { ShotSystem } from '../systems/ShotSystem.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { createWind } from '../systems/WindSystem.js';
import { normalizeAngle } from './ShotCommand.js';
import { clubReferenceDistance } from '../systems/ClubRange.js';
import { TOUCH_TIMING, gaugePowerPeriod } from '../systems/ShotTiming.js';
import { powerGaugePosition } from '../systems/ShotGauge.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { clubById, clubSetFor, createClubSet } from '../config/clubSet.js';

// The authoritative game state can run unchanged in Node. Rendering only reads it.
export class GolfGame {
  constructor(config = GAME_CONFIG, onBeforeStep, registry) {
    this.config = config;
    createClubSet(clubSetFor(config));
    this.terrain = new TerrainSystem(config);
    this.registry = registry ?? new ObstacleRegistry(config.obstacles, config.vegetationPhysics ? this.terrain : null);
    this.physics = new PhysicsSystem(config, this.terrain, new CollisionSystem(this.registry));
    this.shot = new ShotSystem(config, this.terrain);
    this.clubDistances = Object.freeze(Object.fromEntries(['iron', 'putter', ...clubSetFor(config).clubs.map(c => c.id)]
      .map(id => [id, clubReferenceDistance(id, config)])));
    this.hazardRegistry = new HazardRegistry(config.hazards ?? HAZARD_CONFIG);
    this.hazards = new HazardDetection(this.hazardRegistry);
    this.physics.hazards = this.hazards;
    this.hazardRules = new HazardRules(this);
    this.shot.onLaunch = (ball, command, number) => this.hazardRules.shotStarted(ball, command, number);
    this.aimInput = 0;
    this.runner = new FixedStepRunner(dt => {
      onBeforeStep?.(this.ball);
      if (this.hazardRules.update(dt)) return;
      if (!this.ball.holed) this.shot.update(dt, this.aimInput);
      this.physics.step(this.ball, dt);
      if (!this.ball.holed && this.ball.holeState !== 'BEAM_CAPTURE' && this.hazardRegistry.data.enabled) {
        const rules = this.hazardRules;
        if (this.ball.moving) rules.shotTime += dt;
        const outside = this.hazardRegistry.outside(this.ball.position, this.config.ballRadius);
        const grounded = outside && terrainContact(this.terrain, this.ball.position, this.config.ballRadius).gap <= 1e-5;
        const hit = this.hazards.hit ?? (outside && grounded
          ? this.hazards.ob(this.ball.position) : this.ball.moving && rules.shotTime > this.hazardRegistry.data.safety.maxShotSeconds
            ? this.hazards.ob(this.ball.position, 0, 'SHOT_TIMEOUT') : null);
        if (rules.begin(hit)) return;
      }
      this.shot.settle(this.ball);
    }, config);
    this.reset();
  }

  advance(seconds, aimInput = 0) {
    this.aimInput = Number.isFinite(aimInput) ? Math.max(-1, Math.min(1, aimInput)) : 0;
    this.runner.advance(seconds);
  }

  press() {
    if (this.hazardRules.relief || this.shot.state === 'IDLE' && restingLieIssue(this)) return false;
    return this.shot.press(this.ball, this.wind);
  }
  executeShot(command) {
    if (this.hazardRules.relief || !this.ball.moving && restingLieIssue(this)) return false;
    return this.shot.launch(this.ball, command, this.wind);
  }
  nudgeAim(radians) {
    if (this.ball.moving || this.ball.holed || !Number.isFinite(radians)) return false;
    this.shot.aim = normalizeAngle(this.shot.aim + radians); return true;
  }
  resetAim() {
    if (this.ball.moving || this.ball.holed) return false;
    this.shot.aim = Math.atan2(this.config.hole.x - this.ball.position.x, this.config.hole.z - this.ball.position.z);
    return true;
  }

  setSpin(axis, value) { return this.shot.setSpin(axis, value, this.ball); }
  setShotType(type) { return this.shot.setShotType(type, this.ball); }
  setPuttRange(range) { return this.shot.setPuttRange(range, this.ball); }
  setChipRange(range) { return this.shot.setChipRange(range, this.ball); }
  setClub(clubId) { return this.shot.setClub(clubId, this.ball); }
  cycleClub(direction) { return this.shot.cycleClub(direction, this.ball); }
  setWindEnabled(enabled) {
    if (this.ball.moving || this.ball.holed || this.shot.state !== 'IDLE' || typeof enabled !== 'boolean') return false;
    this.wind = createWind(this.config.wind, enabled); return true;
  }

  reset() {
    this.ball = createBallState(this.config);
    this.shot.reset();
    this.physics.collisions.reset();
    this.physics.hole.reset();
    this.hazards.reset(); this.hazardRules.reset(); this.recoveryVersion = 0;
    this.wind = createWind(this.config.wind);
    this.shot.aim = Math.atan2(this.config.hole.x - this.ball.position.x, this.config.hole.z - this.ball.position.z);
    this.runner.reset();
    this.aimInput = 0;
  }

  exportState() {
    const s = this.shot, h = this.hazardRules;
    return structuredClone({ schemaVersion: 1, physicsVersion: this.config.physicsVersion,
      courseId: this.config.courseId, courseVersion: this.config.courseVersion, holeId: this.config.holeId,
      ball: this.ball, wind: this.wind, fixedStep: this.config.fixedStep,
      shot: { state:s.state,strokes:s.strokes,aim:s.aim,power:s.power,accuracy:s.accuracy,elapsed:s.elapsed,
        clubId:s.clubId,clubSetId:clubSetFor(this.config).id,spinSettings:s.spinSettings,lastCommand:s.lastCommand,gaugePosition:s.gaugePosition,feedback:s.feedback,
        pangyaGauge:s.pangyaGauge,maxPangyaGauge:s.maxPangyaGauge,specialOutcome:s.specialOutcome },
      hazard: { shotId:h.shotId,lastShot:h.lastShot,appliedShot:h.appliedShot,pending:h.pending,lastEvent:h.lastEvent,
        shotTime:h.shotTime,noticeTime:h.noticeTime,events:h.events }, recoveryVersion:this.recoveryVersion });
  }

  snapshot() {
    const distance = Math.hypot(this.ball.position.x - this.config.hole.x, this.ball.position.z - this.config.hole.z);
    const holeHeight = this.terrain.heightAt(this.config.hole.x, this.config.hole.z);
    const ballGroundY = this.terrain.heightAt(this.ball.position.x, this.ball.position.z);
    const elevationDelta = this.ball.holed ? 0 : holeHeight - ballGroundY;
    const clubId = (this.ball.moving || this.ball.holed) && this.shot.lastCommand
      ? this.shot.lastCommand.clubId : this.shot.resolveClub(this.ball);
    const lie = ballLieAt(this.terrain, this.ball.position, this.config.ballRadius);
    const descriptor = clubById(this.config, clubId);
    const putting = clubId === 'putter' || descriptor?.mode === 'putt';
    const puttRange = putting ? this.shot.resolvePuttRange(this.ball) : 30;
    const chipRange = clubId === 'SW' ? this.shot.resolveChipRange() : 35;
    const clubs = clubSetFor(this.config).clubs;
    const clubIndex = clubs.findIndex(c => c.id === (clubId === 'iron' ? '7I' : clubId === 'putter' ? 'PT' : clubId));
    const beam = this.physics.hole.data.beam;
    const beamBonus = this.ball.holed && this.ball.beamImpact &&
      (!beam.bonusParOrBetter || this.shot.strokes <= (this.config.par ?? 4)) ? beam.bonus : 0;
    const lieIssue = !this.ball.moving && !this.ball.holed ? restingLieIssue(this) : null;
    return { beamMode: beam.mode, beamImpact: Boolean(this.ball.beamImpact), beamBonus,
      relief: this.hazardRules.relief ? structuredClone(this.hazardRules.relief) : null,
      canRequestRelief: this.hazardRules.canRequestRelief(),
      lieIssue,
      courseId: this.config.courseId, courseVersion: this.config.courseVersion, courseName: this.config.courseName, holeNumber: this.config.holeNumber, par: this.config.par,
      hazard: this.hazardRules.noticeTime > 0 ? structuredClone(this.hazardRules.lastEvent) : null,
      obWarning: !this.hazardRules.pending && this.ball.moving && this.hazardRegistry.outside(this.ball.position, this.config.ballRadius),
      shotId: this.hazardRules.shotId, recoveryVersion: this.recoveryVersion,
      holeState: this.ball.holeState, physicsVersion: this.config.physicsVersion, lie: { ...lie, settled: !this.ball.moving && !this.ball.holed }, stateVersion: this.ball.version, terrainVersion: this.ball.terrainVersion, motionState: this.ball.motionState, status: this.ball.holed ? 'HOLE_COMPLETE' : this.hazardRules.pending ? (this.hazardRules.pending.event.type === 'WATER' ? 'WATER_HAZARD' : 'OUT_OF_BOUNDS') : this.shot.state,
      strokes: this.shot.strokes, power: this.shot.power, accuracy: this.shot.accuracy,
      distance: this.ball.holed ? 0 : distance, elevationDelta, putting, puttRange, chipRange, shotType: putting ? 'normal' : this.shot.shotType,
      pangyaGauge: this.shot.pangyaGauge, maxPangyaGauge: this.shot.maxPangyaGauge, specialOutcome: this.shot.specialOutcome,
      clubId, clubSelection: this.shot.clubId,
      clubSetId: clubSetFor(this.config).id, clubName: descriptor?.name ?? clubId,
      clubCategory: descriptor?.category ?? (clubId === 'putter' ? 'putter' : 'iron'),
      fullWedgeReference: clubId === 'SW' ? descriptor?.nominalDistance : undefined,
      clubNominalDistance: putting ? puttRange : clubId === 'SW' && chipRange < 35 ? chipRange : (descriptor?.nominalDistance ?? this.clubDistances[clubId]),
      clubVisualId: descriptor?.visualId ?? 'azure-comet-placeholder',
      clubAutomatic: this.shot.clubId === 'auto',
      canClubUp: clubIndex > 0,
      canClubDown: clubIndex >= 0 && clubIndex < clubs.length - 1 &&
        (clubs[clubIndex + 1].mode !== 'putt' || lie.surface === 'green'),
      clubMaxDistance: this.clubDistances[clubId], aimAngle: this.shot.aim,
      spinLimit: this.config.spin.max,
      gauge: { timingProfile: this.shot.timingProfile, inPerfectWindow: this.shot.state === 'ACCURACY' && Math.abs(this.shot.accuracy) <= .05, direction: this.shot.state === 'POWER' ? (this.shot.elapsed < gaugePowerPeriod(this.config, this.shot.timingProfile) / 2 + this.config.maxPowerHoldSeconds ? 'outbound' : 'return') : this.shot.state === 'ACCURACY' ? 'impact' : 'idle', feedbackBands: this.config.accuracyFeedback, position: this.shot.gaugePosition, powerPosition: powerGaugePosition(this.shot.power, this.config),
        perfectPosition: this.config.gauge.perfectPosition, accuracyWindow: this.shot.timingProfile === 'touch' ? TOUCH_TIMING.goodSeconds * TOUCH_TIMING.returnSpeed / .5 : this.config.gauge.accuracyWindow,
        perfectWindow: this.shot.timingProfile === 'touch' ? TOUCH_TIMING.perfectSeconds * TOUCH_TIMING.returnSpeed : this.config.gauge.accuracyWindow * .05,
        locked: ['ACCURACY', 'BALL_MOVING'].includes(this.shot.state) },
      surface: lie.surface,
      wind: this.wind, spin: { ...this.shot.spinSettings }, activeSpin: { ...this.ball.spin },
      feedback: this.shot.state === 'ACCURACY' ? (this.shot.timingProfile === 'touch' ? (this.shot.elapsed < TOUCH_TIMING.settleSeconds ? 'POWER LOCKED' : Math.abs(this.shot.accuracy) <= .05 ? 'TAP NOW' : 'TIMING') : this.shot.accuracyFeedbackPreview()) : this.shot.feedback,
      controlsLocked: this.ball.moving || this.ball.holed || Boolean(lieIssue || this.hazardRules.relief) || this.shot.state !== 'IDLE' };
  }
}
