// Fixed world compass: +Z points up and +X right, regardless of camera orbit.
// Derive from the actual vector, not a possibly stale direction label.
export function windCompassDegrees(wind) {
  return (Math.atan2(wind.x, wind.z) * 180 / Math.PI + 360) % 360;
}
