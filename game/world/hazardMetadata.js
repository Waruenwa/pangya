// Shared world metres; this pond lies in rough behind/right of the tee.
// Tee, fairway, bunkers, green, cup and existing obstacle shot lines stay clear.
export const CLOVER_WATER = Object.freeze([Object.freeze({
  id: 'water_01', type: 'WATER', shape: 'ellipse', enabled: true,
  position: Object.freeze({ x: 12, z: -6 }), radiusX: 4, radiusZ: 5,
  surfaceHeight: -0.12, depth: 0.65, shore: 0.65,
  ruleId: 'water_stroke_distance_v1', recovery: 'LAST_SHOT',
})]);
export const CLOVER_BOUNDARY = Object.freeze({ id: 'clover_boundary_01', shape: 'rectangle',
  minX: -60, maxX: 90, minZ: -24, maxZ: 425, ruleId: 'ob_stroke_distance_v1' });
