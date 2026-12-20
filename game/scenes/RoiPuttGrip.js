import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { prepareRoiPutt } from './RoiSwing.js';

// ROI putt pose in ClubSocket.R space (metres). The socket is a child of
// the trail hand. Use it as the driver before replacing the arm tracks.
// Each digit has three local xyzw rotations, from knuckle to fingertip.
// Fitted against the skinned pads and the tapered rubber of the V02 putter.
const mallet = {
  L: {
    wrist: new Vector3(-0.061557, -0.106877, 0.000916),
    rotation: new Quaternion(-0.636906, -0.0584, 0.372672, 0.672351),
    pole: new Vector3(.64, -.68, -.48),
    digits: {
      Index: [-0.006933, 0.039056, -0.318162, 0.947206, 0.011816, 0.0088, -0.416507, 0.909013, 0.014833, -0.002077, -0.415232, 0.909592],
      Middle: [-0.104983, 0.21275, -0.429877, 0.871161, 0.0, 0.0, -0.428862, 0.90337, 0.0, 0.0, -0.589121, 0.808045],
      Ring: [-0.171897, 0.220555, -0.590208, 0.757273, 0.0, 0.0, -0.271734, 0.962372, 0.006026, 0.009718, -0.53223, 0.846522],
      Little: [-0.130381, 0.135797, -0.680194, 0.708446, 0.0, 0.0, -0.099437, 0.995044, -0.005152, -0.008112, -0.529513, 0.848247],
      Thumb: [0.687231, -0.265, 0.129078, 0.663948, -0.351361, -0.193624, -0.394707, 0.826597, -0.18395, -0.16549, -0.130469, 0.96008],
    },
  },
  R: {
    wrist: new Vector3(-0.035862, -0.011279, -0.05064),
    rotation: new Quaternion(0.647845, -0.628545, -0.332636, -0.273097),
    pole: new Vector3(-.83, -.62, .12),
    digits: {
      Index: [0.008228, 0.003234, 0.359465, 0.933117, 0.012293, -0.008731, 0.432902, 0.901315, 0.01422, 0.002108, 0.398197, 0.917187],
      Middle: [-0.141942, -0.225656, 0.513174, 0.815834, 0.0, 0.0, 0.396337, 0.918105, 0.0, 0.0, 0.602274, 0.79829],
      Ring: [-0.16006, -0.178738, 0.647624, 0.723199, 0.0, 0.0, 0.220134, 0.97547, 0.006634, -0.009313, 0.585165, 0.810834],
      Little: [-0.14862, -0.138024, 0.717515, 0.666359, 0.0, 0.0, 0.082441, 0.996596, -0.005233, 0.00806, 0.537998, 0.842891],
      Thumb: [0.705303, 0.241033, -0.219128, 0.62963, -0.386957, 0.214702, 0.370152, 0.816795, -0.241127, 0.179139, 0.230678, 0.925502],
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
function solve(arm, socket) {
  const { pose, inverseShoulder, origin, a, b } = arm;
  const local = socket.multiply(inverseShoulder);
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
  const correction = original.multiply(torso(tracks, clip.from).invert());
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
      side, pose, shoulder, inverseShoulder: shoulder.clone().invert(), upper, lower, hand,
      origin: upper.position.evaluate(clip.from),
      a: lower.position.evaluate(clip.from).normalizeToNew().scale(.268),
      b: hand.position.evaluate(clip.from).normalizeToNew().scale(.304),
    };
  });
  // Both shoulders are fixed relative to UpperChest in all three clips.
  // Sample the original path before writing any replacement keys.
  const trail = arms.find(arm => arm.side === 'R');
  const path = trail.hand.rotationQuaternion.getKeys().map(({ frame }) => ({
    frame, matrix: sample(socket, frame).multiply(sample(trail.hand, frame))
      .multiply(sample(trail.lower, frame)).multiply(sample(trail.upper, frame)).multiply(trail.shoulder).multiply(correction),
  }));
  for (const arm of arms) {
    const poses = path.map(({ matrix }) => solve(arm, matrix));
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
