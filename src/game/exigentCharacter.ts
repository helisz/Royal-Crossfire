import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import armorCastleUrl from '../assets/models/armor_castle.glb?url';
import armorCastleHiUrl from '../assets/models/armor_castle_hi.glb?url';
import type { Team } from './types';
import { toonGradientMap } from './stylized';

/**
 * Castle knight armor character (ValveBiped-compatible rig).
 * Retargets the skeleton onto the game's character proportions and recolours
 * the authored blue cloth for the Red team.
 */

export interface ExigentPoseSource {
  root: THREE.Object3D;
  body: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  legL: THREE.Object3D;
  shinL: THREE.Object3D;
  footL: THREE.Object3D;
  legR: THREE.Object3D;
  shinR: THREE.Object3D;
  footR: THREE.Object3D;
  armRUpper: THREE.Object3D;
  armRFore: THREE.Object3D;
  armLUpper: THREE.Object3D;
  armLFore: THREE.Object3D;
  /** Optional secondary cape motion (driven when the character has cape bones). */
  cape?: CapeMotion;
}

export interface CapeMotion {
  /** Forward/back swing in radians (negative trails behind the character). */
  swing: number;
  /** Lateral sway in radians. */
  side: number;
  /** Outward spread of the side chains in radians. */
  flare: number;
  /** Twisting ripple across the chains. */
  twist: number;
  /** Gait/wind flutter amplitude. */
  flutter: number;
  /** Gait phase in radians. */
  phase: number;
  /** Elapsed time in seconds for idle wind waves. */
  time: number;
}

export interface ExigentCharacterInstance {
  root: THREE.Group;
  applyPose(source: ExigentPoseSource): void;
  /** Per-bot shadow LOD: distant bots don't enter the shadow pass. */
  setShadowCasting(enabled: boolean): void;
}

type BoneKey =
  | 'pelvis'
  | 'spine'
  | 'spine1'
  | 'spine2'
  | 'spine4'
  | 'neck'
  | 'head'
  | 'rUpper'
  | 'rFore'
  | 'rHand'
  | 'lUpper'
  | 'lFore'
  | 'lHand'
  | 'rThigh'
  | 'rCalf'
  | 'rFoot'
  | 'lThigh'
  | 'lCalf'
  | 'lFoot';

const BONE_TOKENS: Record<BoneKey, string> = {
  pelvis: 'Bip01_Pelvis_',
  spine: 'Bip01_Spine_44',
  spine1: 'Bip01_Spine1_',
  spine2: 'Bip01_Spine2_',
  spine4: 'Bip01_Spine4_',
  neck: 'Bip01_Neck1_',
  head: 'Bip01_Head1_',
  rUpper: 'Bip01_R_UpperArm_',
  rFore: 'Bip01_R_Forearm_',
  rHand: 'Bip01_R_Hand_',
  lUpper: 'Bip01_L_UpperArm_',
  lFore: 'Bip01_L_Forearm_',
  lHand: 'Bip01_L_Hand_',
  rThigh: 'Bip01_R_Thigh_',
  rCalf: 'Bip01_R_Calf_',
  rFoot: 'Bip01_R_Foot_',
  lThigh: 'Bip01_L_Thigh_',
  lCalf: 'Bip01_L_Calf_',
  lFoot: 'Bip01_L_Foot_',
  // Aliases are not in the union; keep lookup tokens only for driven bones above.
} as Record<BoneKey, string>;

const BONE_KEYS = Object.keys(BONE_TOKENS) as BoneKey[];
const SPINE_KEYS: readonly BoneKey[] = ['spine', 'spine1', 'spine2', 'spine4'];

export type CharacterVariant = 'castle';
type CharacterSource = 'castle' | 'castleHi';
const CHARACTER_URLS: Record<CharacterSource, string> = {
  castle: armorCastleUrl,
  castleHi: armorCastleHiUrl,
};
let castleHighRes = false;
let activeCastleSource: CharacterSource = 'castle';

/** Select whether the castle knight uses the 2K desktop texture set. Call before preloading. */
export function setCastleHighRes(enabled: boolean): void {
  castleHighRes = enabled;
}

function resolveSource(): CharacterSource | null {
  if (castleHighRes) {
    if (templates.castleHi) return 'castleHi';
    if (templates.castle) return 'castle';
  }
  if (templates.castle) return 'castle';
  if (templates.castleHi) return 'castleHi';
  return activeCastleSource;
}

