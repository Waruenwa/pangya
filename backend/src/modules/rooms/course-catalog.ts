import type { CourseSummary, HoleReference } from '@fairway/multiplayer-contracts';

// Both src/modules/rooms and dist/modules/rooms resolve to the repository root.
const round = (await import(new URL('../../../../game/course/testRound.js', import.meta.url).href)).TEST_ROUND as
  readonly (HoleReference & { courseName: string; holeNumber: number; par: number })[];

export const courseCatalog: CourseSummary[] = round.map(hole => ({
  courseId: hole.courseId, courseVersion: hole.courseVersion, physicsVersion: hole.physicsVersion,
  holeId: hole.holeId, holeNumber: hole.holeNumber, name: hole.courseName, par: hole.par,
}));

export function resolveHole(id: string): CourseSummary | undefined {
  return courseCatalog.find(hole => hole.holeId === id);
}
