import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import smgCastleUrl from '../assets/models/weapons/smg_castle.glb?url';
import pistolCastleUrl from '../assets/models/weapons/pistol_castle.glb?url';
import sniperCastleUrl from '../assets/models/weapons/sniper_castle.glb?url';
import shotgunCastleUrl from '../assets/models/weapons/shotgun_castle.glb?url';
import lmgCastleUrl from '../assets/models/weapons/lmg_castle.glb?url';
import rifleCastleUrl from '../assets/models/weapons/rifle_castle.glb?url';
import type { WeaponId } from './types';
import { cloneMeshMaterials } from './cloneMaterials';

export const WEAPON_GLB_IDS: WeaponId[] = ['pistol', 'smg', 'sniper', 'shotgun', 'lmg', 'rifle'];

export interface WeaponGlbAnchors {
  rightHand: [number, number, number];
  rightBack: [number, number, number];
  leftHand: [number, number, number];
  leftBack: [number, number, number];
}

export interface WeaponGlbMeta {
  bounds: THREE.Box3;
  size: THREE.Vector3;
  muzzle: THREE.Vector3;
  anchors: WeaponGlbAnchors;
}

interface WeaponGlbTemplate {
  scene: THREE.Group;
  meta: WeaponGlbMeta;
}

const CASTLE_URLS: Record<WeaponId, string> = {
  pistol: pistolCastleUrl,
  smg: smgCastleUrl,
  sniper: sniperCastleUrl,
  shotgun: shotgunCastleUrl,
  lmg: lmgCastleUrl,
  rifle: rifleCastleUrl,
};

// All castle GLBs are exported in real metres with origin at mid-length (muzzle -Z, up +Y).
// Anchors mirror the first-person grip specs in fpGrips.ts (used for reload hand paths).
const CASTLE_ANCHORS: Record<WeaponId, WeaponGlbAnchors> = {
  smg: {
    rightHand: [0.012, -0.15, 0.19],
    rightBack: [0.21, -0.34, 0.42],
    leftHand: [-0.012, -0.082, -0.175],
    leftBack: [-0.18, -0.33, 0.14],
  },
  pistol: {
    rightHand: [0.026, -0.105, 0.148],
    rightBack: [0.22, -0.31, 0.34],
    leftHand: [-0.026, -0.112, 0.146],
    leftBack: [-0.19, -0.3, 0.28],
  },
  sniper: {
    rightHand: [0.024, -0.06, 0.285],
    rightBack: [0.22, -0.31, 0.42],
    leftHand: [-0.018, -0.055, -0.115],
    leftBack: [-0.19, -0.3, 0.14],
  },
  shotgun: {
    rightHand: [0.026, -0.06, 0.228],
    rightBack: [0.22, -0.32, 0.44],
    leftHand: [-0.01, -0.05, -0.205],
    leftBack: [-0.19, -0.3, 0.1],
  },
  lmg: {
    rightHand: [0.028, -0.11, 0.207],
    rightBack: [0.22, -0.36, 0.46],
    leftHand: [-0.01, -0.09, -0.245],
    leftBack: [-0.2, -0.32, 0.12],
  },
  rifle: {
    rightHand: [0.026, -0.085, 0.295],
    rightBack: [0.22, -0.34, 0.46],
    leftHand: [-0.01, -0.062, -0.20],
    leftBack: [-0.19, -0.32, 0.1],
  },
};

const templates = new Map<WeaponId, WeaponGlbTemplate>();
const loadPromises = new Map<WeaponId, Promise<void>>();
const readyCallbacks = new Set<() => void>();

function notifyModelsReady(): void {
  if (!areWeaponGlbModelsReady()) return;
  const callbacks = [...readyCallbacks];
  readyCallbacks.clear();
  for (const cb of callbacks) cb();
}

