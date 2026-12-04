import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { GolferAnimation } from './GolferAnimation.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { SPRITE_CHARACTER as S, SPRITE_POSES, spriteFrame, spriteViewIndex } from '../config/spriteCharacter.js';

// The same presentation clock as Aster, with atlas poses instead of bone poses.
// Neither implementation can emit a shot or modify gameplay state.
export class SpriteAnimation extends GolferAnimation {
  constructor() { super([]); }
  seek(name, seconds) {
    this.phase = name;
    this.seconds = Math.max(0, Math.min(A.durations[name], seconds));
  }
}

export class SpriteGolferView {
  constructor(scene, terrain, { enabled = Boolean(globalThis.document?.createElement), onStatus = () => {}, clubSource = () => null, shadows = null,
    textureFactory = (url, onLoad, onError) => new Texture(url, scene, false, false,
      Texture.TRILINEAR_SAMPLINGMODE, onLoad, onError) } = {}) {
    Object.assign(this, { scene, terrain, onStatus, clubSource, shadows });
    this.status = enabled ? 'loading' : 'disabled'; this.warning = null;
    this.animation = new SpriteAnimation(); this.visible = false; this.active = false;
    this.position = new Vector3(); this.up = Vector3.Up();
    this.right = new Vector3(); this.forward = new Vector3(); this.screenRight = new Vector3();
    this.normal = new Vector3(); this.towardCamera = new Vector3();
    this.addressBall = new Vector3(); this.clubHand = new Vector3(); this.clubFace = new Vector3();
    this.clubRoot = new TransformNode('sprite-existing-driver',scene);
    this.clubRoot.rotationQuaternion = Quaternion.Identity(); this.clubRoot.setEnabled(false);
    this.clubMeshes = [];
    this.root = new Mesh('prototype-2d-golfer', scene);
    this.root.rotationQuaternion = Quaternion.Identity();
    this.root.isPickable = false; this.root.checkCollisions = false;
    this.root.setEnabled(false);
    const unit = S.scale / S.pixelsPerMetre, half = S.cellWidth * unit / 2;
    const low = -(S.cellHeight - S.footPixel) * unit, high = S.footPixel * unit;
    const data = new VertexData();
    // Local origin is the painted sole, not the centre of the transparent cell.
    data.positions = [-half,low,0, half,low,0, half,high,0, -half,high,0];
    data.indices = [0,1,2, 0,2,3]; data.normals = [0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1];
    data.uvs = [0,1, 1,1, 1,0, 0,0]; data.applyToMesh(this.root);
    this.material = new StandardMaterial('temporary-2d-illustration', scene);
    this.material.disableLighting = true; this.material.emissiveColor = Color3.White();
    this.material.backFaceCulling = false;
    // Alpha testing retains world depth/occlusion without a transparent rectangle
    // covering the ball. No HUD overlay, depth override or shadow-casting card.
    this.material.transparencyMode = 1;
    this.material.useAlphaFromDiffuseTexture = true;
    this.root.material = this.material;
    // A soft contact cue on the real terrain, not the rectangular card's shadow.
    this.contactShadow = new Mesh('sprite-contact-shadow',scene);
    this.contactShadow.isPickable=false; this.contactShadow.checkCollisions=false;
    this.shadowMaterial = new StandardMaterial('sprite-soft-contact',scene);
    this.shadowMaterial.disableLighting=true; this.shadowMaterial.emissiveColor=Color3.White();
    this.shadowMaterial.backFaceCulling=false; this.shadowMaterial.transparencyMode=2;
    this.contactShadow.material=this.shadowMaterial; this.contactShadow.hasVertexAlpha=true;
    this.contactShadow.setEnabled(false);
    this.ready = enabled ? new Promise(resolve => {
      this.finishLoad = resolve;
      const finish = ok => {
        if (this.disposed) { resolve('disposed'); return; }
        this.status = ok ? 'ready' : 'unavailable';
        this.warning = ok ? null : '2D sprite unavailable · using 3D fallback';
        this.applyVisibility(); this.onStatus(); resolve(this.status);
      };
      this.texture = textureFactory(S.url, () => finish(true), () => finish(false));
      this.texture.hasAlpha = true; this.texture.wrapU = this.texture.wrapV = Texture.CLAMP_ADDRESSMODE;
      this.texture.uScale = 1 / S.columns; this.texture.vScale = 1 / S.views;
      this.material.diffuseTexture = this.texture;
    }) : Promise.resolve('disabled');
  }

