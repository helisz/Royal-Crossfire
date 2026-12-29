import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { addInkOutlines } from '../inkOutline';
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

      // Build exact 1:1 triangle spatial grid collider before material setup
      cachedCollider = new Dust2MeshCollider(gltf.scene, 2.4);

      // Convert PBR materials to vertex-colored pre-baked GI materials so 3D sunlight,
      // cool cobalt cast shadows, crevice AO, sand bounce, and tunnel lanterns render crisply
      // without being washed out by flat ambient or 3-band toon clamping.
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const hasVcol = !!mesh.geometry?.getAttribute('color');
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const nextMats = mats.map((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          const map = std?.map ?? null;
          if (map) {
            map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 4;
          }
          const giMat = new THREE.MeshBasicMaterial({
            color: '#ffffff',
            map,
            vertexColors: hasVcol,
            side: THREE.DoubleSide,
          });
          giMat.name = mat?.name || mesh.name || 'D2_wall';
          giMat.userData.authoredCastle = true;
          giMat.userData.worldRealistic = true;
          giMat.userData.inkGraded = true;
          const kind = /D2_floor/.test(giMat.name)
            ? 'floor'
            : /D2_(wood|crate)/.test(giMat.name)
              ? 'wood'
              : 'wall';
          paintDust2Material(giMat, kind, atlas);
          return giMat;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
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
 * Clone the GI-baked Dust II GLB into the World scene, attach hand-drawn sepia ink outlines,
 * hang glowing medieval brass lanterns inside B Tunnels / Underpass / Long A house,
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
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    mesh.userData.collisionType = 'VisualOnly';
  });

  // Hand-drawn sepia ink contour pass (skip sand/cobble floors so ground stays crisp & readable)
  addInkOutlines(root, {
    width: 0.00155,
    maxWidth: 0.056,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return /D2_floor/.test(ident);
    },
  });
  scene.add(root);

  // Hanging medieval brass lanterns inside Dust II tunnels, underpass, and Long A house
  const ironMat = track(new THREE.MeshBasicMaterial({ color: '#332b24' }));
  const amberMat = track(new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
  const lanternCoords: Array<[number, number, number, boolean]> = [
    [11.5, 4.45, -22.0, true],   // CT Underpass
    [-30.0, 6.9, -6.0, true],    // Upper B Tunnels North
    [-23.5, 6.9, 0.0, true],     // Upper B Tunnels South
    [-12.0, 3.85, -5.5, true],   // Lower B Tunnels
    [34.0, 3.15, 18.0, true],    // Long A House
    [-20.0, 6.2, -20.0, false],  // B Archway
    [-8.0, 7.2, 14.0, false],    // Mid Archway
  ];
  for (const [lx, ly, lz, withLight] of lanternCoords) {
    const g = new THREE.Group();
    g.position.set(lx, ly, lz);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), ironMat);
    chain.position.y = 0.35;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), ironMat);
    cap.position.y = 0.06;
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6), amberMat);
    glass.position.y = -0.1;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 0.08, 6), ironMat);
    base.position.y = -0.26;
    g.add(chain, cap, glass, base);
    g.traverse((o) => { o.userData.collisionType = 'VisualOnly'; });
    scene.add(g);
    if (withLight) {
      const pt = new THREE.PointLight('#ffbe6b', 2.4, 15, 1.6);
      pt.position.set(lx, ly - 0.18, lz);
      scene.add(pt);
    }
  }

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
