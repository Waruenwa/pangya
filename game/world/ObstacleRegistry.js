import { COURSE_OBSTACLES } from './obstacleMetadata.js';

function immutableCopy(value) {
  if (!value || typeof value !== 'object') return value;
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, child]) => [key, immutableCopy(child)])));
}

export class ObstacleRegistry {
  constructor(obstacles = COURSE_OBSTACLES) {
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
  }
}
