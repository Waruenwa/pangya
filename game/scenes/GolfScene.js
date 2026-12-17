import { courseTheme } from '../course/courseTheme.js';
import { isAzureCoast } from '../course/azureCoast.js';
import { isEmeraldValley } from '../course/emeraldValley.js';
import { LakeWater } from './LakeWater.js';
import { isCrystalLake } from '../course/crystalLake.js';
import { sprigTexture } from '../course/ValleyLeaves.js';
import { FoliageCutaway } from './FoliageCutaway.js';
import { HoleBeamView } from './HoleBeamView.js';
import { CourseWind } from './CourseWind.js';
import { CourseTurf } from './CourseTurf.js';
import {
  createBarkTexture,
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
    scene.clearColor = new Color4(0.37, 0.71, 0.92, 1);
    scene.fogMode = Scene.FOGMODE_LINEAR;
    scene.fogStart = 150; scene.fogEnd = 510;
    scene.fogColor = new Color3(0.66, 0.80, 0.89);
    scene.ambientColor = new Color3(0.14, 0.17, 0.22);
    if (scene.imageProcessingConfiguration) {
      scene.imageProcessingConfiguration.contrast = 1.025;
      scene.imageProcessingConfiguration.exposure = 1.045;
    }
    const ambient = new HemisphericLight('sky-fill', new Vector3(0, 1, 0), scene);
    ambient.intensity = 0.74;
    ambient.diffuse = new Color3(0.92, 0.97, 1);
    ambient.groundColor = new Color3(0.58, 0.66, 0.60);
    const sun = new DirectionalLight('afternoon-sun', new Vector3(-0.72, -1, 0.36), scene);
    sun.position.set(45, 85, 5); sun.intensity = 1.02;
    sun.diffuse = new Color3(1, 0.965, 0.90);
    sun.shadowMinZ = 1; sun.shadowMaxZ = 220;
    sun.autoCalcShadowZBounds = false;
    const shadows = new ShadowGenerator(R.shadowSize, sun);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = ShadowGenerator.QUALITY_LOW;
    shadows.bias = 0.0008; shadows.normalBias = 0.03;
    shadows.setDarkness(0.16);
    shadows.frustumEdgeFalloff = 0.16;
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
      terrain: material('clover-course-turf-and-sand', '#ffffff', 0.012),
      grass: material('clover-rough-blades', '#ffffff', 0),
      walls: material('stylized-stonework-walls', '#ffffff', 0.03),
      hazardProps: material('pond-lilies-and-stakes', '#ffffff', 0.04),
      water: material('pangya-sparkling-water', '#ffffff', 0.38),
      trunks: material('warm-bark', '#956d50'),
      foliage: material('deep-leaf', '#ffffff'),
      shrubs: material('shrub-green', '#ffffff'),
      hills: material('distant-meadow', '#ffffff', 0),
      sky: material('painted-atmosphere', '#ffffff', 0),
      rocks: material('stylized-boulder-stone', '#ffffff', 0.04),
    };
    const styledCourse = courseTheme(config);
    const foliageCutaway = { target: new Vector3(), radius: 0 };
    for (const name of ['foliage', 'shrubs', 'trunks']) new FoliageCutaway(materials[name], foliageCutaway);
    if (styledCourse) {
      const cards = material('valley-sprigs', '#ffffff', 0);
      cards.diffuseTexture = sprigTexture(scene);
      cards.backFaceCulling = false;
      cards.alphaCutOff = .32;
      new FoliageCutaway(cards, foliageCutaway);
      materials.cards = cards;
    }
    if (typeof document !== 'undefined' && document.createElement) new CourseTurf(materials.terrain, scene, config);
    materials.grass.backFaceCulling = false;
    materials.grass.twoSidedLighting = true;
    const barkTexture = createBarkTexture(scene);
    if (barkTexture) materials.trunks.diffuseTexture = barkTexture;
    const rockTexture = createRockTexture(scene);
    if (rockTexture) materials.rocks.diffuseTexture = rockTexture;
    const wallTexture = createWallTexture(scene);
    if (wallTexture) materials.walls.diffuseTexture = wallTexture;
    const waterTexture = createWaterTexture(scene);
    if (waterTexture) materials.water.diffuseTexture = waterTexture;
    materials.water.specularColor = new Color3(0.42, 0.56, 0.64);
    materials.water.specularPower = 48;
    if (isCrystalLake(config) || isAzureCoast(config) || styledCourse === 'sakura' || styledCourse === 'celestial') new LakeWater(materials.water, config.hazards.waters[0]);
    materials.water.emissiveColor = new Color3(0.05, 0.14, 0.2);
    const foliageTexture = createFoliageTexture(scene);
    materials.foliage.diffuseTexture = foliageTexture;
    materials.shrubs.diffuseTexture = foliageTexture;
    materials.foliage.ambientColor = new Color3(0.18, 0.2, 0.18);
    materials.shrubs.ambientColor = new Color3(0.18, 0.2, 0.18);
    materials.sky.disableLighting = true;
    materials.sky.fogEnabled = false;
    if (typeof document !== 'undefined' && document.createElement) {
      const breeze = { seconds: 0 };
      scene.onBeforeRenderObservable.add(() => {
        breeze.seconds += Math.min(engine.getDeltaTime(), 50) / 1000;
      });
      if (materials.cards) new CourseWind(materials.cards, breeze);
      new CourseWind(materials.foliage, breeze);
      new CourseWind(materials.shrubs, breeze);
      new CourseWind(materials.grass, breeze, true);
    }
    if (styledCourse) {
      ambient.diffuse = new Color3(.93,.98,1);
      materials.grass.twoSidedLighting = false;
      scene.fogStart = 135;
      scene.fogEnd = 865;
      scene.fogColor = new Color3(.73,.87,.98);
      ambient.groundColor = new Color3(.58,.66,.76);
      sun.diffuse = new Color3(1,.95,.81);
      shadows.setDarkness(.21);
    }
    if (isEmeraldValley(config)) {
      scene.fogColor = new Color3(.69,.86,.93);
      scene.fogStart = 280;
      scene.fogEnd = 940;
      sun.diffuse = new Color3(1,.93,.79);
    }
    if (styledCourse === 'sakura') {
      scene.fogColor = new Color3(.96,.78,.86);
      sun.diffuse = new Color3(1,.87,.79);
    } else if (styledCourse === 'celestial') {
      scene.fogColor = new Color3(.69,.74,.99);
      ambient.diffuse = new Color3(.85,.9,1);
    }
    const course = createCourse(scene, materials, shadows, config);
    const white = material('ivory', '#fffdf1', 0.1);
    const flagMaterial = material('flag-coral', '#ed6c65');
    flagMaterial.backFaceCulling = false;

    const terrain = new TerrainSystem(config), hole = terrain.cup;
    const cup = new Mesh('cup-wall-bottom-lip', scene);
    const cupData = new VertexData(); Object.assign(cupData, buildCupData(hole, terrain));
    cupData.applyToMesh(cup);
    cup.material = material('cup-lining', '#ffffff', 0);
    cup.receiveShadows = true;
    const poleHeight = hole.flagstickHeight + hole.depth;
    const pole = MeshBuilder.CreateCapsule('flagstick', { radius: hole.flagstickRadius, height: poleHeight, tessellation: 12, subdivisions: 1 }, scene);
    pole.position.set(hole.position.x, hole.position.y + (hole.flagstickHeight - hole.depth) / 2, hole.position.z); pole.material = white;
    pole.setEnabled(false);
    const flag = new Mesh('curved-coral-flag', scene);
    const flagData = new VertexData();
    flagData.positions = [0, 0, 0, 0.5, -0.05, 0.13, 1.2, -0.1, 0.02, 0, -0.65, 0, 0.5, -0.61, 0.13, 1.2, -0.55, 0.02];
    flagData.indices = [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5];
    flagData.normals = []; VertexData.ComputeNormals(flagData.positions, flagData.indices, flagData.normals);
    flagData.applyToMesh(flag); flag.position.set(hole.position.x, hole.position.y + hole.flagstickHeight - 0.15, hole.position.z); flag.material = flagMaterial; flag.setEnabled(false);
    const beamView = new HoleBeamView(scene, hole, pole, flag);
    if (!styledCourse) {
      const teeMarkers = [];
      for (const x of [config.tee.x - 2.5, config.tee.x + 2.5]) {
        const marker = MeshBuilder.CreateSphere('tee-pearl', { diameter: 0.35, segments: 8 }, scene);
        marker.position.set(x, terrain.heightAt(x, config.tee.z - 1) + 0.175, config.tee.z - 1); marker.material = flagMaterial;
        marker.isPickable = false; marker.freezeWorldMatrix();
        teeMarkers.push(marker);
      }
      for (const marker of teeMarkers) shadows.addShadowCaster(marker);
    }
    for (const mesh of [cup, pole, flag]) {
      mesh.isPickable = false; if (mesh === cup) mesh.freezeWorldMatrix();
    }
    shadows.addShadowCaster(pole); shadows.addShadowCaster(flag);
    const aim = new Mesh('aim-guide', scene);
    aim.material = material('aim-placeholder', '#ffffff');
    aim.isPickable = false;
    const ball = new GolfBall(scene, white, config.ballRadius);
    shadows.addShadowCaster(ball.mesh); ball.mesh.receiveShadows = true;
    // Keep the existing shadow budget focused around the ball down the hole.
    // Hysteresis avoids continuous projection changes as the ball rolls.
    const shadowFocus = new Vector3(Infinity, 0, Infinity);
    scene.onBeforeRenderObservable.add(() => {
      const { x, z } = ball.mesh.position;
      if (Math.hypot(x - shadowFocus.x, z - shadowFocus.z) < R.shadowDistance * .27) return;
      shadowFocus.set(x, 0, z);
      sun.position.set(x - sun.direction.x * 88, 88, z - sun.direction.z * 88);
      shadows.getShadowMap()?.resetRefreshCounter();
    });
    for (const m of scene.materials) {
      if (m !== materials.water && m !== beamView.material) m.freeze();
    }
    return { scene, ball, aim, course, shadows, cup, pole, flag, hole, beamView, foliageCutaway, waterTexture };
  } catch (error) {
    scene.dispose();
    throw error;
  }
}
