This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Guest rooms

Use Node.js 22.13 or newer, run `npm ci` and `npm run dev`, then open the home
page. Choose **เข้าเล่นแบบ Guest** to receive ROI with the standard club bag.
Create a room, choose one of the existing holes, and share the six-character
code or the invite link. Use a separate browser profile or device for each
guest. The host can start with 2–4 players.

Each player plays the same hole on their own ball. The game menu shows finished
scores as players hole out, and the final leaderboard orders players by
strokes. The browser runs shot physics and reports the score for guest testing.
Refreshing before holing out restarts that player's hole from the tee.
The existing single-player game is also available at `/game`.

The guest and room database defaults to `.fairway/rooms.sqlite`. Start one
Next.js service with a persistent, writable directory for shared tests.
Set `FAIRWAY_ROOM_DB` to an absolute path on a persistent volume if needed.
Guest sessions last seven days and rooms expire 24 hours after creation.

## 3D golf practice

Run commands from the repository root (the directory containing `package.json`)
with Node.js 22 or newer on macOS or Windows:

```bash
npm ci
npm run dev
```

Open http://localhost:3000/game. If Next.js reports another dev server is already running,
use the existing server URL shown in the message. Stop its terminal with Ctrl+C before starting another instance.

Click the course to focus the canvas. Hold A/D to aim, drag the mouse to orbit,
and scroll to zoom. Press Space three times: start the unified gauge, lock power,
then catch the returning cursor at the labelled PangYa mark and shoot.
The same bar displays power and timing; a blue marker retains the locked power.
Up/Down switches clubs directly. On the green, PT is selected automatically;
press Up to choose a wedge for a chip. Strokes count on launch.
Before starting the gauge, open **Show shot settings** to adjust top/back and side
spin, or disable wind. Click the course again to restore keyboard focus.
Wait for the ball to stop before the next shot. Reset game returns to the tee
and clears strokes, gauges, aim, and camera state.

### Mobile portrait controls

Open `/game` in iPhone Simulator Safari using `http://localhost:3000/game`.
At viewport widths up to 700 px, the HUD switches to large touch controls and a
portrait camera. Tap **เริ่มตี**, **ล็อกแรง**, then **ตี!** for the three input
phases. Power remains fixed after the second tap. On mobile the timing cursor
holds for 0.3 seconds and then returns from the right over a full sweep, reaching
the PangYa marker 2.7 seconds after power lock at every power level. The bright
pink core is the actual 180 ms PERFECT window; the surrounding area grades
GREAT/GOOD. The larger Shot button activates on finger-down, with a deduplicated
Safari/keyboard click fallback. Desktop retains its classic timing. The timing
profile is frozen during an attempt so resizing cannot change a running gauge. Hold the left/right arrows to aim;
use the club arrows or Auto to change clubs. **Spin** opens a dedicated spin panel. The top-right menu contains sound, reset and developer settings. Short generated audio cues confirm gauge start, power lock and the final timing grade; blocked audio does not block input.

**Preview** flies to the estimated first landing point; **Back to shot** returns
to the saved orbit. Carry and Total are straight-line horizontal distances from
the ball, and Roll Δ is Total minus Carry (it can be negative with backspin).
Preview assumes 100% power and centred timing. Hazards and unavailable estimates
are shown without invented roll distances. **Top** opens the existing overhead
inspection; tap Back to return before shooting. Desktop retains its existing HUD
and keyboard controls. Safe-area padding accommodates the iPhone notch/home bar.

### Course art

`game/course/createCourse.js` refines the existing trees while retaining the
original obstacle positions and colliders. `CourseAppearance.js` supplies branch,
colour and gradient-sky helpers; it adds no buildings or flower placements.
`courseGeometry.js` controls the meadow palette, mowing pattern and shared-height
terrain UVs. `game/scenes/CourseMaterials.js` supplies the grass material.
`GolfScene.js` controls sky, sunlight and shadows. Grass and canopy detail use
mipmapped WebP textures in `public/assets/course`; full-resolution generated source
images are in `tools/art/course`. Sand and putting greens have a separate smooth
material so they do not inherit grass artwork. Existing walls and water retain
their vertex colours. There are no added windmills, castles or flower patches.
The current character is `aster_vale_rebuilt.glb`, a new component-based anime
mesh with actual face, eye, hair, costume and curled-finger geometry. Source,
rigging, atlas bake and playback validation live in
`tools/blender/characters/aster_vale/rebuilt`. The existing driver and gameplay
systems are retained. Six flight clips and three short putting clips use the matching fitting matrix and
runtime transition blending. Previous character files remain available.
Test actual iPhone GPU
performance on a device; desktop emulation checks layout and controls.

### Architecture

- `app/game/page.jsx`: route and metadata.
- `components/game/GameClient.jsx`: client-only route boundary; avoids Emotion/Turbopack style hydration mismatches by loading the game and HUD without SSR.
- `components/game/GameCanvas.jsx`: client-only dynamic engine loading, React lifecycle, Chakra provider, loading/error states.
- `components/game/GameHUD.jsx`: Chakra overlay receiving plain snapshots; pointer input passes through except on interactive controls.
- `components/game/ShotGauge.jsx`: unified bottom-centre power/timing bar, locked-power marker, feedback and aiming/range readout.
- `game/systems/ShotGauge.js`: deterministic gauge coordinate/timing functions.
- `game/systems/ClubRange.js`: cached full-power calm reference distances using the real launch and physics code.
- `game/core/GameEngine.js`: browser adapter for canvas input, render loop, HUD snapshots and resource cleanup.
- `game/core/GolfGame.js`: plain-data game session, simulation scheduling, rules, reset and HUD snapshots; works directly in Node.
- `game/core/mountGame.js`: async engine ownership, cancellation and cleanup across React mounts.
- `game/scenes/GolfScene.js`, `game/entities/GolfBall.js`, `game/systems/CameraSystem.js`: Babylon rendering and camera adapters.
- `game/scenes/GolferView.js`, `game/config/golferVisual.js`: skinned golfer presentation, terrain/aim placement, six golf clips and socket-based club attachment.
- `game/systems/PhysicsSystem.js`: plain-data simulation, gravity, collision, bounce, friction, stop and swept cup capture at low ground speed.
- `game/systems/ShotSystem.js`: three-press state machine, aim, launch velocity and stroke count.
- `game/config/gameConfig.js`: shared simulation, shot and course constants.
- `game/package.json`: declares ES modules for running the shared JavaScript directly in Node.

