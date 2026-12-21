import { CLOVER_TERRAIN, sampleTerrain } from './terrainData.js';
import { CLOVER_SURFACES } from './surfaceData.js';
import { getSurfaceType } from './surfaceMetadata.js';
import { COURSE_OBSTACLES } from '../world/obstacleMetadata.js';
import { HAZARD_CONFIG } from '../config/hazardConfig.js';
import { HazardRegistry } from '../world/HazardRegistry.js';
import { ObstacleRegistry } from '../world/ObstacleRegistry.js';
import { createHoleData } from './holeData.js';
import { waterDistance } from '../rules/HazardDetection.js';

const freeze = object => { for (const value of Object.values(object)) if (value && typeof value === 'object' && !Object.isFrozen(value)) freeze(value); return Object.freeze(object); };
export const CLOVER_COURSE = freeze({ schemaVersion: 1, courseId: 'clover-meadow', version: 3,
  name: 'Clover Meadow', units: 'metres', upAxis: 'Y',
  renderTerrain: { minX: -64, maxX: 94, minZ: -28, maxZ: 430, spacing: 2, teeSpacing: 1, horizon: 1800 },
  holes: [{ holeId: 'hole_01', number: 1, par: 4, tee: { x: 0, z: 0 },
    cup: { position: { x: 0, z: 392 }, radius: 0.55, depth: 0.95, lipWidth: 0.035,
      flagstickEnabled: false, rimRoll: true, flagstickRadius: 0.0325, flagstickHeight: 3.3, beam: { mode: 'CAPTURE' } },
    vegetationPhysics: true, terrain: CLOVER_TERRAIN, surfaceGeometry: CLOVER_SURFACES, obstacles: COURSE_OBSTACLES, hazards: HAZARD_CONFIG }],
});

function serializable(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (!value || typeof value !== 'object' || ancestors.has(value) || (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)) throw new Error('Course data must be finite, acyclic plain JSON data');
  ancestors.add(value); for (const child of Object.values(value)) serializable(child, ancestors); ancestors.delete(value);
}
const positive = value => Number.isFinite(value) && value > 0;
const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
export function courseCupOptions(course, hole) {
  return { ...hole.cup, beam: Object.freeze({ ...course.beam, ...hole.cup.beam }) };
}

