# Aster Vale reference candidate

Created locally with Blender 5.3.0 from `tmpso715sfp.glb`, using `tooop.png`. No external paid or AI image services were used.

## Diagnosis and corrections

The input has 8,706 vertices, 10,424 triangles, one material and two embedded 1K JPEG images. The mesh normals agree with outward geometric normals (median dot product 0.99986; no opposed vertex normals). Inverted normals were not the cause. Controlled original-versus-disabled normal-map renders reveal strong generated normal detail causing blotchy shading across the face. The original texture also blurs the eyes and mouth; 666 faces originally used flat shading.

- Reduced generated normal-map strength from 1.0 to 0.12, keeping the original normal texture.
- Enabled smooth shading and averaged normals across coincident UV-seam vertices without welding, adding faces or deleting geometry.
- Reprojected the reference onto visible front surfaces with depth checking, a foreground silhouette mask, and an angle-based blend into the existing side/back textures. This restores the reference eyes, eyebrows, nose, smile, skin tone, brown hair strands, blue/white panels, gold piping, crest, belt and shoe motifs.
- Created a 4K color atlas with 12-pixel gutter extension for filtering. Outside the projected region, it contains the upsampled original atlas; upsampling does not create missing side/back detail.
- Widened the head by up to 5.5%, with a continuous blend into the neck. The existing body proportions were already close and were retained to avoid unsupported changes.
- Used nonmetallic PBR, roughness 0.7, soft studio lights and AgX. No emission or unlit material is used to hide shading defects.

## Deliverables

- `aster-reference.blend`: editable mesh, packed material textures, packed reference guide, studio lights and camera.
- `aster-reference.candidate.glb`: separate self-contained candidate, character mesh only.
- `aster-reference-basecolor.png`: editable 4K color atlas.
- `aster-reference-front.png`, `aster-reference-three-quarter.png`, `aster-reference-side.png`, `aster-reference-face.png`: rendered candidate previews.
- `sf3d-before-front.png`, `sf3d-diagnostic-face-original.png`, `sf3d-diagnostic-face-no-normal.png`: original-model diagnostic renders.
- `aster-reference-comparison.png`: reference, original and candidate, left to right.
- `aster-reference-reimport-front.png`: render of the actual reimported export.
- `improve_reference.py`, `validate_reference.py`, `validate_reference.mjs`: reproducible local build and checks.
- `aster-reference-build.json`, `aster-reference-blender-validation.json`, `aster-reference-babylon-validation.json` and corresponding logs: machine-readable results.

## Limits

This is a reference-projected improvement to an existing coarse reconstruction, not a rebuilt production character. Eyes, smile, hair strands and clothing trim are painted surface detail rather than independent eye meshes, hair locks or modeled embroidery. The head silhouette, angular chin, fused fingers and soft clothing folds remain limited by the original geometry. Some seams, pale edge artifacts and projection stretching remain visible in close-ups and oblique views. The single front reference does not establish unseen side/back details, so those retain more of the original texture and lower detail. Reference lighting is partly baked into the projected color; appearance will vary under other lighting. The larger 4K atlas increases file size and is a candidate for later optimization.

Babylon validation uses its NullEngine to check actual GLB loading, geometry and PBR bindings; it does not claim a browser/WebGL visual test. Blender separately decodes the embedded images and renders the reimport.

The original GLB, prior character candidates and gameplay/PR assets were not overwritten. No rigging, animation, commits or pushes were performed.

## Final validation results

Blender 5.3.0: PASS. Reimported 1 mesh, 8,772 exported vertices (attribute/UV splits), 10,424 triangles, 1 material, 4K sRGB color and 1K non-color normal images. All positions, normals and UVs are finite; both embedded textures decode. Reimport render mean absolute pixel difference: 0.00000198.

Babylon.js 9.38.1 NullEngine: PASS. Same triangle count, finite geometry attributes, PBR color/normal bindings and normal scale 0.12; no skeletons or animations.

Final candidate SHA-256: `3b485f6e02705483b6bcb93f6fe05746a11f2f144bf118caf1237ecbe8ec4e9a`. Original GLB SHA-256 remains `8479007f0d354af3a7e49b84a022cc19d36fcf8c8ce9221e33f0ec678bbb2d68`.