Physics and shots have no React, Babylon or browser dependencies. Guest rooms share the roster, start state and finished scores through Next.js route handlers.
Simulation uses metres and seconds at 120 fixed steps per second. Frames are capped
at 100 ms to prevent a catch-up spiral; hidden tabs pause simulation. Rendering runs
at the browser frame rate and HUD snapshots publish at most 30 times per second.

### Verification

```bash
npm test
npm run lint
npm run build
```

Tests cover physics, frame-rate independence, cup capture, input state, a complete
two-stroke hole from the tee, reset during flight, and async mount/remount ownership.
Tests use Node's built-in test runner, without extra packages. The no-isolation flag
allows the small suite to run in environments that restrict spawning test workers.

Manual checks: orbit/zoom, hold A/D, shoot with three presses, confirm one stroke,
try Space while moving, wait for another shot, putt into the cup, reset during flight,
resize, and navigate away/back under React Strict Mode. The async import cancellation
guard prevents a stale mount from creating an engine; cleanup disposes the scene,
engine, camera controls, resize observer and event handlers.

The current course includes terrain slopes, obstacle collisions, wind, spin and
per-lie surface physics. The sections below record earlier PR milestones and their
limitations at that time. The cup radius is enlarged for casual practice.
The root layout uses system fonts so builds do not require Google Fonts downloads.

## PR 1.1: rendering stability and visual foundation

### Diagnosis and evidence

- **Camera/orbit conflict:** the former frame update assigned `camera.target = Vector3.Lerp(...)`.
  In the installed Babylon 9.38.1 source, `Cameras/arcRotateCamera.pure.js`'s target setter
  calls `setTarget()`, and `setTarget()` calls `rebuildAnglesAndRadius()` when the target
  changes unless `cloneAlphaBetaRadius` is enabled. Follow therefore recalculated the
  orbit while pointer inertia was also changing it. `CameraSystem` now mutates a stable
  target vector, preserves orbit/zoom while following, and eases back to the next-shot
  angle only on the moving-to-stopped transition. Pointer/wheel input cancels that return.
  The real Babylon camera test asserts target identity and unchanged alpha/beta/radius
  during follow, plus unchanged shot aim.
- **Overlapping ground:** the old fairway boxes were 8 m deep with centres spaced 7 m
  apart. Adjacent boxes overlapped by 1 m at exactly the same top height, 0.008 m.
  Their bottoms also crossed the ground plane. The new course has one continuous mesh,
  with vertex-colour markings for curved fairway, green, tee and sand. Its outer skirt
  shares the perimeter; it is not another underlying plane. Only the cup marking uses
  a deliberate small offset plus material polygon offset. A test computes Babylon
  normals and checks upward winding and `y=0` for every terrain vertex.
- **Fixed-step presentation:** previously rendering read the latest physics position
  directly. `BallPresentation` now interpolates adjacent 120 Hz samples, reuses its
  output object, and never writes into authoritative state. Ball and camera consume
  the same visual position. This introduces at most one physics tick (8.33 ms) of
  presentation latency. Stop, reset and visibility changes clear interpolation history.
- **Loop/lifecycle:** no duplicate loop was found in the original mount path.
  The adapter now retains the exact loop callback and guards active canvas ownership.
  Tests construct the real scene and adapter with Babylon `NullEngine`, reject a second
  engine on the same canvas, then dispose/remount three times. They check zero remaining
  loops, scenes, live shadow-texture references, resize observers and responsive input/resize handlers.
  This is resource regression coverage, not a long-session browser heap/GPU leak profile.
- **Depth and allocation:** clipping is explicitly 0.15–650 m; orbit/zoom limits and
  a post-input ground-clearance clamp prevent underground views. Static transforms and
  materials are frozen. Camera vectors are reused; stationary ball/aim transforms are
  not rewritten. HUD snapshots remain capped at 30 Hz and do not own the scene lifecycle.

### Visual and performance design

`game/course/courseGeometry.js` builds deterministic terrain and markings without DOM
or Babylon dependencies. `createCourse.js` adapts that data into a Babylon mesh and
batches static decorations by material. A `course-visuals` TransformNode provides a
replacement boundary for future original `.glb` asset containers. `GolfScene.js` owns
lights, fog, the cup/flag, aim and ball. No external graphics or dependencies were added.

The scene adds rounded fairway edges, green/fringe, two sand markings, 36 stylized trees,
shrubs, clouds and distant hills. Warm directional light and a cooler hemispheric fill
provide depth. One 1024 px PCF shadow map uses fixed light-space bounds, bias and selected
casters; distant hills/clouds do not cast shadows. Tests cap the scene at 16 meshes and
110,000 triangles, with terrain below 50,000 triangles. Merging reduces draw calls while
retaining one terrain surface. Bunkers are **flat visual markings** with unchanged PR 1
friction in PR 1.1; PR 2 adds surface-specific friction and launch/landing modifiers
without adding depressions. Trees/hills are decorative, with no collisions.

## PR 2: wind, spin, surfaces, putting and replay

### Architecture and units

The existing fixed-step integrator, cup sweep, stop detection and three-press state
machine are extended rather than replaced. The simulation remains JavaScript without
React, DOM or Babylon dependencies. Positions use metres, velocity m/s, acceleration
m/s², time seconds, angles radians. X is world right, Y up, and Z forward. Render-loop
ownership, interpolation, camera and scene assets/quality from PR 1.1 are retained.

- `course/surfaceMetadata.js`: analytic fairway, tee, green and bunker boundaries;
  independent collision-height query returning zero. `courseGeometry.js` uses those
  same functions to keep the existing visual geometry/colours in agreement.
- `systems/TerrainSystem.js`: queries surface ID, physical properties and collision
  height. It does not inspect meshes or material colours. Visual `sand` maps to the
  physical `bunker` ID. The fringe outside the green uses its underlying fairway/rough
  physics; blended visual edges represent a transition around the analytic boundary.
- `systems/WindSystem.js`: immutable ambient wind and optional deterministic seeded
  generation. Reset recreates the configured wind; each launch copies a fixed wind
  vector into ball state. Changing ambient state cannot alter that shot's wind.
- `core/ShotCommand.js`: versioned finite-range command validation, copied/frozen
  command payloads, angle normalization and configurable accuracy feedback bands.
- `ShotSystem`: validates/launches command intent, resolves clubs from actual surface,
  locks settings after the gauge begins, applies lie modifiers and counts strokes.
- `PhysicsSystem`: applies airborne wind/spin, surface-dependent impacts and rolling,
  spin decay, then the existing swept cup capture and stop detection.
- `GolfGame`: owns trusted ball, wind, terrain and shot state. `executeShot(command)`
  supports Node replay. `GameEngine` only adapts input, rendering and HUD snapshots.
