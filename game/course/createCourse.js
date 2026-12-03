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
  data.applyToMesh(terrain);
  terrain.material = materials.terrain; terrain.receiveShadows = true;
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
    const mesh = MeshBuilder.CreateSphere(name, { diameter: 2, segments }, scene);
    mesh.position.set(x, y, z); mesh.scaling.set(sx, sy, sz); groups[group].push(mesh);
    return mesh;
  }
  for (const obstacle of obstacles.filter(o => o.type === 'tree')) {
    const { x, z } = obstacle.position, { size, side, shrub } = obstacle.visual;
    const trunk = MeshBuilder.CreateCapsule(obstacle.id, { radius: obstacle.radius, height: obstacle.height,
      tessellation: 7, capSubdivisions: 1, subdivisions: 1 }, scene);
    trunk.position.set(x, obstacle.position.y, z); trunk.rotation.y = obstacle.rotation;
    record(trunk, obstacle); groups.trunks.push(trunk);
    sphere('crown-base', x, terrainSystem.heightAt(x, z) + 4 * size, z, 2.5 * size, 2.7 * size, 2.3 * size, 'foliage');
    sphere('crown-light', x - 0.7, terrainSystem.heightAt(x, z) + 5.2 * size, z - 0.3, 1.8 * size, 1.9 * size, 1.8 * size, 'foliageLight');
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
    sphere('distant-hill', Math.cos(angle) * 160, -3, 45 + Math.sin(angle) * 170,
      48 + i % 3 * 10, 18 + i % 4 * 4, 36, 'hills', 8);
  }
  for (let i = 0; i < 9; i++) {
    const x = -160 + i * 42, z = 115 + Math.sin(i * 2) * 100, y = 40 + i % 3 * 7;
    for (let j = 0; j < 3; j++) sphere('cloud-puff', x + j * 7, y + (j === 1 ? 2 : 0), z, 8, 3.8, 4.5, 'clouds', 4);
  }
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
    const colors = Array.from({ length: wall.getTotalVertices() }, () => [0.718, 0.545, 0.408, 1]).flat();
    wall.setVerticesData('color', colors);
  }
  if (hazardMesh) groups.walls.push(hazardMesh);
  for (const [group, meshes] of Object.entries(groups)) {
    if (!meshes.length) continue;
    const merged = Mesh.MergeMeshes(meshes, true, true);
    merged.name = `batched-${group}`; merged.material = group === 'walls' ? materials.terrain : materials[group]; merged.parent = root;
    merged.isPickable = false; merged.freezeWorldMatrix();
    if (['trunks', 'foliage', 'foliageLight', 'shrubs', 'rocks', 'walls'].includes(group)) {
      shadows.addShadowCaster(merged); merged.receiveShadows = true;
    }
  }
  terrain.isPickable = false;
  return { root, terrain, obstacleTransforms, hazardMesh: root.getChildren().find(mesh => mesh.name === 'batched-walls'), hazardData: hazardRegistry.data };
}
