import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector.js';
import '@babylonjs/loaders/glTF/index.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo.js';
import { GolferAnimation } from './GolferAnimation.js';
import { ASTER_ANIMATION as A } from '../config/asterAnimation.js';
import { CLUB_VISUALS } from '../config/clubVisuals.js';

// Presentation only. Nothing in this class enters a collision registry or writes
// ball/shot state. Only static fallback and club meshes are batched by material.
export class GolferView {
  constructor(scene, terrain, shadows, {
    load = LoadAssetContainerAsync, enabled = Boolean(globalThis.document?.createElement),
    characterUrl = V.url, fallbackUrl = V.fallbackUrl, clubVisuals = CLUB_VISUALS, onStatus = () => {},
  } = {}) {
    Object.assign(this, { scene, terrain, shadows, load, clubVisuals, onStatus, fallbackUrl });
    this.disposed = false; this.status = enabled ? 'loading' : 'disabled'; this.warning = null;
    this.assets = new Map(); this.containers = []; this.meshes = []; this.poseUpdates = 0;
    this.root = new TransformNode('golfer-presentation-root', scene);
    this.root.scaling.setAll(V.scale); this.root.rotationQuaternion = Quaternion.Identity();
    this.characterAxis = new TransformNode('golfer-asset-axis', scene);
    this.characterAxis.parent = this.root; this.characterAxis.rotation.y = V.assetRotationY;
    this.attachment = new TransformNode('golfer-club-grip', scene); this.attachment.parent = this.root;
    this.attachment.rotationQuaternion = Quaternion.Identity();
    this.attachment.position.copyFromFloats(V.gripAnchor.x, V.gripAnchor.y, V.gripAnchor.z);
    this.basis = Matrix.Identity(); this.right = new Vector3(); this.up = new Vector3(); this.forward = new Vector3();
    this.anchor = new Vector3(V.ballAnchor.x * V.scale, V.ballAnchor.y * V.scale, V.ballAnchor.z * V.scale); this.offset = new Vector3();
    this.ready = enabled ? this.initialize(characterUrl) : Promise.resolve('disabled');
  }

  refreshShadow() { this.shadows?.getShadowMap()?.resetRefreshCounter(); }