- `ShotControls.jsx`: Chakra club/spin/wind controls. Existing HUD/FPS features remain;
  snapshots still publish at most 30 Hz, never at every physics tick. Input handlers
  are canvas-scoped and explicitly ignore editable input targets.

### Arcade physics formulas and tuning

All values below live in `game/config/gameConfig.js`:

- **Wind:** `a_xz = shotWind_xz * wind.coefficient`, applied only while airborne.
  `wind.speed` is m/s; `direction=0` blows toward +Z, `pi/2` toward +X. This is an
  intentionally tunable arcade acceleration, not a full aerodynamic drag solver.
  Defaults: 3 m/s at 60°, coefficient 0.32/s. `enabled=false` yields zero force.
  `seeded=true` uses `seed` and `maxSpeed` to generate a repeatable speed/direction
  outside the tick, without `Math.random()` or wall-clock input.
- **Air spin:** normalized `vertical`/`horizontal` values are limited to ±`spin.max`
  (default ±1). Positive vertical is topspin, negative backspin. Positive horizontal
  curves right of the current velocity. Lateral acceleration is
  `horizontal * sideAir * (v_z, -v_x)`; vertical acceleration adds
  `-vertical * verticalAir * horizontalSpeed`. Gravity is still applied separately.
  Decay is `spin *= exp(-decayRate * dt)`, using `airDecay` or `groundDecay`.
- **Landing:** horizontal velocity retains `surface.landingRetention`. Forward spin
  adds an impulse along the original launch heading; side spin adds a perpendicular
  impulse. Both scale by `min(1, downwardImpactSpeed / maxLandingImpact)`.
  `landingImpulse` and `sideLandingImpulse` tune their strength. Backspin can check
  or reverse a sufficiently slow landing. Vertical rebound is
  `impactSpeed * restitution * surface.restitution`; small rebounds settle.
- **Rolling:** speed loses `rollingFriction * surface.rolling * dt` each tick,
  clamped at zero. Surface is sampled at the new X/Z each tick, so resistance changes
  across boundaries. Stop detection clears velocity and residual spin.
- **Launch:** `(minSpeed + power * (maxSpeed-minSpeed)) * surface.shotPower`.
  Iron uses `loft`; putter uses zero loft, 0.2–6 m/s and zero spin. Putter is available
  on green only; AUTO chooses it there, and IRON remains available for a chip.
- **Accuracy:** heading is `aimAngle + accuracy * accuracySpread`. Signed error in
  [-1,1] produces left/right deviation, with a default maximum 0.18 rad (~10.3°).
  Zero error is straight. PERFECT/GREAT/GOOD/MISS thresholds are 0.05/0.2/0.5/1.
  There is no random aim error. Wind and sidespin can still curve a perfect shot.
- **Cup:** the swept test retains the radius-aware aperture, near-ground height
  requirement and full velocity speed cap (`captureSpeed=3.2 m/s`). Overspeed passes
  are rejected; landing near the pin alone is not a hole completion.

| Surface | Rolling multiplier | Restitution multiplier | Landing velocity retained | Launch multiplier |
| --- | ---: | ---: | ---: | ---: |
| Tee | 1 | 1 | 0.98 | 1 |
| Fairway | 1 | 1 | 0.94 | 1 |
| Rough | 2.8 | 0.5 | 0.60 | 0.8 |
| Green | 0.38 | 0.85 | 0.98 | 1 |
| Bunker | 4.5 | 0.12 | 0.35 | 0.6 |

These are initial balance values, not scientific golf coefficients. Sand remains
flat, with softer impacts, more resistance and weaker exit shots.

### Shot command and replay

```js
import { GolfGame } from './game/core/GolfGame.js';

const game = new GolfGame();
game.executeShot({
  version: 1,
  clubId: 'iron',
  power: 0.6,
  accuracy: -0.04,
  aimAngle: 0.2, // radians, normalized to [-pi, pi]
  spin: { vertical: -0.3, horizontal: 0.1 },
});
while (game.ball.moving) game.advance(1 / 120);
console.log(game.ball, game.snapshot());
```

Only intent is accepted: club, power, accuracy, aim and spin. Client-supplied positions,
velocity or wind are not used. Non-finite or out-of-range commands throw; commands
while a ball is moving/holed or an unavailable putter is requested are rejected.
The future server must own ball/wind/config, enforce turn ownership and command
sequence/rate checks, then execute validated intent; no server is implemented here.

Replay requires the same initial ball state, wind/seed, simulation config and code
version. Automated tests reproduce identical final states at 30/60/144 render FPS
in the tested Node runtime. This does not guarantee bit-identical floating-point
trigonometry across all JS engines. The 100 ms frame cap intentionally drops excessive
wall time after stalls; replay should advance fixed ticks, not use wall-clock time.

### Verification and browser checklist

`npm test` includes the original gameplay/rendering tests plus head/tail/cross/disabled
wind, seeded wind locking, signed side spin, top/back spin, impact transfer, decay,
all five surface types and transitions, lie penalties, club selection, repeated putts,
cup capture/rejection, accuracy feedback, command validation and deterministic replay.
The original full-hole regression now explicitly uses calm wind and green friction.

Before release, manually test default wind and both spin axes over multiple shots;
land on rough/sand and compare the next shot; putt repeatedly on green; verify Space/A/D
focus after using controls; reset during gauge/flight/after completion; and compare FPS
with PR 1.1 on the same machine in production. Browser-to-Node floating-point comparison,
long-duration balance testing, and cross-device GPU performance still need validation.

## PR 2.1: unified shot gauge and aiming HUD

One bottom-centred Chakra bar now represents all three input phases. The public
states remain `IDLE`, `POWER`, `ACCURACY`, `BALL_MOVING`, with `HOLE_COMPLETE` exposed
by the game snapshot. Space starts power, locks it without firing/counting a stroke,
then captures PangYa timing and launches exactly one shot. Settings lock when power
starts. Repeated Space while the ball moves or after hole completion cannot fire.

Power sweeps repeatedly from zero to full and back using the existing fixed-step
triangle function. The selectable power region extends from the labelled PangYa
mark to the right edge. After the second press, the cursor returns continuously
from the selected power position. It reflects at the ends if the player waits;
the blue power marker and locked numeric power do not change during timing.

`gameConfig.gauge` controls presentation coordinates and speed:

- `perfectPosition = 0.16`: normalized position of the PangYa mark in the bar.
- `accuracyWindow = 0.14`: normalized distance representing a full signed error.
- `returnSpeed = 0.7`: bar lengths per simulated second.

