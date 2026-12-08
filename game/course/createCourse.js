import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial.js';
import { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { addCourseSky, branch, paint } from './CourseAppearance.js';
import { buildHazardGeometry } from './hazardGeometry.js';
import { HazardRegistry } from '../world/HazardRegistry.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { buildTerrainData } from './courseGeometry.js';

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

  // Partition triangles into 4 dedicated surface materials on 1 single terrain mesh
  const roughIndices = [], fairwayIndices = [], greenIndices = [], sandIndices = [];
  for (let i = 0; i < data.indices.length; i += 3) {
    const tri = data.indices.slice(i, i + 3);
    const x = tri.reduce((sum, v) => sum + data.positions[v * 3], 0) / 3;
    const z = tri.reduce((sum, v) => sum + data.positions[v * 3 + 2], 0) / 3;
    const surface = terrainSystem.surfaceAt(x, z);
    if (surface === 'green') greenIndices.push(...tri);
    else if (surface === 'bunker') sandIndices.push(...tri);
    else if (surface === 'fairway' || surface === 'tee') fairwayIndices.push(...tri);
    else roughIndices.push(...tri);
  }
  data.indices = [...roughIndices, ...fairwayIndices, ...greenIndices, ...sandIndices];
  data.applyToMesh(terrain);

  const terrainMaterial = new MultiMaterial('course-surface-materials', scene);
  terrainMaterial.subMaterials = [
    materials.rough ?? materials.terrain,
    materials.terrain,
    materials.green ?? materials.smoothTerrain,
    materials.sand ?? materials.smoothTerrain,
  ];
  terrain.material = terrainMaterial;
  terrain.subMeshes = [];
  const vertCount = data.positions.length / 3;
  let offset = 0;
  for (const [subIdx, bucket] of [
    [0, roughIndices],
    [1, fairwayIndices],
    [2, greenIndices],
    [3, sandIndices],
  ]) {
    if (bucket.length) {
      new SubMesh(subIdx, 0, vertCount, offset, bucket.length, terrain);
      offset += bucket.length;
    }
  }
  terrain.receiveShadows = true;
  terrain.parent = root;
  terrain.freezeWorldMatrix();

  const groups = { trunks: [], foliage: [], foliageLight: [], shrubs: [], hills: [], clouds: [], rocks: [], walls: [] };
  const obstacleTransforms = [];
  function record(mesh, obstacle) {
    obstacleTransforms.push({ id: obstacle.id, shape: obstacle.shape,
      position: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }, rotation: mesh.rotation.y,
      bounds: mesh.getBoundingInfo().boundingBox.extendSize.scale(2).asArray() });
  }
  function sphere(name, x, y, z, sx, sy, sz, group, segments = 6) {
    const mesh = name === 'painted-canopy'
      ? MeshBuilder.CreateSphere(name, { diameter: 2, segments: 4 }, scene)
      : MeshBuilder.CreateSphere(name, { diameter: 2, segments }, scene);
    if (name === 'painted-canopy') {
      const positions = mesh.getVerticesData('position');
      for (let i = 0; i < positions.length; i += 3) {
        const a = positions[i], b = positions[i + 1], c = positions[i + 2];
        const variation = 1 + 0.085 * Math.sin(a * 9 + x) * Math.cos(c * 8 + z) + 0.04 * Math.sin(b * 15);
        positions[i] *= variation; positions[i + 1] *= variation; positions[i + 2] *= variation;
      }
      mesh.updateVerticesData('position', positions);
      const normals = []; VertexData.ComputeNormals(positions, mesh.getIndices(), normals); mesh.updateVerticesData('normal', normals);
    }
    mesh.position.set(x, y, z); mesh.scaling.set(sx, sy, sz); groups[group].push(mesh);
    return mesh;
  }

  for (const obstacle of obstacles.filter(o => o.type === 'tree')) {
    const { x, z } = obstacle.position, { size, side, shrub } = obstacle.visual;
    const trunk = MeshBuilder.CreateCapsule(obstacle.id, { radius: obstacle.radius, height: obstacle.height,
      tessellation: 7, capSubdivisions: 1, subdivisions: 1 }, scene);
    trunk.position.set(x, obstacle.position.y, z); trunk.rotation.y = obstacle.rotation;
    record(trunk, obstacle); groups.trunks.push(trunk);
    const ground = terrainSystem.heightAt(x, z), cherry = Number(obstacle.id.replace(/\D/g, '')) % 3 !== 1;
    for (let b = 0; b < 3; b++) {
      const angle = (b * Math.PI * 2) / 3 + x;
      branch(scene, new Vector3(x, ground + 2.3 * size, z),
        new Vector3(x + Math.cos(angle) * 1.9 * size, ground + 4.3 * size, z + Math.sin(angle) * 1.7 * size), 0.14 * size, groups.trunks);
    }
    for (let crown = 0; crown < 6; crown++) {
      const angle = (crown * Math.PI * 2) / 5 + x * 0.2;
      const spread = crown === 5 ? 0 : 1.8 * size;
      const mesh = sphere('painted-canopy', x + Math.cos(angle) * spread, ground + (crown === 5 ? 5.3 : 4.1 + (crown % 2) * 0.4) * size,
        z + Math.sin(angle) * spread, (crown === 5 ? 2 : 1.8) * size, 1.5 * size, 1.7 * size, crown % 2 ? 'foliageLight' : 'foliage', 4);
      paint(mesh, cherry ? ['#f59ac6', '#ffd6ea', '#fbaed4'][crown % 3] : ['#3ea353', '#8ad254', '#58b856'][crown % 3]);
      // Anime foliage shading: sunlit bright upper tips + cooler lush underside
      const colors = mesh.getVerticesData('color'), positions = mesh.getVerticesData('position');
      for (let i = 0; i < positions.length / 3; i++) {
        const up = Math.max(0, Math.min(1, (positions[i * 3 + 1] + 1) * 0.5));
        const dapple = 0.94 + 0.08 * Math.sin(positions[i * 3] * 12 + positions[i * 3 + 2] * 15);
        const shade = (0.72 + up * 0.36) * dapple;
        colors[i * 4] = Math.min(1, colors[i * 4] * shade);
        colors[i * 4 + 1] = Math.min(1, colors[i * 4 + 1] * (shade + (1 - up) * 0.04));
        colors[i * 4 + 2] = Math.min(1, colors[i * 4 + 2] * (shade + (1 - up) * 0.1));
      }
      mesh.updateVerticesData('color', colors);
    }
    if (shrub) sphere('shrub', x + side * 3, terrainSystem.heightAt(x + side * 3, z + 2) + 0.7, z + 2, 1.9, 1, 1.3, 'shrubs');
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

  // Layered distant pastel hills around the horizon
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI * 2) / 12;
    const hill = sphere('distant-hill', Math.cos(angle) * 255, -7, 65 + Math.sin(angle) * 260,
      48 + (i % 3) * 10, 18 + (i % 4) * 4, 42, 'hills', 8);
    paint(hill, i % 2 === 0 ? '#74c69d' : '#64b8a6');
  }

  // Warm sunlit anime clouds
  for (let i = 0; i < 9; i++) {
    const x = -160 + i * 42, z = 115 + Math.sin(i * 2) * 100, y = 42 + (i % 3) * 7;
    for (let j = 0; j < 4; j++) {
      paint(sphere('cloud-puff', x + j * 6, y + (j === 1 ? 3 : 0), z, 9, 4.2, 4.8, 'clouds', 6), '#fffdf8');
    }
  }
  addCourseSky(scene, groups);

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

  for (const [group, meshes] of Object.entries(groups)) {
    if (!meshes.length) continue;
    const isMulti = group === 'walls' && Boolean(waterMesh || propsMesh);
    const merged = isMulti
      ? Mesh.MergeMeshes(meshes, true, true, undefined, true, true)
      : Mesh.MergeMeshes(meshes, true, true);
    merged.name = `batched-${group}`;
    if (!isMulti) merged.material = materials[group];
    merged.parent = root;
    merged.isPickable = false;
    merged.freezeWorldMatrix();
    if (['trunks', 'foliage', 'foliageLight', 'shrubs', 'rocks', 'walls'].includes(group)) {
      shadows.addShadowCaster(merged);
      merged.receiveShadows = true;
    }
  }
  terrain.isPickable = false;
  return { root, terrain, obstacleTransforms, hazardMesh: root.getChildren().find(mesh => mesh.name === 'batched-walls'), hazardData: hazardRegistry.data };
}