  async asset(url) {
    if (this.assets.has(url)) return this.assets.get(url);
    const promise = (async () => {
      const container = await this.load(url, this.scene, { pluginExtension:'.glb', pluginOptions:{ gltf:{ animationStartMode:0 } } });
      if (this.disposed || this.scene.isDisposed) { container.dispose(); return null; }
      this.containers.push(container); container.addAllToScene();
      const firstMesh = this.meshes.length;
      try {
        const source = container.meshes.filter(m => m.getTotalVertices() > 0);
        if (!source.length) throw new Error('Empty visual asset');
        for (const m of source) { m.computeWorldMatrix(true); m.isPickable = false; m.checkCollisions = false; }
        const sockets = {};
        for (const node of [...container.transformNodes, ...container.meshes]) {
          if (/Socket_|_Anchor$/.test(node.name)) { node.computeWorldMatrix(true); sockets[node.name] = node.getAbsolutePosition().clone(); }
        }
        if (container.skeletons.length) {
          // Keep the glTF root, joints, inverse binds and animation targets intact.
          const skeleton = container.skeletons[0], groups = container.animationGroups;
          const socket = skeleton.bones.find(b => b.name === A.socket)?.getTransformNode();
          const names = groups.map(g => g.name);
          const roi = url === V.roiUrl;
          if (container.skeletons.length !== 1 || (!roi && skeleton.bones.length !== 21) || !socket ||
            source.some(m => m.skeleton !== skeleton) ||
            Object.keys(A.durations).some(n => !names.includes(n)) || groups.length !== Object.keys(A.durations).length ||
            skeleton.bones.find(b => b.name === A.socket).getParent()?.name !== (roi ? 'J_Bip_R_Hand' : 'hand.R'))
            throw new Error('Animated golfer rig contract missing');
          for (const g of groups) {
            const fps = g.targetedAnimations[0]?.animation.framePerSecond;
            if (!fps || Math.abs((g.to - g.from) / fps - A.durations[g.name]) > 1e-5)
              throw new Error('Animated golfer clip timing differs');
            g.stop();
          }
          const roots = [...container.meshes, ...container.transformNodes].filter(n => !n.parent);
          for (const root of roots) root.setEnabled(false);
          for (const m of source) {
            // Conservative local swing bounds avoid per-frame CPU skinning just
            // to recalculate culling/shadow bounds at raised-arm poses.
            m.setBoundingInfo(new BoundingInfo(new Vector3(-1, -.1, -1), new Vector3(1.25, 2.6, 1)));
            // Preserve oblique jacket/hair detail while retaining mipmaps.
            for (const texture of m.material?.getActiveTextures() ?? [])
              texture.anisotropicFilteringLevel = Math.min(16, this.scene.getEngine().getCaps().maxAnisotropy);
            m.receiveShadows = true; this.meshes.push(m);
          }
          return { meshes:source, roots, sockets, skeleton, groups, socket, animated:true, container };
        }
        const groups = new Map();
        for (const m of source) {
          if (m.material?.subMaterials) throw new Error('Expected individual glTF primitives');
          if (!groups.has(m.material)) groups.set(m.material, []);
          groups.get(m.material).push(m);
        }
        const meshes = [];
        for (const [material, group] of groups) {
          const merged = Mesh.MergeMeshes(group, true, true);
          if (!merged) throw new Error('Visual batching failed');
          merged.name = 'golfer-batch-' + material.name; merged.isPickable = false; merged.checkCollisions = false;
          merged.setEnabled(false);
          merged.receiveShadows = true; meshes.push(merged); this.meshes.push(merged);
        }
        // The imported hierarchy is baked into these static address meshes. The
        // unmerged, named source remains in the GLB/.blend for future rigging.
        for (const m of container.meshes) if (!m.isDisposed()) m.dispose();
        for (const t of container.transformNodes) if (!t.isDisposed()) t.dispose();
        return { meshes, sockets, container, animated:false };
      } catch (error) {
        for (const mesh of this.meshes.splice(firstMesh)) mesh.dispose();
        container.dispose(); this.containers = this.containers.filter(c => c !== container); throw error;
      }
    })();
    this.assets.set(url, promise); return promise;
  }

  discard(asset) {
    if (!asset) return;
    this.attachment.parent = this.root; this.clubLocalFit = null; this.socket = null;
    this.attachment.position.copyFromFloats(V.gripAnchor.x, V.gripAnchor.y, V.gripAnchor.z);
    this.clubUrl = null;
    for (const mesh of asset.meshes) {
      this.shadows?.removeShadowCaster(mesh);
      if (!mesh.isDisposed()) mesh.dispose();
    }
    this.meshes = this.meshes.filter(m => !asset.meshes.includes(m));
    asset.container.dispose();
    this.containers = this.containers.filter(c => c !== asset.container);
  }

