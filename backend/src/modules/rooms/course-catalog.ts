import type { CourseSummary, HoleReference, MatchWind } from '@fairway/multiplayer-contracts';

// Both src/modules/rooms and dist/modules/rooms resolve to the repository root.
type WindSettings = Omit<MatchWind, 'holeId' | 'seeded'> & { seeded: boolean };
const round = (await import(new URL('../../../../game/course/testRound.js', import.meta.url).href)).TEST_ROUND as
  readonly (HoleReference & { courseName: string; holeNumber: number; par: number; wind: WindSettings })[];

export const courseCatalog: CourseSummary[] = round.map(hole => ({
  courseId: hole.courseId, courseVersion: hole.courseVersion, physicsVersion: hole.physicsVersion,
  holeId: hole.holeId, holeNumber: hole.holeNumber, name: hole.courseName, par: hole.par,
}));

export function resolveHole(id: string): CourseSummary | undefined {
  return courseCatalog.find(hole => hole.holeId === id);
}

const { createWind } = await import(new URL('../../../../game/systems/WindSystem.js', import.meta.url).href) as {
  createWind(settings: WindSettings): { enabled: boolean; speed: number; direction: number };
};

export function matchWind(holeId: string, seed: number, index: number): MatchWind {
  const settings = round.find(hole => hole.holeId === holeId)?.wind;
  if (!settings) throw new Error('Unknown course wind');
  const holeSeed = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  const wind = createWind({ ...settings, seeded: true, seed: holeSeed });
  // Store the resolved wind; clients and the eventual simulation reuse these fixed values.
  return { holeId, enabled: wind.enabled, speed: wind.speed, direction: wind.direction,
    coefficient: settings.coefficient, maxSpeed: settings.maxSpeed, seeded: false, seed: holeSeed };
}

export function describeHole(reference: HoleReference): CourseSummary {
  const course = resolveHole(reference.holeId);
  return { courseId: reference.courseId, courseVersion: reference.courseVersion, physicsVersion: reference.physicsVersion,
    holeId: reference.holeId, holeNumber: course?.holeNumber ?? 0, name: course?.name ?? reference.holeId, par: course?.par ?? 0 };
}
