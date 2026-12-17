// Search in whole gauge percentages. Yield after each trajectory so the
// render loop can spread the work across frames without touching the live ball.
export function* planShot(predictor, ball, command, wind, hole) {
  const origin = ball.position;
  const heading = Math.atan2(hole.x - origin.x, hole.z - origin.z);
  const distance = Math.hypot(hole.x - origin.x, hole.z - origin.z);
  let low = 5;
  let high = 100, pct = high, angle = 0, best = null;
  let bestCost = Infinity, seed;
  const rad = Math.PI / 180;
  while (low <= high) {
    let depth = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      const aimAngle = heading + angle * rad;
      const trial = { ...command, power:pct / 100, accuracy:0, aimAngle:Math.atan2(Math.sin(aimAngle), Math.cos(aimAngle)) };
      const result = predictor.predict(ball, trial, wind, { includeRoll:true });
      yield;
      const end = result?.endPosition;
      if (!end || result.risk || ['water','out-of-bounds'].includes(result.kind)) {
        // Use the hazard crossing only to steer the search. Water short of
        // the pin needs more power, while OB beyond it needs less.
        const hit = result?.position;
        if (hit && (result.kind === 'water' || result.kind === 'out-of-bounds')) {
          depth = (hit.x - origin.x) * Math.sin(heading) + (hit.z - origin.z) * Math.cos(heading);
        }
        break;
      }
      if (pct === 100 && result.carry > 0) {
        // Probe a carry-led approach before bisecting. A long run across
        // several surfaces is sensitive to very small timing changes.
        seed = Math.round(100 * Math.sqrt(.82 * distance / result.carry));
      }
      const x = end.x - origin.x, z = end.z - origin.z;
      const side = x * Math.cos(heading) - z * Math.sin(heading);
      depth = x * Math.sin(heading) + z * Math.cos(heading);
      const gap = Math.hypot(side, depth - distance);
      const cost = gap + .025 * Math.max(0, (result.roll ?? 0) - 10);
      if (cost < bestCost) {
        bestCost = cost;
        best = { power:pct/100, degrees:angle, aimAngle:trial.aimAngle, gap };
      }
      if (cost < .1) return best;
      const correction = Math.atan2(side, depth) / rad;
      if (Math.abs(side) < .12 || Math.abs(correction) > 18) break;
      angle = Math.round(Math.min(18, Math.max(-18, angle - correction)) * 10) / 10;
    }
    if (depth < distance) low = pct + 1;
    else high = pct - 1;
    pct = seed >= low && seed <= high ? seed : Math.round((low + high) / 2);
    seed = undefined;
  }
  return best;
}

// Match the map's horizontal distance to first contact, keeping the player's
// aim. Search in tenths of a percent, one flight per frame, without rollout.
export function* findCarryPower(predictor, ball, command, wind, hole) {
  const distance = Math.hypot(hole.x - ball.position.x, hole.z - ball.position.z);
  let low = 50, high = 1000, power = high;
  let best = null, error = Infinity;
  while (low <= high) {
    const result = predictor.predict(ball, { ...command, power: power / 1000, accuracy: 0 }, wind, { includeRoll: false, carryOnly: true });
    if (!Number.isFinite(result?.distance)) return null;
    const delta = result.distance - distance;
    if ((power === 1000 && delta < 0) || (power === 50 && delta > 0)) return null;
    const landed = result.kind === 'landing' || result.kind === 'cup';
    if (landed && Math.abs(delta) < error) {
      best = power / 1000;
      error = Math.abs(delta);
      if (error < 0.01) return best;
    }
    // Hazard crossings may bracket a safe landing, but never become the flag.
    if (delta < 0) low = power + 1;
    else high = power - 1;
    if (low > high) break;
    power = Math.floor((low + high) / 2);
    yield;
  }
  // Reject unreachable distances and jumps across obstacles or water.
  return error <= 0.25 ? best : null;
}