  applyVisibility() {
    const visible = !this.disposed && this.status === 'ready' && this.active && this.visible;
    this.root.setEnabled(visible); this.clubRoot.setEnabled(visible); this.contactShadow.setEnabled(visible);
  }
  setEnabled(enabled) { this.active = enabled; this.applyVisibility(); }

  captureLaunch(ball, aim, id) {
    if (this.disposed || this.launchId === id) return false;
    this.animation.following = false;
    this.sync(ball, aim, 'behind');
    this.launchId = id;
    return this.animation.launch(id);
  }

  updateAnimation(dt, state) { if (!this.disposed) this.animation.update(dt, state); }
  resetAnimation() { this.launchId = null; this.animation.reset(); }

  sync(ball, aim, mode = 'behind', pendingHazard = false) {
    if (this.disposed) return;
    // Match Aster: keep the landing inspection view unobstructed.
    this.visible = mode !== 'target'; this.applyVisibility();
    if (!ball.moving && !ball.holed && !pendingHazard && !this.animation.following) {
      this.aim = aim;
      this.addressBall.set(ball.position.x,ball.position.y,ball.position.z);
      this.right.set(Math.cos(aim), 0, -Math.sin(aim));
      this.forward.set(Math.sin(aim), 0, Math.cos(aim));
      this.position.set(ball.position.x - this.right.x * V.ballAnchor.x * S.scale - this.forward.x * V.ballAnchor.z * S.scale,
        0, ball.position.z - this.right.z * V.ballAnchor.x * S.scale - this.forward.z * V.ballAnchor.z * S.scale);
      // Ground anchoring is visual only; never reuse/modify the ball position.
      this.position.y = this.terrain.heightAt(this.position.x, this.position.z);
      this.root.position.copyFrom(this.position);
      const n = this.terrain.normalAt(this.position.x, this.position.z);
      this.up.set(n.x, n.y, n.z).normalize();
      if (this.shadowX !== this.position.x || this.shadowZ !== this.position.z || this.shadowAim !== aim) this.updateContactShadow();
    }
    this.updateView();
  }

  updateView() {
    const camera = this.scene.activeCamera;
    if (!camera || this.aim === undefined) return;
    this.towardCamera.copyFrom(camera.globalPosition).subtractInPlace(this.position);
    const angle = Math.atan2(Vector3.Dot(this.towardCamera, this.forward), Vector3.Dot(this.towardCamera, this.right));
    this.viewIndex = spriteViewIndex(angle, this.viewIndex ?? null);
    // Cylindrical billboard, grounded in the terrain tangent. It stays upright
    // under pitch changes; selecting the atlas row handles the actor's heading.
    Vector3.CrossToRef(this.towardCamera, this.up, this.screenRight);
    if (this.screenRight.lengthSquared() < 1e-8) return;
    this.screenRight.normalize(); Vector3.CrossToRef(this.screenRight, this.up, this.normal);
    Quaternion.RotationQuaternionFromAxisToRef(this.screenRight, this.up, this.normal, this.root.rotationQuaternion);
    this.frameIndex = spriteFrame(this.animation.phase, this.animation.seconds, A.durations[this.animation.phase]);
    if (this.texture) {
      this.texture.uOffset = this.frameIndex / S.columns;
      this.texture.vOffset = this.viewIndex / S.views;
    }
    this.updateClub();
  }

