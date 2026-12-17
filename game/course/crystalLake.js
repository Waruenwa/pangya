import { getTerrainHeight } from './terrainData.js';

export function isCrystalLake(config) {
  return config.courseId === 'clover-test' && config.holeId === 'practice_2';
}

// Keep the practice round's saved hole ID. Both shore rendering and swept
// ball contact use the same ellipse, measured from the elevated tee.
export function crystalLake(meadow) {
  const hole = structuredClone(meadow);
  hole.number = 2;
  hole.holeId = 'practice_2';
  hole.par = 3;
  hole.tee = { x: 0, z: 8 };
  hole.cup.position = { x: 0, z: hole.tee.z + 205 };
  hole.wind = { speed: 2, direction: Math.PI / 2 };
  const lake = {
    ...hole.hazards.waters[0],
    id: 'crystal_lake',
    position: { x: 0, z: 105 },
    radiusX: 48,
    radiusZ: 81,
    shore: 0.12,
    depth: 3,
    surfaceHeight: -0.1,
  };
  hole.hazards.waters = [lake];
  hole.hazards.boundary.maxZ = 245;
  hole.surfaceGeometry.fairway = {
    ...hole.surfaceGeometry.fairway,
    minZ: 186,
    maxZ: 211,
    centerAmplitude: 0,
    width: 16,
    edges: [],
  };
  const bunkers = [
    { x: -20, z: 205, rx: 6, rz: 9, rotation: -0.48 },
    { x: 21, z: 219, rx: 6, rz: 10, rotation: 0.42 },
  ];
  hole.surfaceGeometry.bunkers = bunkers;
  const hills = [
    [0, 8, 38, 32, 5.5],
    [0, 213, 47, 37, 1.25],
    [-40, 36, 29, 40, 8],
    [49, 38, 28, 48, 11],
    [-58, 108, 28, 68, 15],
    [64, 112, 32, 72, 12],
    [-48, 174, 34, 54, 8],
    [47, 181, 30, 48, 7],
    [-34, 238, 36, 32, 5],
    [38, 237, 34, 37, 8],
    [4, 263, 58, 32, 6],
    ...bunkers.map(({ x, z, rx, rz }) => [x, z, rx, rz, -0.44]),
  ].map(([x, z, rx, rz, height]) => ({ x, z, rx, rz, height }));
  hole.terrain = { version: 2, id: hole.holeId, hills, basins: [lake] };
  const locations = [
    [-13, 14, 1.25],
    [-19, 18, 1.45],
    [-23, 26, 1.12],
    [16, 16, 1.36],
    [23, 21, 1.1],
    [-34, 35, 1.2],
    [-43, 48, 1.5],
    [-48, 59, 1.2],
    [38, 41, 1.45],
    [46, 50, 1.15],
    [-55, 91, 1.34],
    [-54, 106, 1.12],
    [55, 93, 1.46],
    [59, 99, 1.12],
    [54, 123, 1.3],
    [-50, 147, 1.3],
    [-45, 159, 1.15],
    [-39, 169, 1.42],
    [44, 160, 1.37],
    [39, 171, 1.1],
    [-33, 189, 1.18],
    [-40, 199, 1.5],
    [33, 193, 1.25],
    [41, 201, 1.34],
    [-33, 224, 1.24],
    [-24, 231, 1.42],
    [-18, 237, 1.1],
    [23, 238, 1.23],
    [33, 231, 1.45],
    [38, 222, 1.2],
  ];
  const tree = hole.obstacles.find((o) => o.type === 'tree');
  hole.obstacles = locations.map(([x, z, size], i) => ({
    ...tree,
    id: 'lake_tree_' + i,
    radius: 0.325 * size,
    height: 3.8 * size,
    position: { x, y: getTerrainHeight(x, z, hole.terrain) + 1.9 * size, z },
    visual: { size, side: Math.sign(x), shrub: i % 3 !== 1 },
  }));
  return hole;
}