Power maps to `perfectPosition + power * (1-perfectPosition)`. Timing error is
`clamp((perfectPosition-cursorPosition)/accuracyWindow, -1, 1)`. On the first return,
pressing early gives negative error (left deviation); late gives positive error
(right deviation); the exact mark gives zero error. PERFECT/GREAT/GOOD/MISS bands
use the same PR 2 thresholds and direction formula. All timing uses fixed simulation
steps, without random or wall-clock input. The old separate `accuracyPeriod` is replaced
by return speed. The helper `timeToPerfect()` is useful for deterministic test drivers.

The white cursor and power fill receive positions on every existing Babylon render
frame through a narrow DOM-ref bridge in `GameCanvas`. React does not animate timing:
it still publishes text, accessible meter values, phase and score at at most 30 Hz.
There is no additional render loop, RAF timer or physics tick. The bridge changes only
two styles; it cannot mutate game state. Locked-power and feedback snapshots use the
same authoritative gauge state that creates the shot command.

The bar shows selected club, full-power **calm reference** distance, current distance
to pin and world aim heading. Reference distance is total travel to rest, simulated
once per immutable config/club with zero wind/spin on a uniform flat tee for iron or
green for putter. It uses `ShotSystem` and `PhysicsSystem`, is cached, and does not
predict a shot through the actual course. Rough/bunker, wind and spin can alter the
actual result; tailwind can exceed the displayed reference. No trajectory assist
or new physics formula was added.

A single flat golden arrow replaces the former aiming line. A/D rotates this arrow
in world space; camera orbit never changes aim. It remains one mesh/draw call and
does not alter course graphics, models, lighting or assets. Spin/wind/club controls
are in a collapsible, scrollable panel; current lie/wind/spin remain in the upper HUD.
The debug overlay moves to the right to avoid covering the shot settings panel.

Version 1 shot commands are unchanged: club, power, signed accuracy, aim in radians
and spin. Raw cursor phase is presentation-only and is not part of replay intent.
Tests compare the exact ball state of a three-press shot against its serialized
command replay, plus gauge state at 30/144 FPS. The 35-test suite also covers reset
in every phase, multiple cursor reflections, locked power, timing feedback, putter
commands/range, actual arrow orientation, and per-frame gauge updates on one loop.

### Combined browser integration checklist for PR 2 + PR 2.1

Browser integration is intentionally deferred for these two PRs. Automated tests,
lint and production build are the validation completed at this stage. Before release:

1. Inspect the unified bar at desktop widths, short windows, browser zoom and different
   DPRs: it should stay bottom-centred, with readable markers and no second gauge.
2. Check all three Space presses: cursor starts, power locks continuously, return crosses
   PangYa, then feedback matches the captured command. Compare perceived timing with
   60/120/144 Hz displays and confirm the fill/cursor do not jump on React updates.
3. Test early/late/perfect at low and full power, reflected cursor passes, repeated Space,
   and Reset during POWER, ACCURACY and flight. No extra stroke should be counted.
4. Hold A/D and orbit independently. Confirm the ground arrow, aim heading and actual
   shot direction agree; the arrow should not flicker or point sideways after rotation.
5. Expand/collapse settings, choose iron/putter, edit spin, toggle wind and refocus the
   canvas. Controls must lock after gauge start and remain usable with FPS overlay on.
6. Play complete holes with head/tail/crosswind and both spin axes; land on rough/sand,
   compare subsequent shots, putt multiple times, and test overspeed cup rejection.
7. Verify green AUTO/PUTTER mode, the lower club reference range, distance readout,
   hole score and full reset. Reference range is not a guarantee for actual conditions.
8. Compare production FPS/memory against PR 1.1, including resizing, hidden tabs and
   repeated navigation/mounts. Profile over longer sessions and compare browser/Node
   replay results for identical inputs, state, config and wind seed.

### Completed local browser integration run

The follow-up integration task exercised `/game` in a separate headed Chromium
148.0.7778.96 process with ephemeral contexts, without connecting to a personal
profile/browser. Network routing allowed only this page and its same-origin framework
assets. `scripts/browser-integration.cjs` is the reproducible harness; it uses an
explicit existing `playwright-core` installation, without adding a project dependency.

The final run passed 18 browser checks, with zero console/page errors. It includes
actual keyboard/button input for all four timing feedback bands, power locking,
A/D/orbit independence, wind/spin effects, per-lie launch penalties, putter capture
and overspeed rejection, Reset in all five states, and three desktop viewport sizes.
Wind direction/terrain/putting cases use controlled initial-state fixtures; those
are identified in the result records, rather than claiming a natural full round.

Tests used a virtual clock for repeatable input timing. FPS used a separate fresh
context with the real clock: 180 frames averaged 59.83 FPS (16.71 ms), P95 28.7 ms,
P99 34.7 ms on Intel Iris Xe / ANGLE D3D11. An instantaneous overlay sample was
47.6 FPS, so the result does not imply constant frame pacing. Automated camera
orbit/follow/return invariants passed. Production-runtime browser performance,
other browsers/GPUs, physical high-refresh displays and long-session profiling
remain untested.

See `artifacts/integration/REPORT.txt`, `browser-results.json`, screenshots and the
post-browser test/lint/build logs. All 35 unit tests, lint and production build passed
again after the final browser run. No game bug requiring a production-code change
was found in this run; initial test-driver synchronization/environment assumptions
were corrected and the suite rerun.

To rerun, provide paths to an already installed Playwright module and Chromium:

```powershell
$env:GOLF_PLAYWRIGHT_MODULE = '<existing playwright-core package directory>'
$env:GOLF_BROWSER_EXECUTABLE = '<existing test Chromium chrome.exe>'
node scripts/browser-integration.cjs
```

### FPS overlay and verification

Open `/game`, then click **FPS OFF** beside Reset to enable the debug overlay; click
**FPS ON** to hide it. It displays actual frame-delta FPS/ms, scene CPU render time,
draw calls, active meshes/triangles, render loop count and fixed physics rate. Samples
publish every 250 ms. CPU time does not measure GPU execution. Performance sampling
is disabled when the overlay is off and discards background-tab intervals.

During an initial Chrome WebGL check, the overlay showed about 60 FPS / 16.6 ms per
frame and one render loop; orbit, new terrain, shadows and the toggle rendered visibly.
This was a short local development-mode observation, not a cross-device benchmark.

Run `npm test`, `npm run lint`, and `npm run build` from the repository root. The tests include
all PR 1 gameplay cases plus interpolation, terrain/physics agreement, orbit/follow
independence, ground clearance, debug counters and repeated real-adapter cleanup.

