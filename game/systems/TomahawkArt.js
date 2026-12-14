import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';

const white = [1, 1, 0.91],
  gold = [1, 0.81, 0.12],
  fire = [1, 0.34, 0.025];
const red = [1, 0.085, 0.02],
  blue = [0.06, 0.48, 1],
  ice = [0.34, 1, 1];
const up = Vector3.Up(),
  tau = Math.PI * 2;
const radial = (a) => new Vector3(Math.cos(a), 0, Math.sin(a));
const offset = (p, v, r) => p.add(v.scale(r));

// Batch soft halos, sharp cel-shaded shapes and ribbons in a single transparent draw.
// Vertices are in world space so the depth buffer still occludes them behind terrain.
export class TomahawkArt {
  constructor(scene) {
    const mesh = (this.mesh = new Mesh('tomahawk-art', scene));
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.alphaIndex = 2;
    mesh.material = new ShaderMaterial(
      'tomahawk-ink',
      scene,
      {
        vertexSource: `attribute vec3 position;
        attribute vec4 color;
        uniform mat4 worldViewProjection;
        varying vec4 ink;
        void main(){ gl_Position=worldViewProjection*vec4(position,1.); ink=color; }`,
        fragmentSource: `precision highp float;
        varying vec4 ink;
        void main(){ gl_FragColor=ink; }`,
      },
      { attributes: ['position', 'color'], uniforms: ['worldViewProjection'], needAlphaBlending: true },
    );
    mesh.material.disableDepthWrite = true;
    mesh.material.backFaceCulling = false;
    const capacity = 8192;
    this.xyz = new Float32Array(capacity * 3);
    this.rgba = new Float32Array(capacity * 4);
    mesh.setVerticesData('position', this.xyz, true, 3);
    mesh.setVerticesData('color', this.rgba, true, 4);
    mesh.setIndices(Uint16Array.from({ length: capacity }, (_, i) => i));
  }

  begin(camera) {
    this.count = 0;
    this.camera = camera;
    this.right = camera?.getDirection(Vector3.Right()) ?? Vector3.Right();
    this.top = camera?.getDirection(up) ?? up;
  }

  finish() {
    this.mesh.subMeshes[0].indexCount = this.count;
    this.mesh.subMeshes[0].setBoundingInfo(this.mesh.getBoundingInfo());
    for (const [key, data, stride] of [
      ['position', this.xyz, 3],
      ['color', this.rgba, 4],
    ]) {
      this.mesh.getVertexBuffer(key).updateDirectly(data.subarray(0, this.count * stride), 0);
    }
  }

  vertex(p, c, a) {
    const i = this.count++;
    p.toArray(this.xyz, i * 3);
    this.rgba.set(c, i * 4);
    this.rgba[i * 4 + 3] = a;
  }

  disc(p, r, c, a, edge = 0, height = r, sides = 18) {
    let last = offset(p, this.right, r);
    for (let i = 1; i <= sides; i++) {
      const angle = (tau * i) / sides;
      const next = offset(offset(p, this.right, r * Math.cos(angle)), this.top, height * Math.sin(angle));
      this.vertex(p, c, a);
      this.vertex(last, c, edge);
      this.vertex(next, c, edge);
      last = next;
    }
  }

  spike(p, tip, width, c, a, axis = this.right) {
    this.vertex(offset(p, axis, -width), c, a);
    this.vertex(offset(p, axis, width), c, a);
    this.vertex(tip, c, a * 0.7);
  }

  strip(steps, sample, color, opacity) {
    let left, right, alpha;
    for (let i = 0; i <= steps; i++) {
      const [p, half, weight] = sample(i / steps);
      const l = p.subtract(half),
        r = p.add(half),
        a = opacity * weight;
      if (i) {
        this.vertex(left, color, alpha);
        this.vertex(right, color, alpha);
        this.vertex(l, color, a);
        this.vertex(l, color, a);
        this.vertex(right, color, alpha);
        this.vertex(r, color, a);
      }
      left = l;
      right = r;
      alpha = a;
    }
  }

  ring(p, radius, width, angle, color, alpha, tilt = 0) {
    this.strip(
      56,
      (t) => {
        const dir = radial(angle + tau * t);
        dir.y = tilt * dir.x;
        const w = 0.65 + 0.35 * Math.sin(t * tau * 3);
        return [offset(p, dir, radius), dir.scale(width * w), w];
      },
      color,
      alpha,
    );
  }

  charge(p, time, power) {
    const size = 0.6 + power * 0.65;
    this.disc(p, size, ice, 0.65);
    this.ring(p, size, 0.08, time * 5, ice, 0.95);
    this.ring(p, size * 0.78, 0.045, -time * 6, white, 1, 0.12);
    for (let i = 0; i < 6; i++) {
      const angle = time * 3 + (i * tau) / 6;
      this.strip(
        14,
        (t) => {
          const v = radial(angle + t * 1.8);
          const point = offset(offset(p, v, size * t), up, t * t * size * 1.55);
          return [point, this.right.scale(0.045), 1 - t];
        },
        i % 2 ? ice : blue,
        1,
      );
      const t = 1 - ((time * 1.6 + i * 0.37) % 1);
      this.disc(offset(offset(p, radial(angle + t * 1.8), size * t), up, t * t * size * 1.55), 0.13, white, 1);
    }
  }

