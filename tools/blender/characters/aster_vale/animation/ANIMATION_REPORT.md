# PR #3.2 — Aster Vale rigging and animation candidate

Completed and executed locally in Blender 5.3.0; Babylon.js 9.38.1 playback validation passed. This is a separate candidate asset pipeline step. It has not been integrated into the game.

## Deliverables

- [Editable rigged and animated source](aster-animated.blend): original textured mesh, fitted humanoid armature, six editable actions on muted NLA tracks, studio camera/lights, attached driver reference and ball contact guide.
- [Animated candidate GLB](aster-animated.candidate.glb): one skinned mesh, one skin, 21 joints, one PBR material, two embedded images and six clips. Driver, ball, lights and cameras are excluded.
- [Six-clip pose sheet](six-clip-preview.png): Idle, Address, Backswing / Downswing, Impact, FollowThrough, left to right.
- [Swing preview MP4](swing-preview.mp4): 207 frames, 640×640, 30 fps, 6.9 seconds including the final endpoint sample. The video uses Workbench texture shading; the PNGs use Cycles/PBR.
- [Grip close-up](grip-Impact.png); six `pose-*.png` renders and three `front-*.png` alternate views.
- [Blender measurements](blender-validation.json), [Babylon measurements](babylon-validation.json), [output audit](output-audit.json), [build metadata](animation-build.json), [integration contract](integration-contract.json).
- Executed scripts: `inspect_rig.py`, `build_animation.py`, `heat_weights.py`, `validate_animation.py`, `validate_babylon.mjs`, `render_previews.py`, `audit_outputs.py`. Corresponding logs are retained.

Candidate SHA-256: `503d7e7785f57ce1e072ffe02fb7b6a797eaf20a6d25fabf7541a590deb97f82`. GLB size: 12,152,532 bytes; blend size: 13,824,505 bytes. The 4K texture dominates the asset size; no mobile optimization pass has been performed.

## Rig and retargeting decisions

The existing Phase 2B rig uses an address bind pose and longer forearms. The refined Aster model uses relaxed, spread arms. Directly copying local rotations was inappropriate: it would not bring both hands onto the grip and would ignore the new limb lengths.

A compatible 21-bone humanoid armature was fitted to the refined mesh in its own relaxed bind pose. Bone names match Phase 2B: root, hips, spine, chest, neck, head, bilateral shoulder/upper_arm/forearm/hand/thigh/shin/foot and ClubSocket.R. Root and socket are nondeforming helpers. There are no finger, facial or hair bones.

The mesh was uniformly scaled by 2.05 and rotated/translated into the existing Blender metre convention: +Z up, +X facing, anatomical right on -Y. Its height is approximately 1.957 m above the 5 mm sole clearance. The precise source transform is in the build report. No vertices, triangles or UV islands were added/deleted. Refined color/normal images and material values remain unchanged, verified by decoded pixel hashes. Bind geometry differs from the transformed refined input by only 0.000000246 m.

Bone-heat weights were computed on a temporary welded proxy, then transferred back onto the untouched render topology. Head/hair and glove centres are rigid; wrists blend into the forearms, and shoes remain rigid with their foot bones. Every vertex is weighted and normalized, with at most four influences. The temporary proxy is not saved or exported.

Actual Phase 2B torso and shared club transforms were sampled, rather than approximating the original clips from memory. Aster receives a 26-degree forward address lean with head compensation. Two-bone arm solves preserve its shorter limb lengths and target a shared rigid grip frame. The original arc is moved as needed to stay reachable, with a maximum translation correction of 6.111 cm; the exact impact sample needs no reach correction. Both gloves remain attached to their respective hand bones. There are no playback IK constraints or drivers: all transforms are baked.

The original 3.5 cm lead-side pelvis transfer is retained. Both feet are fixed through impact; the lead foot stays planted during follow-through. The trailing foot pivots approximately 18 degrees about its own toe, after contact. These are flat-ground authoring solves; no terrain adaptation is implied.

## Clips and timing

Durations exactly preserve Phase 2B. Bake density increased from 60 to 120 Hz because 60 Hz keys produced excessive between-frame grip rotation drift on the new short-arm rig. Playback does not require the renderer to run at 120 fps.

| Clip | Seconds | Source frames at 120 fps | Loop |
| --- | ---: | --- | --- |
| Idle | 3.000000 | 1–361 | Yes |
| Address | 0.800000 | 1–97 | No |
| Backswing | 1.200000 | 1–145 | No |
| Downswing | 0.400000 | 1–49 | No |
| Impact | 0.066667 | 1–9 | No |
| FollowThrough | 1.400000 | 1–169 | No |

Contact is **0.033333 seconds into Impact**, at source frame 5. It remains the established driver-face target `(0.86, -0.1566667, 0.0733333)` m. Adjacent pose endpoints match and Idle loops seamlessly; this is pose continuity, not a guarantee of identical velocity at every clip boundary.

## Club attachment

`ClubSocket.R` is parented to `hand.R` and its local +Y points down the shaft. Rest grip centre is `(0.36, 0, 1.12)` m. The reference driver is separately fitted to the new grip and the established face centre. Its striking-face normal at impact is approximately `(0.023638, 0.998499, -0.049403)`, facing the +Y shot direction.

