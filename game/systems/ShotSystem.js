import { armPowerSpin } from '../physics/PowerSpin.js';
import { ballLieAt } from './BallLie.js';
import { projectTangent } from '../physics/TerrainContact.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { TerrainSystem } from './TerrainSystem.js';
import { createWind } from './WindSystem.js';
import { validateShotCommand, normalizeAngle, accuracyFeedback, SHOT_TYPES } from '../core/ShotCommand.js';
import { gaugePowerPeriod, gaugeReturnSpeed, gaugeSettleSeconds } from './ShotTiming.js';
import { powerGaugePosition, accuracyGaugePosition, accuracyStartPosition, gaugeAccuracy } from './ShotGauge.js';
import { CHIP_RANGES, PUTT_RANGES, clubById, clubSetFor, isPuttingCommand, launchProperties, recommendedClub } from '../config/clubSet.js';

export const SHOT_STATES = Object.freeze({ IDLE: 'IDLE', POWER: 'POWER', ACCURACY: 'ACCURACY', BALL_MOVING: 'BALL_MOVING' });

export class ShotSystem {
  launching = false;

  constructor(config = GAME_CONFIG, terrain = new TerrainSystem(config)) {
    this.config = config; this.terrain = terrain; this.reset();
  }
  reset() {
    this.timingProfile = 'classic';
    this.impactProfile = 'classic';
    this.state = SHOT_STATES.IDLE; this.power = 0; this.accuracy = 0;
    this.elapsed = 0; this.aim = 0; this.strokes = 0;
    this.clubId = 'auto'; this.autoKey = null; this.autoClubId = null;
    this.shotType = 'normal'; this.puttRange = null; this.chipRange = null;
    this.pangyaGauge = 1; this.maxPangyaGauge = 3; this.specialOutcome = null;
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
  update(dt, aimInput = 0, gaugeSeconds = dt) {
    if (this.state === SHOT_STATES.BALL_MOVING) return;
    this.aim += aimInput * this.config.aimSpeed * dt;
    if (gaugeSeconds > 0) this.advanceGauge(gaugeSeconds);
  }
  advanceGauge(dt) {
    if (this.state === SHOT_STATES.BALL_MOVING) return;
    this.elapsed += dt;
    if (this.state === SHOT_STATES.POWER) {
      const period = gaugePowerPeriod(this.config, this.timingProfile);
      const peak = period / 2;
      const returnStart = peak + this.config.maxPowerHoldSeconds;
      if (this.elapsed + 1e-10 >= period) {
        this.cancelGauge('POWER CANCELED'); return;
      }
      this.power = this.elapsed + 1e-10 < peak ? this.elapsed / peak
        : Math.min(1, (period - this.elapsed) / (period - returnStart));
      this.gaugePosition = powerGaugePosition(this.power, this.config);
    }
    if (this.state === SHOT_STATES.ACCURACY) {
      const profile = this.impactProfile;
      if (Math.max(0, this.elapsed - gaugeSettleSeconds(this.config, profile)) * gaugeReturnSpeed(this.config, profile) + 1e-10 >= accuracyStartPosition(this.power, this.config, profile)) {
        this.cancelGauge('IMPACT CANCELED'); return;
      }
      this.gaugePosition = accuracyGaugePosition(this.power, this.elapsed, this.config, profile);
      this.accuracy = gaugeAccuracy(this.gaugePosition, this.config, profile);
    }
  }
  accuracyFeedbackPreview() {
    const band = accuracyFeedback(this.accuracy, this.config);
    return band === 'MISS' ? 'TIMING' : band;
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
  beginShot() { this.clubId = 'auto'; this.autoKey = null; this.autoClubId = null; this.shotType = 'normal'; this.puttRange = null; this.chipRange = null; this.specialOutcome = null; }
  setShotType(type, ball) {
    if (this.state !== SHOT_STATES.IDLE || ball.moving || ball.holed || !SHOT_TYPES.includes(type)) return false;
    if (type.startsWith('tomahawk') && this.pangyaGauge < 1) return false;
    this.shotType = type;
    return true;
  }
  resolvePuttRange() {
    return this.puttRange && PUTT_RANGES.includes(this.puttRange) ? this.puttRange : 30;
  }
  setPuttRange(range, ball) {
    if (this.state !== SHOT_STATES.IDLE || ball.moving || ball.holed || !PUTT_RANGES.includes(range)) return false;
    this.puttRange = range;
    return true;
  }
  resolveChipRange() {
    return this.chipRange && CHIP_RANGES.includes(this.chipRange) ? this.chipRange : 35;
  }
  setChipRange(range, ball) {
    if (this.state !== SHOT_STATES.IDLE || ball.moving || ball.holed || !CHIP_RANGES.includes(range)) return false;
    this.chipRange = range;
    return true;
  }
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
    const puttRange = putting && !legacy ? this.resolvePuttRange(ball) : undefined;
    const chipRange = clubId === 'SW' && !legacy ? this.resolveChipRange() : undefined;
    const shotType = !putting && !legacy && this.shotType !== 'normal' ? this.shotType : undefined;
    // Authentic PangYa putting gauge: cursor position maps linearly to target distance (0..puttRange m),
    // while rolling physics scales with v^2, so convert linear distance fraction -> physical speed power.
    let commandPower = this.power;
    if (putting && !legacy && this.power > 0 && this.power < 1) {
      const props = launchProperties({ version: 2, clubId, ...(puttRange && puttRange !== 30 ? { puttRange } : {}) }, this.config);
      if (props && props.maxSpeed > props.minSpeed) {
        const targetSpeed = Math.sqrt(this.power) * props.maxSpeed;
        commandPower = Math.max(0, Math.min(1, (targetSpeed - props.minSpeed) / (props.maxSpeed - props.minSpeed)));
      }
    }
    return {
      version: legacy ? 1 : 2,
      ...(legacy ? {} : { clubSetId: clubSetFor(this.config).id }),
      clubId,
      power: commandPower,
      accuracy: this.accuracy,
      aimAngle: normalizeAngle(this.aim),
      ...(shotType ? { shotType } : {}),
      ...(puttRange && puttRange !== 30 ? { puttRange } : {}),
      ...(chipRange && chipRange !== 35 ? { chipRange } : {}),
      spin: putting ? { vertical: 0, horizontal: 0 } : { ...this.spinSettings },
    };
  }
  launch(ball, input, wind = createWind(this.config.wind)) {
    if (this.launching || ball.moving || ball.holed || ![SHOT_STATES.IDLE, SHOT_STATES.ACCURACY].includes(this.state)) return false;
    const command = validateShotCommand(input, this.config);
    const putting = isPuttingCommand(command, this.config), properties = launchProperties(command, this.config);
    if (putting && (ballLieAt(this.terrain, ball.position, this.config.ballRadius).surface !== 'green' ||
      command.spin.vertical !== 0 || command.spin.horizontal !== 0)) return false;
    const fromGauge = this.state === SHOT_STATES.ACCURACY;
    if (this.state === SHOT_STATES.IDLE) {
      // Replay commands contain accuracy, not the presentation-only cursor phase.
      this.gaugePosition = Math.max(0, Math.min(1,
        this.config.gauge.perfectPosition - command.accuracy * this.config.gauge.accuracyWindow));
    }
    // Presentation captures the ball at address, before the shot changes its state.
    // Ignore any input or replay that reenters during the launch notification.
    this.launching = true;
    try {
      this.onLaunch?.(ball, command, this.strokes + 1);
    } finally {
      this.launching = false;
    }
    const c = this.config;
    const min = properties.minSpeed, max = properties.maxSpeed;
    const lie = ballLieAt(this.terrain, ball.position, c.ballRadius);
    if (c.cup?.beam?.mode === 'CAPTURE') ball.beamOffGreen = lie.surface !== 'green';
    const feedback = accuracyFeedback(command.accuracy, c);
    const isPerfect = feedback === 'PERFECT';
    // Authentic PangYa special shot rules:
    // - Tomahawk requires >= 80% power, 1 PangYa Power bar, and PERFECT ('PangYa!') impact.
    // - Power Backspin / Power Topspin requires PERFECT ('PangYa!') impact (0 bars).
    // - Non-putt PERFECT shots charge +1 PangYa Power bar (up to maxPangyaGauge = 3).
    const requestedType = !putting ? (command.shotType ?? 'normal') : 'normal';
    const wantsTomahawk = requestedType.startsWith('tomahawk');
    const wantsPowerSpin = requestedType === 'backspin' || requestedType === 'topspin';
    let shotType = 'normal';
    let specialOutcome = null;
    if (wantsTomahawk) {
      const enoughPower = command.power + 1e-9 >= 0.8;
      const hasGauge = !fromGauge || this.pangyaGauge >= 1;
      if (isPerfect && enoughPower && hasGauge) {
        shotType = requestedType;
        if (fromGauge) this.pangyaGauge = Math.max(0, this.pangyaGauge - 1);
        specialOutcome = 'TOMAHAWK';
      } else {
        shotType = 'normal';
        specialOutcome = !hasGauge ? 'NO_GAUGE' : !enoughPower ? 'LOW_POWER' : 'MISSED_PANGYA';
      }
    } else if (wantsPowerSpin) {
      if (isPerfect) {
        shotType = requestedType;
        if (fromGauge && this.pangyaGauge < this.maxPangyaGauge) this.pangyaGauge += 1;
        specialOutcome = 'POWER_SPIN';
      } else {
        shotType = 'normal';
        specialOutcome = 'MISSED_PANGYA';
      }
    } else if (!putting && isPerfect && fromGauge && this.pangyaGauge < this.maxPangyaGauge) {
      this.pangyaGauge += 1;
      specialOutcome = 'CHARGE';
    }
    this.specialOutcome = specialOutcome;
    // One lie multiplier here; never applied again by the flight/ground integrator.
    const isTomahawk = shotType === 'tomahawk' || shotType === 'tomahawk_backspin' || shotType === 'tomahawk_topspin';
    const isPowerBack = shotType === 'backspin' || shotType === 'tomahawk_backspin';
    const isPowerTop = shotType === 'topspin' || shotType === 'tomahawk_topspin';
    const power = properties.flight ? command.power ** properties.flight.powerExponent : command.power;
    const baseSpeed = (min + power * (max - min)) * lie.powerModifier;
    const speed = isTomahawk ? baseSpeed * 1.07 : isPowerTop ? baseSpeed * 1.02 : baseSpeed;
    const loft = isTomahawk
      ? Math.min(Math.PI * 0.36, properties.loft + 0.14)
      : isPowerTop
        ? Math.max(0.18, properties.loft - 0.06)
        : properties.loft;
    const baseAngle = command.aimAngle + command.accuracy * c.accuracySpread * lie.accuracyModifier * properties.accuracyFactor;
    // PangYa uneven-lie ball slope: tilted ground under the ball deflects flight shots downhill.
    let slopeDeflection = 0;
    if (!putting && command.version === 2) {
      const rx = Math.cos(baseAngle), rz = -Math.sin(baseAngle);
      const latSlope = lie.normal.x * rx + lie.normal.z * rz;
      if (Math.abs(latSlope) > 0.025) slopeDeflection = latSlope * 0.22;
    }
    const angle = baseAngle + slopeDeflection;
    Object.assign(ball.heading, { x: Math.sin(angle), z: Math.cos(angle) });
    Object.assign(ball.velocity, { x: ball.heading.x * speed * Math.cos(loft),
      y: Math.sin(loft) * speed, z: ball.heading.z * speed * Math.cos(loft) });
    if (putting) projectTangent(ball.velocity, lie.normal);
    // The flight profile belongs to this shot, including when it is replayed.
    if (properties.flight) ball.airDrag = properties.flight.airDrag;
    else delete ball.airDrag;
    if (putting) ball.putting = true;
    else delete ball.putting;
    // The green's short-game profile still applies only to non-wood normal shots.
    ball.shortGameLanding = !putting && shotType === 'normal' && properties.category !== 'wood';
    if (properties.flight) ball.flightLanding = true;
    else delete ball.flightLanding;
    ball.motionState = putting ? 'ROLLING' : 'AIRBORNE';
    const shortChip = !putting && shotType === 'normal' && command.clubId === 'SW' && command.chipRange && command.chipRange < 35;
    ball.specialLanding = shotType !== 'normal' ? shotType : shortChip ? 'chip' : null;
    ball.shotType = shotType;
    if (isPowerBack || isPowerTop) {
      const direction = isPowerBack ? -1 : 1;
      const amount = Math.max(0, direction * command.spin.vertical / c.spin.max);
      armPowerSpin(ball, direction, amount, isTomahawk);
    } else {
      delete ball.powerSpin;
    }
    Object.assign(ball.spin, {
      vertical: isPowerBack ? -c.spin.max : isPowerTop ? c.spin.max : command.spin.vertical,
      horizontal: command.spin.horizontal,
    });
    const windScale = isTomahawk ? 0.5 : 1;
    ball.wind = Object.freeze({ x: wind.x * windScale, z: wind.z * windScale });
    ball.holeState = 'APPROACHING'; ball.cupRestTime = 0;
    ball.moving = true; this.strokes += 1; this.state = SHOT_STATES.BALL_MOVING;
    this.lastCommand = command; this.feedback = feedback;
    if (!fromGauge) this.power = command.power;
    this.accuracy = command.accuracy;
    return true;
  }
  press(ball, wind) {
    if (this.launching || ball.moving || ball.holed) return false;
    if (this.state === SHOT_STATES.IDLE) {
      this.state = SHOT_STATES.POWER; this.power = 0; this.elapsed = 0;
      this.accuracy = 0; this.feedback = 'READY'; this.gaugePosition = this.config.gauge.perfectPosition;
    } else if (this.state === SHOT_STATES.POWER) {
      this.state = SHOT_STATES.ACCURACY; this.elapsed = 0;
      const club = this.resolveClub(ball);
      const putting = club === 'putter' || clubById(this.config, club)?.mode === 'putt';
      this.impactProfile = this.timingProfile === 'classic' && putting ? 'putt' : this.timingProfile;
      this.gaugePosition = accuracyStartPosition(this.power, this.config, this.impactProfile);
      this.accuracy = gaugeAccuracy(this.gaugePosition, this.config, this.impactProfile);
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
