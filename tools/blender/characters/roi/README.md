# ROI golf prototype

`roi-golf.blend` retains ROI's original skin, facial shape keys, textures and
articulated skeleton. `roi-golf.glb` is the browser export, also installed as
`public/assets/characters/roi_golf.glb`. The input `~/Desktop/ROI.vrm` is read
without modification. CCC is not part of this prototype.

The four review milestones are address, backswing, impact and follow-through.
The runtime uses the existing nine flight/putting clips to connect those poses
to the game's shot clock. Motion is adapted from this project's existing Aster
actions; it has not been traced from, or extracted from, Pangya footage.

Build with Blender 5.3:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
  --python tools/blender/characters/roi/build_roi.py -- /Users/phanyasujaree/Desktop/ROI.vrm
```

The character and club remain separate. The runtime first applies the address
animation before fitting the club: imported VRM bind axes differ from animated
socket axes. `roiRuntime.test.js` checks the skin, four milestones, impact at
multiple aim angles, gameplay state and disposal. `scripts/roi-browser.cjs`
captures mobile GPU previews and performs a touch shot; pass the same
`GOLF_PLAYWRIGHT_MODULE` and `GOLF_BROWSER_EXECUTABLE` environment variables as
the other browser checks. Evidence is in `artifacts/roi`.

This first version uses standard glTF materials with the original base maps.
MToon outlines, spring-bone hair/cloth simulation and expressive facial animation
are not included. The full original geometry is retained for the first review;
mobile geometry/material optimization remains a later pass.
