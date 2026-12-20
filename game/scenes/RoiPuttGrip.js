import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { prepareRoiPutt } from './RoiSwing.js';

// ROI putt pose in ClubSocket.R space (metres). The socket is a child of
// the trail hand. Use it as the driver before replacing the arm tracks.
// Each digit has three local xyzw rotations, from knuckle to fingertip.
// Fitted against the skinned pads and the tapered rubber of the V02 putter.
const mallet = {
  L: {
    wrist: new Vector3(-0.059494, -0.108394, -0.007054),
    rotation: new Quaternion(-0.655167, -0.10339, 0.337034, 0.668188),
    pole: new Vector3(.79, -.47, -.89),
    digits: {
      Index: [-0.077161, 0.097115, -0.31876, 0.939685, -0.005637, 0.170276, -0.433477, 0.884913, 0.046225, -0.10114, -0.34818, 0.930809],
      Middle: [-0.296116, 0.283436, -0.423768, 0.807713, 0.15895, 0.099061, -0.428837, 0.883754, 0.029983, -0.060613, -0.521001, 0.850873],
      Ring: [-0.09773, 0.158044, -0.622587, 0.760169, -0.010557, -0.04736, -0.239693, 0.969636, 0.019337, -0.088474, -0.548577, 0.831181],
      Little: [-0.141033, 0.169113, -0.683681, 0.695766, -0.00786, -0.050441, -0.090819, 0.994558, -0.002027, -0.037372, -0.529505, 0.847481],
      Thumb: [0.678749, -0.248128, 0.182321, 0.666702, -0.417077, -0.177547, -0.492693, 0.742817, -0.249177, -0.143242, 0.019843, 0.957601],
    },
  },
  R: {
    wrist: new Vector3(-0.043629, -0.015723, -0.043838),
    rotation: new Quaternion(-0.608066, 0.661889, 0.380964, 0.216852),
    pole: new Vector3(-.81, -.49, -.88),
    digits: {
      Index: [-0.035977, -0.06705, 0.35196, 0.932917, -0.032291, -0.148723, 0.473116, 0.867756, 0.046902, 0.145006, 0.360128, 0.92037],
      Middle: [-0.306786, -0.28627, 0.454685, 0.785617, 0.156149, -0.106514, 0.424444, 0.885506, 0.023613, 0.054459, 0.576344, 0.815049],
      Ring: [-0.110217, -0.147235, 0.653847, 0.733934, -0.010035, 0.04731, 0.244222, 0.968513, 0.01344, 0.084133, 0.578114, 0.811496],
      Little: [-0.160739, -0.168662, 0.709587, 0.664983, -0.007895, 0.043571, 0.089583, 0.994995, -0.005091, 0.029618, 0.554904, 0.831371],
      Thumb: [0.794488, 0.268929, -0.152063, 0.522821, -0.486522, 0.090818, 0.226309, 0.838948, -0.258926, 0.064911, -0.078487, 0.960512],
    },
  },
};

const blade = {
  L: {
    wrist: new Vector3(-0.063606, -0.105321, 0.006062),
    rotation: new Quaternion(-0.640985, -0.056751, 0.365056, 0.672793),
    pole: new Vector3(.64, -.68, -.48),
    digits: {
      Index: [0.012218, -0.01275, -0.368568, 0.929433, 0.010487, 0.008975, -0.370841, 0.928594, 0.018862, -0.001847, -0.527118, 0.849581],
      Middle: [-0.114835, 0.231872, -0.428692, 0.865604, 0.0, 0.0, -0.544965, 0.838459, 0.0, 0.0, -0.636237, 0.771493],
      Ring: [-0.174937, 0.195411, -0.643648, 0.718978, 0.0, 0.0, -0.366296, 0.930498, 0.005882, 0.009805, -0.51973, 0.854254],
      Little: [0.160813, -0.146192, 0.722259, -0.656589, 0.0, 0.0, -0.175374, 0.984502, -0.00476, -0.008348, -0.488599, 0.872456],
      Thumb: [0.710801, -0.109446, -0.000459, 0.694826, -0.378936, -0.398671, -0.020206, 0.834902, -0.097229, -0.094555, -0.201885, 0.969973],
    },
  },
  R: {
    wrist: new Vector3(-0.02924, -0.0102, -0.052182),
    rotation: new Quaternion(0.647287, -0.62446, -0.348243, -0.264189),
    pole: new Vector3(-.83, -.62, .12),
    digits: {
      Index: [0.033665, 0.055124, 0.418835, 0.905762, 0.009885, -0.009045, 0.350138, 0.936602, 0.01889, 0.001846, 0.527889, 0.849101],
      Middle: [-0.141736, -0.23251, 0.500835, 0.821592, 0.0, 0.0, 0.538362, 0.842713, 0.0, 0.0, 0.657288, 0.753639],
      Ring: [-0.152477, -0.144864, 0.708758, 0.67337, 0.0, 0.0, 0.250875, 0.968019, 0.008552, -0.00759, 0.751982, 0.659085],
      Little: [-0.172214, -0.135167, 0.767555, 0.602439, 0.0, 0.0, 0.17208, 0.985083, -0.00471, 0.008376, 0.483309, 0.875397],
      Thumb: [0.749888, 0.105212, -0.141594, 0.637613, -0.405647, 0.378471, 0.076232, 0.828492, -0.164444, 0.13895, 0.202396, 0.955347],
    },
  },
};

const align = (a, b) => Quaternion.FromUnitVectorsToRef(a.normalizeToNew(), b.normalizeToNew(), new Quaternion());

function sample(track, frame) {
  return Matrix.Compose(Vector3.One(), track.rotationQuaternion.evaluate(frame), track.position.evaluate(frame));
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
      a: lower.position.evaluate(clip.from).normalizeToNew().scale(.268),
      b: hand.position.evaluate(clip.from).normalizeToNew().scale(.304),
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
    const shoulders = arc.map(delta => arm.shoulder.multiply(delta));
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
