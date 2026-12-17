import { isWindmillValley } from './WindmillValley.js';
import { isCrystalLake } from './crystalLake.js';
import { isEmeraldValley } from './emeraldValley.js';
import { isAzureCoast } from './azureCoast.js';

export function courseTheme(config) {
  if (isWindmillValley(config) || isCrystalLake(config) || isEmeraldValley(config)) return 'meadow';
  if (isAzureCoast(config)) return 'coast';
  if (config.courseId === 'sakura-highlands') return 'sakura';
  if (config.courseId === 'celestial-isles') return 'celestial';
  return null;
}
