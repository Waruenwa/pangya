import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { prepareRoiPutt } from './RoiSwing.js';

// ROI putt pose in ClubSocket.R space (metres). The socket is a child of
// the trail hand. Use it as the driver before replacing the arm tracks.
// Each digit has three local xyzw rotations, from knuckle to fingertip.
// Fitted against the skinned pads and the tapered rubber of the V02 putter.
// Approved reverse overlap. Keep wrists and palms fixed across both
// variants. Only finger flexion changes for the narrower blade grip.
const mallet = {
  L: {
    wrist: new Vector3(0.00636554, -0.09967388, 0.07323298),
    rotation: new Quaternion(-0.16058575, 0.51487748, 0.68724533, 0.48662845),
    pole: new Vector3(1.52, -.69, -.36),
    digits: {
      Index: [0.81950217, -0.08111037, 0.02482343, -0.56676371, 0.21355665, 0.17217467, -0.20911056, 0.93862784, 0.33034304, -0.40354481, -0.43814135, 0.73215929],
      Middle: [-0.29613025, 0.28346967, -0.42442377, 0.8073514, 0.1594757, 0.09812073, -0.42557992, 0.88533697, 0.03062417, -0.06073564, -0.51923735, 0.85191896],
      Ring: [-0.09339358, 0.15697577, -0.61931325, 0.76360156, -0.01244046, -0.05029594, -0.24802074, 0.96736822, 0.01870002, -0.08880172, -0.54509253, 0.83344988],
      Little: [-0.14008962, 0.16923109, -0.68204335, 0.69753323, -0.00707752, -0.05100995, -0.09378404, 0.99425975, -0.00236938, -0.03777869, -0.52956381, 0.84742512],
      Thumb: [0.79354538, -0.27221206, 0.07655127, 0.53881928, -0.53388665, 0.00363277, -0.01183149, 0.84546547, -0.30805371, -0.0281649, 0.12722394, 0.94240316],
    },
  },
  R: {
    wrist: new Vector3(0.0496219, -0.02745423, -0.03809923),
    rotation: new Quaternion(0.72012902, -0.24296761, 0.15714257, -0.6306244),
    pole: new Vector3(-1.25, -.73, -.37),
    digits: {
      Index: [0.01906513, -0.06666873, 0.38491338, 0.92034422, -0.0521282, -0.09556326, 0.43778739, 0.89246429, 0.04035486, 0.1633095, 0.39041082, 0.90514136],
      Middle: [-0.3253709, -0.29706446, 0.45158322, 0.77586022, 0.17051289, -0.11442418, 0.41518848, 0.88625673, 0.02792849, 0.04890404, 0.57974892, 0.81284659],
      Ring: [-0.10181361, -0.14475813, 0.64793504, 0.74085036, -0.01372497, 0.05325445, 0.25767042, 0.96466655, 0.01281775, 0.0849202, 0.56905373, 0.81780323],
      Little: [-0.158427, -0.16916123, 0.70521753, 0.67004, -0.00608074, 0.044848, 0.09775578, 0.99418081, -0.00589892, 0.03052982, 0.55481819, 0.83139035],
      Thumb: [0.80779941, 0.26308225, -0.16256013, 0.50181874, -0.50256516, -0.02416897, 0.07138943, 0.86124774, -0.25426606, 0.12581544, -0.15450439, 0.94638662],
    },
  },
};

const blade = {
  L: {
    wrist: new Vector3(0.00636554, -0.09967388, 0.07323298),
    rotation: new Quaternion(-0.16058575, 0.51487748, 0.68724533, 0.48662845),
    pole: new Vector3(1.4, -.61, -.22),
    digits: {
      Index: [0.81950217, -0.08111037, 0.02482343, -0.56676371, 0.21355665, 0.17217467, -0.20911056, 0.93862784, 0.33034304, -0.40354481, -0.43814135, 0.73215929],
      Middle: [-0.2971922, 0.28426243, -0.43427352, 0.8014226, 0.14395894, 0.13049262, -0.45913595, 0.86685736, 0.02074563, -0.07811307, -0.61497796, 0.78439153],
      Ring: [-0.13073835, 0.14516546, -0.67340218, 0.71299648, -0.02956666, -0.00840262, -0.14314834, 0.98922382, 0.02877824, -0.09011405, -0.68303212, 0.72423642],
      Little: [0.17273075, -0.16156559, 0.73317029, -0.63759076, -0.01452787, -0.03677976, 0.0249524, 0.99890619, 0.00523877, -0.03382071, -0.63741743, 0.76975823],
      Thumb: [0.82482481, -0.22879109, 0.05328213, 0.51427589, -0.55144367, 0.00112385, 0.06212471, 0.83189491, -0.29944996, -0.01391062, 0.13468737, 0.94445515],
    },
  },
  R: {
    wrist: new Vector3(0.0496219, -0.02745423, -0.03809923),
    rotation: new Quaternion(0.72012902, -0.24296761, 0.15714257, -0.6306244),
    pole: new Vector3(-.69, -1.03, -.56),
    digits: {
      Index: [-0.0110293, -0.01896087, 0.38745573, 0.92162731, -0.08420928, -0.20793382, 0.53678822, 0.81334539, 0.04959179, 0.16738953, 0.31348379, 0.93340737],
      Middle: [-0.3259813, -0.28869584, 0.46420347, 0.77130153, 0.16266282, -0.12961897, 0.44633583, 0.87035858, 0.02182867, 0.05354924, 0.65065761, 0.75716621],
      Ring: [-0.10872263, -0.07824986, 0.67723782, 0.72346754, -0.01456217, -0.00979629, 0.25022945, 0.96802748, -0.00022091, 0.10527249, 0.68713832, 0.71885922],
      Little: [-0.17688772, -0.17313433, 0.72040731, 0.64788004, -0.00400908, 0.04039986, 0.13185346, 0.9904375, -0.01075554, 0.02613591, 0.63993163, 0.76791193],
      Thumb: [0.83856882, 0.22223169, -0.125902, 0.48121107, -0.52872222, -0.02242391, -0.01614394, 0.84834507, -0.25559376, 0.10762686, -0.13349054, 0.95145603],
    },
  },
};

