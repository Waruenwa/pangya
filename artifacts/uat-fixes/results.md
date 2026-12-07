# Fix verification — 2026-12-07

This follow-up resolves the two visual failures recorded in the first native
[iPhone UAT](../mobile-presentation/iphone-uat.md), in the same PR.

## Foreground foliage

A material cutaway opens a corridor from the camera to its target in shot view.
It affects leaves, branches, shrubs and trunks inside that corridor only. It
retains course batching, original collision shapes, terrain and shadows. Top and
landing inspection views disable the cutaway. It does not move trees or the ball.

Controlled Chromium visual regression:

- `canopy-before.png`: the foreground canopy obscures the golfer.
- `canopy-after.png`: the same camera and ball position show the golfer through
  the cutaway, while the distant trees remain visible.
- Serialized gameplay state before and after the cutaway is identical.
- No shader compilation or browser runtime errors were observed.

These screenshots use explicit test placement and pose selection. Their HUD is
not refreshed to represent an actual played shot; they are not native Safari UAT.

## Putting

The runtime character retains the six original flight clips and adds three
baked putting clips: PuttBackswing, PuttImpact and PuttFollowThrough. The short
pendulum stroke holds the torso and feet, solves both arms against a shared grip,
and keeps the hands below the chest. The original driver remains unchanged;
the putter reuses its shaft/grip and sockets with a new steel blade head.
The launch records the selected stroke type so moving onto the green during a
flight does not switch that flight's follow-through to a putting pose.

`putt-address.png` and `putt-follow-through.png` are controlled render checks of
the blade and short stroke. Babylon playback validation checks all nine clips,
including hand-frame consistency, planted feet, skinning and flight contact.
A runtime regression checks putter face contact, short arc, hand height and feet,
and verifies that presentation does not modify gameplay state.

## Native Safari follow-up

Device: iPhone 17 / iOS 27.0 Simulator in Device Hub on macOS. Used native pointer
input at localhost; no injected ball, gauge, pose or shot state.

Played from tee to **Hole complete, 5 strokes, Par 3**:

1. 7I, 43% power, MISS, counter 1.
2. 9I, 65% power, GREAT, counter 2.
3. SW, 39% power, GREAT, counter 3.
4. SW short approach, 22% power, GREAT, counter 4; ball stopped on green 5.7 m
   to pin and PT was selected automatically.
5. PT, 97% power, PangYa PERFECT, counter 5; ball entered the cup and completion
   appeared. The visible blade and low putting follow-through replaced the full
   overhead driver swing.

Foreground foliage was visibly cut away during play. No foliage obscured the
next stationary shot in this run. The exact former 18.5 m landing was not
recreated; the controlled regression independently covers an occluded tree view.
One transient close rock/low-camera view occurred during the first flight; this
change targets foliage, and does not claim to solve every possible camera view.
The simulator was left at Hole complete for review.

## Checks

- 240 unit/integration tests passed, zero failures.
- ESLint and production build passed.
- Nine-clip Babylon asset playback validation passed.
- Controlled browser cutaway/putter regression passed without shader errors.
- A concurrent mobile browser run timed out capturing a screenshot while the
  build/tests and simulator were active; its fresh rerun is recorded below.

Physical-device performance and audio audibility remain unverified. Character
art quality and per-slot cosmetic assets are still separate open review gates.
