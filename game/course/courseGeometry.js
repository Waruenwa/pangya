import { getTerrainHeight } from './terrainData.js';
import { cutCupOpening, cutTerrainOpening } from './cupGeometry.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { RENDER_CONFIG } from '../config/renderConfig.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { fairwayDistance, greenDistance, teeDistance, bunkerDistance, getSurfaceType } from './surfaceMetadata.js';
export { BUNKERS } from './surfaceMetadata.js';

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const palette = { rough: rgb('#4d9e63'), fairway: rgb('#80bd69'), green: rgb('#a5d47c'),
  fringe: rgb('#72b965'), tee: rgb('#a2d08a'), sand: rgb('#ecd7a1'), sandEdge: rgb('#b9c383') };
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// One continuous shared height surface; colors mark lies without stacked geometry.
export function courseSurface(x, z, gameConfig = C) {
  const geometry = gameConfig.surfaceGeometry;
  const fairway = fairwayDistance(x, z, geometry);
  const stripe = Math.sin(z * 0.85) * 0.018;
  let color = mix(palette.fairway, palette.rough, smooth(-0.7, 0.9, fairway));
  const surface = getSurfaceType(x, z, gameConfig);
  const kind = surface === 'bunker' ? 'sand' : surface;
  color = color.map(v => v + (fairway < 0 ? stripe : Math.sin(x * 0.19 + z * 0.11) * 0.008));
  const green = greenDistance(x, z, gameConfig.hole, geometry);
  color = mix(color, palette.fringe, 1 - smooth(1, 1.14, green));
  color = mix(color, palette.green, 1 - smooth(0.88, 1, green));
  const tee = teeDistance(x, z, gameConfig.tee, geometry);
  color = mix(color, palette.tee, 1 - smooth(0.85, 1.1, tee));
  for (const bunker of geometry.bunkers) {
    const shape = bunkerDistance(x, z, bunker);
    color = mix(color, palette.sandEdge, 1 - smooth(0.95, 1.12, shape));
    color = mix(color, palette.sand, 1 - smooth(0.78, 0.98, shape));
  }
  return { kind, color, height: getTerrainHeight(x, z, gameConfig.terrain) };
}

export function buildTerrainData(config = RENDER_CONFIG.terrain, gameConfig = C) {
  const terrain = new TerrainSystem(gameConfig);
  const { minX, maxX, minZ, maxZ, spacing, horizon } = config;
  const columns = Math.ceil((maxX - minX) / spacing), rows = Math.ceil((maxZ - minZ) / spacing);
  const positions = [], normals = [], colors = [], indices = [];
  function vertex(x, z) {
    const index = positions.length / 3;
    positions.push(x, terrain.heightAt(x, z), z);
    const n = terrain.normalAt(x, z); normals.push(n.x, n.y, n.z);
    colors.push(...courseSurface(x, z, gameConfig).color, 1);
    return index;
  }
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) vertex(minX + col / columns * (maxX - minX), minZ + row / rows * (maxZ - minZ));
  }
  const stride = columns + 1;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const a = row * stride + col, b = a + 1, c = a + stride, d = c + 1;
      // Babylon's left-handed front-face winding (same as CreateTiledGround).
      indices.push(a, b, c, b, d, c);
    }
  }
  // Stitch a flat outer skirt to the perimeter, with no second ground underneath.
  const perimeter = [];
  for (let col = 0; col <= columns; col++) perimeter.push(col);
  for (let row = 1; row <= rows; row++) perimeter.push(row * stride + columns);
  for (let col = columns - 1; col >= 0; col--) perimeter.push(rows * stride + col);
  for (let row = rows - 1; row > 0; row--) perimeter.push(row * stride);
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
  let result = cutCupOpening({ positions, normals, colors, indices }, terrain.cup, terrain, colorAt);
  for (const water of (gameConfig.hazards.enabled ? gameConfig.hazards.waters : []).filter(water => water.enabled)) {
    const ring = Array.from({ length: 64 }, (_, i) => ({ x: water.position.x + Math.cos(i * Math.PI / 32) * water.radiusX,
      z: water.position.z + Math.sin(i * Math.PI / 32) * water.radiusZ }));
    result = cutTerrainOpening(result, ring, terrain, colorAt);
  }
  return result;
}