const align = (a, b) => Quaternion.FromUnitVectorsToRef(a.normalizeToNew(), b.normalizeToNew(), new Quaternion());

function sample(track, frame) {
  return Matrix.Compose(Vector3.One(), track.rotationQuaternion.evaluate(frame), track.position.evaluate(frame));
}

// Rotate the clavicle around its anatomical pivot instead of shortening
// either arm segment. Solve the triangle between pivot, shoulder and
// locked wrist, retaining a small elbow bend throughout the stroke.
function settleShoulder(arm, socket, shoulder) {
  const { origin, pose, a, b } = arm;
  const target = Vector3.TransformCoordinates(pose.wrist, socket.multiply(shoulder.clone().invert()));
  const distance = target.length();
  const axis = target.scale(1 / distance);
  const span = a.length() + b.length();
  // Bias toward a relaxed reach, allowing the lead arm a little more
  // flexion and retaining some of the natural change through the arc.
  const neutral = span * (arm.side === 'L' ? .967 : .977);
  const reach = neutral + (Vector3.Distance(target, origin) - neutral) * .16;
  const projection = (origin.lengthSquared() + distance ** 2 - reach ** 2) / (2 * distance);
  const across = origin.subtract(axis.scale(Vector3.Dot(origin, axis))).normalize();
  const next = axis.scale(projection).add(across.scale(Math.sqrt(Math.max(0, origin.lengthSquared() - projection ** 2))));
  return Matrix.Compose(Vector3.One(), align(origin, next), Vector3.Zero()).multiply(shoulder);
}

// Two-bone IK in the shoulder frame. Keep one set of lengths across the
// stroke instead of the original clip's telescoping lead forearm.
function solve(arm, socket, shoulder) {
  const { pose, origin, a, b } = arm;
  const local = socket.multiply(shoulder.clone().invert());
  const reach = Vector3.TransformCoordinates(pose.wrist, local).subtract(origin);
  const direction = reach.normalizeToNew();
  const along = (a.lengthSquared() - b.lengthSquared() + reach.lengthSquared()) / (2 * reach.length());
  const bend = pose.pole.subtract(direction.scale(Vector3.Dot(pose.pole, direction))).normalize();
  const elbow = direction.scale(along).add(bend.scale(Math.sqrt(Math.max(0, a.lengthSquared() - along * along))));
  const wrist = Quaternion.FromRotationMatrix(local).multiply(pose.rotation);
  const upperRotation = align(a, elbow);
  const forearm = align(b.applyRotationQuaternion(wrist), reach.subtract(elbow)).multiply(wrist);
  return {
    upper: upperRotation,
    lower: upperRotation.conjugate().multiply(forearm),
    hand: forearm.conjugate().multiply(wrist),
  };
}

function torso(tracks, frame) {
  return ['UpperChest', 'Chest', 'Spine', 'Hips'].reduce((m, part) =>
    m.multiply(sample(tracks.get('J_Bip_C_' + part), frame)), Matrix.Identity());
}

