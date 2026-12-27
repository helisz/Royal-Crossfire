import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import specopsUrl from '../assets/models/fp_arms_specops.glb?url';
import rangerUrl from '../assets/models/fp_arms_ranger.glb?url';
import knightBlueUrl from '../assets/models/fp_arms_knight_blue.glb?url';
import knightRedUrl from '../assets/models/fp_arms_knight_red.glb?url';
import type { Team } from './types';
import { applyToonRim, toToonMaterial } from './stylized';
import {
  FINGER_BONE_KEYS,
  FINGER_NAMES,
  FP_GRIP_PRESETS,
  FP_PALM_CENTER_LOCAL,
  FP_PALM_TARGET_LOCAL,
  blendCurl,
  cloneCurl,
  handQuaternion,
  mixCurl,
  segmentQuaternion,
  solveTwoBoneIK,
  type FingerCurl,
  type FingerName,
  type GripPresetName,
} from './fpArmRig';

export type FpArmVariant = 'specops' | 'ranger' | 'knight_blue' | 'knight_red';
export type FpArmCharacterVariant = 'exigent' | 'castle';

const FP_ARM_URLS: Record<FpArmVariant, string> = {
  specops: specopsUrl,
  ranger: rangerUrl,
  knight_blue: knightBlueUrl,
  knight_red: knightRedUrl,
};

export function fpArmVariantFor(team: Team, characterVariant: FpArmCharacterVariant): FpArmVariant {
  if (characterVariant === 'castle') return team === 'red' ? 'knight_red' : 'knight_blue';
  return team === 'red' ? 'ranger' : 'specops';
}

interface FingerChainRest {
  boneNames: [string, string, string];
  /** Joint rest positions in canonical hand-local space (wrist at origin). */
  joints: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  /** Flexion axes in canonical hand-local space (positive angle curls toward the palm). */
  axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
}

interface SideArmRest {
  upperPos: THREE.Vector3;
  forePos: THREE.Vector3;
  handPos: THREE.Vector3;
  upperLen: number;
  foreLen: number;
  fingers: Record<FingerName, FingerChainRest>;
  upperBone: string;
  foreBone: string;
  handBone: string;
}

interface FpArmTemplate {
  scene: THREE.Group;
  material: THREE.Material;
  restByName: Map<string, THREE.Matrix4>;
  restPosByName: Map<string, THREE.Vector3>;
  sides: Record<'R' | 'L', SideArmRest>;
}

const templates = new Map<FpArmVariant, FpArmTemplate>();
const loads = new Map<FpArmVariant, Promise<void>>();
const failures = new Set<FpArmVariant>();
const readyCallbacks = new Map<FpArmVariant, Set<() => void>>();

function sidePrefix(side: 'R' | 'L'): string {
  return side;
}

