import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { bunkerDistance, fairwayDistance, teeDistance } from '../course/surfaceMetadata.js';

function smooth(a, b, value) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// The material mask samples the same analytic outlines as the course. It does
// not require new vertices or change where the physics surface switches.
function surfaceMask(scene, config) {
  const { minX, maxX, minZ, maxZ } = config.renderTerrain;
  const width = 512, height = 1024;
  const pixels = new Uint8Array(width * height * 4);
  const geometry = config.surfaceGeometry;
  for (let row = 0; row < height; row++) {
    const z = minZ + (row + .5) / height * (maxZ - minZ);
    for (let col = 0; col < width; col++) {
      const x = minX + (col + .5) / width * (maxX - minX);
      const fairway = 1 - smooth(-.65, .65, fairwayDistance(x, z, geometry));
      const tee = 1 - smooth(.88, 1.12, teeDistance(x, z, config.tee, geometry));
      let sand = 0, lip = 0;
      for (const bunker of geometry.bunkers) {
        const reach = Math.max(bunker.rx, bunker.rz) * 1.24;
        if (Math.abs(x - bunker.x) > reach || Math.abs(z - bunker.z) > reach) continue;
        const edge = bunkerDistance(x, z, bunker);
        sand = Math.max(sand, 1 - smooth(.91, .97, edge));
        lip = Math.max(lip, smooth(.68, .92, edge) * (1 - smooth(.94, 1.035, edge)));
      }
      const i = (row * width + col) * 4;
      pixels[i] = Math.round(255 * Math.max(fairway, tee));
      pixels[i + 2] = Math.round(255 * sand);
      pixels[i + 3] = Math.round(255 * lip);
    }
  }
  // Store soft ground occlusion under the existing solid obstacles in the
  // lip channel. Distant trees keep this contact cue outside the shadow map.
  const dx = (maxX - minX) / width, dz = (maxZ - minZ) / height;
  for (const obstacle of config.obstacles ?? []) {
    if (obstacle.type !== 'tree' && obstacle.type !== 'rock') continue;
    const { x, z } = obstacle.position;
    const radius = obstacle.type === 'tree' ? obstacle.radius * 3.5 : obstacle.radius * 1.45;
    const left = Math.max(0, Math.floor((x - radius - minX) / dx));
    const right = Math.min(width - 1, Math.ceil((x + radius - minX) / dx));
    const near = Math.max(0, Math.floor((z - radius - minZ) / dz));
    const far = Math.min(height - 1, Math.ceil((z + radius - minZ) / dz));
    for (let row = near; row <= far; row++) {
      for (let col = left; col <= right; col++) {
        const distance = Math.hypot(minX + (col + .5) * dx - x, minZ + (row + .5) * dz - z);
        const value = (1 - smooth(radius * .20, radius, distance)) * 255;
        const i = (row * width + col) * 4 + 3;
        pixels[i] = Math.max(pixels[i], Math.round(value));
      }
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, width, height, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'clover-surface-mask';
  return texture;
}

// Four independent grayscale tiles share one RGBA texture. Mipmaps keep grass
// blades and rake marks stable in the chase camera and at mobile resolutions.
function surfaceDetail(scene) {
  const side = 256, pixels = new Uint8Array(side * side * 4);
  let seed = 8123;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      const u = x * 2 * Math.PI / side, v = y * 2 * Math.PI / side;
      const grain = (random() - .5);
      const rake = Math.sin(15 * v + 1.1 * Math.sin(2 * u)) + .28 * Math.sin(30 * v - Math.cos(3 * u));
      pixels[i] = 126 + grain * 36;
      pixels[i + 1] = 121 + grain * 34 + 17 * Math.sin(7 * u + 9 * v) * Math.cos(5 * u - 4 * v);
      pixels[i + 2] = 127 + grain * 42;
      pixels[i + 3] = 127 + grain * 48 + rake * 28;
    }
  }
  for (const [channel, count, minLength, span] of [[0, 2700, 3, 6], [1, 2500, 5, 12]]) {
    for (let blade = 0; blade < count; blade++) {
      const x = Math.floor(random() * side), y = Math.floor(random() * side);
      const length = minLength + Math.floor(random() * span);
      const slant = (random() - .5) * .95;
      const contrast = random() < .47 ? -42 : 54;
      for (let j = 0; j < length; j++) {
        const px = (x + Math.round(slant * j) + side) % side, py = (y + j) % side;
        const i = (py * side + px) * 4 + channel;
        pixels[i] = Math.max(0, Math.min(255, pixels[i] + contrast * (1 - j / (2 * length))));
      }
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, side, side, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'clover-packed-surface-detail';
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}

export class CourseTurf extends MaterialPluginBase {
  constructor(material, scene, config) {
    super(material, 'CloverCourseTurf', 160, {}, true, false);
    this.bounds = config.renderTerrain;
    const { radiusX, radiusZ } = config.surfaceGeometry.green;
    this.green = { x: config.hole.x, z: config.hole.z, radiusX, radiusZ };
    this.mask = surfaceMask(scene, config);
    this.detail = surfaceDetail(scene);
    this._enable(true);
  }

  getUniforms() {
    return { ubo: [{ name: 'cloverMaskBounds', size: 4, type: 'vec4' }, { name: 'cloverGreen', size: 4, type: 'vec4' }],
      fragment: 'uniform vec4 cloverMaskBounds; uniform vec4 cloverGreen;' };
  }

  getSamplers(samplers) {
    samplers.push('cloverSurfaceMask', 'cloverSurfaceDetail');
  }

  bindForSubMesh(buffer) {
    const { minX, maxX, minZ, maxZ } = this.bounds;
    buffer.updateFloat4('cloverMaskBounds', minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ));
    const { x, z, radiusX, radiusZ } = this.green;
    buffer.updateFloat4('cloverGreen', x, z, 1 / radiusX, 1 / radiusZ);
    buffer.setTexture('cloverSurfaceMask', this.mask);
    buffer.setTexture('cloverSurfaceDetail', this.detail);
  }

  getCustomCode(type) {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        uniform sampler2D cloverSurfaceMask;
        uniform sampler2D cloverSurfaceDetail;
      `,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        vec2 groundXZ = vPositionW.xz;
        vec2 maskUV = (groundXZ - cloverMaskBounds.xy) * cloverMaskBounds.zw;
        vec4 landMask = texture2D(cloverSurfaceMask, maskUV);
        vec4 grain = texture2D(cloverSurfaceDetail, groundXZ * 0.57);
        float variation = sin(groundXZ.x * .28 + groundXZ.y * .41)
          * sin(groundXZ.x * .47 - groundXZ.y * .14);
        float lightPatch = sin(groundXZ.x * .10 + groundXZ.y * .08);
        float mow = smoothstep(-.12, .20, sin(groundXZ.y * .66 + groundXZ.x * .13));
        float pile = .55 + .45 * sin(groundXZ.y * .32 - groundXZ.x * .39);
        vec3 rough = mix(vec3(.128,.34,.19), vec3(.195,.45,.224), .5 + lightPatch * .28 + variation * .22);
        rough *= 1.0 + (grain.g - .47) * (.39 + pile * .16);
        vec3 fairway = mix(vec3(.27,.52,.233), vec3(.37,.62,.268), mow);
        fairway *= 1.0 + variation * .035 + (grain.r - .5) * .33;
        vec2 greenUV = (groundXZ - cloverGreen.xy) * cloverGreen.zw;
        float greenEdge = length(greenUV);
        // Follow the analytic playable edge, with a wider apron facing the fairway.
        float apronEdge = 1.19 + .095 * clamp(-greenUV.y, 0., 1.) + .026 * sin(4.5 * greenUV.x + 2.7 * greenUV.y);
        float apronBlend = 1.0 - smoothstep(apronEdge - .016, apronEdge + .023, greenEdge);
        float fringeBlend = 1.0 - smoothstep(1.061, 1.092, greenEdge);
        float greenBlend = 1.0 - smoothstep(.99, 1.013, greenEdge);
        float fineMow = smoothstep(-.87, .87, sin(groundXZ.x * .79 + groundXZ.y * .34));
        vec3 green = mix(vec3(.366,.637,.316), vec3(.409,.677,.341), fineMow);
        green *= 1.0 + lightPatch * .026 + (grain.b - .5) * .23;
        vec3 fringe = vec3(.245,.469,.233) * (1.0 + (grain.r - .5) * .29 + variation * .035);
        vec3 apron = mix(vec3(.308,.553,.238), vec3(.353,.599,.260), mow);
        apron *= 1.0 + (grain.r - .5) * .3;
        vec3 sand = vec3(.89,.758,.56) * (1.0 + (grain.a - .5) * .27);
        sand *= 1.0 - landMask.a * .14;
        // Short turf and a muted sand lip meet at the existing bunker edge.
        vec3 grass = mix(rough, fairway, landMask.r);
        grass = mix(grass, apron, apronBlend);
        grass = mix(grass, fringe, fringeBlend);
        grass = mix(grass, green, greenBlend);
        grass *= 1.0 - landMask.a * (1.0 - landMask.b) * .13;
        baseColor.rgb = mix(grass, sand, landMask.b);
        // A small sand-only shading normal gives the baked rake ridges relief
        // without displacing the existing bunker or using another sampler.
        float rakeShade = (grain.a - .5) * .15 * landMask.b;
        normalW = normalize(normalW + vec3(-.24, 0., 1.) * rakeShade);
      `,
    };
  }
}
