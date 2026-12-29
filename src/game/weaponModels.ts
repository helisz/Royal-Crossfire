import * as THREE from 'three';
import { fitRifleAction, type RifleAction } from './rifleReload';
import { fitBarrel } from './barrelTrim';
import { instantiateTemplates, mergeGroupByMaterial, type MergedMeshTemplate } from './meshBatch';
import { createWeaponGlbModel, type WeaponGlbMeta } from './weaponGlbModels';
import type { WeaponId } from './types';

interface CachedThirdPersonGun {
  templates: MergedMeshTemplate[];
  muzzlePos: THREE.Vector3;
  parts: Partial<Record<DynamicGunPartKey, CachedGunPart>>;
}

type DynamicGunPartKey = 'slide' | 'bolt' | 'magazine' | 'loadingShell';
const DYNAMIC_GUN_PART_KEYS: DynamicGunPartKey[] = ['slide', 'bolt', 'magazine', 'loadingShell'];

interface CachedGunPart {
  templates: MergedMeshTemplate[];
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: THREE.Vector3;
}

function instantiateThirdPersonGun(cached: CachedThirdPersonGun): THREE.Group {
  const group = new THREE.Group();
  instantiateTemplates(group, cached.templates);
  const parts: GunParts = {};
  for (const key of DYNAMIC_GUN_PART_KEYS) {
    const part = cached.parts[key];
    if (!part) continue;
    const partGroup = new THREE.Group();
    partGroup.position.copy(part.pos);
    partGroup.quaternion.copy(part.quat);
    partGroup.scale.copy(part.scale);
    instantiateTemplates(partGroup, part.templates);
    group.add(partGroup);
    parts[key] = partGroup;
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.copy(cached.muzzlePos);
  group.add(muzzle);
  group.userData.muzzle = muzzle;
  group.userData.parts = parts;
  return group;
}

const thirdPersonGunCache = new Map<WeaponId, CachedThirdPersonGun>();

export interface GunOptions {
  firstPerson?: boolean;
  castle?: boolean;
}

/** Named sub-objects used by the first-person reload and ADS animations. */
export interface GunParts {
  rifleAction?: RifleAction;
  magazine?: THREE.Object3D;
  magazineSpare?: THREE.Object3D;
  loadingShell?: THREE.Object3D;
  slide?: THREE.Object3D;
  bolt?: THREE.Object3D;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
}

function addArmAnchor(
  group: THREE.Group,
  hand: [number, number, number],
  back: [number, number, number],
): THREE.Group {
  const arm = new THREE.Group();
  arm.userData.handPos = new THREE.Vector3(...hand);
  arm.userData.backPos = new THREE.Vector3(...back);
  group.add(arm);
  return arm;
}

function cloneMagazineSpare(
  group: THREE.Group,
  parts: GunParts,
  magazine: THREE.Object3D,
  name: string,
): void {
  parts.magazine = magazine;
  const spare = magazine.clone(true);
  spare.name = name;
  spare.visible = false;
  group.add(spare);
  parts.magazineSpare = spare;
}

function buildGlbGunGroup(
  weapon: WeaponId,
  model: THREE.Group,
  meta: WeaponGlbMeta,
  fp: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.add(model);
  const parts: GunParts = {};
  if (fp) {
    parts.rightArm = addArmAnchor(group, meta.anchors.rightHand, meta.anchors.rightBack);
    parts.leftArm = addArmAnchor(group, meta.anchors.leftHand, meta.anchors.leftBack);
  }

  if (weapon === 'lmg') {
    const magazine = model.getObjectByName('lmg_magazine');
    if (magazine) {
      if (fp) cloneMagazineSpare(group, parts, magazine, 'lmg_magazine_spare');
      else parts.magazine = magazine;
    }
    const bolt = model.getObjectByName('lmg_bolt');
    if (bolt) parts.bolt = bolt;
  }
  if (weapon === 'pistol') {
    const slide = model.getObjectByName('pistol_slide');
    if (slide) parts.slide = slide;
    const magazine = model.getObjectByName('pistol_magazine');
    if (magazine) {
      if (fp) cloneMagazineSpare(group, parts, magazine, 'pistol_magazine_spare');
      else parts.magazine = magazine;
    }
  }
  if (weapon === 'smg') {
    const magazine = model.getObjectByName('smg_magazine');
    if (magazine) {
      if (fp) cloneMagazineSpare(group, parts, magazine, 'smg_magazine_spare');
      else parts.magazine = magazine;
    }
  }
  if (weapon === 'sniper') {
    const magazine = model.getObjectByName('sniper_magazine');
    if (magazine) {
      if (fp) cloneMagazineSpare(group, parts, magazine, 'sniper_magazine_spare');
      else parts.magazine = magazine;
    }
    const bolt = model.getObjectByName('sniper_bolt');
    if (bolt) parts.bolt = bolt;
  }
  if (weapon === 'shotgun') {
    const pump = model.getObjectByName('shotgun_pump');
    if (pump) parts.bolt = pump;
    const shell = model.getObjectByName('shotgun_shell');
    if (shell) {
      shell.visible = false;
      parts.loadingShell = shell;
    }
  }
  if (weapon === 'rifle') {
    const bolt = model.getObjectByName('rifle_bolt');
    if (bolt) parts.bolt = bolt;
    // The baked clip was a closed box underneath the stock.
    model.getObjectByName('rifle_clip')?.removeFromParent();
    if (bolt) parts.rifleAction = fitRifleAction(group, bolt);
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.copy(meta.muzzle);
  group.add(muzzle);
  group.userData.muzzle = muzzle;
  group.userData.parts = parts;
  group.userData.glbModel = true;
  return group;
}

/**
 * Builds any weapon with its barrel pointing down -Z.
 * The returned group carries userData.muzzle and userData.parts.
 * All modes and maps use the five castle steampunk GLB models.
 */
export function buildGunModel(weapon: WeaponId, options: GunOptions = {}): THREE.Group {
  const fp = !!options.firstPerson;
  const glb = createWeaponGlbModel(weapon);
  if (glb) {
    const gun = buildGlbGunGroup(weapon, glb.scene, glb.meta, fp);
    if (options.castle && weapon !== 'rifle') fitBarrel(weapon, gun, glb.meta.bounds.min.z);
    return gun;
  }

  // Asset not loaded yet (or failed): return an empty placeholder group. The viewmodel
  // rebuilds each view once onWeaponGlbModelsReady fires.
  const group = new THREE.Group();
  if (!fp) {
    const cached = thirdPersonGunCache.get(weapon);
    if (cached) return instantiateThirdPersonGun(cached);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.06, -0.4);
  group.add(muzzle);
  group.userData.muzzle = muzzle;
  group.userData.parts = {};

  if (!fp) {
    const templates = mergeGroupByMaterial(group, { disableCastShadow: true, markShared: true });
    const cached: CachedThirdPersonGun = { templates, muzzlePos: muzzle.position.clone(), parts: {} };
    thirdPersonGunCache.set(weapon, cached);
    return instantiateThirdPersonGun(cached);
  }
  return group;
}