function buildTemplate(_variant: FpArmVariant, gltfScene: THREE.Group): FpArmTemplate {
  gltfScene.updateMatrixWorld(true);
  const restByName = new Map<string, THREE.Matrix4>();
  const restPosByName = new Map<string, THREE.Vector3>();
  const bones: Array<[string, THREE.Bone]> = [];
  gltfScene.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (!bone.isBone) return;
    restByName.set(bone.name, bone.matrixWorld.clone());
    restPosByName.set(bone.name, new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld));
    bones.push([bone.name, bone]);
  });

  const getPos = (name: string): THREE.Vector3 => {
    const p = restPosByName.get(name);
    if (!p) throw new Error(`fp_arms missing bone ${name}`);
    return p.clone();
  };
  const buildSide = (side: 'R' | 'L'): SideArmRest => {
    const p = sidePrefix(side);
    const upperPos = getPos(`${p}_UpperArm`);
    const forePos = getPos(`${p}_Forearm`);
    const handPos = getPos(`${p}_Hand`);
    const fingers = {} as Record<FingerName, FingerChainRest>;
    const targetLocal = FP_PALM_TARGET_LOCAL;
    for (const fn of FINGER_NAMES) {
      const key = FINGER_BONE_KEYS[FINGER_NAMES.indexOf(fn)];
      const names: [string, string, string] = [`${p}_${key}1`, `${p}_${key}2`, `${p}_${key}3`];
      const worldJoints = names.map((n) => getPos(n));
      const joints = worldJoints.map((j) => j.sub(handPos)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      let axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      if (fn === 'thumb') {
        const dirs: THREE.Vector3[] = [
          joints[1].clone().sub(joints[0]).normalize(),
          joints[2].clone().sub(joints[1]).normalize(),
          joints[2].clone().sub(joints[1]).normalize(),
        ];
        axes = dirs.map((dir, i) => {
          const toTarget = targetLocal.clone().sub(joints[i]);
          const axis = new THREE.Vector3().crossVectors(dir, toTarget);
          if (axis.lengthSq() < 1e-6) return new THREE.Vector3(-1, 0, 0);
          return axis.normalize();
        }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      } else {
        const axis = new THREE.Vector3(-1, 0, 0);
        axes = [axis.clone(), axis.clone(), axis.clone()];
      }
      fingers[fn] = { boneNames: names, joints, axes };
    }
    return {
      upperPos,
      forePos,
      handPos,
      upperLen: forePos.distanceTo(upperPos),
      foreLen: handPos.distanceTo(forePos),
      fingers,
      upperBone: `${p}_UpperArm`,
      foreBone: `${p}_Forearm`,
      handBone: `${p}_Hand`,
    };
  };

  // Convert the imported standard material to the game's toon shading once and share it.
  let material: THREE.Material | null = null;
  gltfScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) mesh.geometry.userData.shared = true;
    const rawMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
    if (!material && rawMat) {
      const toon = toToonMaterial(rawMat) as THREE.MeshToonMaterial;
      toon.side = THREE.FrontSide;
      toon.color.setRGB(1, 1, 1);
      applyToonRim(toon, '#ffe5c4', 0.2, 'fp-arms', 1.1, 1.04);
      const map = toon.map;
      if (map) {
        map.anisotropy = 8;
        map.magFilter = THREE.LinearFilter;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.needsUpdate = true;
      }
      material = toon;
    }
  });
  if (!material) {
    material = new THREE.MeshToonMaterial({ color: '#7b8797' });
  }

  return {
    scene: gltfScene,
    material,
    restByName,
    restPosByName,
    sides: { R: buildSide('R'), L: buildSide('L') },
  };
}

function flushReady(variant: FpArmVariant): void {
  const cbs = readyCallbacks.get(variant);
  if (!cbs) return;
  const list = [...cbs];
  cbs.clear();
  for (const cb of list) cb();
}

/** Load a dedicated first-person arm variant (deduplicated / cached). */
export function preloadFpArms(variant: FpArmVariant, onReady?: () => void): Promise<void> {
  if (templates.has(variant)) {
    onReady?.();
    return Promise.resolve();
  }
  if (onReady && !failures.has(variant)) {
    let set = readyCallbacks.get(variant);
    if (!set) {
      set = new Set();
      readyCallbacks.set(variant, set);
    }
    set.add(onReady);
  }
  let p = loads.get(variant);
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(FP_ARM_URLS[variant])
      .then((gltf) => {
        templates.set(variant, buildTemplate(variant, gltf.scene as THREE.Group));
        flushReady(variant);
      })
      .catch((err) => {
        failures.add(variant);
        console.warn(`First-person arms GLB failed to load (${variant}); keeping legacy fallback.`, err);
        readyCallbacks.delete(variant);
      });
    loads.set(variant, p);
  }
  return p;
}

export function areFpArmsReady(variant: FpArmVariant): boolean {
  return templates.has(variant);
}

/** Kick off loading of both Exigent arm variants used by all non-castle modes. */
export function preloadDefaultFpArms(onReady?: () => void): void {
  void preloadFpArms('specops', onReady);
  void preloadFpArms('ranger', onReady);
}

