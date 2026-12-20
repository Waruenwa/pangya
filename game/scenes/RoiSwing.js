import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';

const rotate = (v, q) => v.rotateByQuaternionToRef(q, new Vector3());
const align = (v, w) => Quaternion.FromUnitVectorsToRef(v.normalizeToNew(), w.normalizeToNew(), new Quaternion());
const pulse = (frame, start, end) => frame <= start || frame >= end ? 0 :
  Math.sin(Math.PI * (frame - start) / (end - start)) ** 2;

// Two-bone IK in the parent space. Keep the end joint planted while the
// pelvis or shoulder moves, preserving shoe and grip orientation.
function plantLimb(first, second, end, original, parent, delta, i, swivel = 0) {
  const upper = original.multiply(first.rotationQuaternion[i].value);
  const lower = upper.multiply(second.rotationQuaternion[i].value);
  const endRotation = lower.multiply(end.rotationQuaternion[i].value);
  const upperBone = rotate(second.position[i].value, upper);
  const lowerBone = rotate(end.position[i].value, lower);
  const offset = first.position[i].value;
  const reach = upperBone.add(lowerBone).add(rotate(offset, original)).subtract(rotate(offset, parent)).subtract(delta);
  const joint = elbowPosition(upperBone, lowerBone, reach, swivel);
  const newUpper = align(upperBone, joint).multiply(upper);
  const newLower = align(lowerBone, reach.subtract(joint)).multiply(lower);
  first.rotationQuaternion[i].value = parent.conjugate().multiply(newUpper);
  second.rotationQuaternion[i].value = newUpper.conjugate().multiply(newLower);
  end.rotationQuaternion[i].value = newLower.conjugate().multiply(endRotation);
}

function elbowPosition(upperBone, lowerBone, reach, swivel) {
  const length = reach.length();
  const axis = reach.scale(1 / length);
  const along = (upperBone.lengthSquared() - lowerBone.lengthSquared() + length * length) / (2 * length);
  const bend = upperBone.subtract(axis.scale(Vector3.Dot(upperBone, axis))).normalize();
  const pole = swivel ? rotate(bend, Quaternion.RotationAxis(axis, swivel)) : bend;
  return axis.scale(along).add(pole.scale(Math.sqrt(Math.max(0, upperBone.lengthSquared() - along * along))));
}

// Widen ROI’s stance, soften the knees and level the shoulder line.
// fitRoiPuttGrip compensates for the new torso orientation.
export function prepareRoiPutt(clip, storyboard = false) {
  const tracks = new Map();
  for (const {target, animation} of clip.targetedAnimations) {
    if (!tracks.has(target.name)) tracks.set(target.name, {});
    tracks.get(target.name)[animation.targetProperty] = animation.getKeys();
  }
  const [hips, spine, ...legs] = ['J_Bip_C_Hips', 'J_Bip_C_Spine',
    ...['L', 'R'].flatMap(side => ['UpperLeg', 'LowerLeg', 'Foot'].map(part => 'J_Bip_' + side + '_' + part)),
  ].map(name => tracks.get(name));
  // These clips hold the lower body on two identical endpoint keys.
  if (![hips, spine, ...legs].every(t => t?.position?.length === 2 && t.rotationQuaternion?.length === 2)) return;
  // Keep the gaze below the horizon while easing the deep neck flexion.
  // Both joints are downstream of the shoulders, so the grip stays fixed.
  if (storyboard) {
    for (const [joint, pitch] of [['Neck', -.32], ['Head', -.19]]) {
      const lift = Quaternion.RotationAxis(Vector3.Right(), pitch);
      for (const key of tracks.get('J_Bip_C_' + joint).rotationQuaternion) {
        key.value = key.value.multiply(lift).normalize();
      }
    }
  }
  const lower = new Vector3(0, storyboard ? -.043 : -.018, 0);
  for (let i = 0; i < 2; i++) {
    const base = hips.rotationQuaternion[i].value;
    const pivot = storyboard ? Quaternion.RotationYawPitchRoll(-.135, 0, 0).multiply(base)
      .multiply(Quaternion.RotationAxis(Vector3.Right(), .04)) : base;
    if (storyboard) {
      hips.rotationQuaternion[i].value = pivot;
      spine.rotationQuaternion[i].value = Quaternion.RotationAxis(Vector3.Right(), -.12)
        .multiply(spine.rotationQuaternion[i].value);
      const chest = tracks.get('J_Bip_C_UpperChest');
      chest.rotationQuaternion[i].value = chest.rotationQuaternion[i].value
        .multiply(Quaternion.RotationYawPitchRoll(.045, .11, .17));
      const neck = tracks.get('J_Bip_C_Neck');
      neck.position[i].value.x += .043;
      neck.rotationQuaternion[i].value = neck.rotationQuaternion[i].value
        .multiply(Quaternion.RotationYawPitchRoll(.006, .043, -.23));
    }
    hips.position[i].value.addInPlace(lower);
    spine.position[i].value.subtractInPlace(rotate(lower, base.conjugate()));
    for (const j of [0, 3]) {
      const step = storyboard ? new Vector3(j === 0 ? .132 : -.132, 0, j === 0 ? .055 : -.055)
        : new Vector3(0, 0, j === 0 ? .065 : -.085);
      plantLimb(legs[j], legs[j+1], legs[j+2], base, pivot, lower.subtract(step), i, storyboard ? (j === 0 ? -.48 : .48) : 0);
      if (storyboard) {
        const foot = legs[j+2].rotationQuaternion[i];
        foot.value = foot.value.multiply(Quaternion.RotationAxis(Vector3.Up(), j === 0 ? .16 : -.16));
      }
    }
  }
}

