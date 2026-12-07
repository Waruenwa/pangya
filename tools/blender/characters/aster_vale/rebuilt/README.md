# Rebuilt anime golfer

This is a fresh component-based character mesh. `build_mesh.py` creates head,
eyelids, eyes, brows, ears, pointed brown hair locks, a short-sleeved cobalt and
ivory jacket, bare arms, closed five-finger gloves, striped white trousers and
sneakers. It reuses local procedural construction helpers but never imports the
previous character geometry or projects its artwork onto the new mesh.

`rebuilt-source.blend` retains named editable components and a joined export mesh.
An unlit diffuse-colour bake produces a packed 2K atlas; lighting is not baked.
The runtime mesh uses one material and fewer than 25,000 triangles.

`build_rig.py` adapts the established golf authoring pipeline to the new anatomy,
component-restricted weights and shoulder-width stance. It retains the 21-joint
interface and six golf clips, sampled at 240 Hz to limit in-between-frame grip
error. The existing driver is an unchanged reference asset, fitted to the new
shared grip and validated contact point. Character and club stay separate.

Run from repository root in order:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python tools/blender/characters/aster_vale/rebuilt/build_mesh.py
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 --python tools/blender/characters/aster_vale/rebuilt/build_rig.py
node tools/blender/characters/aster_vale/rebuilt/validate_babylon.mjs
```

`mesh-build.json` records the new geometry. `animation-build.json` records poses,
fitting and the candidate hash. `babylon-validation.json` checks actual exported
playback, skin weights, planted feet, grip offsets and impact contact. Runtime
regression tests check the copied export and gameplay integration separately.
The game loads `public/assets/characters/aster_vale_rebuilt.glb`; previous assets
and their authoring files are retained. `render_poses.py` renders Blender pose
previews, while `scripts/swing-browser.cjs` captures the actual game on a mobile
viewport and exercises touch shots and desktop controls.

## Putting follow-up

Run `build_putting.py` after `build_rig.py`, then `validate_babylon.mjs`. The
follow-up opens the preserved six-clip Blender source and appends three planted
putting actions to the exported GLB. It generates `public/assets/clubs/putter_01.glb`
from the existing shaft/grip and sockets with a separate blade. It updates the
runtime animation hash, clip durations, integration contract and copied GLB.
Original driver bytes and the six-clip authoring `.blend` remain unchanged.
The exported runtime now has nine clips; the flight animation remains separate
from the short putting controller.
