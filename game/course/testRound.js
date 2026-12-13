import { CLOVER_COURSE, courseHoleConfig } from './courseData.js';
import { GAME_CONFIG } from '../config/gameConfig.js';

const meadow = CLOVER_COURSE.holes[0];
function practiceHole(number, par, length, mode, wind) {
  const hole = structuredClone(meadow);
  hole.number = number;
  hole.holeId = 'practice_' + number;
  hole.par = par;
  hole.tee = { x: 0, z: 8 };
  hole.cup.position = { x: 0, z: length + 8 };
  hole.cup.beam = { mode };
  hole.wind = wind;
  hole.terrain.id = hole.holeId;
  hole.surfaceGeometry.fairway = { ...hole.surfaceGeometry.fairway, maxZ: length, centerPeriod: length,
    centerAmplitude: 12, edges: [] };
  hole.obstacles = hole.obstacles.filter(o => o.position.z < length);
  hole.surfaceGeometry.bunkers = hole.surfaceGeometry.bunkers.filter(b => b.z < length);
  hole.hazards.boundary.maxZ = length + 40;
  return hole;
}

const practice = { ...CLOVER_COURSE, courseId: 'clover-test', name: 'Clover Practice',
  renderTerrain: { ...CLOVER_COURSE.renderTerrain, maxZ: 532 },
  holes: [practiceHole(2, 3, 145, 'CAPTURE', { speed: 2, direction: Math.PI / 2 }),
    practiceHole(3, 5, 480, 'DISABLED', { speed: 4, direction: Math.PI })] };

export const TEST_ROUND = Object.freeze([GAME_CONFIG,
  ...practice.holes.map(hole => courseHoleConfig(practice, hole.holeId, GAME_CONFIG))]);
