# ROI 11 Putt · Static grip review

Static hand pose approved. Browser and automated checks passed. Final owner review and merge are pending.

## Relaxed arms at 3 metres

[Compare the portrait view before and after the shoulder adjustment](relaxed.png)

The shoulder solver rotates each clavicle to keep a gentle bend while the wrists stay locked to the club. The original upper arm and forearm lengths are preserved. The local Mallet build has a different torso setup and also reduces forward flexion by six degrees while keeping head pitch. The Blade build on this branch retains its existing torso track.

Across 211 samples per build, elbow flexion ranged from 18 to 39 degrees on Mallet and 23 to 33 degrees on Blade, rounded outwards. Both 60 Hz practice captures showed the ball starting to move at frame 106. The regression test also checks arm lengths and elbow bend between keys.

## Earlier animation review

[Elbow direction before and after on the local mallet build](arms-mallet.png) · [Grip comparison on the PR blade build](impact-blade.png)

Both putters use the approved wrist transforms. The blade uses tighter finger flexion around its thinner grip. The elbow pole vectors now direct the upper arms down and keep each elbow behind its wrist throughout the putt. Segment lengths come from the original ROI bind pose.

Babylon.js checks sample the stroke at 240 Hz for grip stability, reverse overlap, elbow placement and face position.

## Clothing and stroke checks

[Compare the Blade build from three directions before and after the clothing fix](cloth.png)

The imported uniform blended the back of the skirt over the nearer arms. Alpha testing on the ROI putt rig preserves cutouts while allowing depth writes. The separately loaded v6 swing rig is unchanged.

| Check | Blade PR build | Mallet workspace |
| --- | --- | --- |
| Browser pose samples at 120 Hz | 211 | 211 |
| Maximum movement of a tracked joint in putter space | 0.0551 mm or less | 0.0521 mm or less |
| Clothing surfaces writing depth | 5 of 5 | 5 of 5 |
| First moving ball frame in the 60 Hz practice capture, counting from zero | 106 | 106 |
| Node tests | 396 passed | 398 passed |

The browser check measured 32 wrist and finger joints from address through forward stroke, impact and follow-through. The camera views are for inspection only. Gameplay timing, camera settings and physics remain unchanged.

## Original static review

| Front | Right side |
| --- | --- |
| ![Front](front.png) | ![Side](side.png) |
| **Back of hands** | **Top** |
| ![Left index across the right hand](back.png) | ![Top](top.png) |

The right thumb follows the grip. Check the left index across the right little and ring fingers and the fit of the left thumb against the base of the right thumb. The joint folds are still visible at close range.

The renders use the original ROI rig and the local mallet putter at the saved impact position. The branch still carries a different Azure putter. Contact results apply only to the pictured asset. No club files or runtime changes are included in this revision.

The Blender studio preview isolates the arms with a visibility mask, fits the jacket cuffs and uses an opaque skin material. The 36 matrices in [pose.json](pose.json) are Blender pose bone matrices in armature space, stored by row in metres for this single pose. They are outside the runtime asset tree.

- Comparing 2,014 outer arm and hand vertices with roi-golf.blend showed identical rest coordinates and bone weights. Maximum absolute pose scale deviation from unity was below 0.000003.
- Blender BVH checks found no intersecting triangles between the two arms or between the evaluated arms and the grip, spiral wraps, collar or cap. This does not rule out creasing within a single hand.
- The face centre remained at (0.8600, -0.1567, 0.0733) m in Blender. Timing has not been retested.
- 03 Address was inspected separately. The existing front and side views do not establish right little finger overlap. Full Swing v6 remains unchanged.