const TEAM_HIGHLIGHT: Record<Team, string> = { blue: '#6F9CC9', red: '#C4635A' };
const TARGET_HEIGHT = 1.82;
const TARGET_HIP_Y = 0.85;
const TARGET_TORSO_PIVOT_Y = 0.87;
const TARGET_CHEST_Y = 1.36;
const TARGET_HEAD_Y = 1.6;
const PROC_FORE_ARM_LEN = 0.245;
const PROC_HIP_Y = 0.85;

interface AdaptedBone {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  torsoLocal?: THREE.Vector3;
  headLocal?: THREE.Vector3;
}

interface TemplateData {
  scene: THREE.Group;
  scale: number;
  boneNameByKey: Record<BoneKey, string>;
  restLocalByName: Map<string, THREE.Matrix4>;
  restWorldByName: Map<string, THREE.Matrix4>;
  adapted: Record<BoneKey, AdaptedBone>;
  teamMaterials: Record<Team, Map<string, THREE.Material>>;
  armLengths: { r: [number, number]; l: [number, number] };
}

const templates: Partial<Record<CharacterSource, TemplateData>> = {};
const loadStarted: Record<CharacterSource, boolean> = { castle: false, castleHi: false };
const loadFailed: Record<CharacterSource, boolean> = { castle: false, castleHi: false };
const readyCallbacks: Record<CharacterSource, Set<() => void>> = {
  castle: new Set(),
  castleHi: new Set(),
};

function findBone(scene: THREE.Object3D, token: string): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  scene.traverse((obj) => {
    if (!found && (obj as THREE.Bone).isBone && obj.name.includes(token)) {
      found = obj as THREE.Bone;
    }
  });
  return found;
}

function makeCanvasTexture(
  canvas: HTMLCanvasElement,
  source: THREE.Texture | null,
  colorSpace: THREE.ColorSpace,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = source ? source.flipY : false;
  texture.wrapS = source ? source.wrapS : THREE.ClampToEdgeWrapping;
  texture.wrapT = source ? source.wrapT : THREE.ClampToEdgeWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function drawSourceToCanvas(source: THREE.Texture, size?: number): HTMLCanvasElement | null {
  const image = source.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
  if (!image) return null;
  const width = size ?? (image.width as number) ?? 1024;
  const height = size ?? (image.height as number) ?? width;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, width, height);
  return canvas;
}