Manual browser checks still required before release:

1. Drag continuously while a ball flies/bounces/rolls, then watch the smooth return;
   drag during return to confirm user orbit wins. Verify aim stays fixed during orbit.
2. Wheel to both zoom limits and orbit to both elevation limits; inspect terrain/cup
   at grazing angles for flicker on target GPUs and different device pixel ratios.
3. Play full holes with A/D and three Space presses; test Reset mid-flight, putting,
   hole completion, resizing, tab visibility changes and navigation away/back.
4. Compare FPS ON/OFF in production on integrated/mobile GPUs and 60/120/144 Hz displays.
   Take browser memory/heap and GPU-resource profiles over a longer mount/unmount session.

## PR #2.2: environmental collision

The course now shares `game/world/obstacleMetadata.js` between its procedural
visuals and immutable `ObstacleRegistry`: 36 tree trunks, three rocks and one
thin rotated wall. The default straight tee-to-pin path remains clear. Foliage,
shrubs, distant hills and clouds have no colliders.

The pure JavaScript `game/physics/` modules have no Babylon/React dependencies:
`CollisionDetection` computes analytic swept sphere/capsule/box contacts,
`CollisionResponse` applies restitution, Coulomb tangential friction, bounded spin
transfer and penetration correction, and `CollisionSystem` selects the earliest
ground/obstacle contact and consumes the remaining time. Stable ID ordering breaks
simultaneous-contact ties. A swept AABB broad phase skips distant obstacles.
Box sweeps cover faces, rounded edges and corners rather than treating an expanded
AABB as an exact collider. Supported obstacles are static spheres, vertical
capsules and boxes rotated around world Y.

The original 120 Hz runner still integrates gravity/wind/spin once per tick.
CCD sweeps each resulting linear segment, including reflected remainders. Cup
capture tests each actual segment so a wall bounce cannot capture a cup behind it.
At most eight contacts are resolved per tick; exhausting this budget stops the
ball and discards the untested remainder instead of tunnelling. This is an arcade
response with an explicit outgoing kinetic-energy cap, not a rigid-body solver.
Ground remains the existing flat plane; slopes, dynamic obstacles and arbitrary
triangle/GLB colliders are outside this PR. Replay guarantees concern identical
initial state, command, course/config and runtime, not bitwise cross-runtime math.
Club maximum range uses an obstacle-free reference simulation.

Click **Colliders OFF** to enable collision debugging. Cyan/yellow/magenta bounds
identify spheres/capsules/boxes; a white contact point and coral normal accompany
the last object's ID, contact count, coordinates and iteration-limit count. Debug
meshes/materials are created only while enabled and disposed on disable/unmount.
The existing **FPS OFF** toggle also displays CCD CPU milliseconds per render
frame and the enabled collider count. Timing uses an external presentation hook;
no wall clock or random source participates in collision decisions.

`game/tests/collision.test.js` covers direct/glancing/miss/high-speed/overlap cases,
rounded box corners, several contacts in one tick, the iteration cap, energy loss,
putting, cup occlusion, wind/spin replay at different display rates and reset.
Rendering tests check actual Babylon mesh transforms against collider metadata,
debug allocation/disposal, a single render loop and repeated adapter cleanup.

The isolated real Chromium regression suite can include collision fixtures:

```powershell
$env:GOLF_PLAYWRIGHT_MODULE = '<existing playwright-core package directory>'
$env:GOLF_BROWSER_EXECUTABLE = '<existing test Chromium chrome.exe>'
$env:GOLF_COLLISION = '1'
$env:GOLF_ARTIFACT_DIR = 'artifacts/pr2-2'
node scripts/browser-integration.cjs
```

This uses a new ephemeral profile and limits navigation to
`http://localhost:3000/game` plus same-origin framework assets. Collision shots use
real three-Space input from explicitly controlled starting lies; the 2,000 m/s CCD
stress case injects an initial velocity beyond legal shot power. Real FPS/CCD
measurements use a separate context without a virtual clock. Results, screenshots,
limitations and validation logs are in `artifacts/pr2-2/REPORT.txt` and
`browser-results.json`; the PR #2.1 baseline in `artifacts/integration/` is preserved.

## PR #2.3.3 — physical cup

The cup is a real 64-segment opening cut from the shared terrain mesh, with an
inner wall, floor and terrain-following lip. Ball radius 0.22 m and cup radius
0.55 m retain the existing arcade scale; cup depth is 0.95 m. Shared validated
`holeData` drives rendering and pure JavaScript physics. `gameConfig.cup`
controls depth, lip width, flagstick dimensions/enabled state and contact materials.

Cup contacts join the existing ordered CCD solver at 120 Hz. Slow entries fall,
wall/floor contacts dissipate energy, glancing contacts can lip out, and the
flagstick can redirect shots into or away from the cup. A fast ball may still
fall after a real rim/flagstick impact; there is no proximity/speed capture rule.
Completion requires low speed on the bottom for 0.15 simulated seconds. A weak
shot may rest on a supported part of the lip and can be played again.
Ball state and physics versions are 3; shot command version remains 1.

The FPS/collider debug switches expose cup dimensions, state, last contact,
normal, speed and measured CCD cost. Cup debug uses two reusable meshes and is
allocated only while enabled. Rendering still uses one loop and the existing
30 Hz HUD updates.

Run `npm test`, `npm run lint`, and `npm run build`. With the existing Playwright
and browser environment variables shown above, run
`node scripts/hole-browser-integration.cjs`. This launches an isolated temporary
browser profile. Controlled starting lies/velocities/configurations are explicitly
labelled in its report; gauge/aim/reset checks use actual browser input. Evidence
and known approximation limits are in `artifacts/pr2-3-3/REPORT.txt`.

## PR #2.3.4 — water, OB and recovery

The shared `hazardMetadata` defines an elliptical pond in rough at (12, -6),
radii 4/5 m and water level -0.12 m, with a terrain bed/shore. White stakes mark
playable X [-70, 70], Z [-40, 160] m, independently of rendering bounds. Water
and stakes are batched with static course geometry; no new render loop or shader.

Default arcade rules: each failed shot remains counted, adds one penalty stroke,
and returns to the latest shot starting lie. Water is detected by continuous
sphere/ellipse-volume contact including height/radius, so overflight is allowed.
OB applies when the whole ball lands or rolls outside the boundary; touching
the line remains in bounds, and airborne excursions may return before landing.
A larger safety box and fixed-tick shot timeout prevent unlimited escape.

