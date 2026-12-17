import { buildLayout } from './buildLayout.js';
import { highlandLayouts } from './highlandLayouts.js';
import { coastLayouts } from './azureCoast.js';
import { crystalLake } from './crystalLake.js';
import { emeraldValley } from './emeraldValley.js';
import { CLOVER_COURSE, courseHoleConfig } from './courseData.js';
import { GAME_CONFIG } from '../config/gameConfig.js';

// Softer fairway limits rollout on the downhill drive. Keep the same launch,
// spin, putting and rough settings as the rest of the round.
const emeraldPhysics = {
  ...GAME_CONFIG,
  surfaces: Object.freeze({
    ...GAME_CONFIG.surfaces,
    fairway: Object.freeze({
      ...GAME_CONFIG.surfaces.fairway,
      rolling: 2,
      normalLanding: Object.freeze({ restitution: 0.25, retention: 0.55 }),
      flightLanding: Object.freeze({ minimumRetention: 0.38, checkFriction: 0.84, skipFriction: 0.26 }),
    }),
  }),
};

function practiceConfig(name, build, bounds, physics = GAME_CONFIG, courseId = 'clover-test') {
  const hole = build(CLOVER_COURSE.holes[0]);
  return courseHoleConfig(
    {
      ...CLOVER_COURSE,
      courseId,
      name,
      renderTerrain: { ...CLOVER_COURSE.renderTerrain, ...bounds },
      holes: [hole],
    },
    hole.holeId,
    physics,
  );
}

export const TEST_ROUND = Object.freeze([
  GAME_CONFIG,
  practiceConfig('Crystal Lake', crystalLake, { maxZ: 292 }),
  practiceConfig('Emerald Valley', emeraldValley, { minX: -92, maxX: 92, minZ: -32, maxZ: 500 }, emeraldPhysics),
  ...coastLayouts.map(layout => practiceConfig(layout.name, base => buildLayout(base, layout, 'azure'),
    { minX: -82, maxX: 82, minZ: -32, maxZ: layout.distance + 58 }, GAME_CONFIG, 'azure-coast')),
  ...highlandLayouts.map(layout => {
    const sakura = layout.number <= 9;
    return practiceConfig(layout.name, base => buildLayout(base, layout, sakura ? 'sakura' : 'celestial'),
      { minX: -82, maxX: 82, minZ: -32, maxZ: layout.distance + 58, spacing: 2.4, teeSpacing: 1.2 },
      GAME_CONFIG, sakura ? 'sakura-highlands' : 'celestial-isles');
  }),
]);
