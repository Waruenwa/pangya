import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { GolfGame } from '../core/GolfGame.js';
import { createHoleData } from '../course/holeData.js';
import { courseHoleConfig, CLOVER_COURSE } from '../course/courseData.js';
import { sweepBeam } from '../physics/BeamImpact.js';
import { ShotPrediction } from '../systems/ShotPrediction.js';

const config = (mode, beam = {}) => ({ ...C, cup: { ...C.cup, beam: { mode, ...beam } } });
const getBall = (hole, offset, velocity, eligible = true) => ({
  position: { x: hole.position.x + offset.x, y: hole.position.y + offset.y, z: hole.position.z + offset.z },
  velocity, beamOffGreen: eligible,
});

test('course adapter retains a per-hole beam override without modifying the default', () => {
  assert.equal(C.cup.beam.mode, 'VISUAL_ONLY');
  const course = structuredClone(CLOVER_COURSE);
  course.beam = { mode: 'DISABLED', bonus: 75, flagVisible: false };
  course.holes[0].cup.beam = { mode: 'CAPTURE' };
  const selected = courseHoleConfig(course, C.holeId, C);
  assert.equal(new GolfGame(selected).physics.hole.data.beam.mode, 'CAPTURE');
  assert.equal(new GolfGame(selected).physics.hole.data.beam.bonus, 75);
  assert.equal(new GolfGame(selected).physics.hole.data.beam.flagVisible, false);
  assert.equal(C.cup.beam.mode, 'VISUAL_ONLY');
  assert.throws(() => new GolfGame(config('CAPTURE', { captureHeight: 9, visualHeight: 7 })), /beam/);
});

test('beam CCD catches a 100 m/s centre path from eight azimuths without expanding its radius', () => {
  const hole = createHoleData(config('CAPTURE'), { heightAt: () => 0 });
  for (let direction = 0; direction < 8; direction++) {
    const angle = direction / 8 * Math.PI * 2, x = Math.sin(angle), z = Math.cos(angle);
    const ball = getBall(hole, { x, y: 1.5, z }, { x: -100 * x, y: -1, z: -100 * z });
    const hit = sweepBeam(ball, hole, .02);
    assert.equal(hit.type, 'BEAM');
    assert.ok(Math.abs(hit.time - .0054) < 1e-9);
  }
  const clearBy = hole.beam.captureRadius + .0001;
  const miss = getBall(hole, { x: clearBy, y: 1.5, z: -1 }, { x: 0, y: -1, z: 100 });
  assert.equal(sweepBeam(miss, hole, .02), null);
  miss.position.x = hole.position.x + hole.beam.captureRadius;
  assert.equal(sweepBeam(miss, hole, .02), null);
});

test('height, direction, lie, putt, and speed gates leave ineligible movement alone', () => {
  const hole = createHoleData(config('CAPTURE'), { heightAt: () => 0 });
  const across = { x: 0, y: -1, z: 30 };
  for (const ball of [
    getBall(hole, { x: 0, y: 4, z: -1 }, across),
    getBall(hole, { x: 0, y: .4, z: -1 }, across),
    getBall(hole, { x: 0, y: 1.5, z: -1 }, { ...across, y: 1 }),
    getBall(hole, { x: 0, y: 1.5, z: -1 }, across, false),
    getBall(hole, { x: 0, y: 1.5, z: -1 }, { ...across, z: 120 }),
    { ...getBall(hole, { x: 0, y: 1.5, z: -1 }, across), putting: true },
  ]) assert.equal(sweepBeam(ball, hole, .05), null);
  const vertical = getBall(hole, { x: .1, y: 3.4, z: 0 }, { x: 0, y: -30, z: 0 });
  assert.ok(sweepBeam(vertical, hole, .02));
});

test('beam capture settles once, honours bonus eligibility, and resets cleanly', () => {
  for (const strokes of [1, 5]) {
    const game = new GolfGame(config('CAPTURE'));
    const { ball, physics } = game;
    Object.assign(ball, getBall(physics.hole.data, { x: 0, y: 1.5, z: -1 }, { x: 0, y: -1, z: 80 }));
    Object.assign(ball, { moving: true, motionState: 'AIRBORNE' });
    game.shot.state = 'BALL_MOVING';
    game.shot.strokes = strokes;
    let phaseSeen = false;
    for (let i = 0; i < 320; i++) {
      game.advance(C.fixedStep);
      phaseSeen ||= ball.holeState === 'BEAM_CAPTURE';
    }
    assert.ok(phaseSeen);
    assert.equal(game.snapshot().status, 'HOLE_COMPLETE');
    assert.equal(game.snapshot().strokes, strokes);
    assert.equal(game.snapshot().beamBonus, strokes === 1 ? 100 : 0);
    assert.equal(physics.hole.captureCount, 1);
    assert.equal(physics.hole.count, 1);
    assert.equal(physics.hole.last.type, 'BEAM');
    game.reset();
    assert.equal(game.snapshot().beamBonus, 0);
    assert.equal(game.snapshot().beamImpact, false);
  }
});

test('VISUAL_ONLY and DISABLED produce exactly the same collision and prediction', () => {
  const compare = mode => {
    const c = config(mode);
    const game = new GolfGame(c);
    const command = { version: 2, clubSetId: C.clubSet.id, clubId: '1W', power: .76, accuracy: 0,
      aimAngle: .17, spin: { vertical: 0, horizontal: 0 } };
    const prediction = new ShotPrediction(c).predict(game.ball, command, game.wind, { includeRoll: true });
    game.executeShot(command);
    for (let i = 0; i < 2400 && game.ball.moving; i++) game.advance(C.fixedStep);
    return { ball: game.ball, prediction };
  };
  assert.deepEqual(compare('VISUAL_ONLY'), compare('DISABLED'));
});