  updateClub() {
    const source = this.clubSource();
    if (source && this.clubAsset !== source) {
      for (const mesh of this.clubMeshes) { this.shadows?.removeShadowCaster(mesh); mesh.dispose(); }
      this.clubAsset = source;
      // Share the existing reviewed geometry/materials; never mutate Aster's prop.
      this.clubMeshes = source.meshes.map(mesh => {
        const copy=mesh.clone('sprite-'+mesh.name,this.clubRoot);
        copy.isPickable=false; copy.checkCollisions=false; copy.setEnabled(true);
        this.shadows?.addShadowCaster(copy); return copy;
      });
    }
    if (!source || this.frameIndex === undefined) return;
    const pose=SPRITE_POSES[this.frameIndex], angle=this.viewIndex*Math.PI/4;
    // Match the painted hand in the selected card row, including the perspective
    // of that card. The world-space face remains on the real ball at contact.
    this.clubHand.copyFrom(this.position).addInPlace(this.screenRight.scale(
      (-Math.sin(angle)*pose.hand[0]+Math.cos(angle)*pose.hand[2])*S.scale)).addInPlace(this.up.scale(pose.hand[1]*S.scale));
    const address=SPRITE_POSES[11].club;
    this.clubFace.copyFrom(this.addressBall).subtractInPlace(this.forward.scale(V.ballAnchor.y*S.scale));
    this.clubFace.addInPlace(this.right.scale((pose.club[0]-address[0])*S.scale));
    this.clubFace.addInPlace(this.up.scale((pose.club[1]-address[1])*S.scale));
    this.clubFace.addInPlace(this.forward.scale((pose.club[2]-address[2])*S.scale));
    const from=source.sockets.Socket_Face_Center.subtract(source.sockets.Socket_Grip_Center);
    const to=this.clubFace.subtract(this.clubHand), scale=to.length()/from.length();
    this.clubRoot.scaling.setAll(scale);
    Quaternion.FromUnitVectorsToRef(from.normalize(),to.normalize(),this.clubRoot.rotationQuaternion);
    const transform=Matrix.Compose(this.clubRoot.scaling,this.clubRoot.rotationQuaternion,Vector3.Zero());
    this.clubRoot.position.copyFrom(this.clubHand).subtractInPlace(Vector3.TransformCoordinates(source.sockets.Socket_Grip_Center,transform));
  }

  updateContactShadow() {
    this.shadowX=this.position.x; this.shadowZ=this.position.z; this.shadowAim=this.aim;
    const data=new VertexData(),positions=[0,.015,0],colors=[.08,.13,.16,.23],indices=[];
    for(let i=0;i<=32;i++) {
      const a=i*Math.PI/16,dx=this.right.x*Math.cos(a)*.65+this.forward.x*Math.sin(a)*.95;
      const dz=this.right.z*Math.cos(a)*.65+this.forward.z*Math.sin(a)*.95;
      positions.push(dx,this.terrain.heightAt(this.position.x+dx,this.position.z+dz)-this.position.y+.015,dz);
      colors.push(.08,.13,.16,0); if(i<32)indices.push(0,i+1,i+2);
    }
    data.positions=positions; data.colors=colors; data.indices=indices;
    data.normals=Array.from({length:34},()=>[0,1,0]).flat();
    data.applyToMesh(this.contactShadow);
    this.contactShadow.position.copyFrom(this.position);
  }

  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.finishLoad?.('disposed'); this.animation.dispose();
    for (const mesh of this.clubMeshes) this.shadows?.removeShadowCaster(mesh);
    this.clubRoot.dispose(); this.clubMeshes=[];
    this.contactShadow.dispose(); this.shadowMaterial.dispose();
    this.root.dispose(); this.material.dispose(); this.texture?.dispose();
  }
}
