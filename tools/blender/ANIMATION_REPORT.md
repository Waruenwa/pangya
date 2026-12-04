# PR #3.2 Phase 2B — golf swing animation candidate

Status: authored and validated in Blender 5.3.0 and Babylon 9.38.1 on macOS ARM64.
This is an authoring candidate. No game runtime integration has been performed.

## Deliverables

- [Animated Blender source](golfer_male_01_animated.blend)
- [Animated candidate GLB](candidates/phase2b/golfer_male_01_animated.candidate.glb)
- [Swing preview, 207 frames at 30 fps](candidates/phase2b/swing-preview.mp4)
- [Blender validation measurements](candidates/phase2b/animation-validation.json)
- [Babylon validation measurements](candidates/phase2b/babylon-animation-validation.json)
- [Authoring script](scripts/animate_golfer.py), [Blender validator/renderer](scripts/validate_animation.py),
  [Babylon validator](scripts/validate-animations.mjs)

The Phase 2A `.blend` and candidate GLB remain intact. Both runtime GLBs are also
unchanged; the game still renders the original static character. This source
loads the existing Phase 2A rig rather than recreating the character.

## Clips and timing

Actions are baked at 60 fps. Each action begins at Blender frame 1; exported clip
time begins at zero. The intervals below are durations, excluding the duplicate
endpoint sample. Only `Idle` is intended to loop.

| Clip | Duration | Blender frames | Movement |
| --- | ---: | --- | --- |
| `Idle` | 3.000 s | 1–181 | Subtle breathing, torso motion, stationary feet and joined grip; seamless loop |
| `Address` | 0.800 s | 1–49 | Eased settle into the existing address stance |
| `Backswing` | 1.200 s | 1–73 | Coiled pelvis/torso, clavicle lift and raised club, brief anticipation hold |
| `Downswing` | 0.400 s | 1–25 | Accelerating club arc and body uncoiling |
| `Impact` | 0.066667 s | 1–5 | Fast passage through exact ball contact at frame 3 |
| `FollowThrough` | 1.400 s | 1–85 | Quick release into a decelerating finish, weight transfer, delayed trailing heel lift and finish hold |

The exact contact marker is **0.033333 seconds into `Impact`**. The driver face
centre reaches the ball's surface at `(0.86, -0.1566667, 0.0733333)` in Blender
metres. The reference ball has the established source-space radius `0.22 / 3`.
The ball visible in previews is a stationary contact guide, not a ball-flight
animation or physics simulation.

All adjacent clip endpoints match, so the complete sequence can be previewed
without pose jumps. The head watches the contact area in preparation and turns
with the body during the finish. The preview uses the existing driver only.
Other club-specific motions, especially putting, are not authored by this clip set.

## Rig, hands, feet and club orientation

The original 21 bones and `ClubSocket.R` remain. A shared rigid club frame drives
both wrist/hand targets. Analytic two-bone solves keep the upper arms and forearms
at their existing lengths; the hands and glove details follow the shared frame.
The trajectory is kept inside both arm reaches, with measured corrections below
1.6 cm. Clavicles lift with the arms, and upper lateral jacket weights were refined
to follow the clavicles. This changes weights only; original vertices, topology,
normals, proportions and the nine PBR materials are preserved.

Leg solves keep both feet in world space during preparation, backswing, downswing
and impact. The lead foot remains planted throughout the finish. The trailing
foot rotates by 18 degrees about its existing toe contact after impact; the toe
stays fixed. The pelvis shifts toward the lead side by 3.5 cm at the finish.
Controls are baked into bone transforms, so the exported clips need no Blender
constraints, IK solver, drivers or extra control bones at playback time.

