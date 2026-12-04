# PR #3.2 Phase 2C — Aster Vale runtime integration

Status: implemented and tested in the local game. The validated Aster Vale character is now the default visual. The original static golfer remains an automatic fallback. No commits or pushes were made.

## Asset verification

The runtime file `public/assets/characters/aster_vale_animated.glb` is byte-identical to `aster-animated.candidate.glb`, SHA-256 `503d7e7785f57ce1e072ffe02fb7b6a797eaf20a6d25fabf7541a590deb97f82`. The source `aster-animated.blend` remains unchanged (SHA-256 `5e9e555e10751c3ef1eff82d4288fb6bcf65e09cf61546a6be626d76b3a73895`). The completed Blender and Babylon animation validation reports were inspected, and the candidate's Babylon authoring validator was executed again before integration.

The asset contains one skin, 21 bones, 10,424 triangles, one textured PBR material and all six named clips. The right-hand `ClubSocket.R` retains its parent `hand.R`. Runtime tests verify clip durations, skin hierarchy, source bytes and the validated driver fitting. No skinned meshes are merged; only the separate static club and classic fallback use material batching.

The classic golfer and driver retain their original reviewed hashes:

- Golfer: `28eeb3148e97b54ef1a726371dad41fa13b3cc15d9a8db66dd562695471c31dd`.
- Driver: `30a9cb8d54da12596c5282abd6391ecbf0e2ffea03c09f4bc05e0cfff46b3b86`.

The original downloaded model, refined sources/exports and Phase 2B sources/exports also retain the protected hashes recorded by the authoring pipeline. No Blender source was overwritten or recreated.

## Runtime behavior

`GolferView` preserves the imported glTF root, skeleton, inverse-bind matrices, textures and animation targets. Conservative swing bounds avoid a CPU skinning pass every frame solely for culling. The character remains hidden until its initial pose and club setup complete, preventing a brief relaxed-bind-pose flash during loading.

The driver is parented to the imported right-hand socket. The complete validated fitting matrix, including shaft roll, is converted from Blender into Babylon's imported handedness and then into the socket's local frame. The local fitting is cached so later club selections cannot refit against an already-posed wrist. Tests verify grip attachment and exact contact-surface positioning at six aim headings.

`GolferAnimation` advances paused animation groups through the existing render loop. It does not own timers, emit shot events, alter a ball, or register collision shapes. Sequence:

| Gameplay stage | Character presentation |
| --- | --- |
| IDLE | Loop `Idle` |
| POWER | `Address`, then `Backswing`, holding the top if preparation lasts longer |
| ACCURACY | Complete remaining preparation and time `Downswing` toward the existing perfect cursor time |
| Accepted authoritative launch | Seek `Impact` synchronously to its validated contact marker, 0.033333 s into the clip |
| After launch | Finish `Impact`, then `FollowThrough`; hold the finish while the ball is moving |
| Settled ball | Reposition at the next lie and blend back to `Idle` |

The launch callback remains inside the original accepted-shot path, before `ShotSystem` assigns moving state. There is no scheduled launch, input delay, duplicated command, changed power/accuracy formula, or ball-physics change. Very early/off-centre input still launches immediately; the character is corrected to contact rather than delaying gameplay to complete its preparation. This can make unusually rapid three-click shots visually abrupt.

The actor's origin and heading freeze at launch. Aim rotates the complete character/club presentation. A second short shot can interrupt an unfinished follow-through and capture its new lie immediately. Cancellation, reset, focus loss, visibility changes, recovery and late asset imports are handled without replaying a launch. Slow imports catch up to the current follow-through while retaining the recorded shot origin.

The existing terrain-tangent stance and ball anchor are preserved. Feet stay planted in the authored swing through impact; trailing-toe pivot and lead-side weight transfer remain baked into follow-through. There is no new runtime IK solver or gameplay collision object.

## Camera, HUD and performance

The existing behind-ball camera preparation lift and framing remain in use; `CameraSystem.js` was inspected and needed no changes. Framing was checked at 1280×720, 1440×900 and 1920×1080, including top-of-backswing and follow-through renders. Top View preserves the existing behavior of hiding the golfer to keep the aiming/landing view unobstructed; switching back restores it. Launch restores behind-ball mode.

The HUD, Power Gauge and all 13 club descriptors/calculations are unchanged. Club cycling and green putting still reuse the same loaded resources. The existing Azure Comet placeholder driver remains the visual for all club descriptors; dedicated putter/iron models and motions were not created.

The main scene uses 27 mesh nodes, versus 34 with the prior batched static golfer: one skin plus its import root and eight static club batches. There is one render loop, one skeleton, six animation groups and two asset requests in normal play. Dynamic poses invalidate the cached shadow map; hidden Top View does not continually invalidate it for the golfer. Disposal releases meshes, skeletons, groups, textures and the render loop; asynchronous late containers are also released.