Aster's driver fitting and hand-to-socket bind offset differ from Phase 2B. Do not blindly reuse the old static club fitting or assume the old address inverse-bind matrices. The exact fitting matrix, shaft-roll correction, attachment formula, clip durations and contact marker are in `integration-contract.json` and the rig's custom properties. All listed matrices are in Blender coordinates; Babylon requires consistent full basis/handedness conversion. The .blend reference driver demonstrates the intended placement. The GLB contains only the character/socket.

## Validation results

| Check | Result |
| --- | --- |
| Blender structure | PASS: 21 bones, one skinned mesh, 10,424 original triangles, one material, six exact clip names/durations |
| Vertices | 8,706 source vertices; 8,791 exported vertices after required UV/normal attribute splits |
| Bind geometry / textures | PASS: original transformed shape and refined texture pixels preserved |
| Skin weights | PASS: normalized, all vertices weighted, maximum four influences |
| Source pose checks | PASS: 82 combined poses; finite deformation; rigid head/gloves and planted soles verified |
| Clip continuity | PASS: adjacent bone-matrix error below 0.00000241; seamless Idle loop |
| Blender GLB reimport | PASS: 30 sampled deformed-mesh comparisons; maximum nearest-vertex error 0.000007862 m |
| Separate reference driver | PASS: grip/face centres follow socket; face points toward shot at impact |
| Blender impact error | 0.000000236 m |
| Shaft clearance sample | No hits against tested central torso/head/leg triangles; intended arms excluded |
| Babylon playback | PASS: 1,654 poses, including half-key samples at 240 Hz |
| Babylon two-hand frame drift | Maximum 1.5121 mm; rotation 1.3662 degrees |
| Babylon planted sole drift | Maximum 0.03335 mm; trailing toe 0.03057 mm |
| Babylon sole clearance | Minimum 4.9970 mm above source ground |
| Babylon impact error | 0.000000567 m |
| Output audit | PASS: embedded textures/buffers, no exported preview club/ball/camera, 11 PNGs decode, MP4 reopens at 207 frames / 30 fps |
| Protected assets | PASS: original refined files, downloaded GLB, Phase 2B source/export, runtime golfer and driver hashes unchanged |

Babylon validation uses NullEngine and actual CPU skinning, not a browser/WebGL visual certification. Source/export appearance was reviewed through Blender renders. No gameplay regression suite was needed or run for this isolated asset-only change.

## Remaining limits and readiness

**Ready for isolated runtime-integration testing; not ready for automatic runtime replacement or final visual sign-off.**

The original reconstruction has fused, coarse fingers and limited wrist/shoulder topology. The shared hand frames stay on the grip, but this is not a fully articulated finger wrap. The grip close-up deliberately exposes the remaining glove overlap, angular wrist forms and texture stretching. Bone-heat weighting and smooth wrist transitions improve the swing but cannot replace missing loops. Maximum sampled local edge stretch is 3.282×; the maximum sampled 99th-percentile edge stretch is 1.613×. These measurements are disclosed as visual limitations, not hidden behind a structural PASS. Close-up production use would benefit from hand/wrist retopology and weight polish, with careful UV preservation.

Source texture seams and reference-projection stretching remain, especially on oblique sleeves and gloves. Hair follows the rigid head. There is no facial animation. Collision sampling is not a continuous collision/self-intersection proof; no club-head sweep or every-triangle arm/body collision certification is claimed. The ball is a stationary contact guide only.

Before final runtime promotion:

1. Load the candidate as a skin/skeleton with its own inverse-bind matrices; retain all six animation groups. The current static merge path must be adapted in a separate integration step.
2. Attach the separate driver using Aster's socket/fitting contract, and verify game presentation scale and axis corrections.
3. Connect existing animation events/transitions and the Impact contact marker while preserving authoritative physics and existing shot timing.
4. Test both game camera modes, ground slopes, aim directions, animated bounds/culling, interruption/reset, repeated shots, loading failure and disposal.
5. Review the visible wrist/glove/sleeve limitations and optimize texture size/animation data if needed. Other club variants and putting are not authored by this driver swing.

## Reproduce

Run from the repository root using the real Blender executable; the local `/usr/local/bin/blender` symlink does not resolve resources correctly in this installation.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 --python-exit-code 1 --python tools/blender/characters/aster_vale/animation/build_animation.py
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 --python-exit-code 1 --python tools/blender/characters/aster_vale/animation/validate_animation.py
node tools/blender/characters/aster_vale/animation/validate_babylon.mjs
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 --python-exit-code 1 --python tools/blender/characters/aster_vale/animation/render_previews.py
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 --python-exit-code 1 --python tools/blender/characters/aster_vale/animation/audit_outputs.py
```

These commands overwrite only generated Aster animation candidates/previews/reports. Preserve manual edits to `aster-animated.blend` under a different name before rebuilding.

No runtime golfer replacement, gameplay, physics, aiming, shot gauge, UI, GameEngine or CameraSystem changes were made. No original inputs were overwritten. No commits or pushes were performed.
