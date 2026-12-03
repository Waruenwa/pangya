import { createHoleData } from '../course/holeData.js';
import { sampleTerrain } from '../course/terrainData.js';
import { GAME_CONFIG } from '../config/gameConfig.js';
import { getSurfaceType } from '../course/surfaceMetadata.js';

const immutable = value => !value || typeof value !== 'object' || (Object.isFrozen(value) && Object.values(value).every(immutable));

export class TerrainSystem {
  constructor(config = GAME_CONFIG) { this.config = config; this.cup = createHoleData(config, this); }
  surfaceAt(x, z) { return getSurfaceType(x, z, this.config); }
  propertiesAt(x, z) { return this.config.surfaces[this.surfaceAt(x, z)]; }
  heightAt(x, z) { return this.sample(x, z).height; }
  sample(x, z) {
    const data = this.config.terrain ?? GAME_CONFIG.terrain;
    if (data !== this.sampleData) { this.sampleData = data; this.cacheEnabled = immutable(data); this.lastSample = null; }
    if (this.cacheEnabled && this.lastSample && x === this.lastX && z === this.lastZ) return this.lastSample;
    const sample = sampleTerrain(x, z, data);
    if (this.cacheEnabled) {
      Object.freeze(sample.normal); Object.freeze(sample);
      this.lastX = x; this.lastZ = z; this.lastSample = sample;
    }
    return sample;
  }
  normalAt(x, z) { return this.sample(x, z).normal; }
  slopeAt(x, z) { return this.sample(x, z).slope; }
}
