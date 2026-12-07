# Existing Aster mesh polish

Source: `../address_v2/aster-address-v2.blend`. This is a refinement of the existing
character, not a replacement design. Original authoring and runtime files are
retained. The game loads the separate `aster_vale_address_v2.glb` export.

The build joins coincident import seams while retaining per-corner UVs, adds one
Catmull–Clark refinement with crease protection on soles, hands and upper hair,
uses smooth geometric normals and reduces reconstructed normal-map strength to
0.04. The original 4K colour artwork remains unchanged. The forward-address rig supplies the more upright posture and corrected
hand position. Its matching club-fitting matrix is in `integration-contract.json`;
physics and scoring remain unchanged. This smooths the existing
surface; it does not create independent fingers, eyes or newly sculpted hair locks.

Run from repository root:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python tools/blender/characters/aster_vale/polish/polish_character.py
node tools/blender/characters/aster_vale/polish/validate_polish.mjs
```

`polish-build.json` ties the export to its hash and geometry counts.
`babylon-validation.json` compares every bone's world matrix at five points in
all six clips against the forward-address GLB, checks weights and finite mesh
attributes, and preserves the 21-joint contract. Runtime tests additionally check
club contact, planted feet, repeated shots, asset cleanup and unchanged physics.
The polished mesh has 62,544 triangles; measure frame rate on a real phone before
increasing geometry further. `polished-Address.png` and `polished-Impact.png` are
Blender previews; browser screenshots validate the actual runtime material.

Runtime phase changes now blend over 120 ms (shorter on the downswing), including
restarting preparation during an unfinished follow-through. Contact commits still
seek the exact impact frame immediately. Direct pose inspection, reset and late
asset catch-up remain deterministic and do not depend on additional timers.
