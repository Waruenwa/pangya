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

// Swap this procedural builder for imported asset containers later. The root
// owns static course visuals; ball/aim/camera remain independent of the assets.
export function createCourse(scene, materials, shadows, config = GAME_CONFIG) {
  const terrainSystem = new TerrainSystem(config), obstacles = config.obstacles ?? GAME_CONFIG.obstacles;
  const root = new TransformNode('course-visuals', scene);
  const terrain = new Mesh('continuous-course-surface', scene);
  const data = new VertexData(); Object.assign(data, buildTerrainData(config.renderTerrain, config));
  const grassIndices = [], smoothIndices = [];
  for (let i = 0; i < data.indices.length; i += 3) {
    const tri = data.indices.slice(i, i + 3);
    const x = tri.reduce((sum, v) => sum + data.positions[v * 3], 0) / 3;
    const z = tri.reduce((sum, v) => sum + data.positions[v * 3 + 2], 0) / 3;
    const surface = terrainSystem.surfaceAt(x, z);
    (surface === 'bunker' || surface === 'green' ? smoothIndices : grassIndices).push(...tri);
  }
  data.indices = [...grassIndices, ...smoothIndices];
  data.applyToMesh(terrain);
  const terrainMaterial = new MultiMaterial('course-surface-materials', scene);
  terrainMaterial.subMaterials = [materials.terrain, materials.smoothTerrain];
  terrain.material = terrainMaterial; terrain.subMeshes = [];
  new SubMesh(0, 0, data.positions.length / 3, 0, grassIndices.length, terrain);
  new SubMesh(1, 0, data.positions.length / 3, grassIndices.length, smoothIndices.length, terrain);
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
      ? MeshBuilder.CreateSphere(name, { diameter:2, segments:4 }, scene)
      : MeshBuilder.CreateSphere(name, { diameter: 2, segments }, scene);
    if (name === 'painted-canopy') {
      const positions = mesh.getVerticesData('position');
      for (let i = 0; i < positions.length; i += 3) {
        const a = positions[i], b = positions[i + 1], c = positions[i + 2];
        const variation = 1 + .07 * Math.sin(a * 11 + x) * Math.cos(c * 9 + z) + .035 * Math.sin(b * 18);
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
      const angle = b * Math.PI * 2 / 3 + x;
      branch(scene, new Vector3(x, ground + 2.3 * size, z),
        new Vector3(x + Math.cos(angle) * 1.9 * size, ground + 4.3 * size, z + Math.sin(angle) * 1.7 * size), .14 * size, groups.trunks);
    }
    for (let crown = 0; crown < 6; crown++) {
      const angle = crown * Math.PI * 2 / 5 + x * .2;
      const spread = crown === 5 ? 0 : 1.8 * size;
      const mesh = sphere('painted-canopy', x + Math.cos(angle) * spread, ground + (crown === 5 ? 5.3 : 4.1 + (crown % 2) * .4) * size,
        z + Math.sin(angle) * spread, (crown === 5 ? 2 : 1.8) * size, 1.5 * size, 1.7 * size, crown % 2 ? 'foliageLight' : 'foliage', 4);
      paint(mesh, cherry ? ['#ef98c1', '#ffd1e4', '#f8b5d7'][crown % 3] : ['#459956', '#91c95c', '#65b05a'][crown % 3]);
      const colors = mesh.getVerticesData('color'), positions = mesh.getVerticesData('position');
      for (let i = 0; i < positions.length / 3; i++) {
        const light = .91 + .1 * Math.sin(positions[i * 3] * 14 + positions[i * 3 + 2] * 18);
        for (let c = 0; c < 3; c++) colors[i * 4 + c] = Math.min(1, colors[i * 4 + c] * light);
      }
      mesh.updateVerticesData('color', colors);
    }
    if (shrub) sphere('shrub', x + side * 3, terrainSystem.heightAt(x + side * 3, z + 2) + 0.7, z + 2, 1.9, 1, 1.3, 'shrubs');
  }
  for (const obstacle of obstacles.filter(obstacle => obstacle.type !== 'tree')) {
    const mesh = obstacle.shape === 'capsule' ? MeshBuilder.CreateCapsule(obstacle.id, { radius: obstacle.radius, height: obstacle.height, tessellation: 8 }, scene) : obstacle.shape === 'sphere' ? MeshBuilder.CreateSphere(obstacle.id, { diameter: obstacle.radius * 2, segments: 6 }, scene) :
      MeshBuilder.CreateBox(obstacle.id, { width: obstacle.dimensions.x, height: obstacle.dimensions.y, depth: obstacle.dimensions.z }, scene);
    mesh.position.set(obstacle.position.x, obstacle.position.y, obstacle.position.z); mesh.rotation.y = obstacle.rotation;
    record(mesh, obstacle); groups[obstacle.type === 'rock' ? 'rocks' : 'walls'].push(mesh);
  }
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI * 2 / 12;
    sphere('distant-hill', Math.cos(angle) * 255, -7, 65 + Math.sin(angle) * 260,
      48 + i % 3 * 10, 16 + i % 4 * 3, 42, 'hills', 8);
  }
  for (let i = 0; i < 9; i++) {
    const x = -160 + i * 42, z = 115 + Math.sin(i * 2) * 100, y = 40 + i % 3 * 7;
    for (let j = 0; j < 4; j++) paint(sphere('cloud-puff', x + j * 6, y + (j === 1 ? 3 : 0), z, 8, 3.8, 4.5, 'clouds', 6), '#ffffff');
  }
  addCourseSky(scene, groups);
  const hazardRegistry = new HazardRegistry(config.hazards);
  const hazardData = buildHazardGeometry(hazardRegistry, terrainSystem);
  let hazardMesh;
  if (hazardData.indices.length) {
    hazardMesh = new Mesh('hazard-surfaces', scene); const hazardVertices = new VertexData();
  Object.assign(hazardVertices, hazardData); VertexData.ComputeNormals(hazardData.positions, hazardData.indices, hazardData.normals);
  hazardVertices.uvs = new Array(hazardData.positions.length / 3 * 2).fill(0);
  hazardVertices.applyToMesh(hazardMesh);
  }
  for (const wall of groups.walls) {
    const colors = Array.from({ length: wall.getTotalVertices() }, () => [0.83, 0.8, 0.68, 1]).flat();
    wall.setVerticesData('color', colors);
  }
  if (hazardMesh) groups.walls.push(hazardMesh);
  for (const [group, meshes] of Object.entries(groups)) {
    if (!meshes.length) continue;
    const merged = Mesh.MergeMeshes(meshes, true, true);
    merged.name = `batched-${group}`; merged.material = materials[group]; merged.parent = root;
    merged.isPickable = false; merged.freezeWorldMatrix();
    if (['trunks', 'foliage', 'foliageLight', 'shrubs', 'rocks', 'walls'].includes(group)) {
      shadows.addShadowCaster(merged); merged.receiveShadows = true;
    }
  }
  terrain.isPickable = false;
  return { root, terrain, obstacleTransforms, hazardMesh: root.getChildren().find(mesh => mesh.name === 'batched-walls'), hazardData: hazardRegistry.data };
}
