import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';

export const isPowerSpin = (type) => type === 'topspin' || type === 'backspin';
const tau = 2 * Math.PI;
const up = Vector3.Up();
const capacity = 384;

// One translucent strip batch for the luminous core and the blue falloff.
// UV.x measures distance across a strip and UV.y carries local intensity.
const shader = {
  vertexSource: `
    precision highp float;
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    varying vec2 light;
    void main() {
      gl_Position = worldViewProjection * vec4(position, 1.);
      light = uv;
    }`,
  fragmentSource: `
    precision highp float;
    varying vec2 light;
    void main() {
      float d = abs(light.x);
      float core = 1. - smoothstep(.045,.23,d);
      float glow = 1. - smoothstep(.04,.55,d);
      vec3 cyan = mix(vec3(.015,.29,1.), vec3(.055,.95,1.), glow);
      gl_FragColor = vec4(mix(cyan,vec3(.94,1.,1.),core), light.y * pow(1. - d, 1.65));
    }`,
};

class LightStrips {
  constructor(scene) {
    const mesh = (this.mesh = new Mesh('power-spin-cyan', scene));
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.points = new Float32Array(capacity * 12);
    this.uv = new Float32Array(capacity * 8);
    mesh.setVerticesData(VertexBuffer.PositionKind, this.points, true);
    mesh.setVerticesData(VertexBuffer.UVKind, this.uv, true);
    const indices = [];
    for (let i = 0; i < capacity; i++) {
      const k = i * 4;
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    mesh.setIndices(indices);
    const mat = (mesh.material = new ShaderMaterial('power-spin-light', scene, shader, {
      attributes: ['position', 'uv'],
      uniforms: ['worldViewProjection'],
      needAlphaBlending: true,
    }));
    mat.alphaMode = Constants.ALPHA_COMBINE;
    mat.disableDepthWrite = true;
    mat.backFaceCulling = false;
    this.edge = new Vector3();
    this.eye = new Vector3();
    this.offset = new Vector3();
  }

  // Each segment faces the viewer but its centreline is fixed in world space.
  line(a, b, width, intensity, endIntensity = intensity) {
    if (this.count >= capacity) return;
    b.subtractToRef(a, this.edge);
    this.camera.subtractToRef(a, this.eye);
    Vector3.CrossToRef(this.edge, this.eye, this.offset);
    const { x, y, z } = this.offset.normalize().scaleInPlace(width);
    const i = this.count++;
    this.points.set(
      [a.x - x, a.y - y, a.z - z, a.x + x, a.y + y, a.z + z, b.x - x, b.y - y, b.z - z, b.x + x, b.y + y, b.z + z],
      i * 12,
    );
    this.uv.set([-1, intensity, 1, intensity, -1, endIntensity, 1, endIntensity], i * 8);
  }

  flush() {
    this.points.fill(0, this.count * 12);
    this.mesh.setEnabled(this.count > 0);
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.points);
    this.mesh.updateVerticesData(VertexBuffer.UVKind, this.uv);
  }
}