  meteor(path, time, dive) {
    const p = path[0];
    const side = Vector3.Cross(up, path.at(-1).subtract(p)).normalize();
    // Stop the ribbon before it crosses the chase camera's near plane.
    const range = this.camera ? Vector3.Distance(p, this.camera.position) : 22;
    const limit = Math.min(11 + dive * 7, range * (0.57 + dive * 0.12));
    let last = 0;
    while (last + 1 < path.length && Vector3.Distance(p, path[last + 1]) < limit) last++;
    const size = 1 + dive * 0.23;
    const colors = [red, fire, gold, white, fire, blue, ice, white];
    const widths = [0.42, 0.32, 0.16, 0.045, 0.065, 0.085, 0.043, 0.021];
    for (let i = 0; i < colors.length; i++) {
      const electric = i >= 5;
      const width = widths[i] * size;
      this.strip(
        48,
        (t) => {
          const f = t * last,
            k = Math.floor(f);
          const center = Vector3.Lerp(path[k], path[Math.min(k + 1, last)], f - k);
          const a =
            t * 9 + time * 9 + (i === 6 ? 10.5 : electric ? 8 : i * 2.1) + 0.12 * Math.sin(t * 63 + time * 21);
          const radius = (electric ? 0.6 : i >= 3 ? 0.38 : 0.11) * size * Math.sin(Math.PI * t) ** 0.65;
          const point = offset(offset(center, side, Math.cos(a) * radius), up, Math.sin(a) * radius);
          const taper = (0.45 + 0.55 * Math.min(1, t * 12)) * (1 - t) ** 1.1;
          const ripple = 1 + 0.17 * Math.sin(31 * t + time * 24 + i) + 0.07 * Math.sin(88 * t + time * 39);
          return [point, this.right.scale(width * taper * ripple), (1 - t) ** 0.55];
        },
        colors[i],
        i === 0 ? 0.7 : 1,
      );
    }
    this.disc(p, 0.98 * size, gold, 0.55);
    this.disc(p, 0.49 * size, fire, 1, 0.06);
    this.disc(p, 0.35 * size, white, 1, 0.18);
    for (let i = 0; i < 10; i++) {
      const a = (i * tau) / 10 + time * 4;
      const dir = offset(this.right.scale(Math.cos(a)), this.top, Math.sin(a));
      this.spike(
        offset(p, dir, 0.26),
        offset(p, dir, size * (0.38 + 0.1 * Math.sin(i * 13 + time * 22))),
        0.08,
        gold,
        0.93,
      );
    }
  }

  flash(p, t, landing, heightAt) {
    const scale = landing ? 1 : 0.46;
    const fade = (1 - t) ** 1.5,
      radius = scale * (1 + 5 * Math.sqrt(t));
    const base = offset(p, up, -0.16);
    if (landing) {
      this.ring(p, radius * 1.26, 0.17, t * 4, gold, fade);
      this.ring(p, radius * 1.26, 0.055, t * 4, white, fade * 1.4);
      this.ring(p, radius * 0.97, 0.12, -t * 4, ice, fade * 1.4);
      for (let i = 0; i < 10; i++) {
        const angle = i * 2.4;
        this.strip(
          6,
          (f) => {
            const q = offset(base, radial(angle + 0.13 * Math.sin(f * 17 + i)), f * radius * 1.55);
            if (heightAt) q.y = heightAt(q.x, q.z) + 0.045;
            return [q, radial(angle + 1.57).scale(0.085 * (1 - f)), 1 - f * 0.7];
          },
          gold,
          fade,
        );
      }
    }
    this.disc(p, radius * 1.5, fire, fade);
    for (let i = 0; i < 32; i++) {
      const a = i * 2.4,
        v = radial(a);
      const h = 0.5 + 0.5 * Math.sin(i * 47);
      const tip = offset(offset(p, v, radius * (0.6 + h)), up, scale * (0.35 + 4 * h) * (1 - t));
      this.spike(p, tip, 0.23 * scale, i % 2 ? gold : fire, fade);
      const dot = offset(tip, up, scale * (7 * t - 12 * t * t));
      this.disc(dot, scale * (0.04 + 0.11 * h), i % 3 ? gold : [0.31, 0.13, 0.07], fade, fade, 0.19 * scale, 6);
    }
    // Scalloped fire clouds with a white-hot centre and tapered vertical jets.
    for (let layer = 0; layer < 3; layer++) {
      const s = scale * (1 - layer * 0.24) * Math.min(1, 0.45 + t * 6);
      const color = [fire, gold, white][layer];
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12;
        const q = offset(offset(p, radial(a), s * 1.32), up, s * (0.45 + 0.32 * Math.sin(i * 17 + t * 9) + t));
        this.disc(q, s * (0.87 + 0.23 * Math.cos(i * 32)), color, fade * 1.6, fade, undefined, 10);
      }
      if (landing) {
        for (let i = -2; i <= 2; i++) {
          const tip = offset(offset(p, this.right, i * s * 0.96), up, s * (6.4 - 1.32 * Math.abs(i)) * (1 - t));
          this.spike(p, tip, s * 0.75, color, fade * 1.5);
        }
      }
    }
    if (landing) {
      for (let i = 0; i < 28; i++) {
        const a = i * 2.4;
        const v = radial(a);
        const q = offset(
          offset(p, v, radius * (0.55 + 0.4 * Math.sin(i * 41))),
          up,
          scale * (0.6 + Math.abs(Math.sin(i * 12)) * 2.3) * (1 - t),
        );
        this.disc(q, 0.11, white, fade * 1.4, fade, 0.09, 7);
        if (i % 4 === 0) {
          this.disc(q, 0.035, white, fade * 1.6, 0, 0.31);
          this.disc(q, 0.25, white, fade * 1.6, 0, 0.035);
        }
      }
    }
    this.disc(p, scale * 2.4, white, fade * 1.5);
  }

  dispose() {
    this.mesh.dispose(false, true);
  }
}