export function preloadCastleFpArms(): Promise<void> {
  return Promise.all([preloadFpArms('knight_blue'), preloadFpArms('knight_red')]).then(() => undefined);
}

/** Warm up both knight arm variants during castle loading. */
export async function warmupFpArms(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  variants: readonly FpArmVariant[],
): Promise<void> {
  for (const variant of variants) {
    const tpl = templates.get(variant);
    if (!tpl) continue;
    const test = createFpArms(variant);
    if (!test) continue;
    const scene = new THREE.Scene();
    scene.add(test.root);
    // Put the rig in a plausible viewmodel pose so the skinned mesh bounds are exercised.
    const q = new THREE.Quaternion();
    const right = new THREE.Vector3(0.2, -0.25, -0.55);
    const left = new THREE.Vector3(-0.02, -0.22, -0.45);
    test.setVisible(true);
    test.applyPose(
      {
        right: { contact: right, quaternion: q, scale: 1, grip: 'pistol' },
        left: { contact: left, quaternion: q, scale: 1, grip: 'foregrip' },
        rightShoulder: new THREE.Vector3(0.32, -0.4, -0.12),
        leftShoulder: new THREE.Vector3(-0.3, -0.4, -0.12),
      },
      0.016,
    );
    try {
      await renderer.compileAsync(scene, camera);
    } catch {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Best effort.
      }
    }
    test.dispose();
  }
}

export interface FpHandPose {
  /** World-space palm contact point on the weapon / prop. */
  contact: THREE.Vector3;
  /** World-space canonical hand orientation (see fpArmRig.handQuaternion). */
  quaternion: THREE.Quaternion;
  /** Hand + arm scale multiplier. */
  scale: number;
  /** Target grip preset or explicit curl angles (degrees). */
  grip: GripPresetName | FingerCurl;
  /** Optional blend between two grip presets (overrides `grip` when present). */
  gripMix?: { from: GripPresetName | FingerCurl; to: GripPresetName | FingerCurl; t: number };
  /** 0..1 trigger squeeze (adds extra index-finger curl). */
  trigger?: number;
  /** Optional per-hand wrist twist around the forearm direction (radians). */
  wristRoll?: number;
}

export interface FpArmsPose {
  left: FpHandPose;
  right: FpHandPose;
  leftShoulder: THREE.Vector3;
  rightShoulder: THREE.Vector3;
  leftPole?: THREE.Vector3;
  rightPole?: THREE.Vector3;
}

export interface FpArms {
  root: THREE.Group;
  setVisible(visible: boolean): void;
  applyPose(pose: FpArmsPose, dt: number): void;
  dispose(): void;
}

const _scaleVec = new THREE.Vector3();
const _upperDir = new THREE.Vector3();
const _foreDir = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _shoulder = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _handUp = new THREE.Vector3();
const _upHint = new THREE.Vector3();
const _wrist = new THREE.Vector3();
const _palmOffset = new THREE.Vector3();
const _tmpV = new THREE.Vector3();
const _tmpMat = new THREE.Matrix4();
const _tmpMat2 = new THREE.Matrix4();
const _tmpMat3 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _qUpper = new THREE.Quaternion();
const _qFore = new THREE.Quaternion();
const _qHand = new THREE.Quaternion();
const _tNeg = new THREE.Matrix4();
const _baseMat = new THREE.Matrix4();
const _handSkin = new THREE.Matrix4();
const _rotMat = new THREE.Matrix4();
const _cumul = new THREE.Matrix4();
const _boneTmp = new THREE.Matrix4();
const _rightPole = new THREE.Vector3(0.82, -0.78, 0.12);
const _leftPole = new THREE.Vector3(-0.82, -0.78, 0.12);
const _zero = new THREE.Vector3(0, 0, 0);

