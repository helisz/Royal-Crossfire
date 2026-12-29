import * as THREE from 'three';

/** Canonical first-person arm/hand bind-space constants shared with blender/fp_arms/build_fp_arms.py. */
export const FP_ARM_X = 0.55;
export const FP_SHOULDER_Z = 0;
export const FP_ELBOW_Z = -0.27;
export const FP_WRIST_Z = -0.53;

/** Palm surface reference point in canonical hand-local space (wrist at origin). */
export const FP_PALM_CENTER_LOCAL = new THREE.Vector3(0, -0.025, -0.060);
/** Palm centre used for orienting thumb curl targets. */
export const FP_PALM_TARGET_LOCAL = new THREE.Vector3(0, -0.055, -0.085);

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export const FINGER_NAMES: readonly FingerName[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
export const FINGER_BONE_KEYS: readonly string[] = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

export type FingerCurl = Record<FingerName, [number, number, number]>;
/** Grip presets are stored in degrees of joint flexion; converted to radians per frame. */
export type GripPresetName =
  | 'open'
  | 'relaxed'
  | 'pistol'
  | 'rifle'
  | 'foregrip'
  | 'mag'
  | 'pump'
  | 'bolt'
  | 'pressClip'
  | 'pinch'
  | 'trigger'
  | 'guard'
  | 'throwGrip'
  | 'fist'
  | 'brace';

function curl(thumb: number[], index: number[], middle: number[], ring: number[], pinky: number[]): FingerCurl {
  return {
    thumb: [thumb[0], thumb[1], thumb[2]] as [number, number, number],
    index: [index[0], index[1], index[2]] as [number, number, number],
    middle: [middle[0], middle[1], middle[2]] as [number, number, number],
    ring: [ring[0], ring[1], ring[2]] as [number, number, number],
    pinky: [pinky[0], pinky[1], pinky[2]] as [number, number, number],
  };
}

export const FP_GRIP_PRESETS: Record<GripPresetName, FingerCurl> = {
  open: curl([6, 8, 4], [4, 6, 3], [4, 6, 3], [5, 7, 4], [6, 8, 5]),
  relaxed: curl([20, 22, 12], [16, 26, 16], [18, 28, 18], [20, 30, 18], [22, 32, 20]),
  pistol: curl([32, 36, 22], [46, 62, 34], [62, 78, 44], [66, 82, 46], [70, 84, 48]),
  rifle: curl([36, 40, 24], [56, 76, 42], [64, 82, 46], [68, 84, 48], [72, 86, 50]),
  foregrip: curl([36, 44, 26], [62, 82, 48], [68, 86, 50], [70, 88, 52], [72, 90, 54]),
  mag: curl([34, 40, 24], [52, 74, 42], [60, 80, 46], [64, 82, 48], [68, 84, 50]),
  pump: curl([38, 46, 28], [66, 86, 50], [70, 88, 52], [72, 90, 54], [74, 92, 56]),
  bolt: curl([40, 42, 26], [54, 62, 34], [46, 58, 32], [40, 54, 30], [36, 50, 28]),
  pressClip: curl([14, 13, 7], [30, 36, 22], [32, 42, 24], [38, 48, 26], [42, 54, 32]),
  pinch: curl([34, 38, 24], [44, 58, 32], [52, 68, 38], [58, 74, 42], [62, 78, 44]),
  trigger: curl([30, 34, 20], [12, 22, 12], [60, 78, 44], [64, 82, 46], [68, 84, 48]),
  guard: curl([30, 34, 20], [8, 14, 8], [58, 76, 44], [64, 82, 46], [68, 84, 48]),
  throwGrip: curl([38, 42, 26], [58, 72, 42], [62, 76, 44], [66, 80, 46], [70, 82, 48]),
  fist: curl([46, 52, 32], [76, 92, 56], [80, 96, 58], [82, 98, 60], [84, 98, 60]),
  brace: curl([24, 30, 18], [34, 46, 26], [40, 54, 30], [44, 58, 32], [48, 60, 34]),
};

export function cloneCurl(src: FingerCurl): FingerCurl {
  return {
    thumb: [src.thumb[0], src.thumb[1], src.thumb[2]],
    index: [src.index[0], src.index[1], src.index[2]],
    middle: [src.middle[0], src.middle[1], src.middle[2]],
    ring: [src.ring[0], src.ring[1], src.ring[2]],
    pinky: [src.pinky[0], src.pinky[1], src.pinky[2]],
  };
}

/** Blend `current` toward `target` in degrees with an exponential time constant. */
export function blendCurl(current: FingerCurl, target: FingerCurl, alpha: number): void {
  for (const fn of FINGER_NAMES) {
    const c = current[fn];
    const t = target[fn];
    c[0] += (t[0] - c[0]) * alpha;
    c[1] += (t[1] - c[1]) * alpha;
    c[2] += (t[2] - c[2]) * alpha;
  }
}

/** Blend two presets without mutating either one. */
export function mixCurl(a: FingerCurl, b: FingerCurl, t: number, out?: FingerCurl): FingerCurl {
  const dst = out ?? cloneCurl(a);
  for (const fn of FINGER_NAMES) {
    const x = a[fn];
    const y = b[fn];
    dst[fn][0] = x[0] + (y[0] - x[0]) * t;
    dst[fn][1] = x[1] + (y[1] - x[1]) * t;
    dst[fn][2] = x[2] + (y[2] - x[2]) * t;
  }
  return dst;
}

const tmpBasisX = new THREE.Vector3();
const tmpBasisY = new THREE.Vector3();
const tmpBasisZ = new THREE.Vector3();
const tmpFwd = new THREE.Vector3();
const tmpBack = new THREE.Vector3();
const tmpBasis = new THREE.Matrix4();

/**
 * Build a world quaternion for the canonical hand frame from two weapon-local axes:
 * `forward` is the direction the fingers extend when straight (canonical -Z) and
 * `back` is the back-of-hand direction (canonical +Y). Both are in weapon-local space.
 */
export function handQuaternion(
  weaponQuat: THREE.Quaternion,
  forward: [number, number, number] | THREE.Vector3,
  back: [number, number, number] | THREE.Vector3,
  out = new THREE.Quaternion(),
): THREE.Quaternion {
  if (Array.isArray(forward)) tmpFwd.set(forward[0], forward[1], forward[2]);
  else tmpFwd.copy(forward);
  if (Array.isArray(back)) tmpBack.set(back[0], back[1], back[2]);
  else tmpBack.copy(back);
  tmpFwd.normalize();
  // canonical +Z maps to -forward (backward toward wrist), canonical +Y maps to back-of-hand.
  tmpBasisZ.copy(tmpFwd).multiplyScalar(-1);
  tmpBasisY.copy(tmpBack);
  tmpBasisY.addScaledVector(tmpBasisZ, -tmpBasisY.dot(tmpBasisZ));
  if (tmpBasisY.lengthSq() < 1e-6) {
    tmpBasisY.set(0, 1, 0).addScaledVector(tmpBasisZ, -tmpBasisZ.y);
    if (tmpBasisY.lengthSq() < 1e-6) tmpBasisY.set(1, 0, 0).addScaledVector(tmpBasisZ, -tmpBasisZ.x);
  }
  tmpBasisY.normalize();
  tmpBasisX.crossVectors(tmpBasisY, tmpBasisZ).normalize();
  tmpBasis.makeBasis(tmpBasisX, tmpBasisY, tmpBasisZ);
  out.setFromRotationMatrix(tmpBasis);
  return out.premultiply(weaponQuat);
}

/**
 * Orientation for an arm segment whose bind direction is canonical -Z and bind dorsal
 * direction is canonical +Y, given a desired world direction and dorsal hint.
 */
export function segmentQuaternion(
  direction: THREE.Vector3,
  upHint: THREE.Vector3,
  out = new THREE.Quaternion(),
): THREE.Quaternion {
  tmpBasisZ.copy(direction).normalize().negate();
  tmpBasisY.copy(upHint);
  tmpBasisY.addScaledVector(tmpBasisZ, -tmpBasisY.dot(tmpBasisZ));
  if (tmpBasisY.lengthSq() < 1e-6) {
    tmpBasisY.set(0, 1, 0).addScaledVector(tmpBasisZ, -tmpBasisZ.y);
    if (tmpBasisY.lengthSq() < 1e-6) tmpBasisY.set(1, 0, 0).addScaledVector(tmpBasisZ, -tmpBasisZ.x);
  }
  tmpBasisY.normalize();
  tmpBasisX.crossVectors(tmpBasisY, tmpBasisZ).normalize();
  tmpBasis.makeBasis(tmpBasisX, tmpBasisY, tmpBasisZ);
  return out.setFromRotationMatrix(tmpBasis);
}

/** Two-bone IK: returns elbow position and (possibly shoulder-adjusted) start. */
export function solveTwoBoneIK(
  shoulder: THREE.Vector3,
  hand: THREE.Vector3,
  upperLen: number,
  foreLen: number,
  pole: THREE.Vector3,
  outElbow: THREE.Vector3,
  outShoulder: THREE.Vector3,
  outDir: THREE.Vector3,
  outBend: THREE.Vector3,
): number {
  outShoulder.copy(shoulder);
  const maxReach = Math.max(0.02, upperLen + foreLen - 0.004);
  const minReach = Math.max(0.02, Math.abs(upperLen - foreLen) + 0.02);
  outDir.subVectors(hand, outShoulder);
  let dist = outDir.length();
  if (dist > maxReach && dist > 1e-5) {
    // Pull the shoulder toward the hand so the arm never stretches/detaches.
    outShoulder.copy(hand).addScaledVector(outDir, -maxReach / dist);
    outDir.subVectors(hand, outShoulder);
    dist = maxReach;
  } else if (dist < minReach) {
    if (dist < 1e-5) outDir.set(0, 0, -1);
    else outDir.multiplyScalar(1 / dist);
    outShoulder.copy(hand).addScaledVector(outDir, -minReach);
    outDir.subVectors(hand, outShoulder);
    dist = minReach;
  }
  outDir.normalize();
  const a = (upperLen * upperLen - foreLen * foreLen + dist * dist) / (2 * Math.max(1e-5, dist));
  const h2 = upperLen * upperLen - a * a;
  const h = Math.sqrt(Math.max(0, h2));
  outBend.copy(pole);
  outBend.addScaledVector(outDir, -outBend.dot(outDir));
  if (outBend.lengthSq() < 1e-6) outBend.set(0, -1, 0.25);
  outBend.normalize();
  outElbow.copy(outShoulder).addScaledVector(outDir, a).addScaledVector(outBend, h);
  return dist;
}
