import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { addInkOutlines } from '../inkOutline';
import {
  getRoyalAssaultSealBoxes,
  ROYAL_ASSAULT_SEAL_BOXES,
} from './royalAssaultData';
import { TriMeshCollider } from './triMeshCollider';

let gltfPromise: Promise<GLTF> | null = null;
let loadedGltf: GLTF | null = null;
let cachedCollider: TriMeshCollider | null = null;

/**
 * Preload the watercolorized Classic Royal Assault GLB and build the exact
 * 1:1 triangle collider with physical seal boxes blocking air ducts/vents
 * and the upper Hostage Room.
 */
export function preloadRoyalAssaultGltf(): Promise<GLTF> {
  if (gltfPromise) return gltfPromise;
  const url = `${import.meta.env.BASE_URL}maps/royal_assault.glb`;
  gltfPromise = new GLTFLoader()
    .loadAsync(url)
    .then((gltf) => {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) mesh.geometry.userData.shared = true;
        // Convert each baked watercolor atlas into clean unlit/soft-lit watercolor BasicMaterial
        // so the hand-tuned baked lighting & dusk watercolor palette stays vivid without double-darkening!
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const nextMats = mats.map((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          const map = std?.map ?? null;
          if (map) {
            map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 4;
          }
          const wc = new THREE.MeshBasicMaterial({
            color: '#f7f1e6',
            map,
            side: THREE.DoubleSide,
          });
          wc.name = mat?.name || 'AS_watercolor';
          wc.userData.authoredCastle = true;
          wc.userData.worldRealistic = true;
          return wc;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      });

      // Exact 1:1 triangle collider PLUS physical seal boxes blocking vents & Hostage Room!
      cachedCollider = new TriMeshCollider(gltf.scene, {
        cell: 2.4,
        extraBoxes: getRoyalAssaultSealBoxes(),
        maxWalkableY: 13.0,
      });

      loadedGltf = gltf;
      return gltf;
    })
    .catch((err) => {
      gltfPromise = null;
      throw err;
    });
  return gltfPromise;
}

export function getLoadedRoyalAssaultGltf(): GLTF | null {
  return loadedGltf;
}

export function getRoyalAssaultCollider(): TriMeshCollider | null {
  return cachedCollider;
}

/**
 * Adds watercolorized Royal Assault meshes, sepia ink outlines, visual iron/timber seals
 * blocking the air ducts & Hostage Room, and a warm twilight harbor backdrop.
 */
export function addRoyalAssaultVisuals(
  scene: THREE.Scene,
  track: <T extends THREE.Material>(mat: T) => T,
): boolean {
  const gltf = getLoadedRoyalAssaultGltf();
  if (!gltf) return false;
  const root = gltf.scene.clone(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    mesh.userData.collisionType = 'VisualOnly';
  });

  // Crisp sepia Ligne Claire ink outlines unifying Assault with the watercolor aesthetic
  addInkOutlines(root, {
    width: 0.00145,
    maxWidth: 0.052,
    color: '#2B241E',
  });
  scene.add(root);

  // Visible heavy bolted iron grates & boarded oak barricades sealing vents and Hostage Room
  const ironSealMat = track(new THREE.MeshToonMaterial({ color: '#3b3938' }));
  const oakSealMat = track(new THREE.MeshToonMaterial({ color: '#6b4d34' }));
  const stripeMat = track(new THREE.MeshToonMaterial({ color: '#a8332c' }));

  const seals = new THREE.Group();
  for (const b of ROYAL_ASSAULT_SEAL_BOXES) {
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    const d = b.maxZ - b.minZ;
    const isHostage = b.label === 'hostage-room';
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      isHostage ? oakSealMat : ironSealMat,
    );
    plate.position.set(cx, cy, cz);
    plate.userData.collisionType = 'VisualOnly';
    seals.add(plate);

    // Crossbar brace / warning band across sealed entrances
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.08, 0.24, d + 0.08),
      stripeMat,
    );
    band.position.set(cx, isHostage ? b.minY + 1.6 : b.maxY - 0.35, cz);
    band.userData.collisionType = 'VisualOnly';
    seals.add(band);
  }
  addInkOutlines(seals, { width: 0.0016, maxWidth: 0.055, color: '#2B241E' });
  scene.add(seals);

  // Distant twilight harbor silhouettes outside the outer warehouse walls
  const groundMat = track(new THREE.MeshToonMaterial({ color: '#4d4c54' }));
  const bldgMat = track(new THREE.MeshToonMaterial({ color: '#6b5e63' }));
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), groundMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.35;
  outer.userData.collisionType = 'VisualOnly';
  scene.add(outer);

  const farBlocks: Array<[number, number, number, number, number]> = [
    [-68, -56, 22, 26, 18], [0, -68, 28, 30, 16], [62, -52, 24, 28, 20],
    [68, 12, 20, 22, 26], [58, 62, 24, 24, 18], [-12, 68, 28, 22, 16], [-68, 36, 22, 24, 22],
  ];
  for (const [bx, bz, bw, bh, bd] of farBlocks) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bldgMat);
    m.position.set(bx, bh / 2 - 1, bz);
    m.userData.collisionType = 'VisualOnly';
    scene.add(m);
  }

  return true;
}
