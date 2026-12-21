import { getTerrainHeight } from './terrainData.js';
import { cutCupOpening, cutTerrainOpening, stitchCupOpening } from './cupGeometry.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { RENDER_CONFIG } from '../config/renderConfig.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { fairwayDistance, greenDistance, teeDistance, bunkerDistance, getSurfaceType } from './surfaceMetadata.js';
export { BUNKERS } from './surfaceMetadata.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const palette = {
  rough: rgb('#3d9545'),
  roughHighlight: rgb('#53ab4d'),
  fairway: rgb('#88d349'),
  fairwayEdge: rgb('#5fb546'),
  green: rgb('#9fe45c'),
  fringe: rgb('#49893d'),
  apron: rgb('#72b54a'),
  tee: rgb('#a9df64'),
  sand: rgb('#ffe6ac'),
  sandDeep: rgb('#f2cb82'),
  sandLip: rgb('#b89a5c'),
};
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// One continuous shared height surface; colors mark lies without stacked geometry.
export function courseSurface(x, z, gameConfig = C) {
  const geometry = gameConfig.surfaceGeometry;
  const fairway = fairwayDistance(x, z, geometry);
  const macroWave = 0.5 + 0.5 * Math.sin(x * 0.085 + z * 0.06);
  const roughBase = mix(palette.rough, palette.roughHighlight, macroWave * 0.45);
  let color = mix(palette.fairway, roughBase, smooth(-0.45, 0.85, fairway));
  // Subtle crisp first-cut border collar around the fairway
  const edgeBand = (1 - smooth(0, 0.9, Math.abs(fairway + 0.15))) * 0.32;
  color = mix(color, palette.fairwayEdge, edgeBand);

  const surface = getSurfaceType(x, z, gameConfig);
  const kind = surface === 'bunker' ? 'sand' : surface;

  // Gentle sunlit micro-variation on fairway (crisp mowing stripes come from the fairway texture)
  if (fairway < 0) {
    const glow = Math.sin(x * 0.12 + z * 0.09) * 0.02;
    color = color.map(v => Math.max(0, Math.min(1, v + glow)));
  }

  const green = greenDistance(x, z, gameConfig.hole, geometry);
  const { center = gameConfig.hole, radiusX, radiusZ } = geometry.green;
  const u = (x - center.x) / radiusX, v = (z - center.z) / radiusZ;
  const apron = 1.19 + .095 * Math.min(1, Math.max(0, -v)) + .026 * Math.sin(4.5 * u + 2.7 * v);
  color = mix(color, palette.apron, 1 - smooth(apron - .016, apron + .023, green));
  color = mix(color, palette.fringe, 1 - smooth(1.061, 1.092, green));
  color = mix(color, palette.green, 1 - smooth(.99, 1.013, green));

  const tee = teeDistance(x, z, gameConfig.tee, geometry);
  color = mix(color, palette.tee, 1 - smooth(0.85, 1.08, tee));

  for (const bunker of geometry.bunkers) {
    const shape = bunkerDistance(x, z, bunker);
    // Recessed lip shadow collar + warm golden bowl gradient inside bunker
    color = mix(color, palette.sandLip, 1 - smooth(0.92, 1.1, shape));
    const sandBowl = mix(palette.sand, palette.sandDeep, smooth(0.25, 0.92, shape));
    color = mix(color, sandBowl, 1 - smooth(0.76, 0.95, shape));
  }
  return { kind, color, height: getTerrainHeight(x, z, gameConfig.terrain) };
}

function terrainAxis(min, max, spacing, teeCenter, teeRadius, teeSpacing) {
  const steps = Math.ceil((max - min) / spacing);
  const coordinates = [min];
  for (let i = 1; i <= steps; i++) {
    const start = min + (i - 1) / steps * (max - min);
    const end = min + i / steps * (max - min);
    // Keep the small tee outline smooth on the coarser long-hole grid.
    if (teeSpacing < spacing && end - start > teeSpacing && start < teeCenter + teeRadius + 1 && end > teeCenter - teeRadius - 1) {
      coordinates.push((start + end) / 2);
    }
    coordinates.push(end);
  }
  return coordinates;
}

