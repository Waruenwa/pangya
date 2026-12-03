import { terrainContact } from '../physics/TerrainContact.js';

// Derived from the actual sphere contact, not stored independently on the ball.
// A boundary belongs to the single material selected at this point by shared metadata.
export function ballLieAt(terrain, position, radius) {
  const contact = terrainContact(terrain, position, radius), p = contact.point;
  const surface = terrain.surfaceAt(p.x, p.z), material = terrain.propertiesAt(p.x, p.z);
  return { surface, normal: contact.normal, slope: Math.acos(Math.max(-1, Math.min(1, contact.normal.y))),
    contactPoint: p, powerModifier: material.shotPower, accuracyModifier: material.shotAccuracy ?? 1 };
}
