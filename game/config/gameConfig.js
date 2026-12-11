import { CLOVER_COURSE, courseCupOptions } from '../course/courseData.js';
import { FULL_SIZE_CLUB_SET } from './clubSet.js';
const hole = CLOVER_COURSE.holes[0];
const { position: cupPosition, radius: cupRadius, ...cupOptions } = courseCupOptions(CLOVER_COURSE, hole);
export const LEGACY_SURFACES = Object.freeze({
  tee: Object.freeze({ rolling: 1, restitution: 1, landingRetention: 0.98, shotPower: 1, shotAccuracy: 1, staticFriction: 0.18, dynamicFriction: 0.4, spinGrip: 0.9, spinRetention: 0.9, spinDecay: 1 }),
  fairway: Object.freeze({ rolling: 1, restitution: 1, landingRetention: 0.94, shotPower: 1, shotAccuracy: 1, staticFriction: 0.18, dynamicFriction: 0.45, spinGrip: 1, spinRetention: 0.82, spinDecay: 1 }),
  rough: Object.freeze({ rolling: 2.8, restitution: 0.5, landingRetention: 0.60, shotPower: 0.8, shotAccuracy: 1.25, staticFriction: 0.55, dynamicFriction: 0.65, spinGrip: 0.45, spinRetention: 0.3, spinDecay: 3 }),
  green: Object.freeze({ rolling: 0.38, restitution: 0.85, landingRetention: 0.98, shotPower: 1, shotAccuracy: 1, staticFriction: 0.075, dynamicFriction: 0.35, spinGrip: 1.1, spinRetention: 0.9, spinDecay: 0.7 }),
  bunker: Object.freeze({ rolling: 4.5, restitution: 0.12, landingRetention: 0.35, shotPower: 0.6, shotAccuracy: 1.6, staticFriction: 0.85, dynamicFriction: 0.8, spinGrip: 0.12, spinRetention: 0.08, spinDecay: 7 }),
});

function tuneSurface(type, rolling, restitution, retention) {
  return Object.freeze({ ...LEGACY_SURFACES[type], rolling,
    normalLanding: Object.freeze({ restitution, retention }) });
}

export const GAME_CONFIG = Object.freeze({
  clubSet: FULL_SIZE_CLUB_SET,
  physicsVersion: 4, courseId: CLOVER_COURSE.courseId, courseVersion: CLOVER_COURSE.version, courseName: CLOVER_COURSE.name,
  holeId: hole.holeId, holeNumber: hole.number, par: hole.par, terrain: hole.terrain, hazards: hole.hazards,
  tee: hole.tee, hole: cupPosition, ballRadius: 0.22, holeRadius: cupRadius,
  cup: Object.freeze({ ...cupOptions, id: hole.holeId }), surfaceGeometry: hole.surfaceGeometry,
  obstacles: hole.obstacles, vegetationPhysics: hole.vegetationPhysics === true, renderTerrain: CLOVER_COURSE.renderTerrain,
  gravity: 9.81, restitution: 0.38, bounceThreshold: 0.8,
  rollingFriction: 1.6, stopSpeed: 0.08,
  fixedStep: 1 / 120, maxFrameDelta: 0.1,
  minShotSpeed: 1, maxShotSpeed: 30, loft: Math.PI / 5,
  minPuttSpeed: 0.2, maxPuttSpeed: 6,
  aimSpeed: 0.8, accuracySpread: 0.18,
  powerPeriod: 2.4,
  gauge: Object.freeze({ perfectPosition: 0.16, accuracyWindow: 0.14, returnSpeed: 0.7 }),
  cameraBeta: 1.27, cameraRadius: 16,
  // Wind velocity: m/s in world X/Z; acceleration coefficient in 1/s.
  wind: Object.freeze({ enabled: true, speed: 3, direction: Math.PI / 3,
    coefficient: 0.32, seeded: false, seed: 2026, maxSpeed: 8 }),
  // Spin inputs are normalized arcade settings, not physical RPM.
  spin: Object.freeze({ max: 1, airDecay: 0.18, groundDecay: 1.4,
    sideAir: 0.12, verticalAir: 0.09, landingImpulse: 3.2,
    sideLandingImpulse: 0.8, maxLandingImpact: 8,
    // Per-unit-mass spin energy = 0.5 * energySpeed^2 * (vertical^2 + horizontal^2).
    // Ground coupling is m/s^2 per normalized arcade input, traction-limited.
    energySpeed: 7, groundCoupling: 3.8, sideGroundCoupling: 1.1,
    initialVertical: 0, initialHorizontal: 0 }),
  // Putting and the powered spin effects keep their original contact profiles.
  surfaces: Object.freeze({
    tee: tuneSurface('tee', 1, 0.72, 0.86),
    fairway: tuneSurface('fairway', 1.3, 0.52, 0.76),
    rough: tuneSurface('rough', 4, 0.24, 0.45),
    green: Object.freeze({ ...tuneSurface('green', 0.38, 0.42, 0.34),
      shallowLanding: Object.freeze({ minimumRetention: 0.40, checkFriction: 0.58, skipFriction: 0.09 }) }),
    bunker: tuneSurface('bunker', 7, 0.065, 0.10),
  }),
  accuracyFeedback: Object.freeze([
    Object.freeze({ max: 0.05, label: 'PERFECT' }), Object.freeze({ max: 0.2, label: 'GREAT' }),
    Object.freeze({ max: 0.5, label: 'GOOD' }), Object.freeze({ max: 1, label: 'MISS' }),
  ]),
});
