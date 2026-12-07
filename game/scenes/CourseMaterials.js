import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';

// Small repeatable painted grass texture. Seeded pixels keep builds deterministic
// and work in NullEngine without a DOM canvas or image download.
export function createGrassTexture(scene) {
  if (typeof document !== 'undefined' && document.createElement) {
    const texture = new Texture('/assets/course/grass-painted.webp', scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
    texture.name = 'painted-grass-1024';
    texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = Math.min(8, scene.getEngine().getCaps().maxAnisotropy || 4);
    return texture;
  }
  const size = 128, pixels = new Uint8Array(size * size * 4);
  let seed = 431;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < size * size; i++) {
    const value = 220 + Math.floor(random() * 27);
    pixels.set([value, Math.min(255, value + 5), value - 9, 255], i * 4);
  }
  for (let tuft = 0; tuft < 430; tuft++) {
    const x = Math.floor(random() * size), y = Math.floor(random() * size);
    const light = random() > .45, length = 2 + Math.floor(random() * 5);
    for (let step = 0; step < length; step++) {
      const px = (x + Math.floor(step * .45)) % size, py = (y + step) % size;
      const value = light ? 250 : 197;
      pixels.set([value, Math.min(255, value + 4), value - 12, 255], (py * size + px) * 4);
    }
  }
  const texture = RawTexture.CreateRGBATexture(pixels, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'painted-grass-128';
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 4;
  return texture;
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
