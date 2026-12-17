import { Constants } from '@babylonjs/core/Engines/constants.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';

function lightMaterial(scene, name, color) {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = color;
  material.diffuseColor = Color3.Black();
  material.specularColor = Color3.Black();
  material.alphaMode = Constants.ALPHA_ADD;
  material.transparencyMode = Constants.MATERIAL_ALPHABLEND;
  material.disableDepthWrite = true;
  return material;
}

export class HoleBeamView {
  constructor(scene, hole, pole, flag) {
    this.pole = pole;
    this.flag = flag;
    this.scene = scene;
    this.hole = hole;
    this.celebrationTime = 0;
    const beam = hole.beam;
    if (beam.mode === 'DISABLED') return;
    const mesh = new Mesh('hole-beam', scene);
    const data = new VertexData();
    const positions = [], colors = [], indices = [];
    const segments = 32;
    // The bright sleeve uses the actual centre-capture radius and heights.
    // The thin continuation above the sleeve is a distance beacon.
    const height = beam.visualHeight;
    const levels = [
      [0, .18, 0],
      [beam.minimumHeight, 1, .26],
      [beam.captureHeight, 1, .21],
      [height, .39, 0],
    ];
    for (const [y, scale, alpha] of levels) {
      for (let i = 0; i <= segments; i++) {
        const angle = i / segments * 2 * Math.PI, radius = beam.captureRadius * scale;
        positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        colors.push(.15, .95, 1, alpha);
      }
    }
    for (let row = 0; row < levels.length - 1; row++) {
      for (let i = 0; i < segments; i++) {
        const a = row * (segments + 1) + i, b = a + segments + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    Object.assign(data, { positions, colors, indices });
    data.applyToMesh(mesh);
    mesh.position.set(hole.position.x, hole.position.y, hole.position.z);
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    this.material = lightMaterial(scene, 'hole-beam-light', new Color3(.16, .92, 1));
    this.material.backFaceCulling = false;
    mesh.material = this.material;
    this.mesh = mesh;
  }

  // A camera-facing pennant marks the beam without placing a post in play.
  createMarker() {
    const scene = this.scene;
    const marker = new Mesh('floating-pin', scene);
    const icon = new VertexData();
    icon.positions = [-.04,0,0, .04,0,0, .04,1,0, -.04,1,0, .04,.98,0, .83,.74,0, .04,.49,0];
    icon.indices = [0,1,2, 0,2,3, 4,5,6];
    icon.colors = [...Array(4).fill([1,1,1,1]).flat(), ...Array(3).fill([1,.19,.08,1]).flat()];
    icon.applyToMesh(marker);
    marker.material = new StandardMaterial('pin-icon', scene);
    marker.material.disableLighting = true;
    marker.material.emissiveColor = Color3.White();
    marker.material.backFaceCulling = false;
    marker.billboardMode = Mesh.BILLBOARDMODE_ALL;
    marker.isPickable = false;
    marker.position.copyFrom(this.mesh.position);
    marker.setEnabled(false);
    this.marker = marker;
  }

  update(ball, putting, dt, cameraPosition) {
    const { beam, position } = this.hole;
    const captured = ball.holeState === 'BEAM_CAPTURE';
    const near = Math.hypot(ball.position.x - position.x, ball.position.z - position.z);
    const viewDistance = cameraPosition
      ? Math.hypot(cameraPosition.x - position.x, cameraPosition.y - position.y, cameraPosition.z - position.z) : near;
    if (this.mesh) {
      const clearCup = ball.holed || (ball.moving && near < 1.3);
      this.mesh.setEnabled(!clearCup);
      const beamHeight = putting ? 1.45 : beam.visualHeight;
      this.mesh.scaling.y = beamHeight / beam.visualHeight;
      const showMarker = beam.flagVisible && !clearCup && (putting || near <= 18 || ball.moving);
      if (showMarker && !this.marker) this.createMarker();
      if (this.marker) {
        this.marker.setEnabled(showMarker);
        this.marker.position.y = position.y + beamHeight * .84;
        this.marker.scaling.setAll(Math.min(4, Math.max(.36, viewDistance * .026)));
      }
      // At the cup the player needs to see the ball above all else.
      const visibility = captured ? .48 : beam.mode === 'VISUAL_ONLY'
        ? Math.min(1, .08 + Math.min(near, viewDistance) * .05) : Math.min(1, .23 + near * .20);
      this.material.alpha = beam.glowIntensity * (putting ? .28 : visibility);
    }
    const showFlag = ball.holed && beam.flagVisible;
    this.pole?.setEnabled(showFlag);
    this.flag?.setEnabled(showFlag);
    if (!ball.holed) {
      this.celebrationTime = 0;
      this.ring?.setEnabled(false);
      return;
    }
    if (this.celebrationTime >= .78) return;
    if (!this.ring) {
      this.ring = MeshBuilder.CreateTorus('hole-out-pulse', { diameter: 1, thickness: .045, tessellation: 40 }, this.scene);
      this.ring.material = lightMaterial(this.scene, 'hole-out-light', new Color3(.24, .93, 1));
      this.ring.isPickable = false;
      this.ring.position.set(position.x, position.y + .075, position.z);
    }
    this.celebrationTime += dt;
    const t = Math.min(1, this.celebrationTime / .78);
    if (showFlag && this.pole && this.flag) {
      const lift = 1 - (1 - Math.min(1, this.celebrationTime / .42)) ** 3;
      const top = position.y + this.hole.flagstickHeight;
      const offset = (1 - lift) * this.hole.flagstickHeight;
      this.pole.position.y = top - (this.hole.depth + this.hole.flagstickHeight) / 2 - offset;
      this.flag.position.y = top - .15 - offset;
    }
    this.ring.setEnabled(t < 1);
    this.ring.scaling.setAll(1.06 + t * 2.7);
    this.ring.material.alpha = .75 * (1 - t) ** 2;
  }
}