function prepareTemplate(weapon: WeaponId, scene: THREE.Group): WeaponGlbTemplate {
  scene.updateMatrixWorld(true);
  void weapon;
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) mesh.geometry.userData.shared = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const raw of mats) {
      const mat = raw as THREE.MeshStandardMaterial;
      if (!mat || !mat.isMeshStandardMaterial) continue;
      // Baked PBR atlas already contains authored patina / roughness / normal detail.
      mat.envMapIntensity = 1.0;
      mat.metalness = Math.min(1.0, mat.metalness ?? 1.0);
      mat.roughness = Math.min(1.0, Math.max(0.5, mat.roughness ?? 1.0));
      if (mat.normalMap) mat.normalScale.set(1.0, 1.0);
      // Weapon GLBs load asynchronously after initial smoothSceneTextures(), so
      // enforce crisp anisotropic filtering directly on every texture slot.
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) {
        if (!tex) continue;
        tex.anisotropy = 8;
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.needsUpdate = true;
      }
      // Keep each weapon's authored baseColorFactor / texture albedo untouched.
    }
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  });
  const bounds = new THREE.Box3().setFromObject(scene);
  const size = bounds.getSize(new THREE.Vector3());
  const meta: WeaponGlbMeta = {
    bounds,
    size,
    muzzle: new THREE.Vector3(0, bounds.min.y + size.y * 0.55, bounds.min.z),
    anchors: CASTLE_ANCHORS[weapon],
  };
  // Muzzle = centroid of the frontmost vertices (barrel tip rather than bbox corner).
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let count = 0;
  const frontZ = bounds.min.z + Math.max(0.01, size.z * 0.06);
  const v = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.z <= frontZ) {
        sumX += v.x;
        sumY += v.y;
        sumZ += v.z;
        count++;
      }
    }
  });
  if (count > 0) meta.muzzle.set(sumX / count, sumY / count, sumZ / count);
  return { scene, meta };
}

/** Load the five castle (steampunk) weapon GLBs shared by every mode and map. */
export function preloadWeaponGlbModels(): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const id of WEAPON_GLB_IDS) {
    if (templates.has(id)) continue;
    let p = loadPromises.get(id);
    if (!p) {
      p = new GLTFLoader()
        .loadAsync(CASTLE_URLS[id])
        .then((gltf) => {
          templates.set(id, prepareTemplate(id, gltf.scene as THREE.Group));
          notifyModelsReady();
        })
        .catch((err) => {
          console.warn(`Castle weapon GLB failed to load (${id}).`, err);
          loadPromises.delete(id);
        });
      loadPromises.set(id, p);
    }
    pending.push(p);
  }
  return Promise.all(pending).then(() => undefined);
}

/** Backwards-compatible alias used by loading code. */
export function preloadCastleWeaponModels(): Promise<void> {
  return preloadWeaponGlbModels();
}

export function areWeaponGlbModelsReady(): boolean {
  return WEAPON_GLB_IDS.every((id) => templates.has(id));
}

export function onWeaponGlbModelsReady(cb: () => void): void {
  if (areWeaponGlbModelsReady()) {
    cb();
    return;
  }
  readyCallbacks.add(cb);
}

export function isCastleWeaponModelReady(weapon?: WeaponId): boolean {
  if (weapon) return templates.has(weapon);
  return areWeaponGlbModelsReady();
}

export function isCastleSmgModelReady(): boolean {
  return templates.has('smg');
}

/** Compile the shared castle weapon materials during loading. */
export async function warmupWeaponGlbModels(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
): Promise<void> {
  for (const tpl of templates.values()) {
    try {
      await renderer.compileAsync(tpl.scene, camera);
    } catch {
      try {
        renderer.compile(tpl.scene, camera);
      } catch {
        // Best-effort; material compiles lazily on first render.
      }
    }
    const seen = new Set<THREE.Texture>();
    tpl.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        for (const value of Object.values(mat)) {
          const tex = value as THREE.Texture | null;
          if (!tex || !tex.isTexture || !tex.image || seen.has(tex)) continue;
          seen.add(tex);
          renderer.initTexture(tex);
        }
      }
    });
  }
}

export function getWeaponGlbMeta(weapon: WeaponId): WeaponGlbMeta | null {
  return templates.get(weapon)?.meta ?? null;
}

/** Clone one preloaded castle weapon model (shares geometry/textures with the template). */
export function createWeaponGlbModel(
  weapon: WeaponId,
): { scene: THREE.Group; meta: WeaponGlbMeta } | null {
  const tpl = templates.get(weapon);
  if (!tpl) return null;
  const scene = tpl.scene.clone(true) as THREE.Group;
  // Per-instance materials so first-person sunlit and bot third-person rim styling never collide.
  cloneMeshMaterials(scene);
  return { scene, meta: tpl.meta };
}
