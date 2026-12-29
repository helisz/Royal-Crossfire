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

/** Soft radial warm glow sprite texture for medieval warehouse chandeliers & sconces. */
function makeGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 240, 190, 0.92)');
  g.addColorStop(0.35, 'rgba(255, 196, 108, 0.48)');
  g.addColorStop(1, 'rgba(255, 160, 64, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Preload the repainted medieval Classic Royal Assault GLB (with crisp 512x512 textures,
 * world-space box UVs, and pre-baked 3D dusk sunlight + bright warehouse interior GI)
 * and build the exact 1:1 triangle collider with physical seal boxes blocking vents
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
        const hasVcol = !!mesh.geometry?.getAttribute('color');
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const nextMats = mats.map((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          const map = std?.map ?? null;
          if (map) {
            map.colorSpace = THREE.SRGBColorSpace;
            map.wrapS = THREE.RepeatWrapping;
            map.wrapT = THREE.RepeatWrapping;
            map.anisotropy = 4;
          }
          const giMat = new THREE.MeshBasicMaterial({
            color: '#ffffff',
            map,
            vertexColors: hasVcol,
            side: THREE.DoubleSide,
          });
          giMat.name = mat?.name || mesh.name || 'AS_brick_wall';
          giMat.userData.authoredCastle = true;
          giMat.userData.worldRealistic = true;
          return giMat;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      });

      // Exact 1:1 triangle collider PLUS physical seal boxes blocking vents & Hostage Room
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
 * Adds crisp medieval-repainted Royal Assault meshes, sepia ink outlines,
 * hanging wrought-iron warehouse chandeliers & warm interior lights,
 * visual barricades sealing air ducts & Hostage Room, and a twilight harbor skyline.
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

  // Crisp sepia Ligne Claire ink outlines (skip flat cobble/plank floors for visual clarity)
  addInkOutlines(root, {
    width: 0.00145,
    maxWidth: 0.052,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return /AS_(street_cobble|warehouse_floor)/.test(ident);
    },
  });
  scene.add(root);

  // Hanging medieval wrought-iron wheel chandeliers & wall sconces illuminating the warehouse interior
  const ironMat = track(new THREE.MeshBasicMaterial({ color: '#2e2723' }));
  const brassMat = track(new THREE.MeshBasicMaterial({ color: '#c49848' }));
  const waxMat = track(new THREE.MeshBasicMaterial({ color: '#f4e6c8' }));
  const flameMat = track(new THREE.MeshBasicMaterial({ color: '#ffdf88' }));
  const glowTex = makeGlowTexture();
  const glowMat = glowTex
    ? track(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: '#ffd080',
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
    : null;

  const chandelierSpecs: Array<[number, number, number, number, boolean]> = [
    // [x, y, z, radius, addDynamicPointLight]
    [6.0, 7.55, -18.2, 0.95, true],
    [13.5, 7.55, -18.2, 1.15, true],
    [21.0, 7.55, -18.2, 0.95, true],
    [9.0, 7.35, -13.0, 0.78, false],
    [19.0, 7.35, -13.0, 0.78, false],
    [9.0, 7.35, -26.5, 0.88, true],
    [18.5, 7.35, -26.5, 0.95, true],
  ];

  const fixtures = new THREE.Group();
  for (const [cx, cy, cz, rad, withPt] of chandelierSpecs) {
    const ch = new THREE.Group();
    ch.position.set(cx, cy, cz);

    // Central suspension chain from rafters
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.65, 6), ironMat);
    chain.position.y = 0.85;
    ch.add(chain);

    // Forged wrought-iron wheel ring + cross spokes
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.055, 6, 18), ironMat);
    ring.rotation.x = Math.PI / 2;
    ch.add(ring);

    for (let s = 0; s < 4; s++) {
      const ang = (s * Math.PI) / 2;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, rad * 1.32, 5), ironMat);
      strut.position.set(Math.cos(ang) * rad * 0.45, 0.42, Math.sin(ang) * rad * 0.45);
      strut.rotation.z = -Math.cos(ang) * 0.65;
      strut.rotation.x = Math.sin(ang) * 0.65;
      ch.add(strut);
    }

    // 6 glowing wax candles & flames around the iron hoop
    for (let c = 0; c < 6; c++) {
      const ang = (c / 6) * Math.PI * 2;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.04, 6), brassMat);
      dish.position.set(px, 0.04, pz);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 6), waxMat);
      candle.position.set(px, 0.16, pz);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 5), flameMat);
      flame.position.set(px, 0.35, pz);
      ch.add(dish, candle, flame);
    }

    if (glowMat) {
      const spr = new THREE.Sprite(glowMat);
      spr.scale.set(rad * 4.2, rad * 3.4, 1);
      spr.position.y = 0.2;
      ch.add(spr);
    }
    fixtures.add(ch);

    if (withPt) {
      const pt = new THREE.PointLight('#ffcf86', 3.4, 22, 1.45);
      pt.position.set(cx, cy - 0.35, cz);
      scene.add(pt);
    }
  }

  // Warm iron lantern sconces flanking the open West Garage Entrance and East Back Door
  const sconceCoords: Array<[number, number, number]> = [
    [1.15, 3.3, -15.3],
    [1.15, 3.3, -21.2],
    [25.35, 3.1, -21.5],
  ];
  for (const [sx, sy, sz] of sconceCoords) {
    const sc = new THREE.Group();
    sc.position.set(sx, sy, sz);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.3, 6), flameMat);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 6), ironMat);
    cap.position.y = 0.2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.1, 6), ironMat);
    base.position.y = -0.18;
    sc.add(body, cap, base);
    if (glowMat) {
      const spr = new THREE.Sprite(glowMat);
      spr.scale.set(2.2, 2.2, 1);
      sc.add(spr);
    }
    fixtures.add(sc);
  }
  const entryLight = new THREE.PointLight('#ffc878', 2.4, 15, 1.5);
  entryLight.position.set(2.4, 3.2, -18.2);
  scene.add(entryLight);

  fixtures.traverse((o) => { o.userData.collisionType = 'VisualOnly'; });
  scene.add(fixtures);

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

  // Distant medieval harbor silhouettes & pitched roofs outside the outer warehouse walls
  const groundMat = track(new THREE.MeshToonMaterial({ color: '#58565d' }));
  const bldgMat = track(new THREE.MeshToonMaterial({ color: '#8a7a6c' }));
  const roofMat = track(new THREE.MeshToonMaterial({ color: '#4e5b6a' }));
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), groundMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.35;
  outer.userData.collisionType = 'VisualOnly';
  scene.add(outer);

  const farBlocks: Array<[number, number, number, number, number]> = [
    [-68, -56, 22, 24, 18], [0, -68, 28, 26, 16], [62, -52, 24, 24, 20],
    [68, 12, 20, 20, 26], [58, 62, 24, 22, 18], [-12, 68, 28, 20, 16], [-68, 36, 22, 22, 22],
  ];
  for (const [bx, bz, bw, bh, bd] of farBlocks) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bldgMat);
    m.position.set(bx, bh / 2 - 1, bz);
    m.userData.collisionType = 'VisualOnly';
    scene.add(m);
    const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(bw, bd) * 0.68, 6.5, 4), roofMat);
    r.rotation.y = Math.PI / 4;
    r.position.set(bx, bh + 2.2, bz);
    r.userData.collisionType = 'VisualOnly';
    scene.add(r);
  }

  return true;
}
