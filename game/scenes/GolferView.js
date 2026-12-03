import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.vector.js';
import '@babylonjs/loaders/glTF/index.js';
import { GOLFER_VISUAL as V } from '../config/golferVisual.js';
import { CLUB_VISUALS } from '../config/clubVisuals.js';

// Presentation only. Nothing in this class enters a collision registry or writes
// ball/shot state. Assets are batched by material once, never on the render path.
export class GolferView {
  constructor(scene, terrain, shadows, {
    load = LoadAssetContainerAsync, enabled = Boolean(globalThis.document?.createElement),
    characterUrl = V.url, clubVisuals = CLUB_VISUALS, onStatus = () => {},
  } = {}) {
    Object.assign(this, { scene, terrain, shadows, load, clubVisuals, onStatus });
    this.disposed = false; this.status = enabled ? 'loading' : 'disabled'; this.warning = null;
    this.assets = new Map(); this.containers = []; this.meshes = []; this.poseUpdates = 0;
    this.root = new TransformNode('golfer-presentation-root', scene);
    this.root.scaling.setAll(V.scale); this.root.rotationQuaternion = Quaternion.Identity();
    this.characterAxis = new TransformNode('golfer-asset-axis', scene);
    this.characterAxis.parent = this.root; this.characterAxis.rotation.y = V.assetRotationY;
    this.attachment = new TransformNode('golfer-club-grip', scene); this.attachment.parent = this.root;
    this.attachment.position.copyFromFloats(V.gripAnchor.x, V.gripAnchor.y, V.gripAnchor.z);
    this.basis = Matrix.Identity(); this.right = new Vector3(); this.up = new Vector3(); this.forward = new Vector3();
    this.anchor = new Vector3(V.ballAnchor.x * V.scale, V.ballAnchor.y * V.scale, V.ballAnchor.z * V.scale); this.offset = new Vector3();
    this.ready = enabled ? this.initialize(characterUrl) : Promise.resolve('disabled');
  }

  refreshShadow() { this.shadows?.getShadowMap()?.resetRefreshCounter(); }

  async asset(url) {
    if (this.assets.has(url)) return this.assets.get(url);
    const promise = (async () => {
      const container = await this.load(url, this.scene, { pluginExtension:'.glb' });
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
        return { meshes, sockets };
      } catch (error) {
        for (const mesh of this.meshes.splice(firstMesh)) mesh.dispose();
        container.dispose(); throw error;
      }
    })();
    this.assets.set(url, promise); return promise;
  }

  async initialize(characterUrl) {
    try {
      const asset = await this.asset(characterUrl);
      if (!asset || this.disposed) return 'disposed';
      this.character = asset;
      for (const mesh of asset.meshes) { mesh.parent = this.characterAxis; mesh.setEnabled(true); this.shadows?.addShadowCaster(mesh); }
      const sourceGrip = asset.sockets.Club_Grip_Anchor, sourceBall = asset.sockets.Address_Ball_Anchor;
      if (!sourceGrip || !sourceBall) throw new Error('Character anchor contract missing');
      const canonicalBall = Vector3.TransformCoordinates(sourceBall, Matrix.RotationY(V.assetRotationY));
      if (Vector3.Distance(canonicalBall, new Vector3(V.ballAnchor.x, V.ballAnchor.y, V.ballAnchor.z)) > 1e-5)
        throw new Error('Character anchor contract differs');
      await this.setClubVisual('azure-comet-placeholder');
      if (this.disposed) return 'disposed';
      this.status = 'ready'; this.refreshShadow(); this.onStatus(); return 'ready';
    } catch {
      if (this.disposed) return 'disposed';
      this.status = 'unavailable'; this.warning = 'Golfer unavailable · play continues';
      this.root.setEnabled(false); this.onStatus(); return 'unavailable';
    }
  }

  async setClubVisual(visualId) {
    const visual = this.clubVisuals[visualId];
    if (!visual || visual.url === this.clubUrl || this.disposed) return;
    this.clubUrl = visual.url;
    try {
      const asset = await this.asset(visual.url);
      if (!asset || this.disposed || this.clubUrl !== visual.url) return;
      for (const mesh of asset.meshes) { mesh.parent = this.attachment; mesh.setEnabled(false); }
      if (this.club) for (const mesh of this.club.meshes) mesh.setEnabled(false);
      const grip = asset.sockets.Socket_Grip_Center;
      const face = asset.sockets.Socket_Face_Center;
      if (!grip || !face) throw new Error('Club grip/face sockets missing');
      const from = face.subtract(grip), to = new Vector3(V.clubFaceTarget.x - V.gripAnchor.x,
        V.clubFaceTarget.y - V.gripAnchor.y, V.clubFaceTarget.z - V.gripAnchor.z);
      this.attachment.scaling.setAll(to.length() / from.length());
      this.attachment.rotationQuaternion = Quaternion.Identity();
      Quaternion.FromUnitVectorsToRef(from.normalize(), to.normalize(), this.attachment.rotationQuaternion);
      this.club = asset;
      for (const mesh of asset.meshes) { mesh.parent = this.attachment; mesh.setEnabled(true); this.shadows?.addShadowCaster(mesh); }
      this.refreshShadow();
    } catch {
      if (!this.disposed) { this.warning = 'Club model unavailable · play continues'; this.onStatus(); }
    }
  }

  sync(ball, aim, mode = 'behind', pendingHazard = false, visualId = 'azure-comet-placeholder') {
    if (this.disposed || this.status === 'disabled' || this.status === 'unavailable') return;
    if (this.status === 'ready' && this.clubVisuals[visualId]?.url !== this.clubUrl) void this.setClubVisual(visualId);
    const visible = mode !== 'target';
    if (this.visible !== visible) { this.visible = visible; this.root.setEnabled(visible); this.refreshShadow(); }
    // A prepared address is frozen at launch. Do not chase the flight, cup fall,
    // or hazard hold; next IDLE/POWER/ACCURACY lie is the next placement event.
    if (ball.moving || ball.holed || pendingHazard) return;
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
    for (const mesh of this.meshes) { this.shadows?.removeShadowCaster(mesh); mesh.dispose(); }
    for (const container of this.containers) container.dispose();
    this.root.dispose(); this.assets.clear(); this.refreshShadow();
  }
}