// Ground contact measured on the v6 sole in ToeBase space. The heel can
// still lift and turn, but the same point under the toe supports the pivot.
function plantToe(hips, thigh, shin, foot, toe, side) {
  if (!toe?.rotationQuaternion) return;
  const pad = new Vector3(side === 'L' ? -.000397 : .000397, .078842, .008241);
  let contact;
  for (let i = 0; i < 90; i++) {
    let point = pad;
    for (const bone of [toe, foot, shin, thigh, hips]) {
      point = rotate(point, bone.rotationQuaternion[i].value).add(bone.position[i].value);
    }
    contact ??= point;
    const drift = point.subtract(contact);
    if (drift.lengthSquared() < 1e-10) continue;
    const parent = hips.rotationQuaternion[i].value;
    plantLimb(thigh, shin, foot, parent, parent, drift, i);
  }
}

// Distribute the trail elbow's abrupt change of bend plane over the
// transition. Swivel about shoulder-to-wrist, keeping the hand pose intact.
function softenElbow(upper, lower, hand) {
  // Signed offsets in radians on keys 38–43, fading out before delivery.
  const swivel = [.16, .43, .04, -.38, -.22, -.09];
  for (let j = 0; j < swivel.length; j++) {
    plantLimb(upper, lower, hand, Quaternion.Identity(), Quaternion.Identity(), Vector3.Zero(),
      37 + j, swivel[j]);
  }
}

