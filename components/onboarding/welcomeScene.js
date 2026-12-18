import { Engine } from '@babylonjs/core/Engines/engine.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TEST_ROUND } from '@/game/course/testRound.js';
import { GOLFER_VISUAL } from '@/game/config/golferVisual.js';
import { TerrainSystem } from '@/game/systems/TerrainSystem.js';
import { createGolfScene } from '@/game/scenes/GolfScene.js';
import { FullSwingGolferView } from '@/game/scenes/FullSwingGolferView.js';
import { RoiPresentation } from '@/game/scenes/RoiPresentation.js';

// A presentation-only instance of the real course and character. The gameplay
// engine, input handlers and ball simulation are not mounted by the welcome UI.
const COURSE = TEST_ROUND[1];
const CHARACTER_HEIGHT = 5.25;
const CAMERA_FOV = .61;

// The authored intro pose holds the wood upright. For the welcome-only
// presentation turn the existing club around its grip so its head rests
// toward the turf, while keeping the grip in ROI's hand.
function lowerWelcomeClub(golfer, groundHeight) {
  const attachment = golfer.attachment;
  const { Socket_Grip_Center: grip, Socket_Face_Center: face } = golfer.club.sockets;
  const before = attachment.computeWorldMatrix(true);
  const gripWorld = Vector3.TransformCoordinates(grip, before);
  const faceWorld = Vector3.TransformCoordinates(face, before);
  const direction = faceWorld.subtract(gripWorld);
  const length = direction.length();
  const down = Math.max(-length * .98, groundHeight + .1 - gripWorld.y);
  const side = Math.sqrt(Math.max(0, length * length - down * down));
  const desired = new Vector3(-side * .96, down, -side * .28);
  const inverse = attachment.parent.computeWorldMatrix(true).clone().invert();
  const from = Vector3.TransformNormal(direction, inverse).normalize();
  const to = Vector3.TransformNormal(desired, inverse).normalize();
  const turn = Quaternion.Identity();
  Quaternion.FromUnitVectorsToRef(from, to, turn);
  attachment.rotationQuaternion.copyFrom(turn.multiply(attachment.rotationQuaternion));
  const movedGrip = Vector3.TransformCoordinates(grip, attachment.computeWorldMatrix(true));
  attachment.position.addInPlace(Vector3.TransformNormal(gripWorld.subtract(movedGrip), inverse));
}

export function createWelcomeScene(canvas) {
  const engine = new Engine(canvas, true, { stencil: true });
  let world;
  let golfer;
  let presentation;
  let observer;
  let disposed = false;
  let loaded = false;
  let clubPose;
  let time = 0;
  let previousFrame = 0;
  let lastRender = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    engine.stopRenderLoop();
    presentation?.dispose();
    golfer?.dispose();
    world?.scene.dispose();
    engine.dispose();
  }

  try {
    world = createGolfScene(engine, COURSE);
    const { scene, shadows } = world;
    scene.getLightByName('sky-fill').intensity = .66;
    scene.getLightByName('afternoon-sun').intensity = .87;
    scene.imageProcessingConfiguration.exposure = .97;
    scene.imageProcessingConfiguration.contrast = 1.065;
    const terrain = new TerrainSystem(COURSE);
    const root = new Vector3(COURSE.tee.x - 1, 0, COURSE.tee.z + 2);
    root.y = terrain.heightAt(root.x, root.z);
    const camera = new FreeCamera('welcome-camera', Vector3.Zero(), scene);
    camera.fov = CAMERA_FOV;
    camera.minZ = .1;
    camera.maxZ = 1000;
    scene.activeCamera = camera;
    world.ball.mesh.position.copyFrom(root);
    world.ball.mesh.setEnabled(false);
    world.aim.setEnabled(false);
    world.pole.setEnabled(true);
    world.flag.setEnabled(true);

    golfer = new FullSwingGolferView(scene, terrain, shadows, {
      characterUrl: GOLFER_VISUAL.roiUrl,
      fallbackUrl: null,
    });
    golfer.root.position.copyFrom(root);
    golfer.root.rotationQuaternion.copyFrom(Quaternion.RotationYawPitchRoll(1.24, 0, 0));
    golfer.root.setEnabled(false);
    presentation = new RoiPresentation(golfer, canvas, false);

    function resize() {
      if (disposed) return;
      engine.resize();
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const aspect = width / height;
      const portrait = aspect < 1;
      const coverage = portrait ? .45 : .80;
      const screenX = portrait ? .56 : .30;
      const screenY = portrait ? .27 : .49;
      const span = CHARACTER_HEIGHT / coverage;
      const distance = span / (2 * Math.tan(camera.fov / 2));
      const centerX = root.x + (.5 - screenX) * span * aspect;
      const centerY = root.y + CHARACTER_HEIGHT / 2 + (screenY - .5) * span;
      camera.position.set(centerX, root.y + CHARACTER_HEIGHT * .51, root.z - distance);
      camera.setTarget(new Vector3(centerX, centerY, root.z));
    }

    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const ready = Promise.all([golfer.ready, presentation.ready]).then(([character, poses]) => {
      if (disposed) return;
      if (character !== 'ready' || !poses || !golfer.swingAxis || !golfer.club || golfer.warning) {
        throw new Error('ROI or the golf club could not be loaded');
      }
      clubPose = { position: golfer.attachment.position.clone(), rotation: golfer.attachment.rotationQuaternion.clone() };
      golfer.root.setEnabled(true);
      loaded = true;
    }).catch(error => {
      dispose();
      throw error;
    });

    engine.runRenderLoop(() => {
      if (disposed || document.hidden) return;
      const now = performance.now();
      if (now - lastRender < 32) return;
      lastRender = now;
      const dt = previousFrame ? Math.min((now - previousFrame) / 1000, .05) : 0;
      previousFrame = now;
      if (loaded) {
        time += reducedMotion ? 0 : dt;
        // Keep the existing animated hair/expression and sample the authored
        // upright welcome pose. The shallow loop stays within its final pose.
        golfer.updateAnimation(reducedMotion ? 0 : dt, { state: 'IDLE', aim: 0 });
        presentation.sample('intro', .33 + .045 * Math.sin(time * 1.25));
        const breath = Math.sin(time * 1.6);
        golfer.root.rotationQuaternion.copyFrom(Quaternion.RotationYawPitchRoll(1.24 + .014 * breath, 0, 0));
        golfer.attachment.position.copyFrom(clubPose.position);
        golfer.attachment.rotationQuaternion.copyFrom(clubPose.rotation);
        try {
          lowerWelcomeClub(golfer, root.y);
          scene.render();
        } finally {
          golfer.attachment.position.copyFrom(clubPose.position);
          golfer.attachment.rotationQuaternion.copyFrom(clubPose.rotation);
          presentation.restore();
        }
      } else {
        scene.render();
      }
    });
    return { ready, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