`gameConfig.hazards` selects versioned penalty rule IDs, penalty amounts, recovery
delay, feedback duration, enabled waters and boundary/safety settings. Detection
joins ordered obstacle/cup/ground collision. Exactly-once events and the trusted
pre-launch snapshot live in pure JS rules; ShotSystem remains the stroke counter.
Recovery validates contact and clears motion/spin/collision/cup/gauge transients,
preserves score/settings, restores camera/interpolation and unlocks aiming.
An invalid saved position falls back to the validated course tee.

With calm wind, aiming about 116.3 degrees from the tee and an iron shot around
35% power reaches the pond. A full-power shot aimed 90 degrees reaches OB. After
recovery, play the next shot using the same A/D and three-Space controls.

Physics version is 4; terrain data is version 2 (basin support; version 1 remains
supported). Ball state version 3 and shot command version 1 are retained. Run
`node scripts/hazard-browser-integration.cjs` using the existing test browser
variables above. Its isolated temporary profile uses actual gameplay input and
labels controlled fixtures explicitly. Logs, screenshots, regression suites,
performance evidence and limits are in `artifacts/pr2-3-4/REPORT.txt`.

## PR #2.3.5 — integration and course data

`game/course/courseData.js` is the versioned pure-data entry point for Clover
Meadow. Each hole owns its tee/cup, terrain generator, surface geometry,
obstacles and hazard/boundary rules. `validateCourseData` checks finite JSON,
versions, IDs, dimensions, playable positions and basin/water consistency.
`courseHoleConfig(course, holeId, GAME_CONFIG)` produces the compatible flat
config for both `new GolfGame(config)` and `createGolfScene(engine, config)`.
The GameEngine constructor also accepts this config as its final argument.
No course editor, automatic hole progression or extra course is shipped.

The current physics coefficients and shot command v1 are unchanged. Physics
version 4, ball state version 3 and terrain version 2 remain compatible. An
immutable one-sample terrain cache reuses exact coordinates and retains no
unbounded history; mutable generator inputs are deliberately not cached.
The static sun/course shadow map is refreshed when the only moving caster
(the ball) changes visual position, including reset/recovery. Moving shadows
remain current. Future animated casters/lights must extend this invalidation.

`GolfGame.exportState()` returns a detached, JSON-safe authoritative snapshot
with course/physics versions, ball, shot and hazard state. It is an observation
API, not a client state-import or network protocol. Existing intent validation
continues to discard client positions/scores. Reserved collider IDs and invalid
frame deltas are rejected, and hazard UI data is detached from mutable rules.
Next Activity route reconnection recreates a disposed engine and restores debug
preferences while starting a new local practice session.

Run `npm test`, `npm run lint`, `npm run build`. The integration scripts use the
same external Playwright/browser environment variables documented above:
`integration-calibration.mjs`, `integration-browser.cjs`, `integration-profile.cjs`
and `integration-gpu-diagnostic.cjs`. Artifacts, calibration parity, actual input
tee-to-completion scenarios, lifecycle/JS-heap samples, GPU/pixel checks, limits
and the PR #3 readiness review are in `artifacts/pr2-3-5/`.

## PR #2.3.6 — aim, landing target and cameras

Hold A/D or the existing Left/Right buttons to turn; click a direction button for
the existing 5-degree step. The gold arrow and long dashed terrain guide show the
authoritative aim. The cyan ring shows a simulated **first landing**, before bounce
and rollout; wind and sidespin can put it off the gold direction line. The ring's
size is a visibility aid, not a calculated accuracy/probability area.

Before starting the gauge, the HUD labels the preview **Reference 100% power**.
During POWER it follows the current power, and during ACCURACY it uses locked
power with explicitly assumed centred timing. The final press recomputes from the
actual command, including the timing error. Putts label the simulated **Roll end**;
water/OB entry is labelled separately. Estimates do not guarantee a human shot.

Press **V** or **Target view / V** to inspect the predicted target and nearby
terrain. Press again for the behind-ball view. Aim, power and timing state survive
switching in all gauge phases. Camera orbit/zoom stays independent of aim; a new
aim change smoothly realigns the behind-ball heading. Launch returns to the
existing ball-follow camera, and reset/recovery returns to the normal view.
Camera boom clearance reuses shared analytic terrain and static obstacle colliders;
decorative foliage/clouds have no colliders. There is no arbitrary mesh collision.
If prediction is unavailable, the camera uses the aim direction and distance to
the pin capped by the club reference range; it draws no invented landing ring.

`game/systems/ShotPrediction.js` clones the ball and owns separate ShotSystem,
PhysicsSystem, terrain, CCD, cup and hazard state. It runs the actual fixed-step
launch/flight until first ground/lip/bottom contact, a hazard, or (for putts) rest.
No live physics/rules callbacks run. It returns unavailable after the configured
shot timeout. Idle predictions are cached; changing previews refresh at most 20 Hz.
The original arrow, dashes and ring share one mesh/draw call and one render loop.

PR #3 can supply club-dependent launch speed/power/loft through the existing shot
config and command interface: prediction consumes those same values, and the view
only consumes `{ kind, position, origin, distance, power }`. No club inventory,
selection redesign, new physics formula or command-version change is included.

Run `npm test`, `npm run lint`, `npm run build`. With the existing external
Playwright/browser environment variables, run `node scripts/target-camera-browser.cjs`.
Evidence, comparison tolerance, actual results and limitations are recorded in
`artifacts/pr2-3-6/REPORT.txt`.

## PR #3 — configurable club set (placeholder visuals)

The equipped `standard-mockup-v1` set contains
`1W → 3W → 5W → 3I → 4I → 5I → 6I → 7I → 8I → 9I → PW → SW → PT`.
Press **Up** for a longer club, **Down** for a shorter club, or use the compact
arrow buttons beside the selected club in the gauge. Ends do not wrap. Switching
locks as soon as POWER starts and stays locked through accuracy, flight, hazards
and completion. Editors retain native arrow behavior; orbit stays independent.
The old AUTO/IRON/PUTTER button group is replaced by these controls and **Auto**.

The initial shot and each settled/recovered shot select a suitable club from
distance to pin and the actual contact lie. Recommendation chooses the shortest
flight club whose nominal range reaches the pin, adjusted by the square of the
existing lie speed multiplier (a range estimate, never a new force). It clamps to
1W for long targets and selects PT on actual green contact, even for long putts.
Manual selection persists until the next shot/recovery/reset or clicking Auto;
stable automatic lies are cached instead of reselecting each frame. PT remains
green-only, matching the earlier rules. Up from PT permits a manual wedge/chip.
The course currently has tee/fairway/rough/bunker/green, with no fringe category.

