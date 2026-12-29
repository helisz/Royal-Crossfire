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
  g.addColorStop(0, 'rgba(255, 240, 190, 0.88)');
  g.addColorStop(0.35, 'rgba(255, 196, 108, 0.42)');
  g.addColorStop(1, 'rgba(255, 160, 64, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Low-contrast procedural linen texture for `mat_prop_sandbag_linen` burlap sandbags. */
function makeSandbagTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#c4b494';
  ctx.fillRect(0, 0, 128, 128);
  // Subtle Ligne Claire woven burlap cross-lines (low contrast, non-noisy)
  ctx.strokeStyle = 'rgba(118, 98, 72, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 8; i < 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  ctx.strokeStyle = '#5c4d3b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.quadraticCurveTo(64, 58, 128, 64);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Restrained heraldic cloth banner texture (`mat_prop_banner_trim`). */
function makeBannerTexture(team: 'blue' | 'red'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  // Muted heraldic colors (never neon, won't compete with player silhouettes)
  ctx.fillStyle = team === 'blue' ? '#3a5d80' : '#8c3d35';
  ctx.fillRect(0, 0, 128, 256);
  // Aged brass border trim
  ctx.strokeStyle = '#c8a258';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 112, 240);
  // Crisp sepia Ligne Claire outer ink & simple emblem chevron
  ctx.strokeStyle = '#2b241e';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 252);
  ctx.fillStyle = '#e6dac2';
  ctx.beginPath();
  ctx.moveTo(64, 62);
  ctx.lineTo(94, 112);
  ctx.lineTo(64, 162);
  ctx.lineTo(34, 112);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Materials skipped by inverted-hull ink outlines so floors and dense trusses stay clean. */
const SKIP_OUTLINE_RE =
  /(mat_ext_cobble_warm|mat_ext_dirt_path|mat_int_floor_flagstone|mat_int_truss_iron|mat_int_catwalk_grate)/;

