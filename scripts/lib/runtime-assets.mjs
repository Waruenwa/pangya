import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Reviewed PR #3.2 runtime exports. Update deliberately when an asset is replaced.
// File URLs keep verification independent of the working directory and OS.
export const RUNTIME_ASSETS = Object.freeze({
  golfer: Object.freeze({
    url: new URL('../../public/assets/characters/golfer_male_01.glb', import.meta.url),
    bytes: 227776,
    sha256: '28eeb3148e97b54ef1a726371dad41fa13b3cc15d9a8db66dd562695471c31dd',
  }),
  driver: Object.freeze({
    url: new URL('../../public/assets/clubs/driver_01.glb', import.meta.url),
    bytes: 257548,
    sha256: '30a9cb8d54da12596c5282abd6391ecbf0e2ffea03c09f4bc05e0cfff46b3b86',
  }),
});

export function readRuntimeAsset(id) {
  const expected = RUNTIME_ASSETS[id];
  assert.ok(expected, `Unknown runtime asset: ${id}`);
  const bytes = readFileSync(expected.url);
  assert.equal(bytes.length, expected.bytes, `${id}: runtime byte length changed`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256,
    `${id}: runtime SHA-256 changed; review the export before updating the baseline`);
  assert.equal(bytes.readUInt32LE(0), 0x46546c67, `${id}: invalid GLB magic`);
  assert.equal(bytes.readUInt32LE(4), 2, `${id}: expected GLB version 2`);
  assert.equal(bytes.readUInt32LE(8), bytes.length, `${id}: invalid GLB length`);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a, `${id}: missing JSON chunk`);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  assert.equal(json.asset.version, '2.0');
  // These exports must load without missing external Windows files or textures.
  assert.ok(json.buffers.every(buffer => !buffer.uri), `${id}: external buffer dependency`);
  assert.ok((json.images ?? []).every(image => Number.isInteger(image.bufferView)),
    `${id}: external image dependency`);
  return { bytes, json };
}
