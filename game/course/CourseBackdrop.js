import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';

const TAU = Math.PI * 2;
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function noise(u, v, columns, rows) {
  const x = u * columns, y = v * rows;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const hash = (col, row) => {
    const index = ((col % columns) + columns) % columns;
    const value = Math.imul(index + 311, 1597334677) ^ Math.imul(row + 23, 3812015801);
    return (Math.imul(value ^ (value >>> 16), 2246822519) >>> 0) / 4294967296;
  };
  const s = smooth(0, 1, x - x0), t = smooth(0, 1, y - y0);
  return mix(mix(hash(x0, y0), hash(x0 + 1, y0), s),
    mix(hash(x0, y0 + 1), hash(x0 + 1, y0 + 1), s), t);
}

function skyTexture(scene) {
  const width = 1024, height = 256;
  const pixels = new Uint8Array(width * height * 4);
  // Longitude, elevation above the horizon, width and height in texture space.
  const banks = [
    [.04, .135, .049, .036], [.14, .056, .079, .022], [.25, .163, .057, .040],
    [.35, .094, .053, .042], [.45, .044, .094, .020], [.55, .150, .047, .044],
    [.64, .096, .063, .038], [.706, .060, .054, .025],
    [.779, .116, .061, .039], [.85, .059, .071, .029],
    [.94, .205, .048, .050],
  ];
  for (let row = 0; row < height; row++) {
    const altitude = row / (height - 1) - .5;
    const blue = Math.pow(clamp(altitude * 2.4), .58);
    for (let col = 0; col < width; col++) {
      const u = col / width;
      const horizonGlow = (1 - smooth(0, .32, Math.abs(altitude))) *
        (.5 + .5 * Math.cos(TAU * (u - .23)));
      let density = 0, light = 0;
      for (const [longitude, elevation, rx, ry] of banks) {
        const dx = (u - longitude + 1.5) % 1 - .5;
        const dy = altitude - elevation;
        if (Math.abs(dx) > rx * 1.12 || Math.abs(dy) > ry * 1.35) continue;
        // Overlapping billows share a broader, flatter grey underside.
        const billow = Math.cos(dx / rx * 13 + longitude * 17) * .17
          + Math.sin(dx / rx * 6 - longitude * 13) * .14;
        const shape = 1 - (dx / rx) ** 2 - ((dy / ry - billow) * (dy < 0 ? 1.45 : .92)) ** 2;
        const erosion = .68 * noise(u, altitude, 105, 90) + .23 * noise(u, altitude, 235, 220)
          + .09 * noise(u, altitude, 501, 380);
        const cover = smooth(.02, .36, shape + (erosion - .56) * 1.21);
        if (cover > density) {
          density = cover;
          light = smooth(-.58, .67, dy / ry - dx / rx * .25 + (erosion - .5) * 1.5);
        }
      }
      const mist = 1 - .45 * (1 - smooth(.025, .19, altitude));
      const index = (row * width + col) * 4;
      pixels[index] = mix(mix(190, 57, blue) + horizonGlow * 21, mix(164, 255, light), density * mist);
      pixels[index + 1] = mix(mix(221, 139, blue) + horizonGlow * 8, mix(185, 253, light), density * mist);
      pixels[index + 2] = mix(mix(235, 219, blue), mix(211, 247, light), density * mist);
      pixels[index + 3] = 255;
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, width, height, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'clover-painted-day-sky';
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return texture;
}

function mountainBands(scene, config) {
  const { minX, maxX, minZ, maxZ } = config.renderTerrain;
  const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2;
  const positions = [], indices = [], colors = [], normals = [];
  const segments = 144;
  const slopes = [0, .31, .53, .74, 1, 1.22, 1.47];
  const ranges = [
    { rx: (maxX - minX) * 1.53, rz: (maxZ - minZ) * .85, height: 62, seed: 2.1,
      base: [.56, .69, .75], peak: [.48, .64, .73] },
    { rx: (maxX - minX) * 1.10, rz: (maxZ - minZ) * .65, height: 38, seed: .3,
      base: [.48, .63, .59], peak: [.31, .49, .46] },
  ];
  for (const { rx, rz, height, seed, base, peak } of ranges) {
    const start = positions.length / 3;
    for (const s of slopes) {
      const crest = Math.sin(Math.PI * s / 1.47) ** 1.24;
      for (let j = 0; j <= segments; j++) {
        const a = TAU * j / segments;
        const ridge = .56 + .22 * Math.sin(3 * a + seed)
          + .14 * Math.sin(7 * a - seed) + .08 * Math.cos(15 * a + seed);
        const detail = Math.sin(12 * a + s * 2) * Math.cos(17 * a - s * 4);
        const radial = .83 + s * .22 + .035 * Math.sin(9 * a + s * 2);
        positions.push(centerX + Math.cos(a) * rx * radial,
          -21 + (height + 9) * crest * (ridge + .085 * detail),
          centerZ + Math.sin(a) * rz * radial);
        const drainage = Math.sin(31 * a + 2.6 * Math.sin(s * 5 + a));
        const tone = clamp(crest * (.51 + ridge * .64) + detail * .24 + drainage * crest * .10);
        colors.push(...base.map((value, channel) => mix(value, peak[channel], tone)), 1);
      }
    }
    for (let k = 0; k < slopes.length - 1; k++) {
      for (let j = 0; j < segments; j++) {
        const near = start + k * (segments + 1) + j;
        const far = near + segments + 1;
        indices.push(near, far, near + 1, near + 1, far, far + 1);
      }
    }
  }
  const mesh = new Mesh('layered-mountain-ridges', scene);
  const data = new VertexData();
  VertexData.ComputeNormals(positions, indices, normals);
  Object.assign(data, { positions, indices, colors, normals });
  data.applyToMesh(mesh);
  return mesh;
}

export function addBackdrop(scene, root, config, materials) {
  const sky = MeshBuilder.CreateSphere('painted-sky-dome', {
    diameter: 1100, segments: 19, sideOrientation: Mesh.BACKSIDE,
  }, scene);
  const positions = sky.getVerticesData('position');
  const uvs = sky.getVerticesData('uv');
  for (let index = 0; index < positions.length / 3; index++) {
    uvs[index * 2 + 1] = .5 + Math.asin(Math.max(-1, Math.min(1, positions[index * 3 + 1] / 550))) / Math.PI;
  }
  sky.setVerticesData('uv', uvs);
  sky.infiniteDistance = true;
  if (typeof document !== 'undefined' && document.createElement) materials.sky.emissiveTexture = skyTexture(scene);
  sky.material = materials.sky;
  const mountains = mountainBands(scene, config);
  mountains.material = materials.hills;
  // The two ranges share one mesh, and the backdrop never enters gameplay queries.
  sky.isPickable = false;
  mountains.isPickable = false;
  mountains.parent = root;
  // Infinite-distance sky keeps its camera-relative transform live.
  mountains.freezeWorldMatrix();
}