// Adjust only the in-memory v6 keys once, before Babylon starts the group.
// During address the hands stay fixed. During the swing the club follows the torso.
export function prepareRoiSwing(group, storyboard = false) {
  const tracks = new Map();
  for (const { target, animation } of group.targetedAnimations) {
    if (!['position', 'rotationQuaternion', 'scaling'].includes(animation.targetProperty)) continue;
    if (!tracks.has(target.name)) tracks.set(target.name, {});
    tracks.get(target.name)[animation.targetProperty] = animation.getKeys();
  }
  const [root, hips, spine, club, ...legs] = ['Root', 'J_Bip_C_Hips', 'J_Bip_C_Spine', 'Golf_Club_CTRL',
    ...['L', 'R'].flatMap(side => ['UpperLeg', 'LowerLeg', 'Foot'].map(part => 'J_Bip_' + side + '_' + part)),
  ].map(name => tracks.get(name));
  const [chest, upperChest, ...arms] = ['J_Bip_C_Chest', 'J_Bip_C_UpperChest',
    ...['L', 'R'].flatMap(side => ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'].map(part => 'J_Bip_' + side + '_' + part)),
  ].map(name => tracks.get(name));
  if (![root, hips, spine, club, ...legs, chest, upperChest, ...arms].every(t => t?.position?.length === 90 && t.rotationQuaternion?.length === 90)) return;

  for (let i = 0; i < 90; i++) {
    const frame = i + 1;
    const load = pulse(frame, 15, 45), drive = pulse(frame, 34, 46), finish = pulse(frame, 46, 82);
    // Straighten the knees at address, gradually settling into the loaded pose.
    const lift = .026 * (1 - pulse(Math.min(15, frame), 5, 25));
    if (!lift && !load && !drive && !finish) continue;
    const delta = new Vector3(-.018 * load + .014 * drive + .015 * finish, lift - .012 * load - .015 * drive, 0);
    if (storyboard) {
      // Load the trail hip, then lead the shoulders into a tall finish.
      delta.x += -.023*load + .032*drive + .029*finish;
      delta.y += .009*load + .012*finish;
    }
    const base = hips.rotationQuaternion[i].value;
    const turn = Quaternion.RotationAxis(Vector3.Up(), -.045 * load + .09 * drive + .055 * finish);
    const rotated = turn.multiply(base);
    for (let j = 0; j < legs.length; j += 3) plantLimb(legs[j], legs[j+1], legs[j+2], base, rotated, delta, i);
    const waist = spine.position[i].value;
    const shift = delta.add(rotate(waist, rotated)).subtract(rotate(waist, base));
    if (lift) {
      const torso = [spine, chest, upperChest].reduce((q, bone) => q.multiply(bone.rotationQuaternion[i].value), base);
      for (let j = 0; j < arms.length; j += 4) {
        const shoulder = torso.multiply(arms[j].rotationQuaternion[i].value);
        plantLimb(arms[j+1], arms[j+2], arms[j+3], shoulder, shoulder, shift, i);
      }
    } else {
      club.position[i].value.addInPlace(rotate(shift, root.rotationQuaternion[i].value));
    }
    spine.rotationQuaternion[i].value = rotated.conjugate().multiply(base).multiply(spine.rotationQuaternion[i].value);
    hips.position[i].value.addInPlace(delta);
    hips.rotationQuaternion[i].value = rotated;
  }
  // Clear the crown through the high hinge. Move both grip markers and
  // solve the elbows to the same offset, preserving the shaft orientation.
  for (let i = 25; i < (storyboard ? 60 : 40); i++) {
    const weight = pulse(i + 1, 25, 41);
    const release = storyboard ? pulse(i + 1, 46, 59) : 0;
    if (!weight && !release) continue;
    // Preserve each wrist's exact offset even with nonuniform bind scale.
    // The analytic solver works with lengths, so put the subpixel residual
    // back in the forearm's local coordinates after moving the shoulders.
    const chain = j => [arms[j+2], arms[j+1], arms[j], upperChest, chest, spine, hips, root]
      .reduce((m,b) => m.multiply(Matrix.Compose(b.scaling?.[i]?.value ?? Vector3.One(),
        b.rotationQuaternion[i].value, b.position[i].value)), Matrix.Identity());
    const raise = new Vector3(storyboard ? -.054 * weight + .016 * release : 0,
      (storyboard ? .094 : .048) * weight + .396 * release, 0);
    const q = bone => bone.rotationQuaternion[i].value;
    const torso = [hips, spine, chest, upperChest].reduce((v,bone) => v.multiply(q(bone)), Quaternion.Identity());
    for (const j of [0,4]) {
      const hand = arms[j+3].position[i];
      const wrist = release && Vector3.TransformCoordinates(hand.value, chain(j));
      const base = torso.multiply(q(arms[j]));
      // Let the lead clavicle rise with the club so the elbow never locks.
      const link = rotate(arms[j+1].position[i].value, base);
      const next = j === 0 || release ? align(link, link.add(raise.scale(release ? .24 : 1.05))).multiply(base) : base;
      arms[j].rotationQuaternion[i].value = torso.conjugate().multiply(next);
      plantLimb(arms[j+1], arms[j+2], arms[j+3], base, next, raise.negate(), i);
      if (release) {
        wrist.addInPlace(rotate(raise, q(root)));
        hand.value = Vector3.TransformCoordinates(wrist, chain(j).invert());
      }
    }
    club.position[i].value.addInPlace(rotate(raise, q(root)));
  }
  if (storyboard) {
    // Open the trail elbow on the takeaway, tuck it through delivery and
    // extend both arms through the release. Rotate around each shoulder-wrist
    // line so the palms stay locked to the shaft throughout the arc.
    for (let i = 10; i < 89; i++) {
      const f = i + 1;
      const sweep = pulse(f, 10, 28), top = pulse(f, 23, 43);
      const down = pulse(f, 38, 46), follow = pulse(f, 46, 64);
      const finish = pulse(f, 52, 90);
      for (const j of [0, 4]) {
        const swivel = j === 0 ? .22*sweep + .39*top - .32*follow :
          -.45*sweep - .46*top + .22*down + .32*follow;
        plantLimb(arms[j+1], arms[j+2], arms[j+3], Quaternion.Identity(),
          Quaternion.Identity(), Vector3.Zero(), i, swivel);
      }
      const head = tracks.get('J_Bip_C_Head').rotationQuaternion[i].value;
      head.multiplyInPlace(Quaternion.RotationYawPitchRoll(.48*top - .72*follow - 1.02*finish,
        -.11*sweep - .23*top - .095*down - .23*follow - .2*finish, -.13*top - .09*down));
    }
  }
  plantToe(hips, ...legs.slice(0, 3), tracks.get('J_Bip_L_ToeBase'), 'L');
  plantToe(hips, ...legs.slice(3), tracks.get('J_Bip_R_ToeBase'), 'R');
  softenElbow(arms[5], arms[6], arms[7]);
  // In the club's frame the fingers maintain the same closed grip throughout.
  for (const side of ['L', 'R']) {
    for (const [finger, curl, roll = 0] of [
      ['Thumb1', .08, side === 'L' ? -.15 : .15], ['Index1', .09], ['Index2', .32],
      ['Ring2', .27], ['Little2', .34],
    ]) {
      const offset = Quaternion.RotationYawPitchRoll(0, -curl, roll);
      const keys = tracks.get('J_Bip_' + side + '_' + finger)?.rotationQuaternion;
      for (const key of keys ?? []) key.value.multiplyInPlace(offset);
    }
  }
  for (let i = 0; i < 90; i++) addressArms(hips, spine, chest, upperChest, arms, root, club, i, storyboard);
}

// Rotate the rib cage and shoulder girdle about the spine, then solve both
// elbows back to the authored wrists. The shaft and contact stay untouched.
function addressArms(hips, spine, chest, upperChest, arms, root, club, i, storyboard) {
  const frame = i + 1;
  const address = 1 - pulse(Math.min(frame, 22), 8, 36);
  const delivery = pulse(frame, 43, 50);
  // Counter the side bend at the top, then open the chest as the hands
  // travel past the lead shoulder. The planted hips and shaft stay fixed.
  const top = storyboard ? pulse(frame, 19, 43) : 0;
  const release = storyboard ? pulse(frame, 46, 63) : 0;
  const finish = storyboard ? pulse(frame, 52, 90) : 0;
  if (!address && !delivery && !top && !release && !finish) return;
  const weight = address + delivery * .05;
  const wrist = address + delivery;
  const q = bone => bone.rotationQuaternion[i].value;
  const pos = bone => bone.position[i].value;
  const shaft = q(root).conjugate().multiply(q(club));
  const hinge = shaft.multiply(Quaternion.RotationAxis(Vector3.Right(), -.19 * wrist)).multiply(shaft.conjugate());
  const tilt = Quaternion.RotationYawPitchRoll(.04 * weight - .14*release - .24*finish,
    -.16 * weight - .09*release + .06*top, .035 * weight - .06*top + .245*release + .12*finish);
  const newSpine = q(hips).conjugate().multiply(tilt).multiply(q(hips)).multiply(q(spine));
  let torso = q(hips).multiply(q(spine)), pivot = Vector3.Zero();
  for (const bone of [chest, upperChest]) {
    pivot.addInPlace(rotate(pos(bone), torso));
    torso = torso.multiply(q(bone));
  }
  for (let j = 0; j < arms.length; j += 4) {
    const shoulder = arms[j], upper = arms[j+1], lower = arms[j+2], hand = arms[j+3];
    // v6 has slightly nonuniform baked scales. Preserve the exact wrist
    // position across the chain even when the elbow swivels.
    const chain = [lower, upper, shoulder, upperChest, chest, spine];
    const chainMatrix = rotation => chain.reduce((m, bone) => m.multiply(
      Matrix.Compose(bone.scaling?.[i]?.value ?? Vector3.One(), bone === spine ? rotation : q(bone), pos(bone))), Matrix.Identity());
    const target = Vector3.TransformCoordinates(pos(hand), chainMatrix(q(spine)));
    const origin = pivot.add(rotate(pos(shoulder), torso));
    const base = torso.multiply(q(shoulder));
    const collar = Quaternion.RotationYawPitchRoll((j === 0 ? .33 : .46) * weight, 0, (j === 0 ? .44 : .18) * weight);
    const next = collar.multiply(tilt).multiply(base);
    shoulder.rotationQuaternion[i].value = tilt.multiply(torso).conjugate().multiply(next);
    const delta = rotate(origin, tilt).subtract(origin);
    plantLimb(upper, lower, hand, base, next, delta, i, (j === 0 ? 1.14 : -1.55) * address);
    const forearm = next.multiply(q(upper)).multiply(q(lower));
    hand.rotationQuaternion[i].value = forearm.conjugate().multiply(hinge).multiply(forearm).multiply(q(hand));
    hand.position[i].value = Vector3.TransformCoordinates(target, chainMatrix(newSpine).invert());
  }
  spine.rotationQuaternion[i].value = newSpine;
}

// Rotate around the two live grip markers after interpolation. Their line
// is offset from the controller origin, so rotate both the shaft and palms
// about the same pivot without pulling the wrists away from the handle.
export function createRoiWristRoll(container) {
  const nodes = new Map(container.transformNodes.map(node => [node.name,node]));
  const club = nodes.get('Golf_Club_CTRL');
  const left = nodes.get('Grip_L'), right = nodes.get('Grip_R');
  const palms = ['L','R'].map(side => nodes.get('J_Bip_' + side + '_Hand'));
  const inverse = Matrix.Identity();
  return frame => {
    const top = pulse(frame, 24, 43);
    const release = pulse(frame, 46, 58);
    const finish = pulse(Math.min(frame, 74), 60, 88);
    const roll = -.24*top - .53*release - .76*finish;
    if (!roll) return;
    const axis = right.position.subtract(left.position).normalize();
    const pivot = rotate(left.position, club.rotationQuaternion);
    club.rotationQuaternion.multiplyInPlace(Quaternion.RotationAxis(axis, roll));
    club.position.addInPlace(pivot.subtract(rotate(left.position, club.rotationQuaternion)));
    const line = right.computeWorldMatrix(true).getTranslation()
      .subtract(left.computeWorldMatrix(true).getTranslation());
    for (const palm of palms) {
      palm.parent.computeWorldMatrix(true).invertToRef(inverse);
      const local = Vector3.TransformNormal(line, inverse).normalize();
      palm.rotationQuaternion.copyFrom(Quaternion.RotationAxis(local, roll).multiply(palm.rotationQuaternion));
    }
  };
}

// Babylon interpolates the shaft and each arm separately. During rapid club
// rotation the wrist can miss its marker by centimetres between adjacent keys.
export function createGripSolver(container) {
  const nodes = new Map(container.transformNodes.map(node => [node.name, node]));
  const arms = ['L', 'R'].map(side => ({
    grip: nodes.get('Grip_' + side),
    upper: nodes.get('J_Bip_' + side + '_UpperArm'),
    lower: nodes.get('J_Bip_' + side + '_LowerArm'),
    hand: nodes.get('J_Bip_' + side + '_Hand'),
  }));
  const inverse = Matrix.Identity();
  return () => {
    for (const { grip, upper, lower, hand } of arms) {
      if (!grip || !upper || !lower || !hand) continue;
      upper.parent.computeWorldMatrix(true).invertToRef(inverse);
      const wrist = Vector3.TransformCoordinates(grip.computeWorldMatrix(true).getTranslation(), inverse);
      const reach = wrist.subtract(upper.position);
      const first = upper.rotationQuaternion;
      const second = first.multiply(lower.rotationQuaternion);
      const a = rotate(lower.position, first), b = rotate(hand.position, second);
      if (Vector3.DistanceSquared(a.add(b), reach) < 1e-8) continue;
      const elbow = elbowPosition(a, b, reach, 0);
      const next = align(a, elbow).multiply(first);
      const forearm = align(b, reach.subtract(elbow)).multiply(second);
      upper.rotationQuaternion.copyFrom(next);
      lower.rotationQuaternion.copyFrom(next.conjugate().multiply(forearm));
      hand.rotationQuaternion.copyFrom(forearm.conjugate().multiply(second).multiply(hand.rotationQuaternion));
    }
  };
}

// The two ROI rigs have different bind poses. The putter rig extends
// along Z at shoulder height 1.621, the full swing rig along X at 1.414.
export function fitRoiCuffs(container, putting = false) {
  for (const mesh of container.meshes) {
    if (!mesh.material?.name.includes('Tops_01_CLOTH')) continue;
    const points = mesh.getVerticesData('position', true, true);
    const indices = mesh.getVerticesData('matricesIndices', true, true);
    if (!points || !indices || !mesh.skeleton) continue;
    // The original cuffs inherit even thumb and little-finger rotations.
    // Transfer those influences to the forearm without changing weight sums.
    const remap = new Map();
    for (const bone of mesh.skeleton.bones) {
      const side = /^J_Bip_([LR])_(Hand|Thumb|Index|Middle|Ring|Little)/.exec(bone.name)?.[1];
      if (!side) continue;
      const forearm = mesh.skeleton.bones.find(b => b.name === 'J_Bip_' + side + '_LowerArm');
      if (forearm) remap.set(bone.getIndex(), forearm.getIndex());
    }
    for (let i = 0; i < indices.length; i++) indices[i] = remap.get(indices[i]) ?? indices[i];
    mesh.setVerticesData('matricesIndices', indices);
    const shirt = mesh.material.name.includes('_02_Tops_');
    if (putting && shirt) {
      // The hidden shirt sleeve and jacket have different skin weights.
      // Stop the inner layer under the upper arm to avoid poke-through.
      const triangles = mesh.getIndices();
      const visible = [];
      for (let i = 0; i < triangles.length; i += 3) {
        const a = triangles[i], b = triangles[i+1], c = triangles[i+2];
        if (Math.min(Math.abs(points[3*a+2]), Math.abs(points[3*b+2]), Math.abs(points[3*c+2])) < .32) {
          visible.push(a, b, c);
        }
      }
      mesh.setIndices(visible);
      continue;
    }
    for (let i = 0; i < points.length; i += 3) {
      if (putting) {
        const t = Math.min(1, Math.max(0, (Math.abs(points[i+2]) - .43) / .31));
        // Taper the loose sleeves toward the arm axes, fading out at the shoulders.
        const sleeve = Math.min(1, Math.max(0, (Math.abs(points[i+2]) - .235) / .13));
        points[i+1] += (1.621 - points[i+1]) * .15 * sleeve;
        points[i] += (-.032 - points[i]) * .15 * sleeve;
        points[i+2] -= Math.sign(points[i+2]) * .068 * t;
        points[i+1] += (1.621 - points[i+1]) * .23 * t;
        points[i] += (-.032 - points[i]) * .23 * t;
        continue;
      }
      const distance = Math.abs(points[i]);
      if (distance <= .39) continue;
      const t = Math.min(1, (distance - .39) / .25);
      points[i] -= Math.sign(points[i]) * .04 * t;
      points[i+1] += (1.414 - points[i+1]) * .17 * t;
      points[i+2] += (-.029 - points[i+2]) * .17 * t;
    }
    mesh.setVerticesData('position', points);
  }
}
