import { launchProperties, recommendedPuttRange } from '../config/clubSet.js';

// Allow a gentle roll past the centre on a green without a cup. Compensate
// for the work against rolling resistance and gravity in the same units.
function requiredEnergy(config, distance, rise) {
  const drag = config.rollingFriction * config.surfaces.green.rolling;
  return drag * (distance + .65) + config.gravity * rise;
}

export function automaticPuttRange(config, distance, rise) {
  const full = launchProperties({ version: 2, clubId: 'PT' }, config);
  const equivalent = requiredEnergy(config, distance, rise) * 2 * full.nominalDistance / full.maxSpeed ** 2;
  return recommendedPuttRange(equivalent);
}

// Preserve the player's aim. Refine only the forward distance using the real
// roll, so a sideways break never turns into an automatic aiming correction.
export function puttGuide(game, predictor) {
  const { ball, shot, terrain, config, wind } = game;
  const start = ball.position, hole = config.hole;
  const distance = Math.hypot(hole.x - start.x, hole.z - start.z);
  const rise = terrain.heightAt(hole.x, hole.z) - terrain.heightAt(start.x, start.z);
  const command = shot.command(ball);
  const props = launchProperties(command, config);
  const capacity = props.maxSpeed ** 2 / 2;
  const drag = config.rollingFriction * config.surfaces.green.rolling;
  const fx = Math.sin(command.aimAngle), fz = Math.cos(command.aimAngle);
  let power = requiredEnergy(config, distance, rise) / capacity;
  let best = null, previous = null;
  for (let i = 0; i < 3; i++) {
    power = Math.max(.001, Math.min(1, Math.round(power * 1000) / 1000));
    if (previous?.power === power || best?.power === power) break;
    const trial = { ...shot.command(ball, power), accuracy: 0 };
    const forecast = predictor.predict(ball, trial, wind, { includeRoll: true });
    if (forecast?.kind !== 'roll') break;
    const end = forecast.position;
    const short = distance - ((end.x - start.x) * fx + (end.z - start.z) * fz);
    const error = Math.abs(short);
    if (forecast.holed || !best || error < best.error) best = { power, error, forecast };
    if (forecast.holed || error < .06) break;
    // On a downhill slope friction alone can overcorrect. Interpolate
    // between the two tested powers once they bracket the target.
    const bracketed = previous && previous.short * short < 0;
    const correction = bracketed
      ? short * (previous.power - power) / (short - previous.short)
      : short * drag / capacity;
    previous = { power, short };
    power += correction;
  }
  if (!best || (!best.forecast.holed && best.error > .25)) return null;
  return best;
}
