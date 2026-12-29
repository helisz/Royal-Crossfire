import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { addInkOutlines } from '../inkOutline';
import { stylizeObject } from '../stylized';
import { loadDust2Light, paintDust2Material } from './dust2Art';
import { Dust2MeshCollider } from './dust2Collider';

let gltfPromise: Promise<GLTF> | null = null;
let loadedGltf: GLTF | null = null;
let cachedCollider: Dust2MeshCollider | null = null;

/**
 * Preload the stylized Classic Dust II GLB and baked desert lightmap behind the
 * match-loading curtain (matching DE_CASTLE's preload lifecycle).
 */
export function preloadDust2Gltf(): Promise<GLTF> {
  if (gltfPromise) return gltfPromise;
  const url = `${import.meta.env.BASE_URL}maps/de_dust2.glb`;
  gltfPromise = Promise.all([new GLTFLoader().loadAsync(url), loadDust2Light()])
    .then(([gltf, atlas]) => {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) mesh.geometry.userData.shared = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat) mat.userData.authoredCastle = true;
        }
      });

      // Build exact 1:1 triangle spatial grid collider before toon stylization
      cachedCollider = new Dust2MeshCollider(gltf.scene, 2.4);

      // Convert PBR materials to hand-painted Ligne Claire MeshToonMaterial matching DE_CASTLE
      stylizeObject(gltf.scene);
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const toon = mat as THREE.MeshToonMaterial;
          if (toon.isMeshToonMaterial && !toon.userData.inkGraded) {
            toon.userData.inkGraded = true;
            toon.shadowSide = THREE.FrontSide;
            toon.side = THREE.DoubleSide;
            const kind = /D2_floor/.test(toon.name)
              ? 'floor'
              : /D2_(wood|crate)/.test(toon.name)
                ? 'wood'
                : 'wall';
            paintDust2Material(toon, kind, atlas);
            toon.needsUpdate = true;
          }
        }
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

export function getLoadedDust2Gltf(): GLTF | null {
  return loadedGltf;
}

export function getDust2Collider(): Dust2MeshCollider | null {
  return cachedCollider;
}

/**
 * Clone the stylized Dust II GLB into the World scene, attach hand-drawn sepia ink outlines,
 * and surround the outer battlements with sunlit medieval desert dunes & citadel silhouettes.
 */
export function addDust2Visuals(
  scene: THREE.Scene,
  track: <T extends THREE.Material>(mat: T) => T,
): boolean {
  const gltf = getLoadedDust2Gltf();
  if (!gltf) return false;

  const root = gltf.scene.clone(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const isFloor = /D2_floor/.test(mesh.name);
    mesh.castShadow = !isFloor;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    mesh.userData.collisionType = 'VisualOnly';
  });

  // Hand-drawn sepia ink contour pass (skip sand/cobble floors so ground stays crisp & readable)
  addInkOutlines(root, {
    width: 0.0016,
    maxWidth: 0.06,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return /D2_floor/.test(ident);
    },
  });
  scene.add(root);

  // Outer medieval desert dunes & sandstone citadel skyline beyond the outer walls (VisualOnly)
  const duneMat = track(new THREE.MeshToonMaterial({ color: '#d8b47c' }));
  const mesaMat = track(new THREE.MeshToonMaterial({ color: '#c49864' }));
  const towerMat = track(new THREE.MeshToonMaterial({ color: '#d4b384' }));
  const roofMat = track(new THREE.MeshToonMaterial({ color: '#9e5334' }));

  const desertGround = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), duneMat);
  desertGround.rotation.x = -Math.PI / 2;
  desertGround.position.y = -0.35;
  desertGround.receiveShadow = false;
  desertGround.userData.collisionType = 'VisualOnly';
  scene.add(desertGround);

  const duneSpecs: Array<[number, number, number, number]> = [
    [-95, -90, 56, 22], [-18, -108, 66, 26], [68, -96, 60, 24],
    [106, -24, 58, 22], [104, 56, 62, 25], [38, 108, 64, 24],
    [-46, 104, 62, 22], [-104, 42, 58, 23], [-102, -32, 56, 21],
  ];
  for (const [dx, dz, dr, dh] of duneSpecs) {
    const dune = new THREE.Mesh(
      new THREE.SphereGeometry(dr, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      dh > 23 ? mesaMat : duneMat,
    );
    dune.position.set(dx, -2.5, dz);
    dune.scale.set(1.3, dh / dr, 0.95);
    dune.userData.collisionType = 'VisualOnly';
    scene.add(dune);
  }

  // Distant sandstone watchtowers & minarets framing the desert horizon
  const towerSpecs: Array<[number, number, number, number]> = [
    [-68, -58, 7.5, 24],
    [62, -64, 8.5, 28],
    [70, 22, 7.0, 22],
    [-66, 48, 8.0, 23],
    [12, -78, 6.5, 26],
  ];
  for (const [tx, tz, tw, th] of towerSpecs) {
    const tMesh = new THREE.Mesh(new THREE.BoxGeometry(tw, th, tw), towerMat);
    tMesh.position.set(tx, th / 2 - 1, tz);
    tMesh.userData.collisionType = 'VisualOnly';
    scene.add(tMesh);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.62, 4.2, 6), roofMat);
    dome.position.set(tx, th + 1.1, tz);
    dome.userData.collisionType = 'VisualOnly';
    scene.add(dome);
  }

  return true;
}