  async initialize(characterUrl) {
    const urls = [...new Set([characterUrl, this.fallbackUrl].filter(Boolean))];
    for (const url of urls) {
      let asset;
      try {
        asset = await this.asset(url);
        if (!asset || this.disposed) return 'disposed';
        if ((url === V.url || url === V.roiUrl) && !asset.animated) throw new Error('Expected animated golfer candidate');
        this.character = asset;
        if (asset.animated) {
          for (const root of asset.roots) root.parent = this.characterAxis;
          this.variant = 'animated'; this.socket = asset.socket;
        } else {
          const sourceBall = asset.sockets.Address_Ball_Anchor;
          if (!asset.sockets.Club_Grip_Anchor || !sourceBall) throw new Error('Character anchor contract missing');
          const ball = Vector3.TransformCoordinates(sourceBall, Matrix.RotationY(V.assetRotationY));
          if (Vector3.Distance(ball, new Vector3(V.ballAnchor.x, V.ballAnchor.y, V.ballAnchor.z)) > 1e-5)
            throw new Error('Character anchor contract differs');
          for (const mesh of asset.meshes) { mesh.parent = this.characterAxis; mesh.setEnabled(true); }
          this.variant = 'static';
        }
        for (const mesh of asset.meshes) this.shadows?.addShadowCaster(mesh);
        // Fit the club against the actual address pose. Imported VRM leaf-bone
        // bind axes can differ from the baked socket's animated axes.
        if (asset.animated) this.animation = new GolferAnimation(asset.groups);
        await this.setClubVisual(this.launchRecord?.visualId ?? (this.launchRecord?.putting ? 'azure-putter' : 'azure-wood'));
        if (this.disposed) return 'disposed';
        if (asset.animated) {
          if (this.launchRecord && this.lastState?.state === 'BALL_MOVING') {
            this.animation.putting = this.launchRecord.putting; this.animation.launch(this.launchRecord.id); this.animation.freshLaunch = false;
            this.animation.postTime = this.launchRecord.age; this.animation.update(0, this.lastState);
          }
        }
        if (asset.animated) for (const root of asset.roots) root.setEnabled(true);
        if (url !== characterUrl) this.warning = url === V.url ? 'ROI unavailable · using Aster Vale' : 'Aster Vale unavailable · using classic golfer';
        this.status = 'ready'; this.refreshShadow(); this.onStatus(); return 'ready';
      } catch {
        this.discard(asset); this.character = null;
        if (this.disposed) return 'disposed';
      }
    }
    this.status = 'unavailable'; this.warning = 'Golfer unavailable · play continues';
    this.root.setEnabled(false); this.onStatus(); return 'unavailable';
  }

  fitAnimatedClub() {
    // Static club batches contain the Babylon LH import coordinates. Conjugate
    // the validated Blender fitting into that basis, then into the socket frame.
    if (this.clubLocalFit) {
      this.attachment.parent = this.socket;
      this.clubLocalFit.decompose(this.attachment.scaling, this.attachment.rotationQuaternion, this.attachment.position);
      return;
    }
    const blenderToImport = Matrix.FromValues(-1,0,0,0, 0,0,-1,0, 0,1,0,0, 0,0,0,1);
    const fitting = Matrix.FromArray(A.driverFitting.flat()).transpose();
    const importedFit = blenderToImport.clone().invert().multiply(fitting).multiply(blenderToImport);
    this.characterAxis.computeWorldMatrix(true); this.socket.computeWorldMatrix(true);
    const local = importedFit.multiply(this.characterAxis.getWorldMatrix()).multiply(this.socket.getWorldMatrix().clone().invert());
    this.clubLocalFit = local;
    this.attachment.parent = this.socket;
    local.decompose(this.attachment.scaling, this.attachment.rotationQuaternion, this.attachment.position);
  }

  captureLaunch(ball, aim, id, putting = false, visualId) {
    if (this.disposed || this.launchRecord?.id === id) return false;
    if (this.animation) this.animation.following = false;
    visualId ??= putting ? 'azure-putter' : this.clubVisualId ?? 'azure-wood';
    this.sync(ball, aim, 'behind', false, visualId);
    if (this.animation) this.animation.putting = putting;
    return this.launch(id, putting, visualId);
  }

  launch(id, putting = this.animation?.putting ?? false, visualId) {
    if (this.disposed || this.launchRecord?.id === id) return false;
    this.launchRecord = { id, age:0, putting, visualId }; this.animation?.launch(id); this.refreshShadow(); return true;
  }

  updateAnimation(dt, state) {
    if (this.disposed) return;
    if (this.animation?.following && this.launchRecord) state = { ...state, putting:this.launchRecord.putting };
    this.lastState = state;
    if (this.launchRecord) this.launchRecord.age += dt;
    this.animation?.update(dt, state);
    if (this.animation && this.visible !== false) this.refreshShadow();
  }

  resetAnimation() { this.launchRecord = null; this.animation?.reset(); }

