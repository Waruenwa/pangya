// Source GLB is authored in metres. Shared arcade presentation scale keeps its
// body/club proportions coherent with this course's existing oversized ball.
export const GOLFER_VISUAL = Object.freeze({
  maleUrl: '/assets/characters/male_golf.glb',
  roiUrl: '/assets/characters/roi_golf.glb',
  url: '/assets/characters/aster_vale_rebuilt.glb',
  fallbackUrl: '/assets/characters/golfer_male_01.glb', scale: 3, preparationLift: 2.8, preparationAzimuth: .36,
  // Start behind the ball. Manual orbit remains available. Angles are radians relative to the aim and vertical axes.
  addressCamera: Object.freeze({
    desktop: Object.freeze({ azimuth: 0, beta: 1.49, radius: 13.1, lift: 2.25 }),
    mobile: Object.freeze({ azimuth: 0, beta: 1.49, radius: 19, lift: 2.25 }),
    portrait: Object.freeze({ azimuth: 0, beta: 1.49, radius: 22, lift: 2.25 }),
  }),
  assetRotationY: Math.PI, // normalize the actual Babylon glTF LH import axes
  ballAnchor: Object.freeze({ x:.86, y:.0733333333, z:-.0833333333 }),
  gripAnchor: Object.freeze({ x:.43, y:.98, z:0 }),
  clubFaceTarget: Object.freeze({ x:.86, y:.075, z:-.2033333333 }),
  maxAddedMeshes: 17, // static fallback ceiling; Aster uses one skin, one import root and eight club batches
});

export const GOLFERS = Object.freeze([
  { id: 'roi', name: 'ROI', label: 'ผู้หญิง', url: GOLFER_VISUAL.roiUrl, swing: '/assets/characters/roi_fullswing_v6.glb' },
  { id: 'male', name: 'Men', label: 'ผู้ชาย', url: GOLFER_VISUAL.maleUrl, swing: '/assets/characters/male_fullswing.glb' },
]);
