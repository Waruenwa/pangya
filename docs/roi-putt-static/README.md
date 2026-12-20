# ROI 11 Putt · Static grip review

Static hand pose approved. The animated putt and revised elbow bend are awaiting manual UAT. Keep the PR in draft until review.

## Animation review

[Elbow direction before and after on the local mallet build](arms-mallet.png) · [Grip comparison on the PR blade build](impact-blade.png)

Both putters use the approved wrist transforms. The blade uses tighter finger flexion around its thinner grip. The elbow pole vectors now direct the upper arms down and keep each elbow behind its wrist throughout the putt. Segment lengths come from the original ROI bind pose.

Babylon.js checks sample the stroke at 240 Hz for grip stability, reverse overlap, elbow placement and face position. A separate 211-frame inspection at 120 Hz measured under 0.01 mm of relative motion at the sampled hand vertices on both builds. The PR build still has a pre-existing clothing depth issue visible from some inspection angles. No clothing materials were changed.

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