  async setClubVisual(visualId) {
    const visual = this.clubVisuals[visualId];
    if (!visual || visual.url === this.clubUrl || this.disposed) return;
    this.clubUrl = visual.url; this.clubVisualId = visualId;
    try {
      const asset = await this.asset(visual.url);
      if (!asset || this.disposed || this.clubUrl !== visual.url) return;
      for (const mesh of asset.meshes) { mesh.parent = this.attachment; mesh.setEnabled(false); }
      const grip = asset.sockets.Socket_Grip_Center;
      const face = asset.sockets.Socket_Face_Center;
      if (!grip || !face) throw new Error('Club grip/face sockets missing');
      const from = face.subtract(grip), to = new Vector3(V.clubFaceTarget.x - V.gripAnchor.x,
        V.clubFaceTarget.y - V.gripAnchor.y, V.clubFaceTarget.z - V.gripAnchor.z);
      if (this.variant === 'animated') this.fitAnimatedClub(asset, visualId);
      else {
        this.attachment.scaling.setAll(to.length() / from.length());
        this.attachment.rotationQuaternion = Quaternion.Identity();
        Quaternion.FromUnitVectorsToRef(from.normalize(), to.normalize(), this.attachment.rotationQuaternion);
      }
      if (this.club) for (const mesh of this.club.meshes) {
        mesh.setEnabled(false);
        this.shadows?.removeShadowCaster(mesh);
      }
      this.equippedVisualId = visualId;
      this.club = asset;
      for (const mesh of asset.meshes) { mesh.parent = this.attachment; mesh.setEnabled(true); this.shadows?.addShadowCaster(mesh); }
      this.refreshShadow();
    } catch {
      if (!this.disposed) { this.warning = 'Club model unavailable · play continues'; this.onStatus(); }
    }
  }

  sync(ball, aim, mode = 'behind', pendingHazard = false, visualId = 'azure-wood') {
    if (this.disposed || this.status === 'disabled' || this.status === 'unavailable') return;
    if (ball.moving || this.animation?.following) visualId = this.launchRecord?.visualId ?? this.clubVisualId ?? visualId;
    if (this.status === 'ready' && this.clubVisuals[visualId]?.url !== this.clubUrl) void this.setClubVisual(visualId);
    const visible = mode === 'behind';
    if (this.visible !== visible) { this.visible = visible; this.root.setEnabled(visible); this.refreshShadow(); }
    // A prepared address is frozen at launch. Do not chase the flight, cup fall,
    // or hazard hold; next IDLE/POWER/ACCURACY lie is the next placement event.
    if (ball.moving || ball.holed || pendingHazard || this.animation?.following) return;
    const p = ball.position;
    if (p.x === this.x && p.y === this.y && p.z === this.z && aim === this.aim) return;
    this.x = p.x; this.y = p.y; this.z = p.z; this.aim = aim; this.poseUpdates++;
    const sin = Math.sin(aim), cos = Math.cos(aim);
    const n = this.terrain.normalAt(p.x - cos * V.ballAnchor.x * V.scale, p.z + sin * V.ballAnchor.x * V.scale);
    this.up.set(n.x, n.y, n.z).normalize();
    this.forward.set(sin, 0, cos);
    Vector3.CrossToRef(this.up, this.forward, this.right); this.right.normalize();
    Vector3.CrossToRef(this.right, this.up, this.forward); this.forward.normalize();
    Quaternion.RotationQuaternionFromAxisToRef(this.right, this.up, this.forward, this.root.rotationQuaternion);
    this.root.rotationQuaternion.toRotationMatrix(this.basis);
    Vector3.TransformNormalToRef(this.anchor, this.basis, this.offset);
    this.root.position.set(p.x - this.offset.x, p.y - this.offset.y, p.z - this.offset.z);
    this.refreshShadow();
  }

  dispose() {
    if (this.disposed) return; this.disposed = true;
    this.animation?.dispose();
    // Detach the club before disposing its socket/character hierarchy.
    this.attachment.parent = this.root;
    for (const mesh of this.meshes) { this.shadows?.removeShadowCaster(mesh); mesh.dispose(); }
    for (const container of this.containers) container.dispose();
    this.root.dispose(); this.assets.clear();
    this.meshes = []; this.containers = []; this.character = this.club = this.socket = this.animation = null;
    this.clubLocalFit = null; this.lastState = null; this.refreshShadow();
  }
}
