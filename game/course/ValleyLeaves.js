import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';

// One mipmapped sprig shared by the entire grove. Alpha testing keeps the
// silhouette without sorting transparent planes across the fairway.
export function sprigTexture(scene) {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  // Keep transparent edges light when the GPU filters across leaf boundaries.
  for (let k = 0; k < pixels.length; k += 4) pixels[k] = pixels[k + 1] = pixels[k + 2] = 222;
  for (let i = 0; i < 43; i++) {
    const angle = i * 2.4;
    const r = Math.sqrt(i / 43);
    const cx = 64 + Math.cos(angle) * r * 47,
      cy = 64 + Math.sin(angle) * r * 46;
    const a = Math.cos(angle + 0.48),
      b = Math.sin(angle + 0.48);
    const value = 182 + ((i * 31) % 74);
    for (let y = Math.floor(cy) - 16; y <= cy + 16; y++) {
      for (let x = Math.floor(cx) - 16; x <= cx + 16; x++) {
        const u = ((x - cx) * a + (y - cy) * b) / 16,
          v = ((y - cy) * a - (x - cx) * b) / 8;
        if (Math.abs(v) + u * u > 1) continue;
        const k = (y * size + x) * 4;
        pixels[k] = value;
        pixels[k + 1] = Math.min(255, value + 12);
        pixels[k + 2] = value;
        pixels[k + 3] = 255;
      }
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, size, size, scene, true, false);
  texture.hasAlpha = true;
  return texture;
}

export function addLeafCards(scene, root, material, crowns, samples = 10, theme) {
  const data = new VertexData();
  const positions = [],
    indices = [],
    colors = [],
    normals = [],
    uvs = [];
  for (const { position: p, scale: s } of crowns) {
    // Golden-angle samples wrap each crown, including its underside.
    for (let i = 0; i < samples; i++) {
      const a = i * 2.4 + p.x;
      const y = (i + 0.5) * 2 / samples - 1,
        ring = Math.sqrt(1 - y * y);
      const x = Math.cos(a) * ring,
        z = Math.sin(a) * ring;
      const light = 0.48 + 0.33 * y + 0.15 * x - 0.07 * z;
      const start = positions.length / 3;
      for (const [u, v] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        positions.push(
          p.x + s.x * (x * 1.02 - u * 0.48 * Math.sin(a)),
          p.y + s.y * (y + v * 0.47),
          p.z + s.z * (z * 1.02 + u * 0.48 * Math.cos(a)),
        );
        normals.push(x, y, z);
        if (theme === 'sakura') colors.push(.85+.15*light,.35+.45*light,.52+.3*light,1);
        else if (theme === 'celestial') colors.push(.26+.23*light,.49+.3*light,.74+.25*light,1);
        else colors.push(0.22 + 0.36 * light, 0.43 + 0.34 * light, 0.29 + 0.08 * light, 1);
        uvs.push((u + 1) / 2, (v + 1) / 2);
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    }
  }
  if (!indices.length) return;
  Object.assign(data, { positions, indices, colors, normals, uvs });
  const mesh = new Mesh('valley-leaf-cards', scene);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.parent = root;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.freezeWorldMatrix();
}
