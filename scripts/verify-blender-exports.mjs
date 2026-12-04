import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME_ASSETS, readRuntimeAsset } from './lib/runtime-assets.mjs';

// Optional authoring check, deliberately separate from npm test. An explicit
// directory must contain both exports; never silently skip a mistyped path.
const args = process.argv.slice(2);
assert.ok(args.length <= 1, 'Usage: npm run verify:blender -- "path/to/export-directory"');
const directory = args.length ? resolve(args[0])
  : fileURLToPath(new URL('../tools/blender/output/', import.meta.url));

// Always check the repository baseline, even when authoring files are absent.
for (const id of Object.keys(RUNTIME_ASSETS)) readRuntimeAsset(id);
if (!args.length && !existsSync(directory)) {
  console.log('SKIP optional Blender exports: tools/blender/output is absent. Runtime asset integrity passed.');
} else {
  for (const [id, asset] of Object.entries(RUNTIME_ASSETS)) {
    const name = basename(fileURLToPath(asset.url));
    assert.deepEqual(readFileSync(resolve(directory, name)), readRuntimeAsset(id).bytes,
      `${name}: Blender export differs from the reviewed runtime asset`);
    console.log(`PASS ${name}: Blender export matches runtime bytes`);
    const source = resolve(directory, name.replace(/\.glb$/, '.blend'));
    console.log(`${existsSync(source) ? 'FOUND' : 'MISSING'} optional Blender source: ${source}`);
  }
}