export function validateCourseData(source, ballRadius = 0.22) {
  serializable(source);
  const data = JSON.parse(JSON.stringify(source));
  if (data.schemaVersion !== 1 || !Number.isSafeInteger(data.version) || data.version < 1 || typeof data.courseId !== 'string' || !data.courseId ||
      typeof data.name !== 'string' || !data.name || data.units !== 'metres' || data.upAxis !== 'Y' || !Array.isArray(data.holes) || !data.holes.length || !positive(ballRadius)) throw new Error('Unsupported/invalid course');
  const r = data.renderTerrain;
  if (!r || !(r.minX < r.maxX && r.minZ < r.maxZ) || !positive(r.spacing) || !positive(r.horizon) ||
      (r.teeSpacing !== undefined && (!positive(r.teeSpacing) || r.teeSpacing < r.spacing / 2 || r.teeSpacing > r.spacing)) ||
      Math.ceil((r.maxX-r.minX)/r.spacing)*Math.ceil((r.maxZ-r.minZ)/r.spacing)>250000) throw new Error('Invalid/excessive terrain grid');
  const ids = new Set(), numbers = new Set();
  for (const hole of data.holes) {
    if (typeof hole.holeId !== 'string' || !hole.holeId || hole.holeId.startsWith('@') || ids.has(hole.holeId) ||
        !Number.isSafeInteger(hole.number) || hole.number < 1 || numbers.has(hole.number) || !Number.isSafeInteger(hole.par) || hole.par < 1 || !point(hole.tee) || !point(hole.cup?.position)) throw new Error('Invalid/duplicate hole');
    ids.add(hole.holeId); numbers.add(hole.number);
    if (![1,2].includes(hole.terrain?.version) || !Array.isArray(hole.terrain.hills)) throw new Error('Invalid terrain version');
    for (const hill of hole.terrain.hills) if (!point(hill) || !positive(hill.rx) || !positive(hill.rz) || !Number.isFinite(hill.height)) throw new Error('Invalid terrain hill');
    const s = hole.surfaceGeometry, f = s?.fairway;
    if (s?.version !== 1 || s.generator !== 'clover' || !f || !(f.minZ < f.maxZ) || !positive(f.centerPeriod) || !positive(f.width) || !positive(f.endScale) ||
        !Number.isFinite(f.originZ+f.centerOffset+f.centerAmplitude+f.waveAmplitude+f.waveFrequency+f.rippleAmplitude+f.rippleFrequency) ||
        f.width <= Math.abs(f.waveAmplitude)+Math.abs(f.rippleAmplitude) || !positive(s.green?.radiusX) || !positive(s.green?.radiusZ) ||
        !positive(s.tee?.radiusX) || !positive(s.tee?.radiusZ) || !Array.isArray(s.bunkers)) throw new Error('Invalid surface generator');
    if (f.edges !== undefined) {
      const minHalfWidth = f.width - Math.abs(f.waveAmplitude) - Math.abs(f.rippleAmplitude);
      if (!Array.isArray(f.edges) || f.edges.some((edge, i) => !edge ||
          !Number.isFinite(edge.z) || edge.z < f.minZ || edge.z > f.maxZ || (i > 0 && edge.z <= f.edges[i - 1].z) ||
          !Number.isFinite(edge.left) || !Number.isFinite(edge.right) || Math.min(edge.left, edge.right) <= -minHalfWidth)) {
        throw new Error('Invalid fairway edges');
      }
    }
    for (const b of s.bunkers) if (!point(b) || !positive(b.rx) || !positive(b.rz) ||
      (b.rotation !== undefined && !Number.isFinite(b.rotation))) throw new Error('Invalid bunker');
    if (s.green.center !== undefined && (!point(s.green.center) ||
        getSurfaceType(hole.cup.position.x, hole.cup.position.z, hole) !== 'green')) {
      throw new Error('Cup must be on the green');
    }
    const registry = new HazardRegistry(hole.hazards); new ObstacleRegistry(hole.obstacles);
    for (const o of hole.obstacles) if (!['tree','rock','wall'].includes(o.type) || (o.type === 'tree' && (o.shape !== 'capsule' || !positive(o.visual?.size) || !Number.isFinite(o.visual?.side)))) throw new Error('Invalid obstacle visual');
    if (JSON.stringify(hole.terrain.basins ?? []) !== JSON.stringify(hole.hazards.waters)) throw new Error('Terrain basins and hazard waters must share data');
    const terrain = { heightAt: (x,z) => sampleTerrain(x,z,hole.terrain).height };
    createHoleData({ hole: hole.cup.position, holeNumber: hole.number, holeRadius: hole.cup.radius,
      cup: { ...courseCupOptions(data, hole), id: hole.holeId }, ballRadius }, terrain);
    const tee = { ...hole.tee, y: terrain.heightAt(hole.tee.x,hole.tee.z)+ballRadius };
    if (registry.outside(tee) || registry.outside(hole.cup.position) || registry.waters.some(w=>waterDistance(tee,w)<=ballRadius)) throw new Error('Tee/cup must be playable');
  }
  return freeze(data);
}

// Flat config adapter preserves existing v1 shot commands and simulation APIs.
export function courseHoleConfig(course, holeId, physics) {
  const validated = validateCourseData(course, physics.ballRadius);
  const hole = validated.holes.find(hole => hole.holeId === holeId);
  if (!hole) throw new Error(`Unknown hole ${holeId}`);
  const { position, radius, ...cupOptions } = courseCupOptions(validated, hole);
  return Object.freeze({ ...physics, courseId: validated.courseId, courseVersion: validated.version, courseName: validated.name,
    holeId: hole.holeId, holeNumber: hole.number, par: hole.par, tee: hole.tee, vegetationPhysics: hole.vegetationPhysics === true,
    wind: Object.freeze({ ...physics.wind, ...hole.wind }), holeRadius: radius, hole: position, cup: Object.freeze({ ...cupOptions, id: hole.holeId }), terrain: hole.terrain,
    surfaceGeometry: hole.surfaceGeometry, obstacles: hole.obstacles, hazards: hole.hazards, renderTerrain: validated.renderTerrain });
}
