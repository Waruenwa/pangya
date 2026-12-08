import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createCanvasTexture(scene, name, size, draw, { uScale = 1, vScale = 1 } = {}) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const ctx = tex.getContext();
  draw(ctx, size);
  tex.update(true);
  tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = uScale;
  tex.vScale = vScale;
  tex.anisotropicFilteringLevel = Math.min(8, scene.getEngine().getCaps().maxAnisotropy || 4);
  return tex;
}

// Crisp PangYa-style mowed fairway stripes with painted grass blades.
export function createFairwayTexture(scene) {
  const tex = createCanvasTexture(
    scene,
    'pangya-fairway-512',
    512,
    (ctx, S) => {
      const rand = makeRng(1013);
      // 2 clean alternating mowing stripes across tile (seamless horizontally)
      const half = S / 2;
      ctx.fillStyle = '#f6ffe8';
      ctx.fillRect(0, 0, half, S);
      ctx.fillStyle = '#d4e8be';
      ctx.fillRect(half, 0, half, S);

      // Soft blended edges between stripes so they look naturally mowed
      const blendW = 14;
      for (const seam of [0, half, S]) {
        const g = ctx.createLinearGradient(seam - blendW, 0, seam + blendW, 0);
        g.addColorStop(0, 'rgba(228, 245, 206, 0)');
        g.addColorStop(0.5, 'rgba(228, 245, 206, 0.5)');
        g.addColorStop(1, 'rgba(228, 245, 206, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(seam - blendW, 0, blendW * 2, S);
      }

      // Subtle painted grass grain & directional mower sheen
      for (let i = 0; i < 4200; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const len = 3 + rand() * 7;
        const bright = rand() > 0.48;
        ctx.strokeStyle = bright ? 'rgba(255, 255, 242, 0.24)' : 'rgba(130, 175, 92, 0.16)';
        ctx.lineWidth = 1 + rand() * 0.8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 2.5, y + len);
        ctx.stroke();
      }
    },
    { uScale: 1.35, vScale: 1.35 }
  );
  if (tex) return tex;

  // Deterministic Node/NullEngine fallback
  const size = 128, pixels = new Uint8Array(size * size * 4);
  const rand = makeRng(431);
  for (let i = 0; i < size * size; i++) {
    const value = 220 + Math.floor(rand() * 27);
    pixels.set([value, Math.min(255, value + 5), value - 9, 255], i * 4);
  }
  const fallback = RawTexture.CreateRGBATexture(pixels, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  fallback.name = 'painted-grass-128';
  fallback.wrapU = fallback.wrapV = Texture.WRAP_ADDRESSMODE;
  fallback.anisotropicFilteringLevel = 4;
  return fallback;
}

// Keep export alias for any existing callers
export const createGrassTexture = createFairwayTexture;

// Lush deeper rough turf with layered grass tufts and tiny clover/wildflower accents.
export function createRoughTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-rough-512',
    512,
    (ctx, S) => {
      const rand = makeRng(2027);
      ctx.fillStyle = '#ddeed0';
      ctx.fillRect(0, 0, S, S);

      // Soft painterly color mottling
      for (let i = 0; i < 160; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const r = 18 + rand() * 44;
        const dark = rand() > 0.45;
        ctx.fillStyle = dark ? 'rgba(145, 190, 120, 0.18)' : 'rgba(244, 255, 224, 0.18)';
        for (const ox of [-S, 0, S]) {
          for (const oy of [-S, 0, S]) {
            if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
            ctx.beginPath();
            ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Rich grass tufts
      for (let i = 0; i < 4600; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const len = 4 + rand() * 10;
        const lean = (rand() - 0.5) * 5;
        const tone = rand();
        ctx.strokeStyle =
          tone > 0.65
            ? 'rgba(250, 255, 232, 0.34)'
            : tone > 0.28
              ? 'rgba(128, 178, 96, 0.28)'
              : 'rgba(84, 138, 66, 0.25)';
        ctx.lineWidth = 1.1 + rand() * 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + lean, y - len);
        ctx.stroke();
      }

      // Tiny storybook clover blossoms scattered sparsely
      for (let i = 0; i < 75; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const r = 1.6 + rand() * 1.4;
        ctx.fillStyle = rand() > 0.35 ? 'rgba(255, 252, 228, 0.65)' : 'rgba(255, 234, 150, 0.62)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { uScale: 2.0, vScale: 2.0 }
  );
}

// Velvety fine-cut putting green turf with subtle cross-mowed sheen.
export function createGreenTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-green-512',
    512,
    (ctx, S) => {
      const rand = makeRng(3037);
      ctx.fillStyle = '#f2ffe4';
      ctx.fillRect(0, 0, S, S);

      // Subtle checker/stripe putting-green velvet sheen
      const stripe = S / 4;
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 245, 0.16)' : 'rgba(182, 222, 148, 0.14)';
        ctx.fillRect(i * stripe, 0, stripe, S);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 245, 0.1)' : 'rgba(182, 222, 148, 0.08)';
        ctx.fillRect(0, i * stripe, S, stripe);
      }

      // Ultra-fine manicured grass grain
      for (let i = 0; i < 5500; i++) {
        const x = rand() * S;
        const y = rand() * S;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 246, 0.24)' : 'rgba(155, 204, 118, 0.18)';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    { uScale: 2.2, vScale: 2.2 }
  );
}

