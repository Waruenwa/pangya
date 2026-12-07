import { ballLieAt } from './BallLie.js';
import { projectTangent } from '../physics/TerrainContact.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { TerrainSystem } from './TerrainSystem.js';
import { createWind } from './WindSystem.js';
import { validateShotCommand, normalizeAngle, accuracyFeedback } from '../core/ShotCommand.js';
import { gaugePowerPeriod, gaugeReturnSpeed, gaugeSettleSeconds } from './ShotTiming.js';
import { powerGaugePosition, accuracyGaugePosition, accuracyStartPosition, gaugeAccuracy } from './ShotGauge.js';
import { clubById, clubSetFor, isPuttingCommand, launchProperties, recommendedClub } from '../config/clubSet.js';

export const SHOT_STATES = Object.freeze({ IDLE: 'IDLE', POWER: 'POWER', ACCURACY: 'ACCURACY', BALL_MOVING: 'BALL_MOVING' });
const triangle = (time, period) => 1 - Math.abs(2 * ((time % period) / period) - 1);

export class ShotSystem {
  constructor(config = GAME_CONFIG, terrain = new TerrainSystem(config)) {
    this.config = config; this.terrain = terrain; this.reset();
  }
  reset() {
    this.timingProfile = 'classic';
    this.state = SHOT_STATES.IDLE; this.power = 0; this.accuracy = 0;
    this.elapsed = 0; this.aim = 0; this.strokes = 0;
    this.clubId = 'auto'; this.autoKey = null; this.autoClubId = null;
    this.spinSettings = { vertical: this.config.spin.initialVertical, horizontal: this.config.spin.initialHorizontal };
    this.lastCommand = null; this.feedback = 'READY';
    this.gaugePosition = this.config.gauge.perfectPosition;
  }
  setTimingProfile(profile) {
    if (this.state !== SHOT_STATES.IDLE || !['classic', 'touch'].includes(profile)) return false;
    this.timingProfile = profile; return true;
  }
  addPenalty(strokes) {
    if (!Number.isSafeInteger(strokes) || strokes < 0) throw new Error('Invalid penalty');
    this.strokes += strokes;
  }
  recover(aim) {
    this.state = SHOT_STATES.IDLE; this.power = 0; this.accuracy = 0; this.elapsed = 0;
    this.gaugePosition = this.config.gauge.perfectPosition; this.feedback = 'READY';
    this.lastCommand = null; this.aim = aim;
    this.beginShot();
  }
  cancelGauge(feedback = 'READY') {
    if (![SHOT_STATES.POWER, SHOT_STATES.ACCURACY].includes(this.state)) return false;
    this.state = SHOT_STATES.IDLE;
    this.elapsed = 0; this.power = 0; this.accuracy = 0;
    this.gaugePosition = this.config.gauge.perfectPosition;
    this.feedback = feedback;
    // Preserve aim, selected club, spin, score, ball and last committed command.
    return true;
  }
  update(dt, aimInput = 0) {
    if (this.state === SHOT_STATES.BALL_MOVING) return;
    this.aim += aimInput * this.config.aimSpeed * dt;
    this.elapsed += dt;
    if (this.state === SHOT_STATES.POWER) {
      if (this.elapsed + 1e-10 >= gaugePowerPeriod(this.config, this.timingProfile)) {
        this.cancelGauge('POWER CANCELED'); return;
      }
      this.power = triangle(this.elapsed, gaugePowerPeriod(this.config, this.timingProfile));
      this.gaugePosition = powerGaugePosition(this.power, this.config);
    }
    if (this.state === SHOT_STATES.ACCURACY) {
      if (Math.max(0, this.elapsed - gaugeSettleSeconds(this.timingProfile)) * gaugeReturnSpeed(this.config, this.timingProfile) + 1e-10 >= accuracyStartPosition(this.power, this.config, this.timingProfile)) {
        this.cancelGauge('IMPACT CANCELED'); return;
      }
      this.gaugePosition = accuracyGaugePosition(this.power, this.elapsed, this.config, this.timingProfile);
      this.accuracy = gaugeAccuracy(this.gaugePosition, this.config, this.timingProfile);
    }
  }
  resolveClub(ball) {
    if (this.clubId !== 'auto') return this.clubId;
    const key = `${ball.position.x}/${ball.position.y}/${ball.position.z}`;
    if (key !== this.autoKey) {
      this.autoClubId = recommendedClub(this.config,
        Math.hypot(this.config.hole.x - ball.position.x, this.config.hole.z - ball.position.z),
        ballLieAt(this.terrain, ball.position, this.config.ballRadius));
      this.autoKey = key;
    }
    return this.autoClubId;
  }
  beginShot() { this.clubId = 'auto'; this.autoKey = null; this.autoClubId = null; }
  setClub(clubId, ball) {
    if (this.state !== SHOT_STATES.IDLE || ball.moving || ball.holed ||
        (!['auto', 'iron', 'putter'].includes(clubId) && !clubById(this.config, clubId))) return false;
    if ((clubId === 'putter' || clubById(this.config, clubId)?.mode === 'putt') &&
        ballLieAt(this.terrain, ball.position, this.config.ballRadius).surface !== 'green') return false;
    this.clubId = clubId;
    if (clubId === 'auto') this.autoKey = null;
    return true;
  }
  cycleClub(direction, ball) {
    if (this.state !== SHOT_STATES.IDLE || ball.moving || ball.holed) return false;
    if (direction !== -1 && direction !== 1) return false;
    const clubs = clubSetFor(this.config).clubs;
    const current = this.resolveClub(ball), id = current === 'iron' ? '7I' : current === 'putter' ? 'PT' : current;
    const index = clubs.findIndex(c => c.id === id);
    if (index < 0) return false;
    const next = clubs[index + direction];
    return next ? this.setClub(next.id, ball) : false;
  }
  setSpin(axis, value, ball) {
    if (this.state !== SHOT_STATES.IDLE || ball.moving || ball.holed ||
      !['vertical', 'horizontal'].includes(axis) || !Number.isFinite(value)) return false;
    this.spinSettings[axis] = Math.max(-this.config.spin.max, Math.min(this.config.spin.max, value));
    return true;
  }
  command(ball) {
    const clubId = this.resolveClub(ball);
    const legacy = ['iron', 'putter'].includes(clubId);
    const putting = clubId === 'putter' || clubById(this.config, clubId)?.mode === 'putt';
    return { version: legacy ? 1 : 2, ...(legacy ? {} : { clubSetId: clubSetFor(this.config).id }), clubId, power: this.power, accuracy: this.accuracy,
      aimAngle: normalizeAngle(this.aim),
      spin: putting ? { vertical: 0, horizontal: 0 } : { ...this.spinSettings } };
  }
  launch(ball, input, wind = createWind(this.config.wind)) {
    if (ball.moving || ball.holed || ![SHOT_STATES.IDLE, SHOT_STATES.ACCURACY].includes(this.state)) return false;
    const command = validateShotCommand(input, this.config);
    const putting = isPuttingCommand(command, this.config), properties = launchProperties(command, this.config);
    if (putting && (ballLieAt(this.terrain, ball.position, this.config.ballRadius).surface !== 'green' ||
      command.spin.vertical !== 0 || command.spin.horizontal !== 0)) return false;
    if (this.state === SHOT_STATES.IDLE) {
      // Replay commands contain accuracy, not the presentation-only cursor phase.
      this.gaugePosition = Math.max(0, Math.min(1,
        this.config.gauge.perfectPosition - command.accuracy * this.config.gauge.accuracyWindow));
    }
    this.onLaunch?.(ball, command, this.strokes + 1);
    const c = this.config;
    const min = properties.minSpeed, max = properties.maxSpeed;
    const lie = ballLieAt(this.terrain, ball.position, c.ballRadius);
    // One lie multiplier here; never applied again by the flight/ground integrator.
    const speed = (min + command.power * (max - min)) * lie.powerModifier;
    const loft = properties.loft;
    const angle = command.aimAngle + command.accuracy * c.accuracySpread * lie.accuracyModifier * properties.accuracyFactor;
    Object.assign(ball.heading, { x: Math.sin(angle), z: Math.cos(angle) });
    Object.assign(ball.velocity, { x: ball.heading.x * speed * Math.cos(loft),
      y: Math.sin(loft) * speed, z: ball.heading.z * speed * Math.cos(loft) });
    if (putting) projectTangent(ball.velocity, lie.normal);
    ball.motionState = putting ? 'ROLLING' : 'AIRBORNE';
    Object.assign(ball.spin, command.spin);
    ball.wind = Object.freeze({ x: wind.x, z: wind.z });
    ball.holeState = 'APPROACHING'; ball.cupRestTime = 0;
    ball.moving = true; this.strokes += 1; this.state = SHOT_STATES.BALL_MOVING;
    this.lastCommand = command; this.feedback = accuracyFeedback(command.accuracy, c);
    this.power = command.power; this.accuracy = command.accuracy;
    return true;
  }
  press(ball, wind) {
    if (ball.moving || ball.holed) return false;
    if (this.state === SHOT_STATES.IDLE) {
      this.state = SHOT_STATES.POWER; this.power = 0; this.elapsed = 0;
      this.accuracy = 0; this.feedback = 'READY'; this.gaugePosition = this.config.gauge.perfectPosition;
    } else if (this.state === SHOT_STATES.POWER) {
      this.state = SHOT_STATES.ACCURACY; this.elapsed = 0;
      this.gaugePosition = accuracyStartPosition(this.power, this.config, this.timingProfile);
      this.accuracy = gaugeAccuracy(this.gaugePosition, this.config, this.timingProfile);
    } else if (this.state === SHOT_STATES.ACCURACY) {
      return this.launch(ball, this.command(ball), wind);
    }
    return false;
  }
  settle(ball) {
    if (this.state === SHOT_STATES.BALL_MOVING && !ball.moving) {
      this.state = SHOT_STATES.IDLE;
      this.elapsed = 0; this.power = 0; this.accuracy = 0;
      this.gaugePosition = this.config.gauge.perfectPosition;
      this.beginShot();
      this.aim = Math.atan2(this.config.hole.x - ball.position.x, this.config.hole.z - ball.position.z);
    }
  }
}
