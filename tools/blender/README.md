# PR #3.2 Phase 2A — rigged character candidate

This authoring scene was recovered from the existing runtime golfer GLB using
Blender 5.3.0 on macOS ARM64. It is a new source, not the missing original Windows
Blender project. No character geometry, proportions, material values or runtime
assets have been replaced. The in-game golfer remains the static fallback.

Phase 2B animation authoring is documented in [ANIMATION_REPORT.md](ANIMATION_REPORT.md).
Its animated source and candidate are separate; all Phase 2A files remain intact.

## Deliverables

- `golfer_male_01_rigged.blend`: editable rig, original mesh regions and materials,
  original landmarks, and an attached reference copy of the existing driver.
- `candidates/phase2a/golfer_male_01_rigged.candidate.glb`: candidate character only;
  the preview club, camera and Blender bone display shapes are not exported.
- `scripts/rig_golfer.py`: reproducible import, weighting, export, probes, rendering
  and independent Blender reimport validation. Errors exit nonzero with the
  command below; a failed run must not be treated as a validated candidate.
- `scripts/validate-rig.mjs`: independent Babylon NullEngine skin/deformation check.
- `candidates/phase2a/rig-validation.json` and `babylon-validation.json`: measured
  results tied to the candidate SHA-256.
- Address and individual forearm, chest and knee probe PNGs in the candidate folder.

## Rig and attachment contract

The existing golf address pose is the rest/bind pose. Blender coordinates are
metres, +Z up, +X facing, with anatomical right on -Y (`Near` in the source).
Do not assume this is a T-pose when retargeting future animation.

There are 21 bones: `root`, `hips`, `spine`, `chest`, `neck`, `head`, bilateral
`shoulder`, `upper_arm`, `forearm`, `hand`, `thigh`, `shin`, `foot`, and
`ClubSocket.R`. `root` and `ClubSocket.R` are nondeforming helper bones; all other
bones deform the character. Elbows and wrists follow the measured source sleeve
rings. Region-limited smooth weights prevent limbs from influencing neighbouring
body parts. The head and glove/cuff detail islands remain rigid with their bones.
All vertices have normalized weights, with at most two influences. Linear blend
skinning is used in both Blender and glTF to keep deformation comparable.

`ClubSocket.R` is parented to `hand.R`. Its rest head is the unchanged existing
grip anchor `(0.43, 0, 0.98)` in Blender metres. Its local +Y points towards the
existing club-face target `(0.86, -0.2033333333, 0.075)`. The preview driver's own
grip and face sockets are fitted to those targets. The original `Club_Grip_Anchor`
is retained as a static reference; the animated attachment must use `ClubSocket.R`.
Future game code must use the imported socket transform and account for the
existing Babylon axis correction/presentation scale rather than treating these
Blender coordinates as game-world positions.

## Validation results

Both Blender and Babylon validation pass. The JSON files contain exact per-bone
metrics and hashes; the values below are rounded for readability.
The saved `.blend` also reopens successfully with 21 bones, six skinned regions,
an identity pose and no animation actions. The existing regression suite passes
all 208 tests; `npm run lint` and `npm run build` pass on this Mac.

| Check | Result |
| --- | --- |
| Geometry | Six original regions, 6,374 source vertices, 11,845 triangles; topology unchanged |
| Materials | All nine original PBR material values preserved, including after reimport |
| Skin | One exported skin, 21 joints; all primitives have joint/weight attributes |
| Bind-pose error | Less than 0.000001 m in Blender and Babylon |
| Ground contact | Both soles remain 0.005 m above the original source ground plane |
| Weight normalization | Maximum error below 0.00000003; zero unweighted vertices |
| Deformation | All 19 deforming bones pass independent 8–30 degree probes |
| Upper-body probes | Feet remain fixed; no nonfinite vertices; no tested edge stretches beyond 1.21 times its rest length |
| Right forearm probe | Approximately 0.247 m maximum mesh displacement; socket moves approximately 0.214 m |
| Reference club grip | Error below 0.000001 m in neutral and all tested poses |
| Blender reimport | Same materials and triangle count; forearm deformation and socket motion preserved |
| Babylon import | One skeleton, 21 bones, 25 skinned material primitives, zero animation groups |
| Runtime fallback | Both original GLB SHA-256 hashes unchanged |

The address, elbow, chest and knee previews were visually inspected for obvious
detachment or broken weights. The reference club follows the right hand; the
other hand is intentionally unconstrained during individual arm probes. No
keyframes or actions are created or saved. These are temporary deformation tests,
not swing animations.

## Reproduce

Run from the repository root. Use the installed Blender executable on your OS;
on this Mac it is `/Applications/Blender.app/Contents/MacOS/Blender`.

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/scripts/rig_golfer.py
node tools/blender/scripts/validate-rig.mjs
npm test
npm run lint
npm run build
```

Pass `-- --skip-render` to the Blender command to omit preview rendering. Rebuilds
replace only the generated authoring scene and candidate outputs; preserve manual
weight edits in a separately named source before rerunning the generator. Paths
inside the generator resolve relative to the script, not a Windows sibling folder.
Blender export checks from Phase 1 remain separate: this candidate is deliberately
outside `tools/blender/output` and is not compared to the static runtime hashes.

## Phase 2A handoff (subsequently addressed by Phase 2B)

- Review larger combined golf poses and refine weights if needed. The sampled
  independent probes do not certify a full swing or extreme joint rotations.
- Add planted-foot/leg control and two-hand grip constraints. Current leg probes
  use forward kinematics and deliberately allow the foot to move with the shin;
  they do not assert ground contact during lower-body articulation.
- Author idle, address, backswing, downswing, impact and follow-through clips.
- Replace static mesh batching only when integration is approved: the current
  `GolferView` discards hierarchies and must not load this candidate as-is.
- Later connect animation presentation to existing shot events while preserving
  ball physics, shot timing, club selection, aim and camera behaviour.
- Verify full-swing clothing clearance, club-face alignment, camera visibility
  and game-scale ground contact in the browser before promoting any candidate.

No animation controller or GameEngine/CameraSystem changes belong to Phase 2A.
