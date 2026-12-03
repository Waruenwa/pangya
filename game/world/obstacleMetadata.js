import { getTerrainHeight } from '../course/terrainData.js';
const freeze = value => {
  for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child);
  return Object.freeze(value);
};

// World metres, yaw radians. Capsule height includes both hemispherical ends.
// The tree layout is the existing procedural layout, moved into shared metadata.
export const TREE_OBSTACLES = freeze(Array.from({ length: 36 }, (_, i) => {
  const side = i % 2 ? 1 : -1;
  const z = -18 + Math.floor(i / 2) * 6.3 + Math.sin(i * 2.7) * 2;
  const x = side * (21 + Math.sin(i * 1.9) * 5 + (i % 3) * 2);
  const size = 0.8 + (Math.sin(i * 4.3) + 1) * 0.17;
  return { id: `tree_${String(i).padStart(2, '0')}`, type: 'tree', shape: 'capsule',
    position: { x, y: getTerrainHeight(x, z) + 1.9 * size, z }, rotation: 0, radius: 0.325, height: 3.8 * size,
    restitution: 0.35, friction: 0.45, collisionEnabled: true, visual: { size, side, shrub: i % 2 === 0 } };
}));

const obstacles = [
  ...TREE_OBSTACLES,
  { id: 'rock_01', type: 'rock', shape: 'sphere', position: { x: 4, y: 1.25, z: 14 }, radius: 1.25,
    rotation: 0, restitution: 0.6, friction: 0.25, collisionEnabled: true },
  { id: 'rock_02', type: 'rock', shape: 'sphere', position: { x: -7, y: 1, z: 39 }, radius: 1,
    rotation: 0, restitution: 0.55, friction: 0.3, collisionEnabled: true },
  { id: 'rock_green', type: 'rock', shape: 'sphere', position: { x: 7, y: 0.8, z: 65 }, radius: 0.8,
    rotation: 0, restitution: 0.5, friction: 0.3, collisionEnabled: true },
  { id: 'wall_01', type: 'wall', shape: 'box', position: { x: -10, y: 1.5, z: 24 }, rotation: 0.2,
    dimensions: { x: 7, y: 3, z: 0.24 }, restitution: 0.55, friction: 0.3, collisionEnabled: true },
];
export const COURSE_OBSTACLES = freeze(obstacles.map(o => o.type === 'tree' ? o :
  { ...o, position: { ...o.position, y: o.position.y + getTerrainHeight(o.position.x, o.position.z) } }));
