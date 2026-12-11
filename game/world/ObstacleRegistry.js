import { COURSE_OBSTACLES } from './obstacleMetadata.js';
import { treeParts } from './treeParts.js';

function immutableCopy(value) {
  if (!value || typeof value !== 'object') return value;
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, child]) => [key, immutableCopy(child)])));
}

function centeredBounds(p, r) {
  return { minX: p.x - r.x, maxX: p.x + r.x, minY: p.y - r.y, maxY: p.y + r.y, minZ: p.z - r.z, maxZ: p.z + r.z };
}

function vegetationGroup(tree, terrain) {
  const parts = treeParts(tree, terrain);
  const branches = parts.branches.map(branch => {
    const half = branch.height / 2 - branch.radius, r = branch.radius, a = branch.axis;
    return immutableCopy({ ...branch, bounds: centeredBounds(branch.position, {
      x: r + Math.abs(a.x) * half, y: r + Math.abs(a.y) * half, z: r + Math.abs(a.z) * half,
    }) });
  });
  const volumes = parts.volumes.map(volume => {
    const radii = Object.fromEntries(Object.entries(volume.scale).map(([axis, size]) => [axis, size * volume.volumeScale]));
    return immutableCopy({ ...volume, radii, bounds: centeredBounds(volume.position, radii) });
  });
  const bounds = { ...tree.bounds };
  for (const part of [...branches, ...volumes]) {
    for (const axis of ['X', 'Y', 'Z']) {
      bounds['min' + axis] = Math.min(bounds['min' + axis], part.bounds['min' + axis]);
      bounds['max' + axis] = Math.max(bounds['max' + axis], part.bounds['max' + axis]);
    }
  }
  return Object.freeze({ bounds: Object.freeze(bounds), branches: Object.freeze(branches), volumes: Object.freeze(volumes) });
}

export class ObstacleRegistry {
  constructor(obstacles = COURSE_OBSTACLES, vegetationTerrain) {
    const ids = new Set();
    this.obstacles = Object.freeze(obstacles.map(obstacle => {
      if (typeof obstacle.id !== 'string' || !obstacle.id || obstacle.id.startsWith('@') || ids.has(obstacle.id)) throw new Error('Obstacle IDs must be unique stable strings.');
      ids.add(obstacle.id);
      if (!['sphere', 'capsule', 'box'].includes(obstacle.shape) || !obstacle.position ||
        !['x', 'y', 'z'].every(axis => Number.isFinite(obstacle.position[axis]))) throw new Error(`Invalid collider ${obstacle.id}`);
      if (!Number.isFinite(obstacle.restitution) || obstacle.restitution < 0 || obstacle.restitution > 1 ||
        !Number.isFinite(obstacle.friction) || obstacle.friction < 0 || obstacle.friction > 1 ||
        !Number.isFinite(obstacle.rotation ?? 0)) throw new Error(`Invalid material/rotation ${obstacle.id}`);
      if (obstacle.shape === 'box' ? !obstacle.dimensions || !['x', 'y', 'z'].every(a => Number.isFinite(obstacle.dimensions[a]) && obstacle.dimensions[a] > 0) :
        !Number.isFinite(obstacle.radius) || obstacle.radius <= 0 ||
        (obstacle.shape === 'capsule' && (!Number.isFinite(obstacle.height) || obstacle.height < 2 * obstacle.radius))) throw new Error(`Invalid dimensions ${obstacle.id}`);
      const yaw = obstacle.rotation ?? 0;
      const halfX = obstacle.shape === 'box' ? (Math.abs(Math.cos(yaw)) * obstacle.dimensions.x + Math.abs(Math.sin(yaw)) * obstacle.dimensions.z) / 2 : obstacle.radius;
      const halfZ = obstacle.shape === 'box' ? (Math.abs(Math.sin(yaw)) * obstacle.dimensions.x + Math.abs(Math.cos(yaw)) * obstacle.dimensions.z) / 2 : obstacle.radius;
      const halfY = obstacle.shape === 'sphere' ? obstacle.radius : obstacle.shape === 'capsule' ? obstacle.height / 2 : obstacle.dimensions.y / 2;
      return immutableCopy({ ...obstacle, rotation: yaw, bounds: {
        minX: obstacle.position.x - halfX, maxX: obstacle.position.x + halfX,
        minY: obstacle.position.y - halfY, maxY: obstacle.position.y + halfY,
        minZ: obstacle.position.z - halfZ, maxZ: obstacle.position.z + halfZ,
      } });
    }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    this.enabled = Object.freeze(this.obstacles.filter(obstacle => obstacle.collisionEnabled));
    this.vegetation = Object.freeze(vegetationTerrain ? this.enabled
      .filter(obstacle => obstacle.type === 'tree' && obstacle.visual?.size > 0)
      .map(tree => vegetationGroup(tree, vegetationTerrain)) : []);
    this.branches = Object.freeze(this.vegetation.flatMap(tree => tree.branches));
  }
}