// Warm raked bunker sand with soft wind ripples and sparkling mineral grains.
export function createSandTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-sand-512',
    512,
    (ctx, S) => {
      const rand = makeRng(4049);
      ctx.fillStyle = '#fff5dc';
      ctx.fillRect(0, 0, S, S);

      // Soft periodic raked sand ripples (seamless vertically & horizontally)
      const img = ctx.getImageData(0, 0, S, S);
      const d = img.data;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const u = (x / S) * Math.PI * 2;
          const v = (y / S) * Math.PI * 2;
          const wave =
            Math.sin(v * 14 + Math.sin(u * 2) * 1.4) * 0.55 +
            Math.sin(v * 28 - Math.cos(u * 3) * 0.9) * 0.25;
          const grain = (rand() - 0.5) * 18;
          const shade = wave * 14 + grain;
          const idx = (y * S + x) * 4;
          d[idx] = Math.max(0, Math.min(255, 248 + shade));
          d[idx + 1] = Math.max(0, Math.min(255, 238 + shade * 1.05));
          d[idx + 2] = Math.max(0, Math.min(255, 212 + shade * 1.15));
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // Subtle warm pebble & shell glints
      for (let i = 0; i < 480; i++) {
        const x = rand() * S;
        const y = rand() * S;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(255, 255, 248, 0.55)' : 'rgba(186, 152, 102, 0.36)';
        ctx.fillRect(x, y, 2, 1.5);
      }
    },
    { uScale: 2.6, vScale: 2.6 }
  );
}

// Stylized hand-painted rock texture with stone grain and subtle moss flecks.
export function createRockTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-rock-256',
    256,
    (ctx, S) => {
      const rand = makeRng(5051);
      ctx.fillStyle = '#c8d0d6';
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 240; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const rx = 6 + rand() * 22;
        const ry = 4 + rand() * 14;
        const tone = rand();
        ctx.fillStyle =
          tone > 0.65
            ? 'rgba(240, 244, 248, 0.34)'
            : tone > 0.2
              ? 'rgba(130, 142, 154, 0.28)'
              : 'rgba(116, 156, 98, 0.24)';
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle stylized rock cracks
      ctx.strokeStyle = 'rgba(72, 82, 94, 0.32)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 28; i++) {
        let x = rand() * S;
        let y = rand() * S;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          x += (rand() - 0.5) * 28;
          y += (rand() - 0.5) * 24;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
    { uScale: 1.5, vScale: 1.5 }
  );
}

// Stylized golf-course stonework retaining wall texture.
export function createWallTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-wall-256',
    256,
    (ctx, S) => {
      const rand = makeRng(6067);
      ctx.fillStyle = '#bfb8a4';
      ctx.fillRect(0, 0, S, S);
      const rows = 8;
      const rowH = S / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const cols = 4;
        const colW = S / cols;
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          const v = 212 + Math.floor(rand() * 34);
          ctx.fillStyle = `rgb(${v}, ${v - 6}, ${v - 18})`;
          ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
          // Warm sunlit top highlight + cool lower lip
          ctx.fillStyle = 'rgba(255, 252, 240, 0.35)';
          ctx.fillRect(x + 2, y + 2, colW - 4, 3);
          ctx.fillStyle = 'rgba(92, 86, 72, 0.32)';
          ctx.fillRect(x + 2, y + rowH - 5, colW - 4, 3);
        }
      }
    },
    { uScale: 2.5, vScale: 1.2 }
  );
}

// Sparkling PangYa anime water caustics + gentle ripple highlights.
export function createWaterTexture(scene) {
  return createCanvasTexture(
    scene,
    'pangya-water-512',
    512,
    (ctx, S) => {
      const rand = makeRng(7079);
      ctx.fillStyle = '#cbefff';
      ctx.fillRect(0, 0, S, S);

      // Soft organic caustic cells (seamless tiling)
      for (let i = 0; i < 90; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const rx = 20 + rand() * 36;
        const ry = 12 + rand() * 22;
        for (const ox of [-S, 0, S]) {
          for (const oy of [-S, 0, S]) {
            if (x + ox + rx < 0 || x + ox - rx > S || y + oy + ry < 0 || y + oy - ry > S) continue;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.ellipse(x + ox, y + oy, rx, ry, 0.2, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Crisp horizontal water shimmer streaks
      for (let i = 0; i < 240; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const w = 14 + rand() * 34;
        ctx.fillStyle = rand() > 0.35 ? 'rgba(255, 255, 255, 0.52)' : 'rgba(130, 214, 248, 0.35)';
        ctx.fillRect(x, y, w, 2);
      }
    },
    { uScale: 3.0, vScale: 3.0 }
  );
}

export function createFoliageTexture(scene) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const texture = new Texture('/assets/course/foliage-painted.webp', scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'painted-foliage-512';
  texture.uScale = 2; texture.vScale = 1.5;
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}
