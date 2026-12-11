import { getTerrainHeight } from '../course/terrainData.js';
import { fairwayCenter } from '../course/surfaceMetadata.js';
const freeze = value => {
  for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child);
  return Object.freeze(value);
};

// World metres, yaw radians. Capsule height includes both hemispherical ends.
// Groves occupy the rough in staggered groups with open stretches between them.
const treeGroves = [
  [[-23, -8, 0.85], [-32, 9, 1.15], [-24, 17, 1.04], [-36, 20, 1.39], [-29, 30, 1.21]],
  [[32, 7, 1.03], [42, 16, 1.28], [38, 27, 1.12], [49, 32, 1.37]],
  [[-15, 73, 0.91], [-25, 82, 1.23], [-19, 90, 1.08]],
  [[63, 74, 1.02], [67, 86, 1.18], [76, 96, 1.32]],
  [[-35, 130, 1.17], [-25, 140, 1.35], [-39, 149, 1.19], [-31, 163, 1.27]],
  [[-18, 197, 1.13], [-27, 210, 1.41], [-18, 219, 1.06]],
  [[68, 207, 1.16], [76, 218, 1.36], [72, 232, 0.93]],
  [[-13, 278, 1.1], [-23, 285, 1.28], [-18, 296, 0.84]],
  [[51, 294, 1.05], [61, 300, 1.3], [57, 315, 1.45]],
  [[-30, 354, 1.07], [-39, 364, 1.36], [-33, 376, 1.22]],
  [[34, 378, 1.01], [44, 384, 1.26], [37, 392, 1.13], [50, 397, 1.4]],
];
export const TREE_OBSTACLES = freeze(treeGroves.flat().map(([x, z, size], i) => {
  const side = Math.sign(x - fairwayCenter(z));
  return { id: `tree_${String(i).padStart(2, '0')}`, type: 'tree', shape: 'capsule',
    position: { x, y: getTerrainHeight(x, z) + 1.9 * size, z }, rotation: 0, radius: 0.325 * size, height: 3.8 * size,
    restitution: 0.35, friction: 0.45, collisionEnabled: true, visual: { size, side, shrub: i % 3 !== 1 } };
}));

const obstacles = [
  ...TREE_OBSTACLES,
  { id: 'rock_01', type: 'rock', shape: 'sphere', position: { x: 38, y: 1.25, z: 14 }, radius: 1.25,
    rotation: 0, restitution: 0.6, friction: 0.25, collisionEnabled: true },
  { id: 'rock_02', type: 'rock', shape: 'sphere', position: { x: -9, y: 1, z: 188 }, radius: 1,
    rotation: 0, restitution: 0.55, friction: 0.3, collisionEnabled: true },
  { id: 'rock_green', type: 'rock', shape: 'sphere', position: { x: 33, y: 0.8, z: 413 }, radius: 0.8,
    rotation: 0, restitution: 0.5, friction: 0.3, collisionEnabled: true },
  { id: 'wall_01', type: 'wall', shape: 'box', position: { x: -33, y: 1.5, z: 46 }, rotation: 0.2,
    dimensions: { x: 7, y: 3, z: 0.24 }, restitution: 0.55, friction: 0.3, collisionEnabled: true },
];
export const COURSE_OBSTACLES = freeze(obstacles.map(o => o.type === 'tree' ? o :
  { ...o, position: { ...o.position, y: o.position.y + getTerrainHeight(o.position.x, o.position.z) } }));