A short real-time headless Chrome sample measured approximately 62.5 fps, 0.708 ms average CPU scene-render instrumentation time, and 46 draw calls including shadows. This is a local observation, not a device-wide performance guarantee. The unchanged validated GLB is 12,152,532 bytes and retains its 4K atlas; low-bandwidth/mobile optimization remains future work.

## Executed verification

- `npm test`: **219 passed, 0 failed**. Includes original gameplay regressions plus actual-GLB integration coverage, a 600-step exact authoritative-state/trajectory comparison with and without the presentation, short-putt re-entry before follow-through ends, late imports, fallback failures and cleanup.
- `npm run lint`: **PASS**.
- `npm run build`: **PASS**, Next.js 16.4.6.
- Chrome 158.0.8127.91, actual WebGL game: **9 check groups passed**, zero unexpected console errors, zero page exceptions. Checks cover initial load/texture readiness, framing, real aim input, all six phases, immediate launch, next-lie placement, repeated/early shots, reset/focus cancellation, both camera modes, sloped fixtures, 13-club keyboard selection, performance/resource stability, disposal and missing/corrupt assets.
- Deliberate missing/corrupt model fixtures show the classic golfer once, with a nonblocking warning; a missing club remains playable. These expected HTTP/asset errors are recorded separately from normal gameplay errors.
- `git diff --check`: **PASS**.

Measured low-foot samples on the nonflat fixture at `(-10, 25)` ranged from -0.0354 to 0.0665 m relative to local terrain. The green fixture at `(0, 65)` ranged from 0.0378 to 0.1158 m. Samples include vertices within 3 cm of source ground, not only minimum sole points. Terrain curvature is approximated by a rigid stance frame; small penetration/clearance remains and is not presented as exact per-foot terrain IK.

Evidence is in `artifacts/pr3-2/phase2c/`:

- `browser-results.json` and `validation/runtime-validation.json`.
- `validation/npm-test.log`, `npm-lint.log`, `npm-build.log`, `browser.log`.
- `initial-1440.png`, `framing-*.png`, `aim-rotation.png`.
- `address.png`, `backswing.png`, `backswing-top.png`, `downswing.png`, `follow-through.png`, `follow-through-finish.png`, `next-lie.png`.
- `top-view.png`, `terrain-25.png`, `terrain-65.png`.
- `missing-aster.png`, `corrupt-aster.png`, `missing-club.png`.

## Remaining visual limitations

- The validated source's fused fingers, angular wrists, localized sleeve/glove stretching and projected texture seams remain. The two-hand swing frames are retained, but there is no independently articulated finger wrap.
- All clubs currently use the existing driver placeholder and the supplied six driver-swing clips. Putting and club/power-specific swing styles need separately authored assets; calculations and putting physics already work unchanged.
- Rapid early/off-centre clicks may require a visible correction to contact. Ball-launch authority takes priority over completing a cinematic wind-up.
- Root placement follows terrain with a rigid stance frame, rather than independent terrain IK. Strong curvature/steep slopes can produce small foot gaps or penetration. Nearby course walls/trees can occlude or intersect the avatar's fixed stance; no physics geometry or unrelated camera architecture was changed to hide those cases.
- No universal continuous self-collision/club-head collision proof or mobile-device performance certification is claimed. The supplied source's art-polish limits are still visible in close-up.

The integration is functional and validated for the tested local gameplay flows. Further art/terrain/club-specific polish should remain separate from physics and shot timing.

## Files changed in this integration

- `public/assets/characters/aster_vale_animated.glb`
- `game/config/asterAnimation.js`
- `game/config/golferVisual.js`
- `game/scenes/GolferAnimation.js`
- `game/scenes/GolferView.js`
- `game/core/GameEngine.js`
- `game/tests/asterRuntime.test.js`
- `game/tests/golfer.test.js`
- `scripts/aster-runtime-browser.cjs`
- `tools/blender/characters/aster_vale/animation/PHASE2C_REPORT.md`

The artifact directory is newly generated evidence. Existing unrelated workspace edits to the root README, club tests and package configuration were preserved.

## Reproduce browser checks

Start the app locally with `npm run dev` and point the existing local Playwright installation at Chrome:

```sh
GOLF_PLAYWRIGHT_MODULE=/path/to/playwright \
GOLF_BROWSER_EXECUTABLE=/path/to/chrome \
node scripts/aster-runtime-browser.cjs
```

`GOLF_TEST_ORIGIN` defaults to `http://localhost:3000`; `GOLF_ARTIFACT_DIR` can override the evidence directory. The script uses isolated failure/terrain fixtures as labeled in the results and does not change production assets or physics.