`game/config/clubSet.js` stores versioned immutable descriptors, validates sets and
centralizes nominal metres, mode, launch speed/loft, accuracy scale and visual ID.
The default 7I retains the earlier iron launch; PT retains the existing putt
launch. Woods/other irons/wedges use the same launch calculation and 120-Hz
physics with their own configured speed/loft. Nominal values approximate calm
full-power carry (PT: roll); bounce, rollout, timing, lies, wind and spin alter
actual results. No flight/ground/cup coefficients were retuned.

New gauge shots serialize **v2** intent with `clubSetId` and the selected roster
ID. Validation resolves launch properties from trusted equipped-set data and
ignores client velocity/distance/property claims. Explicit **v1** `iron`/`putter`
intents and their launch configuration remain supported unchanged for previous
replays. Their API aliases exist for compatibility and are not a second UI.
Author alternative sets with `createClubSet()` and pass them through game config;
use a new set ID when changing its replay-relevant properties.

PR #2.3.6 prediction uses that exact same versioned command and launch descriptor.
Switching immediately updates nominal text and reference-power landing/roll
prediction while retaining aim, ball and camera controls. Target view smoothly
tracks the changed area, without resetting camera mode/orbit.

**Preview club mockup** uses the same Azure V02 files as the playable golfer.
The 14 clubs share four models in `public/assets/clubs/v02/` by category.
Woods use `wood.glb`, irons use `iron.glb`, PW and SW use `wedge.glb`, and PT
uses `putter.glb`. The preview reloads only when the category changes.
The golfer caches each model and hides the embedded v6 shaft and head after
the external club is fitted. Full swings follow the animated shaft and
`Club_Face_Point`. The putter follows the original putting socket.
The Wood grip correction is applied in shaft-local coordinates in
`FullSwingGolferView`. These visual changes do not alter shot parameters.
Missing/failed assets show a fallback message and do not block gameplay.

Verification: `npm test`, `npm run lint`, `npm run build`; with the documented
external test-browser environment, `node scripts/clubs-browser.cjs` and
`node scripts/integration-browser.cjs`. Use `GOLF_ARTIFACT_DIR` to keep rerun
artifacts separate. `node scripts/club-calibration.mjs` writes controlled flat
carry/roll/loft measurements. Final results and limitations: `artifacts/pr3/REPORT.txt`.
The completed PR #3.1 HUD milestones and current PR #3.2 status are documented below.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses system fonts and does not fetch fonts during build.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.


## PR #3.1 — classic arcade gameplay HUD

The normal HUD now sits around the edges: compact hole/score at top left,
pin/aim/reference target at top centre, a wind compass at top right, club and
nominal metres at bottom left, the original unified timing gauge across the
bottom centre, and aim/camera buttons at bottom right. The main gauge panel is
about 103 px tall on tested desktop viewports, leaving the centre and lower-left
character area clear. Camera composition and all shot/rule calculations are unchanged.

Wind uses the actual `(x,z)` vector with `atan2(x,z)` on a **WORLD COMPASS**:
+Z up, +X right; direction is where wind blows toward. It intentionally stays fixed
when the camera orbits. This is not a screen-relative arrow. Disabled wind reads
0.0 m/s. All 13 clubs, Auto/Manual, PT, slope, current gauge phase, locked power,
accuracy feedback and predicted landing/roll labels come from existing state.
The timing reference is labelled PERFECT; its underlying gauge coordinate is unchanged.

**Show shot settings** opens the secondary panel for wind/spin, FPS, colliders and
optional club preview. Reset remains accessible when the panel is closed.
Developer telemetry appears separately at the left while enabled, with a scroll
limit, so it does not cover the settings buttons. Next's development badge is
disabled because it covered the playable club controls; compile/runtime errors
and the explicit game debug tools remain available.

Original blue/white/gold CSS uses the `fgHud-` prefix. The existing generic
Tailwind Turbopack CSS rule strips CSS-module exports, so these scoped names use
the established global CSS pipeline without changing the loader. No third-party
art, logo, new dependency, character or animation was added. Responsive layouts
were checked at 1280x720, 1440x900, 1920x1080 and 640x640; physical mobile devices
remained untested at this milestone. PR #3.2 adds the static character integration
and its bounds checks, described below.

Run `node scripts/hud-browser.cjs` with the documented external Playwright/browser
environment to reproduce visual/wind checks. Source references actually inspected,
all screenshots, tests, limitations and readiness: `artifacts/pr3-1/REPORT.txt`.


## PR #3.1.1 — dial HUD and finite shot attempts

Normal HUD cards are replaced by a circular club dial joined to a 14 px chrome
hit bar, a circular wind instrument, floating top information and minimal corner
controls. Pink marks the configured GOOD-or-better accuracy span, white marks the
perfect reference, and the grey/brown region distinguishes bad impact. Power and
phase labels reflect live state; PT uses the same truthful three-click rules with
a distinct putting tint. Settings/debug/optional preview remain secondary.

The first Space starts a SINGLE power sweep: out to maximum at 1.2 s, then back
to the start at 2.4 s with the current config. Missing the second press returns
IDLE/READY with POWER CANCELED, no launch/stroke, preserving aim/club/spin. Locking
power starts one impact return at the original rate (0.7 normalized units/s).
Missing the third press returns READY at the left endpoint (coordinate 0) with
IMPACT CANCELED and no launch/stroke. A clicked bad impact still uses the unchanged
MISS command/physics and counts exactly one launched stroke. Focus loss or tab
visibility change cancels only active, uncommitted gauges; flight remains intact.
Settlement resets gauge power/cursor to their starting state while retaining the
last committed result. The browser adapter still ignores repeat keydown events.

No timing coefficients, accuracy normalization, launch formulas, club properties,
physics, scoring or v1/v2 validation changed. Cancels create no shot intent; existing
serialized commands replay identically. Raw key-event recordings relying on the
old repeated sweeps intentionally have different behavior after their first
expired attempt. READY is the UI name for existing IDLE, not a new protocol state.
The original PC guide describes two-click putting; this project deliberately
retains its established three-click PT system as required, rather than adding
incompatible putting rules.

Reference URLs, before/after screenshots, exact finite boundaries and executed
checks: artifacts/pr3-1-1/REPORT.txt. Run scripts/gauge-lifecycle-browser.cjs using
the existing external browser environment for cancellation/retry/visual coverage.


## PR #3.1.2 — world targeting and classic Top View

Status correction: technical tests passed, but the user rejected this aiming UX.
Visual fidelity was not accepted; PR #3.1.3 below replaces its presentation.

