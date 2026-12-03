import { CLOVER_COURSE } from '../course/courseData.js';
export const RENDER_CONFIG = Object.freeze({
  nearClip: 0.15, farClip: 650,
  minRadius: 6, maxRadius: 55, minBeta: 0.35, maxBeta: 1.38,
  followRate: 9, returnRate: 5, returnDuration: 1.4,
  targetHeight: 0.45, cameraClearance: 0.9,
  targetRadius: 36, predictionInterval: 1 / 20,
  shadowSize: 1024, shadowDistance: 125,
  hudInterval: 1 / 30, debugInterval: 0.25,
  terrain: CLOVER_COURSE.renderTerrain,
});