export function fitRoiPuttGrip(clip, putter) {
  // Both exports use the same URL and socket. The blade's rubber is
  // about 16 mm across at centre, the mallet's about 32 mm.
  const hands = putter?.name === 'Azure Blade Putter' ? blade : mallet;
  const tracks = new Map();
  for (const { target, animation } of clip.targetedAnimations) {
    if (!tracks.has(target.name)) tracks.set(target.name, {});
    tracks.get(target.name)[animation.targetProperty] = animation;
  }
  const socket = tracks.get('ClubSocket.R');
  const original = torso(tracks, clip.from);
  // The torso is static within each putt clip. Express the original socket
  // path in the new chest frame before solving both arms.
  prepareRoiPutt(clip, true);
  // Reduce the forward fold without changing head pitch or the club path.
  for (const [joint, angle] of [['Spine', -.105], ['Neck', .105]]) {
    const offset = Quaternion.RotationAxis(Vector3.Right(), angle);
    for (const key of tracks.get('J_Bip_C_' + joint).rotationQuaternion.getKeys()) {
      key.value = offset.multiply(key.value);
    }
  }
  const chest = torso(tracks, clip.from);
  const centerLine = chest.getTranslation().x;
  const inverseTorso = chest.invert();
  // Pivot the shaft about Socket_Face_Center, the +Y endpoint in ClubSocket.R
  // space. This leaves the authored contact point fixed throughout the arc.
  const face = new Vector3(0, .962794, 0);
  const upright = Matrix.RotationZ(.153);
  const alignShaft = local => {
    const authored = local.multiply(original);
    const adjusted = authored.multiply(upright);
    const anchor = Vector3.TransformCoordinates(face, authored);
    adjusted.setTranslation(anchor.subtract(Vector3.TransformNormal(face, adjusted)));
    return adjusted;
  };
  const arms = Object.entries(hands).map(([side, pose]) => {
    const bone = part => tracks.get('J_Bip_' + side + '_' + part);
    for (const [digit, rotations] of Object.entries(pose.digits)) {
      for (let i = 0; i < 3; i++) {
        const rotation = Quaternion.FromArray(rotations, i * 4).normalize();
        for (const key of bone(digit + (i + 1)).rotationQuaternion.getKeys()) key.value = rotation.clone();
      }
    }
    const shoulder = sample(bone('Shoulder'), clip.from);
    const upper = bone('UpperArm'), lower = bone('LowerArm'), hand = bone('Hand');
    return {
      side, pose, shoulder, clavicle: bone('Shoulder'), upper, lower, hand,
      origin: upper.position.evaluate(clip.from),
      a: lower.position.evaluate(clip.from).normalizeToNew().scale(.251991),
      b: hand.position.evaluate(clip.from).normalizeToNew().scale(.286424),
    };
  });
  // Read the original fixed shoulders and club path before writing any keys.
  const trail = arms.find(arm => arm.side === 'R');
  const path = trail.hand.rotationQuaternion.getKeys().map(({ frame }) => ({
    frame, matrix: alignShaft(sample(socket, frame).multiply(sample(trail.hand, frame))
      .multiply(sample(trail.lower, frame)).multiply(sample(trail.upper, frame)).multiply(trail.shoulder)),
  }));
  // Rock both clavicles about their midpoint. The hand travel divided by
  // the shoulder-to-grip height approximates the pendulum angle in radians.
  // A small lead-side lift accommodates the upper hand at address.
  const center = arms[0].shoulder.getTranslation().add(arms[1].shoulder.getTranslation()).scale(.5);
  const toPivot = Matrix.Translation(-center.x, -center.y, -center.z);
  const fromPivot = Matrix.Translation(center.x, center.y, center.z);
  const arc = path.map(({ matrix }) => {
    const roll = (matrix.getTranslation().x - centerLine) * 2.15 + .022;
    return toPivot.multiply(Matrix.RotationZ(roll)).multiply(fromPivot);
  });
  for (const arm of arms) {
    const shoulders = arc.map((delta, i) => settleShoulder(arm,
      path[i].matrix.multiply(inverseTorso), arm.shoulder.multiply(delta)));
    const poses = path.map(({ matrix }, i) => solve(arm, matrix.multiply(inverseTorso), shoulders[i]));
    arm.clavicle.position.setKeys(path.map(({ frame }, i) => ({ frame, value: shoulders[i].getTranslation() })));
    arm.clavicle.rotationQuaternion.setKeys(path.map(({ frame }, i) => ({ frame, value: Quaternion.FromRotationMatrix(shoulders[i]) })));
    for (const joint of ['upper', 'lower', 'hand']) {
      arm[joint].rotationQuaternion.setKeys(path.map(({ frame }, i) => ({ frame, value: poses[i][joint] })));
    }
    for (const key of arm.lower.position.getKeys()) key.value = arm.a.clone();
    for (const key of arm.hand.position.getKeys()) key.value = arm.b.clone();
  }
  const inverse = trail.pose.rotation.conjugate();
  for (const key of socket.rotationQuaternion.getKeys()) key.value = inverse.clone();
  for (const key of socket.position.getKeys()) key.value = trail.pose.wrist.negate().applyRotationQuaternion(inverse);
}
