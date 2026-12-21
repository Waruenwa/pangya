import { teePattern } from './teePattern.js';
import { courseTheme } from '../course/courseTheme.js';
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
  const styled = courseTheme(config);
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
        const coverage = styled && bunker.shape !== 'crescent' ? smooth(.92, 1.08, edge) : bunker.shape === 'crescent' ? smooth(.84, 1.04, edge) : smooth(.960, 1.008, edge);
        sand = Math.max(sand, 1 - coverage);
        lip = Math.max(lip, smooth(.63, .965, edge) * (1 - smooth(.986, 1.031, edge)));
      }
      const i = (row * width + col) * 4;
      pixels[i] = Math.round(255 * Math.max(fairway, tee));
      pixels[i + 2] = Math.round(255 * sand);
      pixels[i + 3] = Math.round(255 * lip);
    }
  }
  // Project soft crown and contact shadows into the unused green channel.
  // This also covers distant trees beyond the local dynamic shadow map.
  const dx = (maxX - minX) / width, dz = (maxZ - minZ) / height;
  for (const obstacle of config.obstacles ?? []) {
    if (obstacle.type !== 'tree' && obstacle.type !== 'rock') continue;
    const { x, z } = obstacle.position;
    const tree = obstacle.type === 'tree';
    const scale = obstacle.visual?.size ?? 1;
    const radius = tree ? 3.4 * scale : obstacle.radius * 1.55;
    const shadowX = x - (tree ? 2.7 * scale : radius * .26);
    const shadowZ = z + (tree ? 1.4 * scale : radius * .13);
    const left = Math.max(0, Math.floor((shadowX - radius * 1.25 - minX) / dx));
    const right = Math.min(width - 1, Math.ceil((x + radius - minX) / dx));
    const near = Math.max(0, Math.floor((z - radius - minZ) / dz));
    const far = Math.min(height - 1, Math.ceil((shadowZ + radius - minZ) / dz));
    for (let row = near; row <= far; row++) {
      for (let col = left; col <= right; col++) {
        const px = minX + (col + .5) * dx, pz = minZ + (row + .5) * dz;
        const sx = px - shadowX, sz = pz - shadowZ;
        const lobes = tree ? .11 * Math.sin(sx * 1.54 + sz) * Math.cos(sz * 1.45) : 0;
        const crown = 1 - smooth(.30, 1, Math.hypot(sx / 1.19, sz / .91) / radius + lobes);
        const contact = 1 - smooth(.04, .55, Math.hypot(px - x, pz - z) / radius);
        const value = (crown * .65 + contact * .35) * 255;
        const i = (row * width + col) * 4 + 1;
        pixels[i] = Math.max(pixels[i], Math.round(value));
      }
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, width, height, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'clover-surface-mask';
  texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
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
      pixels[i + 3] = 127 + grain * 55 + rake * 11
        + 14 * Math.sin(19 * u + 21 * v) * Math.cos(33 * u - 14 * v)
        + 18 * Math.sin(4 * u - 9 * v) * Math.sin(11 * u + 5 * v);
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
    this.number = config.holeNumber;
    this.theme = courseTheme(config);
    this.teeX = config.tee.x.toFixed(2);
    this.teeZ = config.tee.z.toFixed(2);
    this.cloudTime = 0;
    this.bounds = config.renderTerrain;
    this.scene = scene;
    this.registerForExtraEvents = true;
    const { center = config.hole, radiusX, radiusZ } = config.surfaceGeometry.green;
    this.green = { x: center.x, z: center.z, radiusX, radiusZ };
    this.mask = surfaceMask(scene, config);
    this.detail = surfaceDetail(scene);
    this._enable(true);
  }

  getUniforms() {
    return {
      ubo: [
        { name: 'cloudTime', size: 1, type: 'float' },
        { name: 'cloverMaskBounds', size: 4, type: 'vec4' },
        { name: 'cloverGreen', size: 4, type: 'vec4' },
        { name: 'cloverGolferShadow', size: 4, type: 'vec4' },
      ],
      fragment: 'uniform float cloudTime; uniform vec4 cloverMaskBounds; uniform vec4 cloverGreen; uniform vec4 cloverGolferShadow;',
    };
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

  hardBindForSubMesh(buffer) {
    if (this.theme) {
      this.cloudTime += Math.min(50, this.scene.getEngine().getDeltaTime()) * .001;
      buffer.updateFloat('cloudTime', this.cloudTime);
    }
    this.golferRoot ??= this.scene.getTransformNodeByName('golfer-presentation-root');
    const golfer = this.golferRoot;
    const position = golfer?.position;
    buffer.updateFloat4('cloverGolferShadow', position?.x ?? 0, position?.z ?? 0, position?.y ?? 0,
      golfer?.isEnabled() ? 1 : 0);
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
        vec4 grain = texture2D(cloverSurfaceDetail, groundXZ * .57);
        vec4 broadGrain = texture2D(cloverSurfaceDetail, groundXZ * .148 + vec2(.31, .89));
        float variation = sin(groundXZ.x * .21 + groundXZ.y * .22)
          * sin(groundXZ.x * .37 - groundXZ.y * .24);
        float lightPatch = sin(groundXZ.x * .087 + groundXZ.y * .059);
        float mow = smoothstep(-.71, .74, sin(groundXZ.y * .58 + groundXZ.x * .15));
        float slope = 1.0 - clamp(normalW.y, 0.0, 1.0);
        float grassRelief = 1.0 + clamp(dot(normalW.xz, vec2(.66, -.49)), -.34, .34) * .33;
        ${this.theme ? `
          variation *= .38;
          lightPatch = sin(groundXZ.x*.067 + groundXZ.y*.045 + sin(groundXZ.y*.13));
          grassRelief = 1. + (grassRelief - 1.) * 1.3;
        ` : ''}
        vec3 rough = mix(vec3(.112,.302,.171), vec3(.231,.415,.202), .48 + lightPatch * .24 + variation * .28);
        rough *= 1.0 + (grain.g - .47) * .60 + (broadGrain.g - .47) * .40;
        rough = mix(rough, rough * vec3(1.12, 1.036, .83), smoothstep(.014, .095, slope) * .68);
        vec3 fairway = mix(vec3(.283,.522,.224), vec3(.323,.568,.244), mow);
        fairway *= 1.0 + variation * .026 + (grain.r - .5) * .43 + (broadGrain.r - .5) * .17;
        vec2 greenUV = (groundXZ - cloverGreen.xy) * cloverGreen.zw;
        float greenEdge = length(greenUV);
        // Follow the analytic playable edge, with a wider apron facing the fairway.
        float apronEdge = 1.19 + .095 * clamp(-greenUV.y, 0., 1.) + .026 * sin(4.5 * greenUV.x + 2.7 * greenUV.y);
        float apronBlend = 1.0 - smoothstep(apronEdge - .016, apronEdge + .023, greenEdge);
        float fringeBlend = 1.0 - smoothstep(1.061, 1.092, greenEdge);
        float greenBlend = 1.0 - smoothstep(.99, 1.013, greenEdge);
        float fineMow = smoothstep(-.87, .87, sin(groundXZ.x * .79 + groundXZ.y * .34));
        vec3 green = mix(vec3(.370,.610,.283), vec3(.395,.639,.300), fineMow);
        green *= 1.0 + lightPatch * .026 + (grain.b - .5) * .44 + (broadGrain.b - .5) * .16;
        vec3 fringe = vec3(.245,.469,.233) * (1.0 + (grain.r - .5) * .29 + variation * .035);
        vec3 apron = mix(vec3(.308,.553,.238), vec3(.353,.599,.260), mow);
        apron *= 1.0 + (grain.r - .5) * .3;
        float sandHeight = grain.a * .73 + broadGrain.a * .27;
        vec3 sand = mix(vec3(.785,.662,.503), vec3(.932,.843,.692), .58 + lightPatch * .22);
        sand *= 1.0 + (sandHeight - .50) * .58;
        sand = mix(sand, sand * vec3(.81, .75, .67), landMask.a * .72);
        ${this.theme ? `
          // Two diagonal mowing passes and a soft, lighter band at the tee.
          float crossCut = smoothstep(-.75,.75,sin(groundXZ.y*.49-groundXZ.x*.32));
          float swath = .55*mow+.45*crossCut;
          fairway *= mix(vec3(1.12,1.13,1.24),vec3(1.23,1.20,1.30),swath);
          float valleyPatch = sin(groundXZ.x*.075+sin(groundXZ.y*.124)*1.7+groundXZ.y*.026);
          rough *= mix(vec3(.99,1.13,1.14),vec3(1.38,1.31,1.12),.5+.5*valleyPatch);
          green *= vec3(1.18,1.14,1.21)*(.99+.02*smoothstep(-.6,.6,sin(greenEdge*36.)));
          apron *= vec3(1.15,1.18,1.12);
          sand *= vec3(1.07,1.08,1.02)*(1.-.14*landMask.a);
          // Derive the short cut and the sand bank from the existing lie mask.
          // No extra texture lookups or extra terrain layers on phones.
          landMask.b = smoothstep(.26,.74,landMask.b);
          float mottling = (broadGrain.r-.5)*.32 + (grain.g-.48)*.31;
          float checkCut = crossCut;
          float firstCut = 4.*landMask.r*(1.-landMask.r);
          rough *= vec3(.93,1.01,1.09)*(1.+mottling-.13*firstCut);
          fairway *= vec3(.96,1.02,1.02)*(.945+.105*checkCut+.055*lightPatch + mottling*.58);
          vec2 p = (groundXZ - vec2(${this.teeX},${this.teeZ})) / 3.1;
          float radius = length(p);
          float feather = max(.007, fwidth(radius)*.55);
          if (radius < 1.04) {
            ${teePattern(this.number)}
          }
          green *= vec3(.96,1.01,.99)*(.97+.045*checkCut + .16*(grain.r-.5));
          sand *= vec3(1.,.98,.91)*(1.-.09*landMask.a);
          sand += vec3(.045,.04,.024)*smoothstep(.76,.98,landMask.b);
        ` : ''}
        vec3 grass = mix(rough, fairway, landMask.r);
        grass = mix(grass, apron, apronBlend);
        grass = mix(grass, fringe, fringeBlend);
        grass = mix(grass, green, greenBlend);
        grass *= grassRelief * (1.0 - landMask.a * (1.0 - landMask.b) * .18);
        vec2 golferDelta = groundXZ - cloverGolferShadow.xy;
        vec2 footDistance = golferDelta * vec2(2.4, 1.84);
        vec2 castDistance = vec2(dot(golferDelta, vec2(-.89, .45)) - .44,
          dot(golferDelta, vec2(.45, .89))) * vec2(1.45, 2.95);
        float golferContact = exp(-dot(footDistance, footDistance))
          + exp(-dot(castDistance, castDistance)) * .43;
        float groundContact = 1.0 - smoothstep(.18, .62, abs(vPositionW.y - cloverGolferShadow.z));
        float contactShade = landMask.g * .28 + golferContact * cloverGolferShadow.w * groundContact * .25;
        baseColor.rgb = mix(grass, sand, landMask.b) * (1.0 - contactShade);
        ${this.theme ? `
          vec2 drift = groundXZ * .041 + vec2(.033,-.015)*cloudTime;
          float cloud = smoothstep(.44,1.56,sin(drift.x+sin(drift.y)) + cos(drift.y*1.47-drift.x*.3));
          baseColor.rgb *= vec3(1.) - cloud*vec3(.105,.077,.03) - landMask.g*vec3(.13,.085,.0);
        ` : ''}
        // Reconstruct the bump normal from the filtered sand height. The
        // gradient is expressed in world units and bounded at grazing angles.
        vec3 dxGround = dFdx(vPositionW);
        vec3 dzGround = dFdy(vPositionW);
        vec3 dxGradient = cross(dzGround, normalW);
        vec3 dzGradient = cross(normalW, dxGround);
        float area = dot(dxGround, dxGradient);
        vec3 gradient = (dxGradient * dFdx(sandHeight) + dzGradient * dFdy(sandHeight))
          * sign(area) / max(abs(area), .00001);
        gradient /= max(1.0, length(gradient) * .091);
        normalW = normalize(normalW - .021 * gradient * landMask.b);
      `,
    };
  }
}
