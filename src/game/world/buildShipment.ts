import * as THREE from 'three';
import { makeBox } from '../physics';
import { autoRoundedBox, castsShadowAtTier } from '../geometryKit';
import { mergeGroupByMaterial } from '../meshBatch';
import { addInkOutlines } from '../inkOutline';
import { addCastleSkyline } from './castleArt';
import { limestone } from './limestone';
import {
  createDockLightPlaceholder,
  loadDockLight,
  paintDockMaterial,
} from './royalDockArt';
import type { RaySolid } from './buildItalianTown';
import {
  SHIPMENT_BARRELS,
  SHIPMENT_CONTAINERS,
  SHIPMENT_CRATES,
  SHIPMENT_DEBRIS,
  SHIPMENT_DECK_HALF,
  SHIPMENT_HALF_X,
  SHIPMENT_HALF_Z,
  SHIPMENT_NE_ANNEX,
  SHIPMENT_ROOF_THICKNESS,
  SHIPMENT_WALL_HEIGHT,
  SHIPMENT_WALL_THICKNESS,
  shipmentCollisionBoxes,
  shipmentContainerTotalHeight,
  type ShipmentContainerDef,
  type ShipmentSkin,
} from './shipmentData';

const DEG = Math.PI / 180;

/** Deterministic PRNG so corner scatter, stacked cargo tilts, and lightmap stay in sync. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let sharedToonGradient: THREE.DataTexture | null = null;
function toonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  // Crisp 3-step illustrated ramp aligned with DE_CASTLE.
  const data = new Uint8Array([140, 205, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  castShadow = true,
): THREE.Mesh {
  const minDim = Math.min(w, h, d);
  const geo = minDim >= 0.14 ? autoRoundedBox(w, h, d, 2, 0.2) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castsShadowAtTier(minDim, castShadow);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds Royal Dock (mapId: 'shipment') — a medieval knight-era open harbor quay
 * with irregular low stone seawalls exposing the surrounding sea, coastal mountains,
 * royal castle skyline, moored sailing ships, dock cranes, and medieval cargo stacks,
 * while preserving the exact 40m x 40m movement clearances and collision layout.
 */