/** Hue-rotate the authored blue cloth (tabard / cape / plume) to crimson for the Red team. */
function recolourArmorMap(source: THREE.Texture, team: Team): THREE.CanvasTexture | null {
  if (team === 'blue') return null;
  const canvas = drawSourceToCanvas(source);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (delta < 1e-5) continue;
    let hue: number;
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
    const sat = max > 0 ? delta / max : 0;
    if (hue >= 185 && hue <= 278 && sat > 0.18 && max > 0.07) {
      const newHue = (((hue - 225) * 0.35 + 350) % 360 + 360) % 360;
      const newSat = Math.min(1, sat * 1.08);
      const newVal = Math.min(1, max * 1.12 + 0.02);
      const c = newVal * newSat;
      const h6 = newHue / 60;
      const x = c * (1 - Math.abs((h6 % 2) - 1));
      const m = newVal - c;
      let rr = 0;
      let gg = 0;
      let bb = 0;
      if (h6 < 1) { rr = c; gg = x; }
      else if (h6 < 2) { rr = x; gg = c; }
      else if (h6 < 3) { gg = c; bb = x; }
      else if (h6 < 4) { gg = x; bb = c; }
      else if (h6 < 5) { rr = x; bb = c; }
      else { rr = c; bb = x; }
      data[i] = Math.round(Math.min(1, rr + m) * 255);
      data[i + 1] = Math.round(Math.min(1, gg + m) * 255);
      data[i + 2] = Math.round(Math.min(1, bb + m) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeCanvasTexture(canvas, source, THREE.SRGBColorSpace);
}

/** Fresnel team-coloured rim glow so dark armour stays readable in shadowed maps. */
function applyTeamRim(
  mat: THREE.Material,
  team: Team,
  color: THREE.Color,
  strength = 0.42,
): void {
  const rimUniform = { value: color.clone() };
  const strengthUniform = { value: strength };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = rimUniform;
    shader.uniforms.uRimStrength = strengthUniform;
    shader.fragmentShader =
      'uniform vec3 uRimColor;\nuniform float uRimStrength;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float exigentNdv = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
         float exigentRim = pow(1.0 - exigentNdv, 2.3);
         totalEmissiveRadiance += uRimColor * exigentRim * uRimStrength;`,
      );
  };
  mat.customProgramCacheKey = () => `exigent-team-rim-${team}`;
}

/** Materials for the de-castle knight armor: baked PBR atlas + team cloth recolour + subtle rim. */
function convertArmorMaterials(root: THREE.Object3D): Record<Team, Map<string, THREE.Material>> {
  const teamMaterials: Record<Team, Map<string, THREE.Material>> = {
    blue: new Map(),
    red: new Map(),
  };
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh && !(obj as THREE.Mesh).isMesh) return;
    if (mesh.geometry) mesh.geometry.userData.shared = true;
    const sourceMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    if (!sourceMat) return;
    const matName = sourceMat.name || 'armor_knight';
    mesh.userData.exigentMatName = matName;
    if (seen.has(sourceMat)) return;
    seen.add(sourceMat);
    const baseMap = sourceMat.map ?? null;
    const redMap = baseMap ? recolourArmorMap(baseMap, 'red') : null;
    for (const team of ['blue', 'red'] as const) {
      const color = new THREE.Color(TEAM_HIGHLIGHT[team]);
      const mat = new THREE.MeshToonMaterial({
        name: `${matName}_${team}`,
        map: team === 'blue' ? baseMap : redMap ?? baseMap,
        gradientMap: toonGradientMap(),
        side: THREE.FrontSide,
      });
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
      applyTeamRim(mat, team, color, 0.26);
      teamMaterials[team].set(matName, mat);
    }
  });
  return teamMaterials;
}

function buildTemplate(gltfScene: THREE.Group): TemplateData {
  gltfScene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(gltfScene);
  const minY = Number.isFinite(bounds.min.y) ? bounds.min.y : 0;
  const sourceHeight = Math.max(0.1, bounds.max.y - minY);
  const scale = TARGET_HEIGHT / sourceHeight;

  const boneNameByKey = {} as Record<BoneKey, string>;
  const boneObjects = {} as Record<BoneKey, THREE.Bone>;
  for (const key of BONE_KEYS) {
    const bone = findBone(gltfScene, BONE_TOKENS[key]);
    if (!bone) throw new Error(`Exigent character missing bone ${BONE_TOKENS[key]}`);
    boneNameByKey[key] = bone.name;
    boneObjects[key] = bone;
  }

  const restLocalByName = new Map<string, THREE.Matrix4>();
  const restWorldByName = new Map<string, THREE.Matrix4>();
  gltfScene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      restLocalByName.set(obj.name, obj.matrix.clone());
      restWorldByName.set(obj.name, obj.matrixWorld.clone());
    }
  });

  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const rawPos = (key: BoneKey) =>
    new THREE.Vector3().setFromMatrixPosition(boneObjects[key].matrixWorld);
  const scaled = (pos: THREE.Vector3) =>
    new THREE.Vector3(-pos.x * scale, (pos.y - minY) * scale, -pos.z * scale);
  const pelvisRaw = scaled(rawPos('pelvis'));
  const chestRaw = scaled(rawPos('spine4'));
  const headRaw = scaled(rawPos('head'));
  const rawHip = pelvisRaw.y;
  const rawChest = chestRaw.y;
  const rawHead = headRaw.y;
  const mapHeight = (y: number): number => {
    const pts: Array<[number, number]> = [
      [0, 0],
      [rawHip, TARGET_HIP_Y],
      [rawChest, TARGET_CHEST_Y],
      [rawHead, TARGET_HEAD_Y],
      [TARGET_HEIGHT, TARGET_HEIGHT],
    ];
    if (y <= 0) return y;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      if (y <= x1 || i === pts.length - 1) {
        if (x1 - x0 < 1e-5) return y1;
        const t = Math.min(1, Math.max(0, (y - x0) / (x1 - x0)));
        return y0 + (y1 - y0) * t;
      }
    }
    return y;
  };

  const adapted = {} as Record<BoneKey, AdaptedBone>;
  const torsoRestPivot = new THREE.Vector3(0, TARGET_TORSO_PIVOT_Y, 0);
  const headRestPivot = new THREE.Vector3(0, TARGET_HEAD_Y, 0);
  for (const key of BONE_KEYS) {
    const source = boneObjects[key];
    const sPos = scaled(new THREE.Vector3().setFromMatrixPosition(source.matrixWorld));
    const pos = new THREE.Vector3(sPos.x, mapHeight(sPos.y), sPos.z);
    const sourceQuat = new THREE.Quaternion();
    source.matrixWorld.decompose(new THREE.Vector3(), sourceQuat, new THREE.Vector3());
    const quat = flip.clone().multiply(sourceQuat);
    const entry: AdaptedBone = { pos, quat };
    if (SPINE_KEYS.includes(key)) {
      entry.torsoLocal = pos.clone().sub(torsoRestPivot);
    }
    if (key === 'neck' || key === 'head') {
      entry.headLocal = pos.clone().sub(headRestPivot);
    }
    adapted[key] = entry;
  }
  const dist = (a: BoneKey, b: BoneKey) => adapted[a].pos.distanceTo(adapted[b].pos);
  const armLengths = {
    r: [dist('rUpper', 'rFore'), dist('rFore', 'rHand')] as [number, number],
    l: [dist('lUpper', 'lFore'), dist('lFore', 'lHand')] as [number, number],
  };

  const teamMaterials = convertArmorMaterials(gltfScene);

  return {
    scene: gltfScene,
    scale,
    boneNameByKey,
    restLocalByName,
    restWorldByName,
    adapted,
    teamMaterials,
    armLengths,
  };
}

function preloadCharacterVariant(variant: CharacterSource, onReady?: () => void): void {
  if (onReady) {
    if (templates[variant]) {
      onReady();
      return;
    }
    if (!loadFailed[variant]) readyCallbacks[variant].add(onReady);
  }
  if (loadStarted[variant] || loadFailed[variant] || typeof window === 'undefined' || !document.createElement) return;
  loadStarted[variant] = true;
  const loader = new GLTFLoader();
  const flush = () => {
    const callbacks = [...readyCallbacks[variant]];
    readyCallbacks[variant].clear();
    for (const cb of callbacks) cb();
  };
  loader.load(
    CHARACTER_URLS[variant],
    (gltf) => {
      try {
        templates[variant] = buildTemplate(gltf.scene);
        flush();
      } catch (error) {
        console.error(`Failed to prepare ${variant} character model`, error);
        loadFailed[variant] = true;
        flush();
      }
    },
    undefined,
    (error) => {
      console.error(`Failed to load ${variant} character model`, error);
      loadFailed[variant] = true;
      flush();
    },
  );
}

/** Load the castle knight armor character used by every TDM/Zombie match. */
export function preloadCastleCharacter(highRes = false): Promise<void> {
  activeCastleSource = highRes ? 'castleHi' : 'castle';
  return new Promise((resolve) => {
    preloadCharacterVariant(activeCastleSource, () => {
      if (templates[activeCastleSource]) {
        resolve();
        return;
      }
      // Hi-res asset failed: fall back to the standard 1K armor so matches still start.
      if (activeCastleSource === 'castleHi') {
        activeCastleSource = 'castle';
        preloadCharacterVariant('castle', () => resolve());
      } else {
        resolve();
      }
    });
  });
}

export function isCastleCharacterReady(): boolean {
  return !!templates.castle || !!templates.castleHi;
}

const courtArmour = new WeakMap<THREE.Material,THREE.Material>();

function brushedSteel(source: THREE.Material, team: Team) {
  const cached = courtArmour.get(source);
  if (cached) return cached;
  const mat = source.clone();
  applyTeamRim(mat, team, new THREE.Color(TEAM_HIGHLIGHT[team]), .12);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader,renderer) => {
    base.call(mat,shader,renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float steel = 1. - smoothstep(.03,.18,abs(diffuseColor.r - diffuseColor.b));
      float plane = dot(normalize(normal),normalize(vec3(.32,.84,.44)));
      float band = smoothstep(.66,.71,plane)*(1.-smoothstep(.79,.85,plane));
      outgoingLight *= mix(vec3(.76,.74,.78),vec3(.65,.72,.81),steel);
      // A cool reflected shadow under the polished band separates overlapping plates.
      float underside = 1. - smoothstep(-.18,.24,plane);
      float silver = steel * smoothstep(.03,.28,diffuseColor.g);
      outgoingLight *= 1. - silver * (.15 + .36 * underside);
      outgoingLight += vec3(.39,.43,.49)*silver*band;
      outgoingLight *= .56 + .44*smoothstep(.06,.33,exigentNdv);
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey=()=> 'court-armour-'+team;
  courtArmour.set(source,mat);
  return mat;
}

export function createExigentCharacter(team: Team, castle = false): ExigentCharacterInstance | null {
  const source = resolveSource();
  const tpl = source ? templates[source] : undefined;
  if (!tpl) return null;
  const root = cloneSkeleton(tpl.scene) as THREE.Group;
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);

  const materials = tpl.teamMaterials[team];
  const sourceMeshes: THREE.SkinnedMesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const currentMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
    const matName = (mesh.userData.exigentMatName as string | undefined) ?? currentMat?.name;
    if (matName && materials.has(matName)) {
      const sourceMat = materials.get(matName)!;
      mesh.material = castle ? brushedSteel(sourceMat, team) : sourceMat;
    }
    if (mesh.name.toLowerCase().includes('fp_arms')) {
      // First-person arms are exported as a second skinned mesh sharing the skeleton;
      // full-body bots only draw the complete armor mesh.
      mesh.visible = false;
      return;
    }
    // Restore frustum culling with a padded bind-pose bounding sphere (skinned limbs
    // can extend past the raw bind bounds; padding prevents edge popping).
    if (mesh.geometry) {
      mesh.geometry.userData.shared = true;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const bs = mesh.geometry.boundingSphere;
      if (bs && !mesh.geometry.userData.frustumPad) {
        bs.radius *= 1.4;
        mesh.geometry.userData.frustumPad = true;
      }
    }
    mesh.frustumCulled = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    sourceMeshes.push(mesh);
  });

  let skeleton: THREE.Skeleton | null = null;
  root.traverse((obj) => {
    if (!skeleton && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skeleton = (obj as THREE.SkinnedMesh).skeleton;
    }
  });
  const bones: THREE.Bone[] = skeleton ? [...(skeleton as THREE.Skeleton).bones] : [];
  const restLocal = bones.map((bone) => tpl.restLocalByName.get(bone.name) ?? bone.matrix.clone());
  const restWorldFallback = bones.map(
    (bone) => tpl.restWorldByName.get(bone.name) ?? new THREE.Matrix4(),
  );
  const tmpDecompose = new THREE.Vector3();
  const tmpDecomposeScale = new THREE.Vector3();
  interface CapeBoneRef {
    bone: THREE.Bone;
    restQuat: THREE.Quaternion;
    chainSign: number;
    lower: boolean;
  }
  const capeBones: CapeBoneRef[] = [];
  {
    for (let i = 0; i < bones.length; i++) {
      const m = /Cape_([LCR])_(Upper|Lower)/.exec(bones[i].name);
      if (!m) continue;
      const restQuat = new THREE.Quaternion();
      restLocal[i].decompose(tmpDecompose, restQuat, tmpDecomposeScale);
      const world = restWorldFallback[i];
      let chainSign = 0;
      if (m[1] === 'L') chainSign = 1;
      else if (m[1] === 'R') chainSign = -1;
      // Use the actual rest-pose lateral side so flare always pushes outward.
      const restX = world.elements[12];
      if (chainSign !== 0 && Math.abs(restX) > 1e-4) chainSign = Math.sign(restX);
      capeBones.push({ bone: bones[i], restQuat, chainSign, lower: m[2] === 'Lower' });
    }
  }
  const capeEuler = new THREE.Euler();
  const capeQuat = new THREE.Quaternion();
  const scaleVec = new THREE.Vector3(tpl.scale, tpl.scale, tpl.scale);
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpPos2 = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpQuat2 = new THREE.Quaternion();
  const tmpQuat3 = new THREE.Quaternion();
  const armFrame = new THREE.Quaternion();
  const tmpPoseQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpDir2 = new THREE.Vector3();
  const tmpVec = new THREE.Vector3();
  const tmpVec2 = new THREE.Vector3();
  const tmpBend = new THREE.Vector3();
  const tmpElbow = new THREE.Vector3();
  const tmpHand = new THREE.Vector3();
  const tmpShoulder = new THREE.Vector3();

  // Pre-allocated root-local pose matrices for the groups in characterModel.
  const mBody = new THREE.Matrix4();
  const mTorso = new THREE.Matrix4();
  const mHead = new THREE.Matrix4();
  const mLegL = new THREE.Matrix4();
  const mShinL = new THREE.Matrix4();
  const mFootL = new THREE.Matrix4();
  const mLegR = new THREE.Matrix4();
  const mShinR = new THREE.Matrix4();
  const mFootR = new THREE.Matrix4();
  const mArmRU = new THREE.Matrix4();
  const mArmRF = new THREE.Matrix4();
  const mArmLU = new THREE.Matrix4();
  const mArmLF = new THREE.Matrix4();

  const boneIndexByBone = new Map<THREE.Bone, number>();
  const parentIndex: number[] = [];
  bones.forEach((bone, index) => boneIndexByBone.set(bone, index));
  for (const bone of bones) {
    const parent = bone.parent as THREE.Bone | null;
    const index = parent ? boneIndexByBone.get(parent) : undefined;
    parentIndex.push(index ?? -1);
  }
  const desiredWorld = bones.map(() => new THREE.Matrix4());
  const targetMats = new Map<string, THREE.Matrix4>();
  for (const key of BONE_KEYS) targetMats.set(tpl.boneNameByKey[key], new THREE.Matrix4());

  const setTarget = (key: BoneKey, pos: THREE.Vector3, quat: THREE.Quaternion) => {
    targetMats.get(tpl.boneNameByKey[key])!.compose(pos, quat, scaleVec);
  };
  const poseDelta = (key: BoneKey, pos: THREE.Vector3, deltaQuat: THREE.Quaternion) => {
    // Do not overwrite deltaQuat here: callers often pass a shared temp that is
    // reused for the next bone (neck -> head). Mutating it made the head bone inherit
    // the neck target and flip the helmet 180 degrees on the armor rig.
    tmpPoseQuat.copy(deltaQuat).multiply(tpl.adapted[key].quat);
    setTarget(key, pos, tmpPoseQuat);
  };

  const restArmDir = {
    r: {
      upper: tpl.adapted.rFore.pos.clone().sub(tpl.adapted.rUpper.pos).normalize(),
      fore: tpl.adapted.rHand.pos.clone().sub(tpl.adapted.rFore.pos).normalize(),
    },
    l: {
      upper: tpl.adapted.lFore.pos.clone().sub(tpl.adapted.lUpper.pos).normalize(),
      fore: tpl.adapted.lHand.pos.clone().sub(tpl.adapted.lFore.pos).normalize(),
    },
  };

  const solveArm = (
    side: 'r' | 'l',
    shoulder: THREE.Vector3,
    handTarget: THREE.Vector3,
    poleDir: THREE.Vector3,
  ) => {
    tmpShoulder.copy(shoulder);
    const lengths = tpl.armLengths[side];
    const l1 = lengths[0];
    const l2 = lengths[1];
    tmpVec.subVectors(handTarget, tmpShoulder);
    const rawDist = tmpVec.length();
    const maxReach = l1 + l2 - 0.004;
    const dist = Math.max(0.05, Math.min(maxReach, rawDist));
    if (rawDist > 1e-5) tmpDir.copy(tmpVec).multiplyScalar(1 / rawDist);
    else tmpDir.set(0, -1, 0);
    const minDist = Math.abs(l1 - l2) + 0.01;
    const reach = Math.max(minDist, dist);
    const cosA = Math.max(
      -1,
      Math.min(1, (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach)),
    );
    const along = l1 * cosA;
    const perp = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    tmpBend.copy(poleDir).addScaledVector(tmpDir, -poleDir.dot(tmpDir));
    if (tmpBend.lengthSq() < 1e-6) tmpBend.set(0, -1, 0.2);
    tmpBend.normalize();
    tmpElbow.copy(tmpShoulder).addScaledVector(tmpDir, along).addScaledVector(tmpBend, perp);
    tmpHand.copy(tmpShoulder).addScaledVector(tmpDir, reach);
    tmpDir2.subVectors(tmpElbow, tmpShoulder).normalize();
    tmpVec2.subVectors(tmpHand, tmpElbow).normalize();

    const upperKey: BoneKey = side === 'r' ? 'rUpper' : 'lUpper';
    const foreKey: BoneKey = side === 'r' ? 'rFore' : 'lFore';
    const handKey: BoneKey = side === 'r' ? 'rHand' : 'lHand';
    tmpQuat.setFromUnitVectors(restArmDir[side].upper, tmpDir2);
    tmpQuat3.copy(tmpQuat).multiply(tpl.adapted[upperKey].quat);
    setTarget(upperKey, tmpShoulder, tmpQuat3);
    tmpQuat.setFromUnitVectors(restArmDir[side].fore, tmpVec2);
    tmpQuat3.copy(tmpQuat).multiply(tpl.adapted[foreKey].quat);
    setTarget(foreKey, tmpElbow, tmpQuat3);
    tmpQuat3.copy(tmpQuat).multiply(tpl.adapted[handKey].quat);
    setTarget(handKey, tmpHand, tmpQuat3);
  };

  const applyPose = (src: ExigentPoseSource): void => {
    // Compose root-local transforms directly from the pose proxy groups.
    src.body.updateMatrix();
    src.torso.updateMatrix();
    src.head.updateMatrix();
    src.legL.updateMatrix();
    src.shinL.updateMatrix();
    src.footL.updateMatrix();
    src.legR.updateMatrix();
    src.shinR.updateMatrix();
    src.footR.updateMatrix();
    src.armRUpper.updateMatrix();
    src.armRFore.updateMatrix();
    src.armLUpper.updateMatrix();
    src.armLFore.updateMatrix();

    mBody.copy(src.body.matrix);
    mTorso.multiplyMatrices(mBody, src.torso.matrix);
    mHead.multiplyMatrices(mTorso, src.head.matrix);
    mLegL.multiplyMatrices(mBody, src.legL.matrix);
    mShinL.multiplyMatrices(mLegL, src.shinL.matrix);
    mFootL.multiplyMatrices(mShinL, src.footL.matrix);
    mLegR.multiplyMatrices(mBody, src.legR.matrix);
    mShinR.multiplyMatrices(mLegR, src.shinR.matrix);
    mFootR.multiplyMatrices(mShinR, src.footR.matrix);
    mArmRU.multiplyMatrices(mTorso, src.armRUpper.matrix);
    mArmRF.multiplyMatrices(mTorso, src.armRFore.matrix);
    mArmLU.multiplyMatrices(mTorso, src.armLUpper.matrix);
    mArmLF.multiplyMatrices(mTorso, src.armLFore.matrix);

    // Pelvis follows the procedural body plus the target hip height.
    mBody.decompose(tmpPos, tmpQuat, tmpScale);
    tmpPos2.set(0, PROC_HIP_Y, 0).applyMatrix4(mBody);
    poseDelta('pelvis', tmpPos2, tmpQuat);

    // Spine chain + neck + head follow torso/head pivots.
    mTorso.decompose(tmpPos, tmpQuat, tmpScale);
    for (const key of SPINE_KEYS) {
      tmpPos2.copy(tpl.adapted[key].torsoLocal!).applyMatrix4(mTorso);
      poseDelta(key, tmpPos2, tmpQuat);
    }
    mHead.decompose(tmpPos, tmpQuat2, tmpScale);
    tmpPos2.copy(tpl.adapted.neck.headLocal!).applyMatrix4(mHead);
    poseDelta('neck', tmpPos2, tmpQuat2);
    tmpPos2.copy(tpl.adapted.head.headLocal!).applyMatrix4(mHead);
    poseDelta('head', tmpPos2, tmpQuat2);

    // Legs follow the procedural IK leg pivots and rotations.
    const legPart = (key: BoneKey, mat: THREE.Matrix4) => {
      mat.decompose(tmpPos, tmpQuat, tmpScale);
      poseDelta(key, tmpPos, tmpQuat);
    };
    legPart('lThigh', mLegL);
    legPart('lCalf', mShinL);
    legPart('lFoot', mFootL);
    legPart('rThigh', mLegR);
    legPart('rCalf', mShinR);
    legPart('rFoot', mFootR);

    // Arms: IK from adapted model shoulders onto the procedural hand targets.
    // solveArm overwrites tmpQuat. Keep the same torso frame for both elbow poles.
    mTorso.decompose(tmpPos, armFrame, tmpScale);
    const shoulder = (key: BoneKey, out: THREE.Vector3) => {
      out.copy(tpl.adapted[key].pos);
      out.y -= TARGET_TORSO_PIVOT_Y;
      return out.applyMatrix4(mTorso);
    };
    shoulder('rUpper', tmpVec);
    tmpPos2.set(0, -PROC_FORE_ARM_LEN, 0).applyMatrix4(mArmRF);
    tmpVec2.set(0.75, -0.55, 0.35).applyQuaternion(armFrame).normalize();
    solveArm('r', tmpVec, tmpPos2, tmpVec2);

    shoulder('lUpper', tmpVec);
    tmpPos2.set(0, -PROC_FORE_ARM_LEN, 0).applyMatrix4(mArmLF);
    tmpVec2.set(-0.75, -0.55, 0.35).applyQuaternion(armFrame).normalize();
    solveArm('l', tmpVec, tmpPos2, tmpVec2);

    // Apply targets to the cloned ValveBiped skeleton in hierarchy order.
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const target = targetMats.get(bone.name);
      const pIdx = parentIndex[i];
      const parentWorld = pIdx >= 0 ? desiredWorld[pIdx] : null;
      if (target) {
        if (parentWorld) {
          tmpMat.copy(parentWorld).invert().multiply(target);
          tmpMat.decompose(bone.position, bone.quaternion, bone.scale);
        } else {
          // Driven root bone (e.g. armor rig's Pelvis is a direct child of the armature
          // node instead of a root-joint bone). Apply the target against its local parent
          // chain, otherwise the whole skeleton stays at raw bind pose (half-size/backwards).
          tmpMat.identity();
          const chain: THREE.Object3D[] = [];
          let parentObj: THREE.Object3D | null = bone.parent;
          while (parentObj && parentObj !== root) {
            chain.push(parentObj);
            parentObj = parentObj.parent;
          }
          for (let c = chain.length - 1; c >= 0; c--) {
            chain[c].updateMatrix();
            tmpMat.multiply(chain[c].matrix);
          }
          tmpMat.invert().multiply(target);
          tmpMat.decompose(bone.position, bone.quaternion, bone.scale);
        }
        desiredWorld[i].copy(target);
      } else if (parentWorld) {
        desiredWorld[i].multiplyMatrices(parentWorld, restLocal[i]);
      } else {
        desiredWorld[i].copy(restWorldFallback[i]);
      }
    }

    // Secondary cape motion: rotate each chain in its parent space around X (swing),
    // Y (twist) and Z (lateral sway / outward flare). Multiplied onto the rest local quat.
    const cape = src.cape;
    if (cape && capeBones.length) {
      for (const cb of capeBones) {
        const seg = cb.lower ? 1 : 0;
        const ripple =
          Math.sin(cape.phase * 2 + seg * 1.3 + cb.chainSign * 0.55 + cape.time * 1.9) *
          cape.flutter *
          (seg ? 1.0 : 0.38);
        const wind =
          Math.sin(cape.time * 1.1 + cb.chainSign * 0.85 + seg * 0.65) *
          0.032 *
          (seg ? 1.65 : 0.7);
        const swing = cape.swing * (seg ? 1.42 : 0.68) + ripple + wind;
        const side =
          cape.side * (seg ? 1.35 : 0.62) +
          cb.chainSign * cape.flare * (seg ? 1.3 : 0.55) +
          ripple * 0.32 * (cb.chainSign || 0.35);
        const twist = cape.twist * (seg ? 1.1 : 0.5) * cb.chainSign + ripple * 0.18;
        capeEuler.set(swing, twist, side, 'XYZ');
        capeQuat.setFromEuler(capeEuler);
        cb.bone.quaternion.copy(cb.restQuat).premultiply(capeQuat);
      }
    }
  };

  return {
    root,
    applyPose,
    setShadowCasting(enabled: boolean) {
      for (const mesh of sourceMeshes) mesh.castShadow = enabled;
    },
  };
}


/** Pre-compile Exigent materials/textures while still in the menu so matches do not hitch. */
export function warmupExigentRenderer(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  _variant: CharacterVariant = 'castle',
  castle = false,
): void {
  void _variant;
  const source = resolveSource();
  if (!source || !templates[source]) return;
  const scene = new THREE.Scene();
  const blue = createExigentCharacter('blue', castle);
  const red = createExigentCharacter('red', castle);
  if (!blue) return;
  scene.add(blue.root);
  if (red) scene.add(red.root);
  try {
    renderer.compile(scene, camera);
    const seen = new Set<THREE.Texture>();
    scene.traverse((obj) => {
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
  } catch {
    // Warm-up is best-effort; normal rendering compiles lazily if needed.
  }
}