Normal view uses a green reference beam/ring, with a separate cyan predicted
contact estimate when it differs. Top View frames ball, reference, contact and
pin, with a thin terrain line and distance captions. V or 0 toggles views;
right-drag pans Top View, left-drag orbits, wheel zooms. Camera controls preserve
aim, club and shot state. A/D, UP/DOWN, Auto and finite three-click gauge remain.

Actual reference comparison, three-size browser captures, regression results and
character-integration limits: artifacts/pr3-1-2/REPORT.txt. New visual suite:
scripts/classic-target-browser.cjs (same GOLF_PLAYWRIGHT_MODULE,
GOLF_BROWSER_EXECUTABLE and GOLF_ARTIFACT_DIR conventions as existing suites).


## PR #3.1.3 — aiming UX correction

A continuous green guide now starts at the ball. The reference has one green
range numeral; cyan marks the predicted contact, while pin distance stays in the
compact HUD (coral pin label when visible in Top View). Debug-style REF/LAND
wording and the visible WORLD aim row were removed from shot preparation.

V / 0 opens a close landing inspection, rather than automatically fitting the
whole hole. Short shots retain the ball and local path; long shots focus the
landing patch, with the guide entering from the ball outside the window.
Left/right arrows pan; Shift+up/down zoom. Unmodified up/down still select clubs.
Mouse inspection remains available. Aim changes refocus the new target; return
and reset clear manual-camera state. No character or simulation changes.

Reference comparisons, actual captures and verification: artifacts/pr3-1-3/REPORT.txt.
Browser visual flow: scripts/aiming-fidelity-browser.cjs, using the existing
GOLF_PLAYWRIGHT_MODULE / GOLF_BROWSER_EXECUTABLE / GOLF_ARTIFACT_DIR conventions.

## PR #3.2 — static golfer and portable asset baseline

The existing anime-style male golfer uses `public/assets/characters/golfer_male_01.glb`
and the separate Azure Comet club uses `public/assets/clubs/driver_01.glb`. Both GLBs
are self-contained, with embedded geometry/material data and no external texture
or buffer paths. Blender is not required to run the game or `npm test`.

`GolferView` batches the character's six logical mesh regions into nine material
meshes and the club into eight. It applies the configured presentation scale and
glTF import-axis correction, aligns the ball and grip anchors, rotates with aim,
and tilts to the terrain normal. Behind-ball preparation framing raises the camera
target to include the golfer. The pose stays at the shot origin during flight and
repositions at the next settled lie. Top View currently hides the golfer.
Assets remain optional at runtime: load failure shows a warning and play continues.

This is a static address pose: the character has no skin, skeleton or animation
clips, and batching currently discards its imported hierarchy. Rigging, a hand-bone
attachment, idle/address/backswing/downswing/impact/follow-through animation,
independent foot placement and final camera/occlusion checks remain for Phase 2.
The Windows export log records `golfer_male_01.blend`, but that original source and
its authoring scripts remain missing. Preserve the working
GLBs and recover the original sources before authoring work where possible.

Phase 2A now provides a separate recovered authoring source and a validated rigged
candidate under [`tools/blender/`](tools/blender/README.md). It preserves the existing
design and includes a humanoid skeleton and right-hand club socket, with no
animation clips. The game continues to use the original static GLB; the rigged
candidate is not yet integrated into `GolferView`.

Phase 2B adds six authored clips (`Idle`, `Address`, `Backswing`, `Downswing`,
`Impact`, `FollowThrough`) in a separate animated source/candidate, with baked
two-hand grip and planted-foot control. See the [animation report](tools/blender/ANIMATION_REPORT.md)
for durations, preview, validation and Phase 2C integration tasks. Runtime assets,
gameplay systems and the current static rendering path are unchanged.

### Asset verification on macOS and Windows

`npm test` verifies reviewed SHA-256 hashes, byte lengths, GLB headers and embedded
dependencies using repository-relative file URLs in `scripts/lib/runtime-assets.mjs`.
Existing Babylon NullEngine tests import both actual GLBs and check materials,
club proportions, attachment/ball alignment, sampled ground contact, all 13 clubs,
shot integration and disposal. Intentional future asset changes require review
and an explicit baseline update; missing or altered runtime files fail verification.

Optional Blender export comparisons are separate from the normal test suite:

```bash
npm run verify:blender
npm run verify:blender -- "path/to/blender/output"
```

Without an argument, the command checks `tools/blender/output` inside this repository
and reports SKIP if it is absent, after verifying runtime integrity. With an explicit
directory (relative or absolute), both `golfer_male_01.glb` and `driver_01.glb` must
exist and match the runtime bytes exactly; missing files or mismatches fail. Paths
with spaces must be quoted on either OS. Matching `.blend` source files in that
directory are reported when present; this does not validate their rig or contents.
No sibling directory or machine-specific Windows path is required.

### macOS build and browser baseline

Run `npm test`, `npm run lint` and `npm run build` from the repository root.
Next.js 16.4.6 uses Turbopack by default. Its CSS loader evaluation starts a local
worker and binds a loopback port. A panic mentioning `creating new process`,
`binding to a port` and `Operation not permitted` indicates an environment permission
failure before CSS processing; it is not evidence that `GameplayHUD.css` is invalid.
Run the same build in a terminal permitted to start local workers and keep any
panic log for diagnosis. Turbopack's persistent cache can retain the failed result:
if the error repeats after permissions are corrected, stop active Next.js processes,
move the generated `.next` directory to a temporary backup, and rebuild with those
permissions. The Phase 1 macOS ARM64 baseline passed all 208 tests, lint and the
production build after this cache reset; no source or bundler configuration fix
was required. Windows execution has not been repeated in this session.
An HTTP smoke check of the macOS production server also returned 200 for `/game`
and both GLB URLs, with served asset bytes matching the reviewed files. This
checks routing and asset delivery; it does not verify browser rendering or stance.

Browser suites require an externally supplied Playwright installation via
`GOLF_PLAYWRIGHT_MODULE`, an optional `GOLF_BROWSER_EXECUTABLE`, and a running
`http://localhost:3000/game`. Use a fresh `GOLF_ARTIFACT_DIR` when rerunning
`scripts/golfer-browser.cjs` so historical Windows evidence is preserved. These
scripts do not install a browser automatically. Saved `artifacts/pr3-2` captures
are historical evidence, not proof of a current macOS browser pass; the saved
real-gameplay report includes a shot-state failure that still needs reproduction.

Latest camera/putting fix evidence: [native Safari follow-up](artifacts/uat-fixes/results.md).
