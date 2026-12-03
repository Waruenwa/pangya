import test from 'node:test';
import assert from 'node:assert/strict';
import { windCompassDegrees } from '../core/HUDPresentation.js';
test('world wind compass uses actual vectors for every quadrant and calm', () => {
  for (const [x,z,degrees] of [[0,1,0],[1,0,90],[0,-1,180],[-1,0,270],[1,1,45],[-1,-1,225],[0,0,0]])
    assert.equal(windCompassDegrees({x,z,direction:999}), degrees);
});
