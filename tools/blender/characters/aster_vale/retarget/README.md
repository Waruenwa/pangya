# Aster Vale on the ROI rigs

Open `aster-gold.blend` to inspect the imported swing with the club. Frames
0, 33, 45 and 89 mark setup, top, contact and finish. The game also applies
procedural grip and posture corrections in RoiSwing.js during playback.

The mesh and weights come from the polished gold-trimmed address model in
`public/assets/characters/aster_vale_address_v2.glb`. The fused gloves follow
the hand bones. There are no independent fingers or facial blend shapes on
this mesh. The original design and all input GLBs are retained.

From the repository root, with project dependencies installed, run

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 -P tools/blender/characters/aster_vale/retarget/build.py
node --test game/tests/fullSwingV6.test.js game/tests/roiPresentation.test.js
```

The build overwrites the review blend and both Aster runtime exports.
Save any manual Blender changes separately. Rebuild after changes to
roi_golf.glb or roi_fullswing_v6.glb. The body fitting curves are specific to
these bind poses. The presentation clips in roi_experience.glb are shared
at runtime and can be updated independently.
