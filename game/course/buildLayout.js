import { getTerrainHeight } from './terrainData.js';

export function buildLayout(base, layout, region) {
  const hole = structuredClone(base);
  const { number, distance, par, wind, bend, width, edges, bay, sand, hills, groves } = layout;
  const end = 8 + distance;
  Object.assign(hole, { number, holeId: region + '_' + number, par, wind, tee: { x: 0, z: 8 } });
  // Offsets are measured from the green, looking down the course from the tee.
  const [dx, dz] = layout.pinOffset ?? [0, 0];
  if (dx || dz) hole.surfaceGeometry.green.center = { x: 0, z: end };
  hole.cup.position = { x: dx, z: end + dz };
  const [x, z, radiusX, radiusZ] = bay;
  const water = {
    ...hole.hazards.waters[0],
    id: 'bay_' + number,
    saltwater: region === 'azure',
    position: { x, z },
    radiusX,
    radiusZ,
    depth: 3,
    shore: 0.09,
    surfaceHeight: -0.14,
  };
  hole.hazards.waters = [water];
  Object.assign(hole.hazards.boundary, { minX: -74, maxX: 74, minZ: -25, maxZ: end + 42 });
  Object.assign(hole.surfaceGeometry.fairway, {
    originZ: 8,
    minZ: 32,
    maxZ: end - 9,
    centerAmplitude: bend,
    centerPeriod: distance,
    width,
    edges: edges.map(([z, left, right]) => ({ z, left, right })),
  });
  hole.surfaceGeometry.bunkers = sand.map(([x, z, rx, rz, rotation]) => ({ x, z, rx, rz, rotation }));
  hole.terrain = {
    version: 2,
    id: hole.holeId,
    basins: [water],
    hills: [...hills, ...sand.map(([x, z, rx, rz]) => [x, z, rx, rz, -0.32])].map(([x, z, rx, rz, height]) => ({
      x,
      z,
      rx,
      rz,
      height,
    })),
  };
  const tree = base.obstacles.find((o) => o.type === 'tree');
  hole.obstacles = groves.flatMap(([cx, cz], i) =>
    [0, 1, 2].map((j) => {
      const size = 1 + 0.12 * ((i + 2 * j) % 5);
      const x = cx + Math.sign(cx) * 4 * j,
        z = cz + [0, 6, -4][j];
      return {
        ...tree,
        id: (region === 'azure' ? 'coast' : region) + '_tree_' + i + '_' + j,
        radius: 0.325 * size,
        height: 3.8 * size,
        position: { x, y: getTerrainHeight(x, z, hole.terrain) + 1.9 * size, z },
        visual: { size, side: Math.sign(x), shrub: j === 1 },
      };
    }),
  );
  return hole;
}