export class SpinLight {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.path = [];
    this.clear();
  }
  clear() {
    this.strips?.mesh.setEnabled(false);
    this.path.length = 0;
    this.burst = null;
    this.time = 0;
    this.fade = 0;
    this.landed = false;
  }
  launch(position) {
    this.clear();
    const point = new Vector3(position.x, position.y, position.z);
    this.path.push(point);
    this.burst = { point, age: 0 };
  }
  ring(p, r, start, sweep, width, alpha, rise = 0) {
    let prev;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40,
        angle = start + sweep * t;
      const x = p.x + r * Math.cos(angle),
        z = p.z + r * Math.sin(angle);
      const pt = new Vector3(x, this.terrain.heightAt(x, z) + 0.055 + rise * t, z);
      if (prev) this.strips.line(prev, pt, width, alpha * (sweep === tau ? 1 : t));
      prev = pt;
    }
  }
  aura(p, alpha) {
    const eye = this.strips.camera.subtract(p).normalize();
    const side = Vector3.Cross(eye, up).normalize();
    const vertical = Vector3.Cross(side, eye);
    let prev;
    for (let i = 0; i <= 32; i++) {
      const a = (tau * i) / 32;
      const pt = p.add(side.scale(0.232 * Math.cos(a))).addInPlace(vertical.scale(0.232 * Math.sin(a)));
      if (prev) this.strips.line(prev, pt, 0.29, alpha);
      prev = pt;
    }
  }
  flash(point, age) {
    const t = age / 0.46,
      energy = (1 - t) ** 1.35;
    this.ring(point, 0.45 + 2.2 * Math.sqrt(t), 0, tau, 0.26, energy);
    for (let i = 0; i < 18; i++) {
      const angle = i * 2.4,
        height = 0.45 + (2.55 * ((i * 7) % 13)) / 13;
      const ray = new Vector3(Math.cos(angle), height, Math.sin(angle));
      const a = point.add(ray.scale(t * 0.95));
      const b = point.add(ray.scale(0.6 + t * 1.25));
      this.strips.line(a, b, 0.23 * (1 - t) + 0.04, energy * 1.2, 0);
    }
  }
  flight(p, dir) {
    const path = this.path;
    if (!path.length || Vector3.Distance(path[0], p) > 0.09) path.unshift(p.clone());
    if (path.length > 36) path.pop();
    let length = 0,
      prev = p,
      spiral;
    for (let i = 1; i < path.length && length < 8; i++) {
      const next = path[i],
        delta = next.subtract(prev),
        distance = delta.length();
      if (distance < 0.001) continue;
      if (distance > 12) {
        path.length = i;
        break;
      }
      const axis = delta.normalize(),
        side = Vector3.Cross(axis, up).normalize();
      const vertical = Vector3.Cross(side, axis);
      const steps = Math.ceil(distance / 0.11);
      this.strips.line(prev, next, 0.57, 1 - length / 8, Math.max(0, 1 - (length + distance) / 8));
      // Two fine streaks follow the actual arc alongside the centre beam.
      for (const sign of [-1, 1]) {
        const offset = side.scale(0.27 * sign);
        this.strips.line(prev.add(offset), next.add(offset), 0.075, 0.78 * (1 - length / 8));
      }
      for (let j = 1; j <= steps; j++) {
        length += distance / steps;
        if (length > 8) break;
        const t = length / 8,
          angle = dir * (length * 2.55 - this.time * 10);
        const r = 0.18 + 0.55 * Math.sin(t * Math.PI);
        const pt = Vector3.Lerp(prev, next, j / steps)
          .addInPlace(side.scale(r * Math.cos(angle)))
          .addInPlace(vertical.scale(r * Math.sin(angle)));
        if (spiral) this.strips.line(spiral, pt, 0.205, (1 - t * t) * 0.99);
        spiral = pt;
      }
      prev = next;
    }
  }
  update(ball, shot, p, dt, blocked) {
    const spin = ball.powerSpin;
    const charging = !ball.moving && isPowerSpin(shot?.shotType) && ['POWER', 'ACCURACY'].includes(shot.state);
    const moving = ball.moving && isPowerSpin(ball.shotType) && spin && !spin.tomahawk;
    if (
      blocked ||
      ball.holed ||
      ball.rimRoll ||
      (!moving && !charging && (!this.fade || shot?.state !== 'IDLE'))
    ) {
      this.clear();
      return;
    }
    const camera = this.scene.activeCamera;
    if (!camera) return;
    this.strips ??= new LightStrips(this.scene);
    this.strips.camera = camera.position;
    this.strips.count = 0;
    this.time += dt;
    const point = new Vector3(p.x, p.y, p.z);
    const dir = charging ? (shot.shotType === 'topspin' ? 1 : -1) : (spin?.direction ?? 1);
    const angle = dir * this.time * 6;
    if (charging) {
      this.ring(point, 0.58 + 0.035 * Math.sin(this.time * 8), 0, tau, 0.145, 0.92);
      for (const offset of [0, Math.PI])
        this.ring(point, 0.43, angle + offset, dir * 3.8, 0.145, 0.95, 0.55 + 0.32 * shot.power);
    } else if (moving && spin.phase === 'approach') {
      this.flight(point, dir);
    } else {
      if (moving && !this.landed) {
        this.burst = { point, age: 0 };
        this.landed = true;
        this.path.length = 0;
      }
      const active = spin?.phase === 'active';
      this.fade = moving ? (active ? 1 : 0.44) : Math.max(0, this.fade - dt * 3);
      const r = 0.65 + 0.08 * Math.sin(this.time * 9);
      this.ring(point, r, 0, tau, 0.225, this.fade);
      this.ring(point, r * 1.38, angle, dir * 5.4, 0.19, this.fade, 0.14);
      for (let i = 0; i < 9; i++) {
        const a = angle + i * 2.4,
          t = (this.time * 1.75 + i * 0.37) % 1;
        const v = new Vector3(point.x + r * Math.sin(a), point.y + t * 0.67, point.z + r * Math.cos(a));
        this.strips.line(v, v.add(up.scale(0.14)), 0.07, this.fade * (1 - t), 0);
      }
    }
    this.aura(point, charging ? 0.55 : moving && spin.phase === 'approach' ? 0.94 : this.fade * 0.8);
    if (this.burst) {
      this.flash(this.burst.point, this.burst.age);
      this.burst.age += dt;
      if (this.burst.age >= 0.46) this.burst = null;
    }
    this.strips.flush();
  }
  dispose() {
    this.clear();
    this.strips?.mesh.dispose(false, true);
  }
}