function patchRange(axis, center, distance) {
  if (center - distance < axis[0] || center + distance > axis.at(-1)) return null;
  return [Math.max(0, axis.findIndex(value => value >= center - distance) - 1),
    axis.findIndex(value => value >= center + distance)];
}

function perimeterIndices(left, right, near, far, grid, stride) {
  const perimeter = [];
  for (let col = left; col <= right; col++) perimeter.push(grid[near * stride + col]);
  for (let row = near + 1; row <= far; row++) perimeter.push(grid[row * stride + right]);
  for (let col = right - 1; col >= left; col--) perimeter.push(grid[far * stride + col]);
  for (let row = far - 1; row > near; row--) perimeter.push(grid[row * stride + left]);
  return perimeter;
}

export function buildTerrainData(config = RENDER_CONFIG.terrain, gameConfig = C) {
  const terrain = new TerrainSystem(gameConfig);
  const { minX, maxX, minZ, maxZ, spacing, teeSpacing = spacing, horizon } = config;
  const tee = gameConfig.surfaceGeometry.tee;
  const xs = terrainAxis(minX, maxX, spacing, gameConfig.tee.x, tee.radiusX, teeSpacing);
  const zs = terrainAxis(minZ, maxZ, spacing, gameConfig.tee.z, tee.radiusZ, teeSpacing);
  const columns = xs.length - 1, rows = zs.length - 1;
  const positions = [], normals = [], colors = [], indices = [];
  function vertex(x, z) {
    const index = positions.length / 3;
    positions.push(x, terrain.heightAt(x, z), z);
    const n = terrain.normalAt(x, z); normals.push(n.x, n.y, n.z);
    colors.push(...courseSurface(x, z, gameConfig).color, 1);
    return index;
  }
  const stride = columns + 1;
  const cup = terrain.cup;
  const xRange = patchRange(xs, cup.position.x, cup.radius + spacing);
  const zRange = patchRange(zs, cup.position.z, cup.radius + spacing);
  const patch = xRange && zRange;
  const [left, right] = xRange ?? [0, 0], [near, far] = zRange ?? [0, 0];
  const grid = [];
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const inside = patch && row > near && row < far && col > left && col < right;
    grid.push(inside ? -1 : vertex(xs[col], zs[row]));
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      if (patch && row >= near && row < far && col >= left && col < right) continue;
      const i = row * stride + col, a = grid[i], b = grid[i + 1], c = grid[i + stride], d = grid[i + stride + 1];
      // Babylon's left-handed front-face winding (same as CreateTiledGround).
      indices.push(a, b, c, b, d, c);
    }
  }
  if (patch) stitchCupOpening(perimeterIndices(left, right, near, far, grid, stride), cup, positions, indices, vertex);
  // Stitch a flat outer skirt to the perimeter, with no second ground underneath.
  const perimeter = perimeterIndices(0, columns, 0, rows, grid, stride);
  const outer = perimeter.map(index => {
    const x = positions[index * 3], z = positions[index * 3 + 2];
    const middleZ = (minZ + maxZ) / 2;
    const scale = horizon / Math.max(maxX - minX, maxZ - minZ);
    return vertex(x * scale, middleZ + (z - middleZ) * scale);
  });
  for (let i = 0; i < perimeter.length; i++) {
    const next = (i + 1) % perimeter.length;
    indices.push(perimeter[i], outer[i], perimeter[next], perimeter[next], outer[i], outer[next]);
  }
  const colorAt = (x, z) => courseSurface(x, z, gameConfig).color;
  const data = { positions, normals, colors, indices };
  let result = patch ? data : cutCupOpening(data, cup, terrain, colorAt);
  for (const water of (gameConfig.hazards.enabled ? gameConfig.hazards.waters : []).filter(water => water.enabled)) {
    const ring = Array.from({ length: 64 }, (_, i) => ({ x: water.position.x + Math.cos(i * Math.PI / 32) * water.radiusX,
      z: water.position.z + Math.sin(i * Math.PI / 32) * water.radiusZ }));
    result = cutTerrainOpening(result, ring, terrain, colorAt);
  }
  // World-space UVs also cover the vertices introduced by cup/pond cutouts.
  result.uvs = [];
  for (let i = 0; i < result.positions.length; i += 3) result.uvs.push(result.positions[i] * .12, result.positions[i + 2] * .12);
  return result;
}