/**
 * Preload the Ligne Claire steampunk-knight Classic Royal Assault GLB (12 de-noised
 * `mat_*` whitelist textures, horizontal plinth clipping, clamped dado rail UV, and
 * recalibrated warm GI value ladder) and build the exact 1:1 triangle collider.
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
          const matName = mat?.name || mesh.name || 'mat_ext_facade_limestone';
          const std = mat as THREE.MeshStandardMaterial;
          const map = std?.map ?? null;
          if (map) {
            map.colorSpace = THREE.SRGBColorSpace;
            map.wrapS = THREE.RepeatWrapping;
            // Clamp vertically on interior plaster dado so the brass rail sits cleanly at y=1.82m.
            map.wrapT =
              matName === 'mat_int_wall_plaster_dado'
                ? THREE.ClampToEdgeWrapping
                : THREE.RepeatWrapping;
            map.anisotropy = 4;
          }

          // All GLB world surfaces carry pre-baked Ligne Claire warm GI (`COLOR_0`) so ceilings,
          // catwalks, and gates never crush to black when no envMap is bound under ACESFilmic.
          const giMat = new THREE.MeshBasicMaterial({
            color: '#ffffff',
            map,
            vertexColors: hasVcol,
            side: THREE.DoubleSide,
          });
          giMat.name = matName;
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
 * Adds Ligne Claire steampunk-knight Royal Assault meshes, distance-attenuated
 * sepia ink outlines (skipping floors & dense trusses), hanging wrought-iron
 * chandeliers, and subtle `VisualOnly` steampunk landmarks (brass steam tanks,
 * linen sandbag stacks, and small heraldic team banners).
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

  // Tight distance-attenuated sepia Ligne Claire ink outlines (~1–2px eq); skip floors & dense trusses
  addInkOutlines(root, {
    width: 0.00125,
    maxWidth: 0.034,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return SKIP_OUTLINE_RE.test(ident);
    },
  });
  scene.add(root);

  // ---- Hanging medieval wrought-iron wheel chandeliers & warm doorway sconces ----
  const ironMat = track(
    new THREE.MeshStandardMaterial({ color: '#585c62', emissive: '#1e1c1a', roughness: 0.62, metalness: 0.24 }),
  );
  ironMat.name = 'mat_int_truss_iron';
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: '#d4a95a', emissive: '#2c2212', roughness: 0.44, metalness: 0.40 }),
  );
  brassMat.name = 'mat_prop_cargo_steam';
  const steamTankMat = track(
    new THREE.MeshStandardMaterial({ color: '#a85448', emissive: '#241210', roughness: 0.58, metalness: 0.22 }),
  );
  steamTankMat.name = 'mat_prop_cargo_steam';
  const waxMat = track(new THREE.MeshBasicMaterial({ color: '#f4e6c8' }));
  const flameMat = track(new THREE.MeshBasicMaterial({ color: '#ffdf88' }));
  const glowTex = makeGlowTexture();
  const glowMat = glowTex
    ? track(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: '#ffd080',
          transparent: true,
          opacity: 0.64,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      )
    : null;

  const chandelierSpecs: Array<[number, number, number, number, boolean]> = [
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
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.65, 6), ironMat);
    chain.position.y = 0.85;
    ch.add(chain);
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
      spr.scale.set(rad * 4.0, rad * 3.2, 1);
      spr.position.y = 0.2;
      ch.add(spr);
    }
    fixtures.add(ch);
    if (withPt) {
      const pt = new THREE.PointLight('#ffd294', 2.9, 24, 1.4);
      pt.position.set(cx, cy - 0.35, cz);
      scene.add(pt);
    }
  }

  // Warm iron lantern sconces flanking West Garage Entrance and East Back Door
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
  const entryLight = new THREE.PointLight('#ffce86', 2.2, 16, 1.45);
  entryLight.position.set(2.4, 3.2, -18.2);
  scene.add(entryLight);
  fixtures.traverse((o) => { o.userData.collisionType = 'VisualOnly'; });
  scene.add(fixtures);

  // ---- Subtle `VisualOnly` steampunk-knight landmarks (zero collision or corridor narrowing!) ----
  const landmarks = new THREE.Group();

  // 1. Aged brass-bound vertical steam tanks & wall pipe runs tucked flush into warehouse corners/flanks
  const tankSpecs: Array<[number, number, number, number, number]> = [
    // [x, y_base, z, radius, height]
    [24.9, 0.0, -31.1, 0.52, 2.6],
    [23.7, 0.0, -31.1, 0.42, 2.1],
    [24.9, 0.0, -11.4, 0.48, 2.4],
    [1.6, 0.0, -11.2, 0.46, 2.2],
    [-0.1, 0.0, -14.1, 0.44, 2.5], // Exterior west flanking garage door
    [-0.1, 0.0, -22.5, 0.44, 2.5],
  ];
  for (const [tx, ty, tz, r, h] of tankSpecs) {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, ty, tz);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), steamTankMat);
    body.position.y = h / 2;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), ironMat);
    dome.position.y = h;
    const band1 = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.04, 6, 12), brassMat);
    band1.rotation.x = Math.PI / 2;
    band1.position.y = h * 0.28;
    const band2 = band1.clone();
    band2.position.y = h * 0.74;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), brassMat);
    pipe.position.set(0, h + 1.0, 0);
    tGroup.add(body, dome, band1, band2, pipe);
    landmarks.add(tGroup);
  }

  // Horizontal brass steam header pipe running cleanly along interior high East wall
  const eastPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 18.0, 8), brassMat);
  eastPipe.rotation.x = Math.PI / 2;
  eastPipe.position.set(25.85, 6.2, -21.0);
  landmarks.add(eastPipe);

  // 2. Low-contrast burlap sandbag clusters (`mat_prop_sandbag_linen`) tucked neatly flush to cover/pillars
  const sandbagTex = makeSandbagTexture();
  const sandbagMat = track(
    new THREE.MeshBasicMaterial({ color: '#ffffff', map: sandbagTex }),
  );
  sandbagMat.name = 'mat_prop_sandbag_linen';
  const sandbagSpots: Array<[number, number, number, number]> = [
    [1.6, 0.0, -14.7, Math.PI / 2],
    [1.6, 0.0, -21.9, Math.PI / 2],
    [24.9, 0.0, -20.2, Math.PI / 2],
    [10.2, 0.0, -13.2, 0],
    [-1.4, 0.0, -15.0, Math.PI / 2],
  ];
  for (const [bx, by, bz, rotY] of sandbagSpots) {
    const stack = new THREE.Group();
    stack.position.set(bx, by, bz);
    stack.rotation.y = rotY;
    for (let row = 0; row < 2; row++) {
      const cnt = 2 - row;
      for (let i = 0; i < cnt; i++) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.30), sandbagMat);
        bag.position.set((i - (cnt - 1) / 2) * 0.58, 0.11 + row * 0.20, 0);
        stack.add(bag);
      }
    }
    landmarks.add(stack);
  }

  // 3. Restrained hanging heraldic team banners (`mat_prop_banner_trim`) flanking entrances & high bays
  const blueBannerTex = makeBannerTexture('blue');
  const redBannerTex = makeBannerTexture('red');
  const blueBannerMat = track(
    new THREE.MeshBasicMaterial({ color: '#ffffff', map: blueBannerTex, side: THREE.DoubleSide }),
  );
  blueBannerMat.name = 'mat_prop_banner_trim';
  const redBannerMat = track(
    new THREE.MeshBasicMaterial({ color: '#ffffff', map: redBannerTex, side: THREE.DoubleSide }),
  );
  redBannerMat.name = 'mat_prop_banner_trim';

  const bannerSpecs: Array<[number, number, number, number, 'blue' | 'red']> = [
    // Exterior west garage entrance (Blue landmark)
    [0.25, 5.2, -14.7, -Math.PI / 2, 'blue'],
    [0.25, 5.2, -21.9, -Math.PI / 2, 'blue'],
    // Interior West entrance bay
    [1.15, 5.2, -14.7, Math.PI / 2, 'blue'],
    // East back doorway & rear warehouse bay (Red landmark)
    [25.65, 5.0, -20.1, -Math.PI / 2, 'red'],
    [25.65, 5.0, -22.9, -Math.PI / 2, 'red'],
    [13.5, 6.2, -10.55, 0, 'red'],
  ];
  for (const [bx, by, bz, ry, team] of bannerSpecs) {
    const bg = new THREE.Group();
    bg.position.set(bx, by, bz);
    bg.rotation.y = ry;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 6), brassMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.y = 0.72;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 1.55),
      team === 'blue' ? blueBannerMat : redBannerMat,
    );
    cloth.position.y = -0.08;
    bg.add(rod, cloth);
    landmarks.add(bg);
  }

  landmarks.traverse((o) => { o.userData.collisionType = 'VisualOnly'; });
  addInkOutlines(landmarks, {
    width: 0.00125,
    maxWidth: 0.032,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      return (mat as THREE.Material | undefined)?.name === 'mat_prop_banner_trim';
    },
  });
  scene.add(landmarks);

  // ---- Bolted iron grates & timber barricades sealing vents and Hostage Room ----
  const ironSealMat = track(
    new THREE.MeshBasicMaterial({ color: '#6c7076' }),
  );
  ironSealMat.name = 'mat_int_truss_iron';
  const timberSealMat = track(
    new THREE.MeshBasicMaterial({ color: '#8f5a4a' }),
  );
  timberSealMat.name = 'mat_wh_gate_timber_iron';
  const brassBandMat = track(
    new THREE.MeshBasicMaterial({ color: '#c49d56' }),
  );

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
      isHostage ? timberSealMat : ironSealMat,
    );
    plate.position.set(cx, cy, cz);
    plate.userData.collisionType = 'VisualOnly';
    seals.add(plate);

    const band = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.08, 0.22, d + 0.08),
      brassBandMat,
    );
    band.position.set(cx, isHostage ? b.minY + 1.6 : b.maxY - 0.35, cz);
    band.userData.collisionType = 'VisualOnly';
    seals.add(band);
  }
  addInkOutlines(seals, { width: 0.00125, maxWidth: 0.032, color: '#2B241E' });
  scene.add(seals);

  // ---- Distant harbor silhouettes & low-frequency roofs (no ink outline so background recedes) ----
  const groundMat = track(new THREE.MeshBasicMaterial({ color: '#9c9282' }));
  const bldgMat = track(new THREE.MeshBasicMaterial({ color: '#c4b8a6' }));
  const roofMat = track(new THREE.MeshBasicMaterial({ color: '#6b7884' }));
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
