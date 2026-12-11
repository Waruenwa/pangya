import { CLOVER_WATER, CLOVER_BOUNDARY } from '../world/hazardMetadata.js';

export const HAZARD_CONFIG = Object.freeze({ version: 1, enabled: true,
  waters: CLOVER_WATER, boundary: CLOVER_BOUNDARY,
  rules: Object.freeze({
    water_stroke_distance_v1: Object.freeze({ penalty: 1, recovery: 'LAST_SHOT' }),
    ob_stroke_distance_v1: Object.freeze({ penalty: 1, recovery: 'LAST_SHOT' }),
  }),
  // OB on ground contact/rolling exit; airborne excursions may return to play.
  safety: Object.freeze({ minX: -250, maxX: 250, minZ: -200, maxZ: 650, minY: -30, maxY: 150, maxShotSeconds: 60 }),
  recoveryDelay: 0.65, notificationSeconds: 3,
});
