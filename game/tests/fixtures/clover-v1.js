import { readFileSync } from 'node:fs';
import { STANDARD_CLUB_SET } from '../../config/clubSet.js';
import { GAME_CONFIG, LEGACY_SURFACES } from '../../config/gameConfig.js';
import { courseHoleConfig } from '../../course/courseData.js';

// Keep calibrated 70 m shots and the original cup, hazards and obstacles reproducible.
const course = JSON.parse(readFileSync(new URL('./clover-v1.json', import.meta.url), 'utf8'));
export const LEGACY_CLOVER_CONFIG = courseHoleConfig(course, 'hole_01', { ...GAME_CONFIG, clubSet: STANDARD_CLUB_SET, surfaces: LEGACY_SURFACES });
