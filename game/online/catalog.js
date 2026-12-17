import { TEST_ROUND } from '../course/testRound.js';
import { GOLFERS } from '../config/golferVisual.js';

export const GUEST_GOLFER = GOLFERS.find(golfer => golfer.id === 'roi');
export const ROOM_CAPACITY = 4;
export const MIN_PLAYERS = 2;
export const ROOM_CODE_LENGTH = 6;

export const ROOM_HOLES = TEST_ROUND.map(({ holeNumber, courseName, par }) =>
  ({ number: holeNumber, name: courseName, par })
);
