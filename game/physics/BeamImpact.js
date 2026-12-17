// The capture volume tests the ball centre, with no expansion by the ball
// radius. A true tangent or a ball already inside the core does not enter it.
export function sweepBeam(ball, hole, seconds) {
  const { beam, position: cup } = hole;
  if (beam.mode !== 'CAPTURE' || !ball || ball.beamStroke !== 1 || ball.putting || ball.beamImpact ||
      (beam.offGreenOnly && ball.beamOffGreen !== true)) return null;
  const { position: p, velocity: v } = ball;
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < beam.minSpeed || speed > beam.maxSpeed || (beam.descendingOnly && v.y >= 0)) return null;

  const x = p.x - cup.x, z = p.z - cup.z, y = p.y - cup.y;
  const radial = x * x + z * z - beam.captureRadius ** 2;
  const inHeight = y >= beam.minimumHeight && y <= beam.captureHeight;
  if (radial < 0 && inHeight) return null;
  let entry = 0, exit = Infinity;
  const horizontal = v.x * v.x + v.z * v.z;
  if (horizontal > 0) {
    const toward = x * v.x + z * v.z;
    const discriminant = toward * toward - horizontal * radial;
    if (discriminant <= 0) return null;
    const root = Math.sqrt(discriminant);
    entry = Math.max(entry, (-toward - root) / horizontal);
    exit = Math.min(exit, (-toward + root) / horizontal);
  } else if (radial >= 0) {
    return null;
  }
  if (v.y !== 0) {
    const floor = (beam.minimumHeight - y) / v.y, roof = (beam.captureHeight - y) / v.y;
    entry = Math.max(entry, Math.min(floor, roof));
    exit = Math.min(exit, Math.max(floor, roof));
  } else if (!inHeight) {
    return null;
  }
  if (entry > seconds || entry >= exit) return null;
  return { id: '@cup/BEAM', type: 'BEAM', time: entry };
}
