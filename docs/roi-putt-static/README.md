# ROI 11 Putt · Static grip review

Pending manual approval. Keep animation work, Babylon.js playback validation and merge on hold.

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
