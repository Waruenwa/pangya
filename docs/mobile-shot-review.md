# Mobile shot presentation — draft review

The touch shooting flow now has a portrait layout, a dedicated spin sheet and
short audio cues for start, power lock and shot timing. Desktop keeps its
existing layout and classic timing. Review the real in-game captures in
`artifacts/mobile-presentation` and the native Safari results in `results.json`.

## Character art remains open

The available reconstructed and procedural Aster models are technical prototypes.
None meets the requested reference quality. The current GLB is still the existing
rebuilt prototype; this presentation pass does not claim to replace it with a
finished production character. A new base character has not been selected.

The visible gaps are the head/neck silhouette, sparse hair locks, flat costume
surfaces, face readability in shot view and natural shoulder/hand deformation.
Changing the HUD or sunlight cannot repair those geometry and texture problems.
The existing validation proves grip/contact and playback correctness, not art quality.

For a production replacement, retain the brown-haired male golfer identity and
blue/ivory outfit from the reference. Author and review the face, hair and outfit
at real mobile shot-view scale before baking and retargeting the six golf clips.
The existing driver remains a separate asset attached at the hand socket.

Future cosmetic support needs a shared body/rig with named head, hair, upper,
lower, glove and shoe attachment/mesh slots, body hiding masks to prevent clothing
clipping, and a stable club socket. The current single atlas/full-body runtime
mesh does **not** implement interchangeable clothing slots. No wardrobe,
purchase flow or ownership backend is included here.

## Review gates

- [x] Three native touch activations register exactly one shot in Safari Simulator.
- [x] Power lock and manual PangYa timing remain distinct.
- [x] Preview, return, club switching, spin and desktop Space pass browser checks.
- [x] Unit tests, lint and production build pass.
- [ ] Production-quality character accepted from actual in-game shot view.
- [ ] Preview of the accepted character swinging, including both hands and feet.
- [x] Foreground foliage cutaway verified in an occluded render case and native play; see follow-up limits.
- [x] Putting uses a short stroke and blade putter; native Safari hole completion verified.
- [ ] Physical iPhone performance, audio audibility and sustained play verified.

Keep this PR in draft until the open visual gates have been resolved.

The follow-up [native iPhone UAT](../artifacts/mobile-presentation/iphone-uat.md)
played four consecutive shots through automatic putting and reproduced the
canopy and putting-animation failures.

The [fix verification](../artifacts/uat-fixes/results.md) records the cutaway,
three new putting clips, blade asset and native five-stroke hole completion.
