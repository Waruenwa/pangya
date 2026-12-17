import { courseTheme } from '../course/courseTheme.js';
import { addLeafCards } from './ValleyLeaves.js';
import { branch, createRoughTufts, paint } from './CourseAppearance.js';
import { addBackdrop } from './CourseBackdrop.js';
import { buildHazardGeometry } from './hazardGeometry.js';
import { HazardRegistry } from '../world/HazardRegistry.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { buildTerrainData } from './courseGeometry.js';
import { treeParts } from '../world/treeParts.js';

function sculptStylizedRock(mesh, radius, seed) {
  const positions = mesh.getVerticesData('position');
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  // Deterministic multi-plane organic boulder faceting
  for (let i = 0; i < positions.length; i += 3) {
    let x = positions[i], y = positions[i + 1], z = positions[i + 2];
    const n1 = Math.sin(x * 2.1 + seed) * Math.cos(z * 1.9 - seed * 0.7);
    const n2 = Math.sin((x + y) * 3.3 + seed * 1.3) * Math.cos((z - y) * 2.7);
    const scale = 1 + n1 * 0.16 + n2 * 0.09;
    x *= scale;
    y *= scale * (y < 0 ? 0.84 : 1.04); // Slightly grounded flat base, craggy top
    z *= scale;
    positions[i] = x;
    positions[i + 1] = y;
    positions[i + 2] = z;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  // Re-normalize to exact [-radius, +radius] bounds so visual matches physics collider cleanly
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
  const sx = (2 * radius) / Math.max(1e-4, maxX - minX);
  const sy = (2 * radius) / Math.max(1e-4, maxY - minY);
  const sz = (2 * radius) / Math.max(1e-4, maxZ - minZ);
  const colors = new Float32Array((positions.length / 3) * 4);
  for (let i = 0; i < positions.length; i += 3) {
    const x = (positions[i] - cx) * sx;
    const y = (positions[i + 1] - cy) * sy;
    const z = (positions[i + 2] - cz) * sz;
    positions[i] = x;
    positions[i + 1] = y;
    positions[i + 2] = z;
    const up = Math.max(0, Math.min(1, (y / Math.max(radius, 1e-4) + 1) * 0.5));
    const moss = up > 0.65 ? (up - 0.65) * 0.45 : 0;
    const v = i / 3;
    // Cool slate-shadow base blending to sunlit warm stone + subtle mossy crown
    colors[v * 4] = 0.52 + up * 0.36 - moss * 0.14;
    colors[v * 4 + 1] = 0.56 + up * 0.34 + moss * 0.14;
    colors[v * 4 + 2] = 0.62 + up * 0.25 - moss * 0.22;
    colors[v * 4 + 3] = 1;
  }
  mesh.updateVerticesData('position', positions);
  mesh.setVerticesData('color', colors);
  mesh.convertToFlatShadedMesh();
  mesh.refreshBoundingInfo();
}

function buildSubMesh(name, payload, scene, material) {
  if (!payload?.indices?.length) return null;
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = payload.positions;
  vd.indices = payload.indices;
  vd.colors = payload.colors;
  vd.uvs = payload.uvs;
  vd.normals = [];
  VertexData.ComputeNormals(vd.positions, vd.indices, vd.normals);
  vd.applyToMesh(mesh);
  mesh.material = material;
  return mesh;
}

// Swap this procedural builder for imported asset containers later. The root
// owns static course visuals; ball/aim/camera remain independent of the assets.
export function createCourse(scene, materials, shadows, config = GAME_CONFIG) {
  const terrainSystem = new TerrainSystem(config), obstacles = config.obstacles ?? GAME_CONFIG.obstacles;
  const root = new TransformNode('course-visuals', scene);
  const terrain = new Mesh('continuous-course-surface', scene);
  const data = new VertexData(); Object.assign(data, buildTerrainData(config.renderTerrain, config));

  data.applyToMesh(terrain);
  terrain.material = materials.terrain;
  terrain.receiveShadows = true;
  terrain.parent = root;
  terrain.freezeWorldMatrix();

  const valley = courseTheme(config);
  const palette = valley === 'sakura' ? ['#ff96bc','#f7cada','#db689c']
    : valley === 'celestial' ? ['#479f99','#55afce','#8170bb'] : ['#39734e', '#679644', '#468758'];
  const crowns = [];
  const groups = { trunks: [], foliage: [], shrubs: [], rocks: [], walls: [] };
  const obstacleTransforms = [];
  function record(mesh, obstacle) {
    obstacleTransforms.push({ id: obstacle.id, shape: obstacle.shape,
      position: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }, rotation: mesh.rotation.y,
      bounds: mesh.getBoundingInfo().boundingBox.extendSize.scale(2).asArray() });
  }
  function sphere(name, x, y, z, sx, sy, sz, group, segments = 6) {
    const mesh = MeshBuilder.CreateSphere(name, { diameter: 2, segments, dedupTopBottomIndices: Boolean(valley) }, scene);
    if (name === 'painted-canopy' || name === 'shrub') {
      const positions = mesh.getVerticesData('position');
      for (let i = 0; i < positions.length; i += 3) {
        const a = positions[i], b = positions[i + 1], c = positions[i + 2];
        const crown = Math.sin(a * 5.8 + x) * Math.cos(c * 6.2 + z);
        const tuft = Math.sin((a + c) * 10.3 + b * 5.7) * Math.sin(b * 13 + z);
        // The sculpt stays outside the shared interaction volume.
        const variation = valley ? 1.06 + .075 * crown + .035 * tuft : 1.01 + .093 * crown + .049 * tuft;
        positions[i] *= variation; positions[i + 1] *= variation; positions[i + 2] *= variation;
      }
      mesh.updateVerticesData('position', positions);
      // Keep the continuous sphere normals across the UV seam on sparse crowns.
      if (!valley) {
        const normals = [];
        VertexData.ComputeNormals(positions, mesh.getIndices(), normals);
        mesh.updateVerticesData('normal', normals);
      }
    }
    mesh.position.set(x, y, z); mesh.scaling.set(sx, sy, sz); groups[group].push(mesh);
    return mesh;
  }

  for (const obstacle of obstacles.filter(o => o.type === 'tree')) {
    const trunk = MeshBuilder.CreateCapsule(obstacle.id, { radius: obstacle.radius, height: obstacle.height,
      tessellation: 7, capSubdivisions: 1, subdivisions: 1 }, scene);
    trunk.position.set(obstacle.position.x, obstacle.position.y, obstacle.position.z); trunk.rotation.y = obstacle.rotation;
    record(trunk, obstacle); groups.trunks.push(trunk);
    if (valley) {
      // A low skirt of leaves breaks up the hard trunk/terrain intersection.
      const { x, z } = obstacle.position;
      const size = obstacle.visual.size;
      for (let n = 0; n < 2; n++) {
        const angle = z + n * 2.4;
        const u = x + Math.cos(angle) * size * .62, v = z + Math.sin(angle) * size * .62;
        const r = size * (.63 - n * .17);
        crowns.push({ position: { x: u, y: terrainSystem.heightAt(u, v) + r * .24, z: v },
          scale: { x: r, y: r * .72, z: r } });
      }
    }
    const parts = treeParts(obstacle, terrainSystem);
    for (const part of parts.branches) {
      groups.trunks.push(branch(scene, part, config.vegetationPhysics));
    }
    for (const part of parts.volumes) {
      const { position: p, scale, segments, color, type } = part;
      const leaf = type === 'leaves';
      if (leaf && valley) crowns.push(part);
      // Spend silhouette detail on the broadest clusters in each batch.
      const wideCluster = scale.x > obstacle.visual.size * (leaf ? 1.65 : 1);
      const detail = valley ? 1 : segments + Number(wideCluster || segments > 3);
      const mesh = sphere(leaf ? 'painted-canopy' : 'shrub', p.x, p.y, p.z, scale.x, scale.y, scale.z,
        leaf ? 'foliage' : 'shrubs', detail);
      paint(mesh, valley && leaf ? palette[Math.abs(Math.round(p.z)) % 3] : color);
      // Cooler interiors and warm leaf tips show where crowns overlap.
      const colors = mesh.getVerticesData('color'), positions = mesh.getVerticesData('position');
      for (let i = 0; i < positions.length / 3; i++) {
        const up = Math.max(0, Math.min(1, (positions[i * 3 + 1] + 1) * 0.5));
        const dapple = .94 + .12 * Math.sin(positions[i * 3] * 10 + p.x)
          * Math.cos(positions[i * 3 + 2] * 9 + p.z);
        const shade = (.78 + up * .45) * dapple;
        colors[i * 4] = Math.min(1, colors[i * 4] * shade);
        colors[i * 4 + 1] = Math.min(1, colors[i * 4 + 1] * (shade + (1 - up) * 0.04));
        colors[i * 4 + 2] = Math.min(1, colors[i * 4 + 2] * (shade + (1 - up) * 0.13));
      }
      mesh.updateVerticesData('color', colors);
    }
  }

  for (const obstacle of obstacles.filter(obstacle => obstacle.type !== 'tree')) {
    const isRock = obstacle.type === 'rock';
    const mesh = obstacle.shape === 'capsule'
      ? MeshBuilder.CreateCapsule(obstacle.id, { radius: obstacle.radius, height: obstacle.height, tessellation: 8 }, scene)
      : obstacle.shape === 'sphere'
        ? MeshBuilder.CreateSphere(obstacle.id, { diameter: obstacle.radius * 2, segments: isRock ? 4 : 6 }, scene)
        : MeshBuilder.CreateBox(obstacle.id, { width: obstacle.dimensions.x, height: obstacle.dimensions.y, depth: obstacle.dimensions.z }, scene);
    if (isRock && obstacle.shape === 'sphere') {
      const seed = Number(obstacle.id.replace(/\D/g, '')) * 2.37 + obstacle.position.x * 0.3;
      sculptStylizedRock(mesh, obstacle.radius, seed);
    }
    mesh.position.set(obstacle.position.x, obstacle.position.y, obstacle.position.z);
    mesh.rotation.y = obstacle.rotation;
    record(mesh, obstacle);
    groups[isRock ? 'rocks' : 'walls'].push(mesh);
  }

  addBackdrop(scene, root, config, materials, terrainSystem);
  if (materials.cards) addLeafCards(scene, root, materials.cards, crowns, 6, valley);

  // Give walls vertical ambient-occlusion vertex colors + stonework material
  for (const wall of groups.walls) {
    const pos = wall.getVerticesData('position');
    const colors = [];
    for (let i = 0; i < pos.length; i += 3) {
      const up = pos[i + 1] > 0 ? 1 : 0;
      colors.push(0.76 + up * 0.2, 0.74 + up * 0.19, 0.66 + up * 0.18, 1);
    }
    wall.setVerticesData('color', colors);
    wall.material = materials.walls;
  }

  const hazardRegistry = new HazardRegistry(config.hazards);
  const hazardData = buildHazardGeometry(hazardRegistry, terrainSystem);
  const waterMesh = buildSubMesh('hazard-water', hazardData.water, scene, materials.water ?? materials.walls);
  const propsMesh = buildSubMesh('hazard-props', hazardData.props, scene, materials.hazardProps ?? materials.walls);
  if (waterMesh) groups.walls.push(waterMesh);
  if (propsMesh) groups.walls.push(propsMesh);

  // Share the static hazard batch while keeping the rock material and shadows.
  const batchRocks = valley && groups.rocks.length > 0;
  if (batchRocks) {
    const rocks = Mesh.MergeMeshes(groups.rocks, true, true);
    rocks.material = materials.rocks;
    groups.walls.push(rocks);
    groups.rocks.length = 0;
  }

  for (const [group, meshes] of Object.entries(groups)) {
    if (!meshes.length) continue;
    const isMulti = group === 'walls' && Boolean(waterMesh || propsMesh || batchRocks);
    const merged = isMulti
      ? Mesh.MergeMeshes(meshes, true, true, undefined, true, true)
      : Mesh.MergeMeshes(meshes, true, true);
    merged.name = `batched-${group}`;
    if (!isMulti) merged.material = materials[group];
    merged.parent = root;
    merged.isPickable = false;
    merged.freezeWorldMatrix();
    if (['trunks', 'foliage', 'shrubs', 'rocks', 'walls'].includes(group)) {
      shadows.addShadowCaster(merged);
      merged.receiveShadows = true;
    }
  }
  createRoughTufts(scene, root, terrainSystem, obstacles, materials.grass, Boolean(valley));
  terrain.isPickable = false;
  return { root, terrain, obstacleTransforms, hazardMesh: root.getChildren().find(mesh => mesh.name === 'batched-walls'), hazardData: hazardRegistry.data };
}