The existing right-hand socket retains its rest offset and orientation. The old
static club fitting aligned its grip/face centres but faced the striking plate
away from the ball. The animated source corrects the **reference driver's shaft
roll** by approximately -176.876 degrees, preserving both centres. At impact the
striking face normal is approximately `(0.03487, 0.99669, -0.07338)` in Blender
space, facing the shot direction (+Y). The correction is recorded in the rig
extra `driver_shaft_roll_correction_radians` and the validation report. It must be
accounted for when attaching the separate runtime driver in Phase 2C. Driver
geometry is not embedded in the animated character GLB.

## Validation and visual review

| Check | Result |
| --- | --- |
| Structure | One skin, 21 bones, six logical mesh regions, nine materials, six named clips |
| Original triangles | 11,845 retained |
| Authoring pose samples | 76 combined poses; no nonfinite deformation; maximum tested edge stretch below 1.80 times rest length |
| Actual glove skin | Maximum sampled error below 0.000001 m from the shared grip frame |
| Club/body clearance | No shaft intersections with torso, head or legs at sampled poses; intended hand/arm contact excluded |
| Clip transitions | Continuous bone/mesh endpoints and seamless Idle loop |
| Blender reimport | All six clips and durations preserved; 30 source/reimport pose comparisons, maximum vertex difference below 0.000010 m |
| Reference club | Grip, face centre and striking-face orientation checked at 30 poses |
| Babylon playback | 830 poses, including half-frame interpolation samples; all six clips import and play |
| Babylon hands | Maximum shared-frame drift approximately 0.00201 m; orientation drift below 0.0048 rad |
| Babylon planted soles | Maximum drift below 0.00022 m; minimum sole height remains above 0.0047 m |
| Babylon impact | Face-centre contact error below 0.000001 m |
| Existing regression suite | `npm test`: 208 passed; `npm run lint` and `npm run build`: passed |

Address, maximum backswing, mid-downswing, exact impact and finish were rendered
and reviewed; backswing, impact and finish also have a second camera angle in the
candidate folder. The sleeve forms remain visibly low-poly as in the original
character. The review found no obvious detached gloves, detached body regions,
ground penetration or shaft/body piercing in these views. Validation samples and
ray tests are not a general continuous collision proof; all club heads and game
camera angles still need the integration checks below.

## Reproduce

Run from the repository root; substitute the installed Blender executable on
another OS. Paths inside the scripts resolve relative to the repository.

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/scripts/animate_golfer.py
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/blender/scripts/validate_animation.py -- --video
node tools/blender/scripts/validate-animations.mjs
npm test
npm run lint
npm run build
```

`validate_animation.py -- --skip-render` performs source/reimport checks without
re-rendering; omit `--video` for PNGs only. These commands replace generated
Phase 2B files, so preserve hand-edited actions in a separately named source before
rerunning authoring. Select an action in Blender's Action Editor to edit it; each
action is also retained on a muted NLA track. JSON reports contain the candidate
SHA-256, timing and measured tolerances. No dependencies were installed.

## Phase 2C integration tasks

1. Preserve the skin, skeleton and animation groups in `GolferView`; its current
   static merging path discards the hierarchy and cannot consume this candidate.
2. Attach the separate club to `ClubSocket.R`, including the validated face-roll
   correction and the existing Babylon import-axis correction/presentation scale.
3. Map clips, looping, transitions and interruption/reset behaviour to existing
   gauge and shot events. Keep ball launch authoritative and immediate; seek or
   schedule animation presentation around the contact marker without delaying
   physics or altering the shot gauge.
4. Decide club/power presentation variants, including appropriate putting motion;
   retain all 13 gameplay club descriptors and calculations.
5. Verify ground support on actual slopes, both camera modes, extreme aiming
   directions, character/club clearance and animated bounds in the browser.
6. Check loading failure, disposal, repeated shots and animation interruption.
   Promote an animated asset only after integration approval; preserve the static
   fallback and existing runtime assets until then.

No `GameEngine`, `CameraSystem`, aiming, shot gauge, physics or UI changes were
made for Phase 2B. Nothing was committed or pushed.
