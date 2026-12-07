# Forward golf address on the existing character

This source extends the original arm mesh from the shoulders (with a spatial
mask that protects the torso and legs), updates the matching bind bones and heat
weights, uses a 38-degree upper-body hip hinge, and places the shared grip lower
and further forward. The original texture artwork, face, outfit and club asset
are retained. The hand silhouettes are reduced in the downstream polish pass.

`build_address.py` reuses the established animation authoring pipeline and writes
only this directory. `heat_weights.py` updates the hand region for the new arm
lengths. `validate_babylon.mjs` checks sampled grip/skin/feet, clip transitions and
exact impact contact. Run the address build before the downstream polish build.
The runtime uses the polished export as `aster_vale_address_v2.glb` with its
matching fitting matrix. Previous sources and runtime models remain available.