function composeBoneFromSkin(bone: THREE.Bone, skin: THREE.Matrix4, rest: THREE.Matrix4): void {
  _boneTmp.multiplyMatrices(skin, rest);
  _boneTmp.decompose(bone.position, bone.quaternion, bone.scale);
}

export function createFpArms(variant: FpArmVariant): FpArms | null {
  const tpl = templates.get(variant);
  if (!tpl) return null;

  const cloned = cloneSkeleton(tpl.scene);
  cloned.updateMatrixWorld(true);
  const root = new THREE.Group();
  root.name = `FpArms_${variant}`;
  const meshes: THREE.SkinnedMesh[] = [];
  const boneMap = new Map<string, THREE.Bone>();
  cloned.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) meshes.push(skinned);
    const bone = obj as THREE.Bone;
    if (bone.isBone) boneMap.set(bone.name, bone);
  });
  for (const mesh of meshes) {
    mesh.removeFromParent();
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.material = tpl.material;
    root.add(mesh);
  }
  for (const bone of boneMap.values()) {
    bone.removeFromParent();
    root.add(bone);
  }

  const bone = (name: string): THREE.Bone => {
    const b = boneMap.get(name);
    if (!b) throw new Error(`fp arms missing cloned bone ${name}`);
    return b;
  };

  const currentCurl: Record<'R' | 'L', FingerCurl> = {
    R: cloneCurl(FP_GRIP_PRESETS.relaxed),
    L: cloneCurl(FP_GRIP_PRESETS.relaxed),
  };
  const targetCurl: FingerCurl = cloneCurl(FP_GRIP_PRESETS.relaxed);
  let lastVisible = false;

  const applySide = (
    side: 'R' | 'L',
    pose: FpHandPose,
    shoulder: THREE.Vector3,
    pole: THREE.Vector3,
    dt: number,
  ): void => {
    const rest = tpl.sides[side];
    const scale = Math.max(0.2, Math.min(2.5, pose.scale));
    // finger pose smoothing
    if (pose.gripMix) {
      const a = typeof pose.gripMix.from === 'string' ? FP_GRIP_PRESETS[pose.gripMix.from] : pose.gripMix.from;
      const b = typeof pose.gripMix.to === 'string' ? FP_GRIP_PRESETS[pose.gripMix.to] : pose.gripMix.to;
      mixCurl(a, b, THREE.MathUtils.clamp(pose.gripMix.t, 0, 1), targetCurl);
    } else {
      const preset = typeof pose.grip === 'string' ? FP_GRIP_PRESETS[pose.grip] : pose.grip;
      for (const fn of FINGER_NAMES) {
        const src = preset[fn];
        const dst = targetCurl[fn];
        dst[0] = src[0];
        dst[1] = src[1];
        dst[2] = src[2];
      }
    }
    const alpha = 1 - Math.exp(-Math.max(0, dt) * 16);
    blendCurl(currentCurl[side], targetCurl, alpha);

    // Wrist target from palm contact point.
    _qHand.copy(pose.quaternion);
    if (pose.wristRoll) {
      _tmpQuat.setFromAxisAngle(_tmpV.set(0, 0, -1).applyQuaternion(_qHand), pose.wristRoll);
      _qHand.premultiply(_tmpQuat);
    }
    _palmOffset.copy(FP_PALM_CENTER_LOCAL).applyQuaternion(_qHand).multiplyScalar(scale);
    _wrist.copy(pose.contact).sub(_palmOffset);

    const upperLen = rest.upperLen * scale;
    const foreLen = rest.foreLen * scale;
    solveTwoBoneIK(shoulder, _wrist, upperLen, foreLen, pole, _elbow, _shoulder, _dir, _bend);
    _upperDir.subVectors(_elbow, _shoulder).normalize();
    _foreDir.subVectors(_wrist, _elbow).normalize();
    _handUp.set(0, 1, 0).applyQuaternion(_qHand);

    // Upper arm roll follows the world-up; forearm twist follows the hand's back-of-hand.
    segmentQuaternion(_upperDir, _upHint.set(0, 1, 0), _qUpper);
    _upHint.copy(_handUp);
    segmentQuaternion(_foreDir, _upHint, _qFore);
    _scaleVec.setScalar(scale);

    // --- arm bones ---
    const applyArmBone = (boneName: string, startPos: THREE.Vector3, quat: THREE.Quaternion, restStart: THREE.Vector3) => {
      _baseMat.compose(startPos, quat, _scaleVec);
      _tNeg.makeTranslation(-restStart.x, -restStart.y, -restStart.z);
      _tmpMat.multiplyMatrices(_baseMat, _tNeg);
      composeBoneFromSkin(bone(boneName), _tmpMat, tpl.restByName.get(boneName)!);
    };
    applyArmBone(rest.upperBone, _shoulder, _qUpper, rest.upperPos);
    applyArmBone(rest.foreBone, _elbow, _qFore, rest.forePos);

    // --- hand bone ---
    _baseMat.compose(_wrist, _qHand, _scaleVec);
    _tNeg.makeTranslation(-rest.handPos.x, -rest.handPos.y, -rest.handPos.z);
    _handSkin.multiplyMatrices(_baseMat, _tNeg);
    composeBoneFromSkin(bone(rest.handBone), _handSkin, tpl.restByName.get(rest.handBone)!);
    // --- fingers ---
    for (const fn of FINGER_NAMES) {
      const chain = rest.fingers[fn];
      const angles = currentCurl[side][fn];
      const idx = fn === 'index' ? pose.trigger ?? 0 : 0;
      _cumul.identity();
      for (let k = 0; k < 3; k++) {
        const j = chain.joints[k];
        let angleDeg = angles[k] + (k === 0 ? idx * 5 : k === 1 ? idx * 12 : idx * 9);
        // Trigger squeeze: pull index finger slightly back toward the trigger.
        const angle = THREE.MathUtils.degToRad(angleDeg);
        _tmpQuat.setFromAxisAngle(chain.axes[k], angle);
        _tmpMat.makeTranslation(j.x, j.y, j.z);
        _cumul.multiply(_tmpMat);
        _rotMat.makeRotationFromQuaternion(_tmpQuat);
        _cumul.multiply(_rotMat);
        _tmpMat2.makeTranslation(-j.x, -j.y, -j.z);
        _cumul.multiply(_tmpMat2);
        // skin matrix = baseMat * cumul * T(-handRest)
        _tmpMat3.multiplyMatrices(_baseMat, _cumul);
        _tmpMat3.multiply(_tNeg);
        composeBoneFromSkin(bone(chain.boneNames[k]), _tmpMat3, tpl.restByName.get(chain.boneNames[k])!);
      }
    }
  };

  const api: FpArms = {
    root,
    setVisible(visible: boolean) {
      root.visible = visible;
      lastVisible = visible;
    },
    applyPose(pose: FpArmsPose, dt: number) {
      if (!lastVisible && !root.visible) return;
      const d = Math.max(0.0001, Math.min(0.1, dt));
      applySide('R', pose.right, pose.rightShoulder, pose.rightPole ?? _rightPole, d);
      applySide('L', pose.left, pose.leftShoulder, pose.leftPole ?? _leftPole, d);
      root.updateMatrixWorld(true);
    },
    dispose() {
      root.removeFromParent();
      meshes.length = 0;
      boneMap.clear();
    },
  };
  root.visible = false;
  return api;
}

/** Convenience helper: build a world hand orientation from weapon local forward/back axes. */
export function makeHandQuaternion(
  weaponQuat: THREE.Quaternion,
  forward: [number, number, number],
  back: [number, number, number],
  out = new THREE.Quaternion(),
): THREE.Quaternion {
  return handQuaternion(weaponQuat, forward, back, out);
}

export { _zero as FP_ZERO_VECTOR };
