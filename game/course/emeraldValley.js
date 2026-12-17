import { getTerrainHeight } from './terrainData.js';

export function isEmeraldValley(config) {
  return config.courseId === 'clover-test' && config.holeId === 'practice_3';
}

export function emeraldValley(meadow) {
  const hole = structuredClone(meadow);
  hole.number = 3;
  hole.holeId = 'practice_3';
  hole.par = 5;
  hole.tee = { x: 0, z: 8 };
  hole.cup.position = { x: 0, z: hole.tee.z + 430 };
  hole.wind = { speed: 2, direction: Math.PI };
  hole.hazards.waters = [];
  Object.assign(hole.hazards.boundary, { minX: -86, maxX: 86, minZ: -28, maxZ: 490 });
  hole.surfaceGeometry.fairway = {
    ...hole.surfaceGeometry.fairway,
    minZ: 44,
    maxZ: 409,
    originZ: 8,
    width: 32.5,
    centerAmplitude: 4,
    centerPeriod: 430,
    edges: [
      [44, -1, 1],
      [87, 1, -1],
      [136, -1, 0],
      [193, 1, 0],
      [244, 0, -1],
      [293, -1, 1],
      [361, 1, -1],
      [409, -1, 0],
    ].map(([z, left, right]) => ({ z, left, right })),
  };
  const bunkers = [
    // Follow the right fairway edge, leaving the direct drive open.
    { x: 32, z: hole.tee.z + 206, rx: 7, rz: 12, rotation: 0.26 },
    { x: -24, z: 430, rx: 6, rz: 9, rotation: -0.36 },
    { x: 24, z: 445, rx: 6, rz: 9, rotation: 0.4 },
  ];
  hole.surfaceGeometry.bunkers = bunkers;
  const hills = [
    [0, 8, 80, 125, 5.5],
    [0, 438, 48, 44, 0.5],
    [-69, 50, 30, 80, 9],
    [72, 82, 33, 90, 12],
    [-74, 154, 34, 90, 14],
    [78, 205, 36, 102, 11],
    [-71, 255, 31, 85, 9],
    [74, 332, 33, 94, 13],
    [-74, 370, 34, 97, 13],
    [-58, 458, 28, 58, 8],
    [64, 452, 33, 68, 7],
    ...bunkers.map(({ x, z, rx, rz }) => [x, z, rx, rz, -0.4]),
  ].map(([x, z, rx, rz, height]) => ({ x, z, rx, rz, height }));
  hole.terrain = { version: 2, id: hole.holeId, hills, basins: [] };
  const tree = hole.obstacles.find((o) => o.type === 'tree');
  const groves = [
    [-23, 17],
    [26, 20],
    [-48, 66],
    [54, 91],
    [-53, 133],
    [54, 163],
    [-55, 212],
    [53, 244],
    [-52, 285],
    [58, 316],
    [-51, 353],
    [52, 388],
    [-45, 424],
    [43, 450],
    [-32, 473],
    [26, 477],
  ];
  hole.obstacles = groves.flatMap(([cx, cz], i) =>
    [0, 1].map((j) => {
      const x = cx + Math.sign(cx) * j * 8,
        z = cz + j * (i % 2 ? 9 : 6);
      const size = 1.12 + ((i * 3 + j * 7) % 9) * 0.075;
      return {
        ...tree,
        id: 'emerald_tree_' + (2 * i + j),
        radius: 0.325 * size,
        height: 3.8 * size,
        position: { x, y: getTerrainHeight(x, z, hole.terrain) + 1.9 * size, z },
        visual: { size, side: Math.sign(x), shrub: j === 0 },
      };
    }),
  );
  return hole;
}