export function buildShipment(
  scene: THREE.Scene,
  interiorBoxes: THREE.Box3[],
  raySolids: RaySolid[],
  boundaryBoxes: THREE.Box3[],
  track: <T extends THREE.Material>(mat: T) => T,
): void {
  const rand = mulberry32(0x524f5941); // 'ROYA'

  // Warm sunlit afternoon coastal sky and soft parchment horizon fog matching DE_CASTLE.
  scene.background = new THREE.Color('#c8dae6');
  scene.fog = new THREE.Fog(0xdfd3bc, 36, 175);

  const lightUniform = { value: createDockLightPlaceholder() as THREE.Texture };
  void loadDockLight().then((tex) => {
    lightUniform.value = tex;
  });

  const toon = (color: string, opts: Partial<THREE.MeshToonMaterialParameters> = {}) =>
    track(
      new THREE.MeshToonMaterial({
        color,
        gradientMap: toonGradient(),
        ...opts,
      }),
    );

  // -------------------------------------------------------------------------
  // Medieval palette aligned with DE_CASTLE
  // -------------------------------------------------------------------------
  const hasDom = typeof document !== 'undefined';
  const floorMat = toon('#d7cbb2', hasDom ? { map: limestone(true, false) } : {});
  paintDockMaterial(floorMat, 'floor', lightUniform);

  const seaWallMat = toon('#cfc3ab', hasDom ? { map: limestone(false, false) } : {});
  paintDockMaterial(seaWallMat, 'masonry', lightUniform);

  const seaWallTrimMat = toon('#b6a78b', hasDom ? { map: limestone(false, false) } : {});
  paintDockMaterial(seaWallTrimMat, 'masonry', lightUniform);

  const rockMat = toon('#857d72');
  paintDockMaterial(rockMat, 'masonry', lightUniform);

  const oakMat = toon('#6f4a2d');
  paintDockMaterial(oakMat, 'timber', lightUniform);

  const lightOakMat = toon('#8a603c');
  paintDockMaterial(lightOakMat, 'timber', lightUniform);

  const darkOakMat = toon('#412a1a');
  paintDockMaterial(darkOakMat, 'timber', lightUniform);

  const slateRoofMat = toon('#46597b');
  const ironMat = toon('#2c2f34');
  const brassMat = toon('#b89455');
  const canvasMat = toon('#e4d6b8');
  const sackMat = toon('#c5b28b');
  const ropeMat = toon('#b59b6d');

  // Blue and Crimson royal heraldic cargo skins.
  const blueCargoMat = toon('#33577b');
  paintDockMaterial(blueCargoMat, 'timber', lightUniform);
  const redCargoMat = toon('#8b322b');
  paintDockMaterial(redCargoMat, 'timber', lightUniform);

  const blueTrimMat = toon('#233f5b');
  const redTrimMat = toon('#65221c');

  const containerMats: Record<
    ShipmentSkin,
    { body: THREE.Material; trim: THREE.Material; dark: THREE.Material; cloth: THREE.Material }
  > = {
    blue: {
      body: blueCargoMat,
      trim: blueTrimMat,
      dark: darkOakMat,
      cloth: toon('#3e6993'),
    },
    red: {
      body: redCargoMat,
      trim: redTrimMat,
      dark: darkOakMat,
      cloth: toon('#a33b32'),
    },
  };

  const bluePennantMat = toon('#3d6fa0', { side: THREE.DoubleSide });
  paintDockMaterial(bluePennantMat, 'pennant', lightUniform);
  const redPennantMat = toon('#a83930', { side: THREE.DoubleSide });
  paintDockMaterial(redPennantMat, 'pennant', lightUniform);

  const lanternGlowMat = track(
    new THREE.MeshBasicMaterial({ color: '#ffd38a', toneMapped: false }),
  );

  const bluePadMat = toon('#3e6993', { transparent: true, opacity: 0.28 });
  const redPadMat = toon('#a33b32', { transparent: true, opacity: 0.28 });

  const seaMat = toon('#295866');
  paintDockMaterial(seaMat, 'sea', lightUniform);

  // -------------------------------------------------------------------------
  // Quay floor & stone apron skirt down into the sea
  // -------------------------------------------------------------------------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(SHIPMENT_DECK_HALF * 2, SHIPMENT_DECK_HALF * 2),
    floorMat,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Submerged stone quay foundation skirt so the dock sits solidly in the harbor water.
  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(SHIPMENT_DECK_HALF * 2 + 0.6, 2.8, SHIPMENT_DECK_HALF * 2 + 0.6),
    seaWallTrimMat,
  );
  skirt.position.y = -1.42;
  skirt.receiveShadow = true;
  scene.add(skirt);

  // -------------------------------------------------------------------------
  // Irregular low perimeter seawalls (1.05m - 2.35m) exposing sea, mountains & harbor
  // -------------------------------------------------------------------------
  const t = SHIPMENT_WALL_THICKNESS;
  const lowWallRayH = 1.65;
  const addLowSeawallSide = (x: number, z: number, sx: number, sz: number, alongZ: boolean) => {
    const span = alongZ ? sz : sx;
    const segCount = 12;
    const segLen = span / segCount;
    for (let i = 0; i < segCount; i++) {
      const off = -span / 2 + segLen * (i + 0.5);
      // Irregular medieval parapet heights: low stone curb, stepped wall, or timber rail gap.
      const r = rand();
      const isGap = r < 0.22;
      const segH = isGap ? 0.52 : 1.05 + r * 1.18;
      const thick = isGap ? 0.95 : 1.15 + rand() * 0.45;
      const px = alongZ ? x + (x < 0 ? 0.35 : -0.35) : x + off;
      const pz = alongZ ? z + off : z + (z < 0 ? 0.35 : -0.35);

      if (alongZ) {
        addBox(scene, seaWallMat, thick, segH, segLen * 0.94, px, segH / 2, pz, true);
        addBox(scene, seaWallTrimMat, thick + 0.14, 0.16, segLen * 0.96, px, segH + 0.06, pz, false);
        if (isGap) {
          // Timber harbor rail & mooring posts across the low stone gap.
          addBox(scene, darkOakMat, 0.24, 1.32, 0.24, px, 0.66, pz - segLen * 0.36, false);
          addBox(scene, darkOakMat, 0.24, 1.32, 0.24, px, 0.66, pz + segLen * 0.36, false);
          addBox(scene, oakMat, 0.12, 0.12, segLen * 0.84, px, 1.12, pz, false);
        } else if (rand() < 0.4) {
          // Occasional stepped merlon / stone bollard on top of the low wall.
          addBox(scene, seaWallTrimMat, thick * 0.85, 0.48, segLen * 0.42, px, segH + 0.32, pz, false);
        }
      } else {
        addBox(scene, seaWallMat, segLen * 0.94, segH, thick, px, segH / 2, pz, true);
        addBox(scene, seaWallTrimMat, segLen * 0.96, 0.16, thick + 0.14, px, segH + 0.06, pz, false);
        if (isGap) {
          addBox(scene, darkOakMat, 0.24, 1.32, 0.24, px - segLen * 0.36, 0.66, pz, false);
          addBox(scene, darkOakMat, 0.24, 1.32, 0.24, px + segLen * 0.36, 0.66, pz, false);
          addBox(scene, oakMat, segLen * 0.84, 0.12, 0.12, px, 1.12, pz, false);
        } else if (rand() < 0.4) {
          addBox(scene, seaWallTrimMat, segLen * 0.42, 0.48, thick * 0.85, px, segH + 0.32, pz, false);
        }
      }
    }

    // Keep players safely inside the 40x40m quay while letting high shots/views clear the low wall.
    const moveBox = makeBox(x - sx / 2, x + sx / 2, 0, SHIPMENT_WALL_HEIGHT, z - sz / 2, z + sz / 2);
    const rayBox = makeBox(x - sx / 2, x + sx / 2, 0, lowWallRayH, z - sz / 2, z + sz / 2);
    boundaryBoxes.push(moveBox);
    raySolids.push({ box: rayBox, kind: 'wall' });
  };

  const longNS = 2 * (SHIPMENT_HALF_Z + t);
  const longEW = 2 * (SHIPMENT_HALF_X + t);
  for (const side of [-1, 1]) {
    addLowSeawallSide(side * (SHIPMENT_HALF_X + t / 2), 0, t, longNS, true);
    addLowSeawallSide(0, side * (SHIPMENT_HALF_Z + t / 2), longEW, t, false);
  }

  // Corner stone mooring bollards with brass rings at all 4 corners of the quay.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = sx * (SHIPMENT_HALF_X + 0.7);
      const bz = sz * (SHIPMENT_HALF_Z + 0.7);
      addBox(scene, seaWallTrimMat, 1.6, 2.25, 1.6, bx, 1.125, bz, true);
      addBox(scene, brassMat, 0.38, 0.22, 0.38, bx, 2.34, bz, false);
    }
  }

  // Spawn deck heraldic markings (subtle ground-level blue/red emblems).
  const addSpawnPad = (x: number, z: number, mat: THREE.Material) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.2), mat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x, 0.025, z);
    pad.receiveShadow = false;
    scene.add(pad);
    const border = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.65, 24), mat);
    border.rotation.x = -Math.PI / 2;
    border.position.set(x, 0.032, z);
    scene.add(border);
  };
  addSpawnPad(-16.5, 16.6, bluePadMat);
  addSpawnPad(7.8, -16.2, redPadMat);

  // -------------------------------------------------------------------------
  // Waving royal pennants helper
  // -------------------------------------------------------------------------
  const addPennant = (x: number, y: number, z: number, mat: THREE.Material, yaw = 0, len = 2.6, height = 0.9) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.6, 6), darkOakMat);
    pole.position.set(x, y + 1.3, z);
    pole.castShadow = false;
    scene.add(pole);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), brassMat);
    finial.position.set(x, y + 2.65, z);
    scene.add(finial);
    const clothGeo = new THREE.PlaneGeometry(len, height, 6, 1);
    clothGeo.translate(len / 2, 0, 0);
    const cloth = new THREE.Mesh(clothGeo, mat);
    cloth.position.set(x, y + 2.05, z);
    cloth.rotation.y = yaw;
    cloth.castShadow = false;
    scene.add(cloth);
  };

  // Low-wall corner and pier pennants.
  addPennant(-20.7, 2.25, -20.7, bluePennantMat, 0.25);
  addPennant(-20.7, 2.25, 20.7, bluePennantMat, 0.15);
  addPennant(20.7, 2.25, -20.7, redPennantMat, Math.PI - 0.25);
  addPennant(20.7, 2.25, 20.7, redPennantMat, Math.PI - 0.15);

  // -------------------------------------------------------------------------
  // Detailed medieval props helpers (oak barrels, grain sacks, iron-bound crates)
  // -------------------------------------------------------------------------
  const addBarrelTo = (parent: THREE.Object3D, x: number, y: number, z: number, r: number, h: number) => {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.9, h, 14), oakMat);
    body.position.set(x, y + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    parent.add(body);
    const bandGeo = new THREE.TorusGeometry(r * 0.93, 0.03, 6, 14);
    for (const fy of [0.22, 0.78]) {
      const band = new THREE.Mesh(bandGeo, ironMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(x, y + h * fy, z);
      parent.add(band);
    }
  };

  const addCrate = (parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, rotDeg: number, mat: THREE.Material = oakMat) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = -rotDeg * DEG;
    addBox(group, mat, w, h, d, 0, h / 2, 0);
    addBox(group, darkOakMat, w + 0.06, 0.09, d + 0.06, 0, h + 0.02, 0, false);
    addBox(group, ironMat, w + 0.08, 0.07, d + 0.08, 0, 0.1, 0, false);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(group, darkOakMat, 0.1, h, 0.1, sx * (w / 2 - 0.03), h / 2, sz * (d / 2 - 0.03), false);
      }
    }
    parent.add(group);
  };

  const addSackCluster = (parent: THREE.Object3D, x: number, y: number, z: number, scale = 1) => {
    for (let i = 0; i < 3; i++) {
      const sack = new THREE.Mesh(new THREE.SphereGeometry(0.36 * scale, 8, 6), sackMat);
      sack.scale.set(1.1, 0.62, 0.85);
      sack.position.set(
        x + (i === 2 ? 0 : (i === 0 ? -0.26 : 0.26) * scale),
        y + (i === 2 ? 0.36 : 0.19) * scale,
        z + (i === 1 ? 0.14 : -0.1) * scale,
      );
      sack.rotation.y = i * 1.1;
      sack.castShadow = false;
      sack.receiveShadow = true;
      parent.add(sack);
    }
  };

  // -------------------------------------------------------------------------
  // Medieval cargo chests, supply clusters & slightly irregular stacked towers
  // -------------------------------------------------------------------------
  const addCargoFrame = (group: THREE.Group, w: number, h: number, d: number, y0 = 0) => {
    const cy = y0 + h / 2;
    // Heavy oak corner posts & brass caps
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(group, darkOakMat, 0.22, h, 0.22, sx * (w / 2 - 0.06), cy, sz * (d / 2 - 0.06));
        addBox(group, brassMat, 0.26, 0.18, 0.26, sx * (w / 2 - 0.06), y0 + 0.09, sz * (d / 2 - 0.06), false);
        addBox(group, brassMat, 0.26, 0.18, 0.26, sx * (w / 2 - 0.06), y0 + h - 0.09, sz * (d / 2 - 0.06), false);
      }
    }
    // Iron binding straps across top, mid, and bottom edges
    for (const ry of [y0 + 0.1, cy, y0 + h - 0.06]) {
      addBox(group, ironMat, w + 0.1, 0.1, 0.14, 0, ry, d / 2 - 0.01, false);
      addBox(group, ironMat, w + 0.1, 0.1, 0.14, 0, ry, -d / 2 + 0.01, false);
      addBox(group, ironMat, 0.14, 0.1, d + 0.1, w / 2 - 0.01, ry, 0, false);
      addBox(group, ironMat, 0.14, 0.1, d + 0.1, -w / 2 + 0.01, ry, 0, false);
    }
    // Vertical plank ribs & diagonal timber cross-braces on long faces
    for (const rx of [-w * 0.26, 0, w * 0.26]) {
      addBox(group, darkOakMat, 0.12, h, 0.09, rx, cy, d / 2 + 0.02, false);
      addBox(group, darkOakMat, 0.12, h, 0.09, rx, cy, -d / 2 - 0.02, false);
    }
    for (const sz of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.13, 0.08), darkOakMat);
      brace.position.set(0, cy, sz * (d / 2 + 0.03));
      brace.rotation.z = 0.56 * sz;
      group.add(brace);
    }
    // Heraldic brass crest plate on each end
    for (const sx of [-1, 1]) {
      addBox(group, brassMat, 0.06, Math.min(0.95, h * 0.32), Math.min(1.45, d * 0.34), sx * (w / 2 + 0.03), cy + h * 0.12, 0, false);
    }
  };

  /**
   * Medieval supply cluster replacing selected containers (north-straight, south-straight,
   * and west-closed): stacked wooden crates, oak barrels, canvas-draped cargo, and timber pallets
   * packed strictly inside the original footprint so lanes never narrow.
   */
  const buildMedievalSupplyPile = (def: ShipmentContainerDef) => {
    const group = new THREE.Group();
    group.position.set(def.x, 0, def.z);
    group.rotation.y = -def.rotDeg * DEG;
    const mats = containerMats[def.skin];

    // Heavy timber pallet base matching the footprint
    addBox(group, darkOakMat, def.w * 0.98, 0.22, def.d * 0.96, 0, 0.11, 0, false);

    // Core stacked medieval cargo boxes (inset slightly so visual stays clean inside collider)
    const coreW = def.w * 0.54;
    const coreD = def.d * 0.88;
    addCrate(group, -def.w * 0.18, 0.22, 0, coreW, def.h * 0.62, coreD, 1.8, mats.body);
    addCrate(group, def.w * 0.24, 0.22, -def.d * 0.04, def.w * 0.34, def.h * 0.55, coreD * 0.88, -2.5, lightOakMat);

    // Upper tier: angled crate, canvas-draped supply tarp, and stacked oak barrels
    addCrate(group, -def.w * 0.22, 0.22 + def.h * 0.62, 0.04, def.w * 0.38, def.h * 0.32, coreD * 0.76, -3.5, oakMat);
    const tarp = new THREE.Mesh(
      autoRoundedBox(def.w * 0.34, def.h * 0.34, coreD * 0.78, 2, 0.25),
      canvasMat,
    );
    tarp.position.set(def.w * 0.22, 0.22 + def.h * 0.55 + def.h * 0.17, 0);
    tarp.rotation.y = 0.06;
    tarp.castShadow = true;
    tarp.receiveShadow = true;
    group.add(tarp);

    // Barrels tucked on top & ends (strictly inside footprint)
    const br = Math.min(0.46, def.d * 0.17);
    addBarrelTo(group, -def.w * 0.02, 0.22 + def.h * 0.62, -def.d * 0.16, br, 0.95);
    addBarrelTo(group, 0.06, 0.22 + def.h * 0.62, def.d * 0.18, br, 0.92);
    addSackCluster(group, def.w * 0.28, 0.22 + def.h * 0.55, 0.1, 0.9);

    scene.add(group);
  };

  /**
   * Stack 3 extra layers on central towers with subtle organic misalignment (yaw ±2.5°..5.5°
   * and tiny horizontal offset, inset slightly so walkways are never narrowed) plus crates/barrels on top.
   */
  const addStackLayers = (group: THREE.Group, def: ShipmentContainerDef) => {
    const extra = def.stackLayers ?? 0;
    if (extra <= 0) return;
    let lastSkin: ShipmentSkin = def.skin;
    let runLength = 1;
    for (let layer = 1; layer <= extra; layer++) {
      let skin: ShipmentSkin = rand() < 0.5 ? 'blue' : 'red';
      if (skin === lastSkin && runLength >= 2) skin = skin === 'blue' ? 'red' : 'blue';
      if (skin === lastSkin) runLength++;
      else {
        lastSkin = skin;
        runLength = 1;
      }
      const y = def.h * layer;
      const layerGroup = new THREE.Group();
      // Slightly irregular skew & offset on upper layers only (ground level remains exact).
      const skewDeg = (rand() - 0.5) * 9.5;
      const offX = (rand() - 0.5) * 0.28;
      const offZ = (rand() - 0.5) * 0.24;
      layerGroup.position.set(offX, y, offZ);
      layerGroup.rotation.y = skewDeg * DEG;

      if (layer === extra && rand() < 0.55) {
        // Top layer occasionally becomes a medieval crate + barrel + canvas deckload.
        const lw = def.w * 0.92;
        const ld = def.d * 0.88;
        addCrate(layerGroup, -lw * 0.18, 0, 0, lw * 0.56, def.h * 0.82, ld, 2, containerMats[skin].body);
        addCrate(layerGroup, lw * 0.25, 0, 0.08, lw * 0.34, def.h * 0.64, ld * 0.82, -4, oakMat);
        addBarrelTo(layerGroup, lw * 0.22, def.h * 0.64, -ld * 0.15, 0.44, 0.98);
        addBarrelTo(layerGroup, lw * 0.28, def.h * 0.64, ld * 0.18, 0.44, 0.98);
      } else {
        const lw = def.w * 0.96;
        const ld = def.d * 0.95;
        addBox(layerGroup, containerMats[skin].body, lw, def.h, ld, 0, def.h / 2, 0);
        addCargoFrame(layerGroup, lw, def.h, ld, 0);
      }
      group.add(layerGroup);
    }
    const topY = shipmentContainerTotalHeight(def);
    addPennant(
      def.x,
      topY + 0.05,
      def.z,
      def.skin === 'blue' ? bluePennantMat : redPennantMat,
      def.x < 0 ? 0.3 : Math.PI - 0.3,
      2.8,
      1.0,
    );
  };

  const buildClosed = (def: ShipmentContainerDef) => {
    // Convert selected perimeter containers into medieval crate & barrel cargo stacks.
    if (
      def.id === 'north-straight' ||
      def.id === 'south-straight' ||
      def.id === 'west-closed'
    ) {
      buildMedievalSupplyPile(def);
      return;
    }
    const group = new THREE.Group();
    group.position.set(def.x, 0, def.z);
    group.rotation.y = -def.rotDeg * DEG;
    addBox(group, containerMats[def.skin].body, def.w, def.h, def.d, 0, def.h / 2, 0);
    addCargoFrame(group, def.w, def.h, def.d, 0);
    if ((def.stackLayers ?? 0) > 0) {
      addStackLayers(group, def);
    }
    scene.add(group);
  };

  const buildOpen = (def: ShipmentContainerDef) => {
    const group = new THREE.Group();
    group.position.set(def.x, 0, def.z);
    group.rotation.y = -def.rotDeg * DEG;
    const mats = containerMats[def.skin];
    const wallT = 0.16;
    // Timber deck floor inside the pass-through shed
    addBox(group, oakMat, def.w - 0.12, 0.1, def.d - 0.16, 0, 0.05, 0, false);
    // Long side walls (open ends stay wide & walkable)
    for (const sz of [-1, 1]) {
      addBox(group, mats.body, def.w, def.h, wallT, 0, def.h / 2, sz * (def.d / 2 - wallT / 2));
      for (const rx of [-def.w * 0.25, def.w * 0.25]) {
        addBox(group, darkOakMat, 0.14, def.h, 0.2, rx, def.h / 2, sz * (def.d / 2 - wallT / 2), false);
      }
    }
    // Taut canvas awning roof overhead with timber rafters
    addBox(group, canvasMat, def.w, SHIPMENT_ROOF_THICKNESS, def.d, 0, def.h + SHIPMENT_ROOF_THICKNESS / 2, 0);
    for (const sz of [-1, 1]) {
      addBox(group, mats.cloth, def.w + 0.08, 0.26, 0.08, 0, def.h - 0.02, sz * (def.d / 2 + 0.01), false);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          darkOakMat,
          0.2,
          def.h + SHIPMENT_ROOF_THICKNESS,
          0.2,
          sx * (def.w / 2 - 0.06),
          (def.h + SHIPMENT_ROOF_THICKNESS) / 2,
          sz * (def.d / 2 - 0.06),
        );
      }
    }
    scene.add(group);
  };

  const buildHalfOpen = (def: ShipmentContainerDef) => {
    const group = new THREE.Group();
    group.position.set(def.x, 0, def.z);
    group.rotation.y = -def.rotDeg * DEG;
    const mats = containerMats[def.skin];
    const roofDepth = def.d * 0.44;
    const openDepth = def.d - roofDepth;
    addBox(group, mats.body, def.w, def.h, roofDepth, 0, def.h / 2, -def.d / 2 + roofDepth / 2);
    addBox(group, mats.dark, def.w - 0.12, def.h - 0.18, openDepth, 0, def.h / 2, def.d / 2 - openDepth / 2);
    // Slatted oak cargo gate on the south face
    const faceZ = def.d / 2 + 0.02;
    for (const sx of [-1, 1]) {
      addBox(group, darkOakMat, 0.18, def.h, 0.16, sx * (def.w / 2 - 0.08), def.h / 2, faceZ);
    }
    addBox(group, darkOakMat, def.w, 0.18, 0.16, 0, def.h - 0.09, faceZ);
    addBox(group, darkOakMat, def.w, 0.18, 0.16, 0, 0.09, faceZ);
    for (let i = 0; i < 5; i++) {
      addBox(group, oakMat, def.w * 0.78, 0.1, 0.08, 0, def.h * (0.22 + i * 0.14), faceZ + 0.03, false);
    }
    addBox(group, brassMat, 0.12, 0.34, 0.08, 0, def.h * 0.48, faceZ + 0.06, false);
    addCargoFrame(group, def.w, def.h, def.d, 0);
    if ((def.stackLayers ?? 0) > 0) {
      addStackLayers(group, def);
    } else {
      addBox(group, canvasMat, def.w, SHIPMENT_ROOF_THICKNESS, def.d, 0, def.h + SHIPMENT_ROOF_THICKNESS / 2, 0);
    }
    scene.add(group);
  };

  for (const def of SHIPMENT_CONTAINERS) {
    if (def.kind === 'closed') buildClosed(def);
    else if (def.kind === 'open') buildOpen(def);
    else buildHalfOpen(def);
  }

  // Warm iron harbor lanterns on the outward faces of the central 2x2 towers.
  const facadeLampSpots: Array<{ x: number; z: number; nx: number; nz: number }> = [
    { x: -8.65, z: -5.0, nx: -1, nz: 0 },
    { x: -5.0, z: -7.6, nx: 0, nz: -1 },
    { x: 5.9, z: -7.5, nx: 0, nz: -1 },
    { x: 9.4, z: -3.75, nx: 1, nz: 0 },
    { x: -8.9, z: 4.5, nx: -1, nz: 0 },
    { x: -5.2, z: 7.15, nx: 0, nz: 1 },
    { x: 9.55, z: 4.8, nx: 1, nz: 0 },
    { x: 5.9, z: 7.5, nx: 0, nz: 1 },
  ];
  for (const spot of facadeLampSpots) {
    const alongX = spot.nx === 0;
    const plateW = alongX ? 0.42 : 0.16;
    const plateD = alongX ? 0.16 : 0.42;
    const plateX = spot.x + spot.nx * 0.08;
    const plateZ = spot.z + spot.nz * 0.08;
    addBox(scene, ironMat, plateW, 0.34, plateD, plateX, 3.55, plateZ, false);
    addBox(scene, lanternGlowMat, alongX ? 0.24 : 0.18, 0.22, alongX ? 0.18 : 0.24, plateX + spot.nx * 0.11, 3.52, plateZ + spot.nz * 0.11, false);
    addBox(scene, brassMat, alongX ? 0.34 : 0.24, 0.06, alongX ? 0.24 : 0.34, plateX + spot.nx * 0.11, 3.68, plateZ + spot.nz * 0.11, false);
    const light = new THREE.PointLight('#ffcf8c', 5.0, 8.5, 2);
    light.position.set(spot.x + spot.nx * 0.62, 3.3, spot.z + spot.nz * 0.62);
    scene.add(light);
  }

  // Small timber supply annex east of the NE half-open tower.
  {
    const annex = new THREE.Group();
    annex.position.set(SHIPMENT_NE_ANNEX.x, 0, SHIPMENT_NE_ANNEX.z);
    annex.rotation.y = -SHIPMENT_NE_ANNEX.rotDeg * DEG;
    addCrate(annex, 0, 0, 0, SHIPMENT_NE_ANNEX.w, SHIPMENT_NE_ANNEX.h, SHIPMENT_NE_ANNEX.d, 0, darkOakMat);
    scene.add(annex);
  }

  // -------------------------------------------------------------------------
  // Interior supply crates, oak barrels & randomized corner clutter
  // -------------------------------------------------------------------------
  for (const def of SHIPMENT_CRATES) {
    addCrate(scene, def.x, 0, def.z, def.w, def.h, def.d, def.rotDeg, rand() < 0.5 ? oakMat : lightOakMat);
  }

  for (const def of SHIPMENT_BARRELS) {
    addBarrelTo(scene, def.x, 0, def.z, def.r, def.h);
  }

  // Randomized corner props (strictly within each debris footprint so spawn/lanes stay wide).
  for (const d of SHIPMENT_DEBRIS) {
    const jitterRot = d.rotDeg + (rand() - 0.5) * 28;
    if (d.kind === 'crate') {
      const variant = rand();
      if (variant < 0.32) {
        // Wooden crate topped with grain sacks
        addCrate(scene, d.x, 0, d.z, d.w, d.h * 0.86, d.d, jitterRot, lightOakMat);
        addSackCluster(scene, d.x, d.h * 0.86, d.z, 0.65);
      } else {
        addCrate(scene, d.x, 0, d.z, d.w, d.h, d.d, jitterRot, oakMat);
      }
    } else if (d.kind === 'barrel') {
      addBarrelTo(scene, d.x, 0, d.z, d.r ?? d.w / 2, d.h * (0.92 + rand() * 0.14));
    } else if (d.kind === 'plank') {
      const group = new THREE.Group();
      group.position.set(d.x, 0, d.z);
      group.rotation.y = -jitterRot * DEG;
      addBox(group, rand() < 0.5 ? oakMat : lightOakMat, d.w, d.h, d.d, 0, d.h / 2, 0, false);
      scene.add(group);
    } else {
      // Alternate between coiled mooring ropes and stacked grain sacks.
      const r = d.r ?? d.w / 2;
      if (rand() < 0.55) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(r * 0.65, Math.max(0.08, d.h * 0.32), 6, 12), ropeMat);
        coil.rotation.x = Math.PI / 2;
        coil.position.set(d.x, Math.max(0.06, d.h * 0.3), d.z);
        coil.castShadow = false;
        coil.receiveShadow = true;
        scene.add(coil);
      } else {
        addSackCluster(scene, d.x, 0, d.z, 0.85);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Rich outer harbor vista: sea, mountains, reused Castle skyline, piers, ships, cranes & lighthouse
  // -------------------------------------------------------------------------
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;
  sea.receiveShadow = false;
  scene.add(sea);

  // Reuse DE_CASTLE's royal keep towers on the distant northern headland.
  const castleBackdrop = new THREE.Group();
  const skylineMat = addCastleSkyline(castleBackdrop as unknown as THREE.Scene);
  track(skylineMat);
  castleBackdrop.position.set(-18, 4.5, -24);
  castleBackdrop.scale.set(1.25, 1.25, 1.25);
  scene.add(castleBackdrop);

  // Hand-painted coastal mountain range framing the north & west horizons.
  {
    const mxyz: number[] = [];
    const mrgb: number[] = [];
    const tone = new THREE.Color();
    const tri = (a: number[], b: number[], c: number[], hex: number, br = 1) => {
      mxyz.push(...a, ...b, ...c);
      tone.setHex(hex).multiplyScalar(br);
      for (let k = 0; k < 3; k++) mrgb.push(tone.r, tone.g, tone.b);
    };
    const addPeak = (px: number, pz: number, r: number, h: number, hex: number) => {
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const shade = 0.66 + 0.34 * Math.max(0, Math.cos(a0 - 0.8));
        tri(
          [px + Math.cos(a0) * r, -2.5, pz + Math.sin(a0) * r],
          [px + Math.cos(a1) * r, -2.5, pz + Math.sin(a1) * r],
          [px, h, pz],
          hex,
          shade,
        );
      }
    };
    addPeak(-68, -76, 36, 32, 0x86948a);
    addPeak(-26, -88, 42, 38, 0x7c8d87);
    addPeak(28, -84, 38, 29, 0x8d9a8d);
    addPeak(-86, -24, 34, 27, 0x849389);
    addPeak(-82, 32, 32, 24, 0x909a8f);
    addPeak(82, -62, 30, 22, 0x8b9891);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(mxyz, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(mrgb, 3));
    const mountains = new THREE.Mesh(
      geo,
      track(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })),
    );
    mountains.name = 'Coastal mountains';
    scene.add(mountains);
  }

  // Timber piers extending out into the harbor on the east and south sides.
  const addPier = (x: number, z: number, len: number, width: number, rotY: number) => {
    const pier = new THREE.Group();
    pier.position.set(x, 0, z);
    pier.rotation.y = rotY;
    addBox(pier, oakMat, width, 0.35, len, 0, -0.35, 0, false);
    for (let pz = -len / 2 + 1.5; pz <= len / 2 - 1.5; pz += 3.5) {
      for (const sx of [-1, 1]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 6), darkOakMat);
        piling.position.set(sx * (width / 2 - 0.35), -1.2, pz);
        pier.add(piling);
      }
    }
    scene.add(pier);
  };
  addPier(30, 2, 22, 5.2, Math.PI / 2);
  addPier(-4, 31, 18, 4.6, 0);

  // Two-masted medieval royal galleon moored off the east pier.
  const addSailingShip = (x: number, z: number, rotY: number, scale: number, masts: number) => {
    const ship = new THREE.Group();
    ship.position.set(x, -1.6, z);
    ship.rotation.y = rotY;
    ship.scale.setScalar(scale);
    addBox(ship, darkOakMat, 7.2, 4.2, 24, 0, 2.1, 0, false);
    addBox(ship, oakMat, 7.8, 1.4, 18, 0, 4.6, 0, false);
    addBox(ship, oakMat, 6.8, 3.2, 6.0, 0, 6.2, 8.6, false);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 9.5, 6), darkOakMat);
    bow.rotation.x = Math.PI / 2 - 0.32;
    bow.position.set(0, 6.2, -14.8);
    ship.add(bow);
    const mastZs = masts === 2 ? [-4.2, 3.8] : [0];
    for (const mz of mastZs) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 22, 8), darkOakMat);
      mast.position.set(0, 14.5, mz);
      ship.add(mast);
      const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 12.5, 6), oakMat);
      yard.rotation.z = Math.PI / 2;
      yard.position.set(0, 18.5, mz);
      ship.add(yard);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 8.5), canvasMat);
      sail.position.set(0, 14.2, mz - 0.35);
      ship.add(sail);
    }
    scene.add(ship);
  };
  addSailingShip(40, -6, -0.18, 1.0, 2);
  addSailingShip(12, 42, 1.28, 0.62, 1);

  // Two medieval timber treadwheel cranes (north seawall & east pier).
  const addCrane = (x: number, z: number, rotY: number) => {
    const crane = new THREE.Group();
    crane.position.set(x, 0, z);
    crane.rotation.y = rotY;
    addBox(crane, oakMat, 3.8, 1.8, 3.8, 0, 0.9, 0, false);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 18, 8), darkOakMat);
    post.position.set(0, 9.5, 0);
    crane.add(post);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.24, 6, 14), lightOakMat);
    wheel.position.set(-1.6, 4.2, 0);
    crane.add(wheel);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 16, 6), oakMat);
    boom.rotation.z = -0.82;
    boom.position.set(5.6, 19.2, 0);
    crane.add(boom);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 10, 5), ropeMat);
    rope.position.set(11.4, 17.5, 0);
    crane.add(rope);
    const sling = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.8), oakMat);
    sling.position.set(11.4, 12.0, 0);
    crane.add(sling);
    scene.add(crane);
  };
  addCrane(-14, -29, 0.55);
  addCrane(31, 14, -2.35);

  // Slate-roofed stone harbor warehouse on the west quay (castle architectural language).
  {
    const house = new THREE.Group();
    house.position.set(-34, -0.4, 8);
    house.rotation.y = 0.08;
    addBox(house, seaWallMat, 10, 8.5, 16, 0, 4.25, 0, false);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(8.6, 5.8, 4), slateRoofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(0.95, 1, 1.48);
    roof.position.set(0, 11.4, 0);
    house.add(roof);
    scene.add(house);
  }

  // Coastal sea rocks / breakwater boulders around the harbor.
  const rockSpots: Array<[number, number, number]> = [
    [-34, -32, 4.2],
    [-42, -16, 3.6],
    [34, -34, 3.8],
    [46, 26, 4.5],
    [-28, 38, 3.9],
  ];
  for (const [rx, rz, rr] of rockSpots) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), rockMat);
    rock.position.set(rx, -1.2, rz);
    rock.scale.set(1.2, 0.65, 1.0);
    rock.rotation.y = rx * 0.3;
    scene.add(rock);
  }

  // Distant stone headland lighthouse linking visually to DE_CASTLE.
  {
    const tower = new THREE.Group();
    tower.position.set(-54, -2.0, -56);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 24, 10), seaWallMat);
    base.position.y = 12;
    tower.add(base);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.3, 2.2, 10), seaWallTrimMat);
    crown.position.y = 24.5;
    tower.add(crown);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.8, 8), lanternGlowMat);
    beacon.position.y = 26.8;
    tower.add(beacon);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 4.2, 8), redTrimMat);
    roof.position.y = 30.2;
    tower.add(roof);
    scene.add(tower);
  }

  // -------------------------------------------------------------------------
  // Collision boxes (shared with nav / minimap / bullets)
  // -------------------------------------------------------------------------
  for (const c of shipmentCollisionBoxes()) {
    const box = makeBox(c.minX, c.maxX, c.minY, c.maxY, c.minZ, c.maxZ);
    if (c.kind === 'roof') {
      raySolids.push({ box, kind: 'ice' });
      continue;
    }
    interiorBoxes.push(box);
    raySolids.push({
      box,
      kind: c.kind === 'container' || c.kind === 'annex' ? 'ice' : 'crate',
    });
  }

  // Batch static geometry by material and add hand-inked sepia outlines matching DE_CASTLE.
  mergeGroupByMaterial(scene);
  addInkOutlines(scene);
}
