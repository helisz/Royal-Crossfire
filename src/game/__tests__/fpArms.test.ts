import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MODEL_WEAPON_ORDER } from '../config';
import {
  FINGER_NAMES,
  FP_GRIP_PRESETS,
  blendCurl,
  cloneCurl,
  handQuaternion,
  mixCurl,
  segmentQuaternion,
  solveTwoBoneIK,
  type FingerCurl,
} from '../fpArmRig';
import { fpArmVariantFor } from '../fpArms';
import { getWeaponGripSpec } from '../fpGrips';

const weaponTypes: Record<string, string> = {
  pistol: 'pistol',
  smg: 'smg',
  sniper: 'sniper',
  shotgun: 'shotgun',
  lmg: 'lmg',
  theLastWord: 'pistol',
  hawkmoon: 'pistol',
  surosRegime: 'autoRifle',
  necrochasm: 'autoRifle',
  zhaloSupercell: 'smg',
  iceBreaker: 'sniper',
  blackSpindle: 'sniper',
  fourthHorseman: 'shotgun',
  universalRemote: 'shotgun',
  thunderlord: 'lmg',
};

describe('first-person arms rig', () => {
  it('maps teams and modes to the correct arm variant', () => {
    expect(fpArmVariantFor('blue', 'exigent')).toBe('specops');
    expect(fpArmVariantFor('red', 'exigent')).toBe('ranger');
    expect(fpArmVariantFor('blue', 'castle')).toBe('knight_blue');
    expect(fpArmVariantFor('red', 'castle')).toBe('knight_red');
  });

  it('ships a valid grip spec for every weapon in every mode', () => {
    for (const id of MODEL_WEAPON_ORDER) {
      const spec = getWeaponGripSpec(id, false, weaponTypes[id] as never);
      for (const side of [spec.left, spec.right]) {
        expect(side.contact.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...side.forward)).toBeGreaterThan(0.1);
        expect(Math.hypot(...side.back)).toBeGreaterThan(0.1);
        expect(FP_GRIP_PRESETS[side.grip]).toBeDefined();
      }
      expect(spec.reload.magGrab.every(Number.isFinite)).toBe(true);
      expect(spec.reload.rack.every(Number.isFinite)).toBe(true);
      expect(['mag', 'shotgun', 'sniperBolt']).toContain(spec.reload.kind);
      expect(spec.right.forward[2]).toBeLessThan(0);
    }
    for (const id of ['pistol', 'smg', 'sniper', 'shotgun', 'lmg'] as const) {
      const castle = getWeaponGripSpec(id, true, weaponTypes[id] as never);
      const base = getWeaponGripSpec(id, false, weaponTypes[id] as never);
      expect(castle).not.toBe(base);
      expect(castle.reload.magGrab).not.toEqual(base.reload.magGrab);
      for (const side of [castle.left, castle.right]) {
        expect(side.contact.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(...side.forward)).toBeGreaterThan(0.1);
        expect(Math.hypot(...side.back)).toBeGreaterThan(0.1);
      }
      if (castle.reload.kind === 'shotgun') {
        expect(castle.reload.shellEntry?.every(Number.isFinite)).toBe(true);
        expect(castle.reload.shellChamber?.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('defines finite finger curls for every preset', () => {
    for (const [name, preset] of Object.entries(FP_GRIP_PRESETS)) {
      for (const finger of FINGER_NAMES) {
        const angles = preset[finger];
        expect(angles).toHaveLength(3);
        for (const a of angles) {
          expect(Number.isFinite(a)).toBe(true);
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThanOrEqual(110);
        }
      }
      expect(name.length).toBeGreaterThan(0);
    }
  });

  it('blends curl presets smoothly', () => {
    const a = FP_GRIP_PRESETS.open;
    const b = FP_GRIP_PRESETS.fist;
    const mid = mixCurl(a, b, 0.5);
    for (const finger of FINGER_NAMES) {
      for (let i = 0; i < 3; i++) {
        expect(mid[finger][i]).toBeCloseTo((a[finger][i] + b[finger][i]) * 0.5, 5);
      }
    }
    const current = cloneCurl(a);
    blendCurl(current, b, 1);
    expect(current.index[0]).toBeCloseTo(b.index[0], 5);
  });

  it('builds an orthonormal right-handed hand basis from weapon-local axes', () => {
    const q = handQuaternion(
      new THREE.Quaternion(),
      [-0.1, 0, -1],
      [1, 0.1, 0],
    );
    expect(q.length()).toBeCloseTo(1, 5);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const back = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    expect(forward.x).toBeLessThan(0);
    expect(forward.z).toBeLessThan(-0.9);
    expect(back.x).toBeGreaterThan(0.9);
    expect(Math.abs(forward.dot(back))).toBeLessThan(1e-5);
    // Right hand palm faces -X while the fingers extend forward: pinky (-X local) maps down.
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    expect(side.y).toBeLessThan(-0.8);
  });

  it('maps segment directions onto canonical -Z', () => {
    const dir = new THREE.Vector3(0.3, -0.4, -0.86).normalize();
    const q = segmentQuaternion(dir, new THREE.Vector3(0, 1, 0));
    const mapped = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    expect(mapped.x).toBeCloseTo(dir.x, 2);
    expect(mapped.y).toBeCloseTo(dir.y, 2);
    expect(mapped.z).toBeCloseTo(dir.z, 2);
  });

  it('solves two-bone IK with fixed lengths and clamps unreachable targets', () => {
    const shoulder = new THREE.Vector3(0.3, -0.46, -0.18);
    const hand = new THREE.Vector3(0.05, -0.2, -0.55);
    const elbow = new THREE.Vector3();
    const adjShoulder = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const bend = new THREE.Vector3();
    const upper = 0.27;
    const fore = 0.26;
    solveTwoBoneIK(
      shoulder,
      hand,
      upper,
      fore,
      new THREE.Vector3(0.8, -0.8, 0.1),
      elbow,
      adjShoulder,
      dir,
      bend,
    );
    expect(adjShoulder.distanceTo(elbow)).toBeCloseTo(upper, 3);
    expect(elbow.distanceTo(hand)).toBeCloseTo(fore, 3);
    expect(adjShoulder.distanceTo(hand)).toBeLessThanOrEqual(upper + fore);

    const farHand = new THREE.Vector3(0, -1, -3);
    solveTwoBoneIK(
      shoulder,
      farHand,
      upper,
      fore,
      new THREE.Vector3(0, -1, 0),
      elbow,
      adjShoulder,
      dir,
      bend,
    );
    expect(adjShoulder.distanceTo(farHand)).toBeCloseTo(upper + fore - 0.004, 3);
    expect([elbow.x, elbow.y, elbow.z].every(Number.isFinite)).toBe(true);
  });

  it('keeps every preset assignable to a FingerCurl', () => {
    for (const preset of Object.values(FP_GRIP_PRESETS)) {
      const copy: FingerCurl = cloneCurl(preset);
      expect(Object.keys(copy).sort()).toEqual([...FINGER_NAMES].sort());
    }
  });
});
