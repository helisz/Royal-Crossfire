import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { addInkOutlines } from '../inkOutline';
import { stylizeObject } from '../stylized';
import {
  ROYAL_ARENA_LIGHT_SPAN_X,
  ROYAL_ARENA_LIGHT_SPAN_Z,
} from './royalArenaData';
import { TriMeshCollider } from './triMeshCollider';

let gltfPromise: Promise<GLTF> | null = null;
let loadedGltf: GLTF | null = null;
let cachedCollider: TriMeshCollider | null = null;
let cachedLight: Promise<THREE.Texture> | undefined;

export function loadRoyalArenaLight(): Promise<THREE.Texture> {
  return (cachedLight ??= new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}maps/royal_arena_light.png`)
    .then((tex) => {
      tex.flipY = false;
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 2;
      return tex;
    })
    .catch(() => {
      cachedLight = undefined;
      const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      white.needsUpdate = true;
      return white;
    }));
}

export function paintRoyalArenaMaterial(
  mat: THREE.MeshToonMaterial,
  kind: 'floor' | 'wall' | 'wood',
  atlas: THREE.Texture,
): void {
  mat.onBeforeCompile = (shader) => {
    if (kind === 'floor') shader.uniforms.uRaLight = { value: atlas };
    shader.vertexShader =
      'varying vec3 vRaPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n',
      );
    const patch =
      kind === 'floor'
        ? `
          vec2 raUv = vec2(vRaPos.x / ${ROYAL_ARENA_LIGHT_SPAN_X.toFixed(1)} + 0.5, vRaPos.z / ${ROYAL_ARENA_LIGHT_SPAN_Z.toFixed(1)} + 0.5);
          vec3 raWash = texture2D(uRaLight, clamp(raUv, 0.002, 0.998)).rgb;
          vec3 raShade = mix(vec3(0.56, 0.64, 0.80), vec3(1.07, 1.03, 0.96), raWash.r);
          raShade *= mix(vec3(0.62, 0.68, 0.75), vec3(1.0), raWash.g) * (0.44 + 0.56 * raWash.b);
          diffuseColor.rgb *= raShade;
        `
        : kind === 'wall'
          ? `
          float raStain = 0.5 + 0.25 * sin(dot(vRaPos, vec3(0.55, 0.72, 0.62))) + 0.25 * sin(dot(vRaPos, vec3(1.7, -1.2, 0.9)));
          float raBase = 1.0 - smoothstep(0.0, 1.1, vRaPos.y + raStain * 0.35);
          diffuseColor.rgb *= mix(vec3(0.92, 0.95, 1.02), vec3(1.07, 1.04, 0.96), raStain);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.60, 0.66, 0.60), raBase * 0.65);
        `
          : `
          float raGrain = 0.94 + 0.06 * sin(vRaPos.y * 13.0 + vRaPos.x * 2.5 + vRaPos.z * 2.5);
          diffuseColor.rgb *= raGrain;
        `;
    shader.fragmentShader =
      'varying vec3 vRaPos; uniform sampler2D uRaLight;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + patch);
  };
  mat.customProgramCacheKey = () => `royal-arena-${kind}`;
}

export function preloadRoyalArenaGltf(): Promise<GLTF> {
  if (gltfPromise) return gltfPromise;
  const url = `${import.meta.env.BASE_URL}maps/royal_arena.glb`;
  gltfPromise = Promise.all([new GLTFLoader().loadAsync(url), loadRoyalArenaLight()])
    .then(([gltf, atlas]) => {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) mesh.geometry.userData.shared = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) if (mat) mat.userData.authoredCastle = true;
      });
      cachedCollider = new TriMeshCollider(gltf.scene, { cell: 2.0, maxWalkableY: 9.5 });
      stylizeObject(gltf.scene);
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const toon = mat as THREE.MeshToonMaterial;
          if (toon && toon.isMeshToonMaterial && !toon.userData.inkGraded) {
            toon.userData.inkGraded = true;
            toon.shadowSide = THREE.FrontSide;
            toon.side = THREE.DoubleSide;
            const kind = /RA_floor/.test(toon.name)
              ? 'floor'
              : /RA_wood/.test(toon.name)
                ? 'wood'
                : 'wall';
            paintRoyalArenaMaterial(toon, kind, atlas);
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

export function getLoadedRoyalArenaGltf(): GLTF | null {
  return loadedGltf;
}

export function getRoyalArenaCollider(): TriMeshCollider | null {
  return cachedCollider;
}

/**
 * Adds Royal Arena GLB geometry plus rich hand-crafted medieval architectural
 * detail & high-polygon props (battlement crenellations, watchtower pitched roofs,
 * stone arch buttresses, heraldic banners, overhead pennant garlands, glowing
 * iron braziers & wall torches, hooped oak wine barrels, supply chests, shields,
 * wagon wheels, and a surrounding highland castle-and-cypress skyline).
 */
export function addRoyalArenaVisuals(
  scene: THREE.Scene,
  track: <T extends THREE.Material>(mat: T) => T,
): boolean {
  const gltf = getLoadedRoyalArenaGltf();
  if (!gltf) return false;
  const root = gltf.scene.clone(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const isFloor = /RA_floor/.test(mesh.name);
    mesh.castShadow = !isFloor;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    mesh.userData.collisionType = 'VisualOnly';
  });

  addInkOutlines(root, {
    width: 0.0016,
    maxWidth: 0.058,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return /RA_floor/.test(ident);
    },
  });
  scene.add(root);

  // Shared medieval detail palette
  const stoneLight = track(new THREE.MeshToonMaterial({ color: '#cfc3a8' }));
  const stoneTrim = track(new THREE.MeshToonMaterial({ color: '#b4a58a' }));
  const oakMat = track(new THREE.MeshToonMaterial({ color: '#7a5233' }));
  const oakDark = track(new THREE.MeshToonMaterial({ color: '#533722' }));
  const ironMat = track(new THREE.MeshToonMaterial({ color: '#3b3734' }));
  const brassMat = track(new THREE.MeshToonMaterial({ color: '#c49848' }));
  const tileMat = track(new THREE.MeshToonMaterial({ color: '#9c4b34' }));
  const blueBannerMat = track(new THREE.MeshToonMaterial({ color: '#2e5d8f', side: THREE.DoubleSide }));
  const redBannerMat = track(new THREE.MeshToonMaterial({ color: '#9e332b', side: THREE.DoubleSide }));
  const goldBannerMat = track(new THREE.MeshToonMaterial({ color: '#d4a644', side: THREE.DoubleSide }));
  const sackMat = track(new THREE.MeshToonMaterial({ color: '#c9b48c' }));
  const emberMat = track(new THREE.MeshBasicMaterial({ color: '#ffcf6e' }));
  const flameMat = track(new THREE.MeshBasicMaterial({ color: '#ff8a2e' }));
  const ropeMat = track(new THREE.MeshToonMaterial({ color: '#6b553b' }));

  const details = new THREE.Group();

  // 1. Perimeter Battlement Crenellations (merlons & capstones along all 4 walls at Y = 3.04)
  const merlonGeo = new THREE.BoxGeometry(0.92, 0.72, 0.62);
  const capGeo = new THREE.BoxGeometry(1.04, 0.14, 0.74);
  const addMerlon = (x: number, y: number, z: number, rotY = 0) => {
    const m = new THREE.Mesh(merlonGeo, stoneLight);
    m.position.set(x, y + 0.36, z);
    m.rotation.y = rotY;
    const cap = new THREE.Mesh(capGeo, stoneTrim);
    cap.position.set(x, y + 0.76, z);
    cap.rotation.y = rotY;
    details.add(m, cap);
  };
  for (let z = -25.2; z <= 25.2; z += 2.2) {
    addMerlon(-15.62, 3.04, z, Math.PI / 2);
    addMerlon(15.62, 3.04, z, Math.PI / 2);
  }
  for (let x = -14.4; x <= 14.4; x += 2.2) {
    addMerlon(x, 3.04, -26.25, 0);
    addMerlon(x, 3.04, 26.25, 0);
  }
  // Corner stone watch-turret finials
  const cornerPostGeo = new THREE.BoxGeometry(1.35, 1.35, 1.35);
  const cornerCapGeo = new THREE.ConeGeometry(1.1, 1.15, 4);
  for (const [cx, cz] of [[-15.6, -26.2], [15.6, -26.2], [-15.6, 26.2], [15.6, 26.2]]) {
    const post = new THREE.Mesh(cornerPostGeo, stoneTrim);
    post.position.set(cx, 3.7, cz);
    const pyr = new THREE.Mesh(cornerCapGeo, tileMat);
    pyr.rotation.y = Math.PI / 4;
    pyr.position.set(cx, 4.92, cz);
    details.add(post, pyr);
  }

  // 2. Gothic Stone Wall Buttresses & Arch Capitals along inner East/West perimeter walls
  const buttressGeo = new THREE.BoxGeometry(0.46, 3.0, 0.72);
  const plinthGeo = new THREE.BoxGeometry(0.62, 0.42, 0.88);
  for (const z of [-21.5, -13.0, -6.5, 6.5, 13.0, 21.5]) {
    for (const side of [-1, 1]) {
      const bx = side * 15.18;
      const b = new THREE.Mesh(buttressGeo, stoneTrim);
      b.position.set(bx, 1.5, z);
      const cap = new THREE.Mesh(plinthGeo, stoneLight);
      cap.position.set(bx, 2.92, z);
      details.add(b, cap);
    }
  }

  // 3. Pitched Medieval Terracotta Roof Canopies & Brass Weathervane Finials on the Twin Watchtowers
  for (const [tx, tz, teamMat] of [
    [-14.1, -14.8, blueBannerMat],
    [14.1, 14.8, redBannerMat],
  ] as const) {
    const tg = new THREE.Group();
    tg.position.set(tx, 9.85, tz);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.85, 2.35, 4), tileMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.2;
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 6), brassMat);
    ridge.position.y = 2.75;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.48), teamMat);
    flag.position.set(0.55, 3.02, 0);
    tg.add(roof, ridge, flag);
    details.add(tg);
  }

  // 4. Heraldic Royal Blue (North) & Crimson (South) Banners on Spawn Bastions & Perimeter Walls
  const addWallBanner = (x: number, y: number, z: number, rotY: number, mat: THREE.Material) => {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    bg.rotation.y = rotY;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.25, 6), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 1.1;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.0, 0.05), mat);
    cloth.position.y = 0.08;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.55, 3), goldBannerMat);
    tip.rotation.x = Math.PI;
    tip.position.y = -1.16;
    bg.add(bar, cloth, tip);
    details.add(bg);
  };
  for (const bx of [-10.0, -4.2, 4.2, 10.0]) {
    addWallBanner(bx, 1.75, -25.82, 0, blueBannerMat);
    addWallBanner(bx, 1.75, 25.82, Math.PI, redBannerMat);
  }
  addWallBanner(-14.95, 2.1, -9.8, Math.PI / 2, blueBannerMat);
  addWallBanner(14.95, 2.1, -9.8, -Math.PI / 2, blueBannerMat);
  addWallBanner(-14.95, 2.1, 9.8, Math.PI / 2, redBannerMat);
  addWallBanner(14.95, 2.1, 9.8, -Math.PI / 2, redBannerMat);

  // 5. Overhead Catenary Medieval Pennant Garlands strung high above the courtyard (Y = 6.2..7.8m)
  const addGarland = (x0: number, z0: number, x1: number, z1: number, yTop: number, count: number) => {
    const p0 = new THREE.Vector3(x0, yTop, z0);
    const p1 = new THREE.Vector3(x1, yTop, z1);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    mid.y -= 1.05;
    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p1);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.032, 5, false), ropeMat);
    details.add(rope);
    const mats = [blueBannerMat, goldBannerMat, redBannerMat];
    const flagGeo = new THREE.ConeGeometry(0.28, 0.62, 3);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 1; i <= count; i++) {
      const pt = curve.getPoint(i / (count + 1));
      const f = new THREE.Mesh(flagGeo, mats[i % 3]);
      f.position.set(pt.x, pt.y - 0.3, pt.z);
      f.rotation.set(Math.PI, yaw + Math.PI / 2, 0);
      details.add(f);
    }
  };
  addGarland(-15.2, -14.8, 15.2, -8.5, 7.6, 11);
  addGarland(-15.2, 8.5, 15.2, 14.8, 7.6, 11);
  addGarland(-15.2, -2.0, 15.2, 2.0, 6.8, 11);

  // 6. Forged Iron Wall Torches & Standing Braziers with Warm Glowing Embers + PointLights
  const addBrazier = (x: number, y: number, z: number, withLight = false) => {
    const br = new THREE.Group();
    br.position.set(x, y, z);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 0.92, 6), ironMat);
    stand.position.y = 0.46;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.24, 0.34, 8), ironMat);
    bowl.position.y = 1.02;
    const coals = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), emberMat);
    coals.scale.set(1, 0.45, 1);
    coals.position.y = 1.18;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 6), flameMat);
    flame.position.y = 1.48;
    br.add(stand, bowl, coals, flame);
    details.add(br);
    if (withLight) {
      const pt = new THREE.PointLight('#ffaa48', 2.2, 14, 1.6);
      pt.position.set(x, y + 1.65, z);
      scene.add(pt);
    }
  };
  // Place standing braziers atop outer walls & arch piers (clear of walkable lanes!)
  addBrazier(-15.55, 3.04, -2.2, true);
  addBrazier(15.55, 3.04, 2.2, true);
  addBrazier(-15.55, 3.04, 18.8, false);
  addBrazier(15.55, 3.04, -18.8, false);
  addBrazier(-2.2, 3.04, -26.2, true);
  addBrazier(2.2, 3.04, 26.2, true);

  // 7. High-Polygon Medieval Props tucked neatly into non-walkable corners & wall edges
  const addHoopedBarrel = (x: number, y: number, z: number, tiltZ = 0) => {
    const b = new THREE.Group();
    b.position.set(x, y + 0.46, z);
    b.rotation.z = tiltZ;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.92, 12), oakMat);
    const hoop1 = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.025, 6, 14), ironMat);
    hoop1.rotation.x = Math.PI / 2;
    hoop1.position.y = 0.28;
    const hoop2 = hoop1.clone();
    hoop2.position.y = -0.28;
    b.add(body, hoop1, hoop2);
    details.add(b);
  };
  const addSupplyChest = (x: number, y: number, z: number, rotY = 0) => {
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    cg.rotation.y = rotY;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.62, 0.68), oakDark);
    box.position.y = 0.31;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.1, 8, 1, false, 0, Math.PI), oakMat);
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 0.62;
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.72), brassMat);
    clasp.position.y = 0.52;
    cg.add(box, lid, clasp);
    details.add(cg);
  };
  const addWagonWheel = (x: number, y: number, z: number, rotY: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, y + 0.65, z);
    wg.rotation.y = rotY;
    wg.rotation.x = 0.14;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 14), oakDark);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 8), ironMat);
    hub.rotation.x = Math.PI / 2;
    wg.add(rim, hub);
    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.18, 5), oakMat);
      spoke.rotation.z = (s * Math.PI) / 6;
      wg.add(spoke);
    }
    details.add(wg);
  };
  const addWallShield = (x: number, y: number, z: number, rotY: number, teamMat: THREE.Material) => {
    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    sg.rotation.y = rotY;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.09, 6), ironMat);
    rim.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.28, 0.11, 6), teamMat);
    face.rotation.x = Math.PI / 2;
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), brassMat);
    boss.position.z = 0.06;
    sg.add(rim, face, boss);
    details.add(sg);
  };

  // Corner barrel & chest clusters tucked right against the outer corner walls (zero lane obstruction)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addHoopedBarrel(sx * 14.55, 0, sz * 25.05);
      addHoopedBarrel(sx * 13.85, 0, sz * 25.15);
      addSupplyChest(sx * 14.3, 0, sz * 24.05, sx * 0.35);
      // Grain sacks tucked next to barrels
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), sackMat);
      sack.scale.set(1.15, 0.85, 0.95);
      sack.position.set(sx * 14.5, 0.3, sz * 23.15);
      details.add(sack);
    }
  }
  // Leaning wooden wagon wheels against inner East/West perimeter walls
  addWagonWheel(-14.9, 0, -4.5, Math.PI / 2);
  addWagonWheel(14.9, 0, 4.5, -Math.PI / 2);
  // Heraldic shields mounted on the North/South fortress walls
  addWallShield(-7.2, 2.0, -25.85, 0, blueBannerMat);
  addWallShield(7.2, 2.0, -25.85, 0, blueBannerMat);
  addWallShield(-7.2, 2.0, 25.85, Math.PI, redBannerMat);
  addWallShield(7.2, 2.0, 25.85, Math.PI, redBannerMat);

  details.traverse((o) => { o.userData.collisionType = 'VisualOnly'; });
  addInkOutlines(details, { width: 0.00145, maxWidth: 0.048, color: '#2B241E' });
  scene.add(details);

  // 8. Rich Medieval Highland Citadel & Cypress Skyline outside the arena walls
  const hillMat = track(new THREE.MeshToonMaterial({ color: '#7a8c58' }));
  const hillDarkMat = track(new THREE.MeshToonMaterial({ color: '#617446' }));
  const stoneMat = track(new THREE.MeshToonMaterial({ color: '#c8bc9e' }));
  const pineMat = track(new THREE.MeshToonMaterial({ color: '#3f5c3a' }));
  const slateMat = track(new THREE.MeshToonMaterial({ color: '#4d5d6e' }));

  const outer = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), hillMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.35;
  outer.userData.collisionType = 'VisualOnly';
  scene.add(outer);

  const hills: Array<[number, number, number, number]> = [
    [-72, -78, 48, 22], [18, -86, 56, 25], [82, -62, 50, 21],
    [84, 16, 48, 22], [68, 80, 52, 24], [-22, 86, 54, 23], [-82, 48, 48, 20], [-84, -18, 46, 21],
  ];
  for (let i = 0; i < hills.length; i++) {
    const [hx, hz, hr, hh] = hills[i];
    const h = new THREE.Mesh(
      new THREE.SphereGeometry(hr, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      i % 2 === 0 ? hillMat : hillDarkMat,
    );
    h.position.set(hx, -2.5, hz);
    h.scale.set(1.2, hh / hr, 0.95);
    h.userData.collisionType = 'VisualOnly';
    scene.add(h);
  }

  // Distant medieval castle towers with conical slate roofs & curtain walls
  for (const [tx, tz, th] of [
    [-46, -48, 20], [48, -52, 23], [52, 44, 21], [-46, 52, 19], [0, -64, 25], [0, 64, 24],
  ]) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.2, th, 10), stoneMat);
    cyl.position.set(tx, th / 2 - 1, tz);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 6.2, 10), slateMat);
    roof.position.set(tx, th + 2.0, tz);
    cyl.userData.collisionType = 'VisualOnly';
    roof.userData.collisionType = 'VisualOnly';
    scene.add(cyl, roof);
  }

  // Clusters of medieval highland cypress & pine trees ringing the arena outside the walls
  const treeSpots: Array<[number, number, number]> = [
    [-26, -34, 1.1], [-32, -16, 1.25], [-29, 4, 1.0], [-34, 22, 1.3], [-24, 36, 1.15],
    [26, -36, 1.2], [33, -18, 1.05], [28, 6, 1.3], [32, 26, 1.1], [24, 38, 1.2],
    [-10, -40, 1.1], [12, -39, 1.25], [-12, 40, 1.2], [10, 41, 1.05],
  ];
  for (const [tx, tz, sc] of treeSpots) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * sc, 0.45 * sc, 2.4 * sc, 6), oakDark);
    trunk.position.set(tx, 1.2 * sc, tz);
    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(2.3 * sc, 4.4 * sc, 7), pineMat);
    tier1.position.set(tx, 4.1 * sc, tz);
    const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.7 * sc, 3.8 * sc, 7), pineMat);
    tier2.position.set(tx, 6.4 * sc, tz);
    trunk.userData.collisionType = 'VisualOnly';
    tier1.userData.collisionType = 'VisualOnly';
    tier2.userData.collisionType = 'VisualOnly';
    scene.add(trunk, tier1, tier2);
  }

  return true;
}
