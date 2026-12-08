import { FoliageCutaway } from './FoliageCutaway.js';
import {
  createFairwayTexture,
  createRoughTexture,
  createGreenTexture,
  createSandTexture,
  createRockTexture,
  createWallTexture,
  createWaterTexture,
  createFoliageTexture,
} from './CourseMaterials.js';
import { TerrainSystem } from '../systems/TerrainSystem.js';
import { buildCupData } from '../course/cupGeometry.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { GolfBall } from '../entities/GolfBall.js';
import { createCourse } from '../course/createCourse.js';
import { GAME_CONFIG as C } from '../config/gameConfig.js';
import { RENDER_CONFIG as R } from '../config/renderConfig.js';

export function createGolfScene(engine, config = C) {
  const scene = new Scene(engine);
  try {
    scene.clearColor = new Color4(0.24, 0.68, 0.99, 1);
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogStart = 130; scene.fogEnd = 480;
    scene.fogColor = new Color3(0.68, 0.89, 0.99);
    scene.ambientColor = new Color3(0.14, 0.17, 0.22);
    if (scene.imageProcessingConfiguration) {
      scene.imageProcessingConfiguration.contrast = 1.12;
      scene.imageProcessingConfiguration.exposure = 1.04;
    }
    const ambient = new HemisphericLight('sky-fill', new Vector3(0, 1, 0), scene);
    ambient.intensity = 0.78;
    ambient.diffuse = new Color3(0.92, 0.97, 1);
    ambient.groundColor = new Color3(0.42, 0.58, 0.36);
    const sun = new DirectionalLight('afternoon-sun', new Vector3(-0.55, -1, 0.38), scene);
    sun.position.set(45, 85, 5); sun.intensity = 1.02;
    sun.diffuse = new Color3(1, 0.96, 0.84);
    sun.shadowMinZ = 1; sun.shadowMaxZ = 220;
    sun.autoCalcShadowZBounds = false;
    const shadows = new ShadowGenerator(R.shadowSize, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = ShadowGenerator.QUALITY_LOW;
    shadows.bias = 0.0008; shadows.normalBias = 0.03;
    shadows.setDarkness(0.38);
    sun.orthoLeft = -R.shadowDistance / 2; sun.orthoRight = R.shadowDistance / 2;
    sun.orthoTop = R.shadowDistance / 2; sun.orthoBottom = -R.shadowDistance / 2;
    sun.autoUpdateExtends = false;

    function material(name, hex, specular = 0.025) {
      const m = new StandardMaterial(name, scene);
      m.diffuseColor = Color3.FromHexString(hex);
      m.specularColor = new Color3(specular, specular, specular);
      return m;
    }
    const materials = {
      terrain: material('fairway-mowed-stripes', '#ffffff', 0.02),
      rough: material('rough-lush-grass', '#ffffff', 0),
      green: material('putting-green-velvet', '#ffffff', 0.03),
      sand: material('bunker-raked-sand', '#ffffff', 0.015),
      smoothTerrain: material('putting-green-and-sand', '#ffffff', 0),
      walls: material('stylized-stonework-walls', '#ffffff', 0.03),
      hazardProps: material('pond-lilies-and-stakes', '#ffffff', 0.04),
      water: material('pangya-sparkling-water', '#ffffff', 0.38),
      trunks: material('warm-bark', '#7d5944'),
      foliage: material('deep-leaf', '#ffffff'),
      foliageLight: material('sunlit-leaf', '#ffffff'),
      shrubs: material('shrub-green', '#4fb354'),
      hills: material('distant-meadow', '#ffffff', 0),
      clouds: material('cloud-white', '#ffffff', 0),
      rocks: material('stylized-boulder-stone', '#ffffff', 0.04),
    };
    const foliageCutaway = { target: new Vector3(), radius: 0 };
    for (const name of ['foliage', 'foliageLight', 'shrubs', 'trunks']) new FoliageCutaway(materials[name], foliageCutaway);
    materials.terrain.diffuseTexture = createFairwayTexture(scene);
    const roughTexture = createRoughTexture(scene);
    if (roughTexture) materials.rough.diffuseTexture = roughTexture;
    const greenTexture = createGreenTexture(scene);
    if (greenTexture) materials.green.diffuseTexture = greenTexture;
    const sandTexture = createSandTexture(scene);
    if (sandTexture) materials.sand.diffuseTexture = sandTexture;
    const rockTexture = createRockTexture(scene);
    if (rockTexture) materials.rocks.diffuseTexture = rockTexture;
    const wallTexture = createWallTexture(scene);
    if (wallTexture) materials.walls.diffuseTexture = wallTexture;
    const waterTexture = createWaterTexture(scene);
    if (waterTexture) materials.water.diffuseTexture = waterTexture;
    materials.water.specularColor = new Color3(0.42, 0.56, 0.64);
    materials.water.specularPower = 48;
    materials.water.emissiveColor = new Color3(0.05, 0.14, 0.2);
    const foliageTexture = createFoliageTexture(scene);
    materials.foliage.diffuseTexture = foliageTexture;
    materials.foliageLight.diffuseTexture = foliageTexture;
    materials.foliage.ambientColor = new Color3(0.18, 0.2, 0.18);
    materials.foliageLight.ambientColor = new Color3(0.22, 0.24, 0.2);
    materials.foliageLight.backFaceCulling = false;
    materials.clouds.disableLighting = true;
    materials.clouds.linkEmissiveWithDiffuse = true;
    materials.clouds.fogEnabled = false;
    materials.clouds.emissiveColor = new Color3(0.97, 0.99, 1);
    const course = createCourse(scene, materials, shadows, config);
    const white = material('ivory', '#fffdf1', 0.1);
    const flagMaterial = material('flag-coral', '#ed6c65');
    flagMaterial.backFaceCulling = false;

    const terrain = new TerrainSystem(config), hole = terrain.cup;
    const cup = new Mesh('cup-wall-bottom-lip', scene);
    const cupData = new VertexData(); Object.assign(cupData, buildCupData(hole, terrain));
    VertexData.ComputeNormals(cupData.positions, cupData.indices, cupData.normals);
    cupData.applyToMesh(cup);
    cup.material = material('cup-lining', '#ffffff', 0);
    cup.material.backFaceCulling = false;
    const poleHeight = hole.flagstickHeight + hole.depth;
    const pole = MeshBuilder.CreateCapsule('flagstick', { radius: hole.flagstickRadius, height: poleHeight, tessellation: 12, subdivisions: 1 }, scene);
    pole.position.set(hole.position.x, hole.position.y + (hole.flagstickHeight - hole.depth) / 2, hole.position.z); pole.material = white;
    pole.setEnabled(hole.flagstickEnabled);
    const flag = new Mesh('curved-coral-flag', scene);
    const flagData = new VertexData();
    flagData.positions = [0, 0, 0, 0.5, -0.05, 0.13, 1.2, -0.1, 0.02, 0, -0.65, 0, 0.5, -0.61, 0.13, 1.2, -0.55, 0.02];
    flagData.indices = [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5];
    flagData.normals = []; VertexData.ComputeNormals(flagData.positions, flagData.indices, flagData.normals);
    flagData.applyToMesh(flag); flag.position.set(hole.position.x, hole.position.y + hole.flagstickHeight - 0.15, hole.position.z); flag.material = flagMaterial; flag.setEnabled(hole.flagstickEnabled);
    for (const x of [config.tee.x - 2.5, config.tee.x + 2.5]) {
      const marker = MeshBuilder.CreateSphere('tee-pearl', { diameter: 0.35, segments: 8 }, scene);
      marker.position.set(x, terrain.heightAt(x, config.tee.z - 1) + 0.175, config.tee.z - 1); marker.material = flagMaterial;
      marker.isPickable = false; marker.freezeWorldMatrix();
      shadows.addShadowCaster(marker);
    }
    for (const mesh of [cup, pole, flag]) {
      mesh.isPickable = false; mesh.freezeWorldMatrix();
    }
    shadows.addShadowCaster(pole); shadows.addShadowCaster(flag);
    const aim = new Mesh('aim-guide', scene);
    aim.material = material('aim-placeholder', '#ffffff');
    aim.isPickable = false;
    const ball = new GolfBall(scene, white, config.ballRadius);
    shadows.addShadowCaster(ball.mesh); ball.mesh.receiveShadows = true;
    for (const m of scene.materials) {
      if (m !== materials.water) m.freeze();
    }
    return { scene, ball, aim, course, shadows, cup, pole, flag, hole, foliageCutaway, waterTexture };
  } catch (error) {
    scene.dispose();
    throw error;
  }
}
