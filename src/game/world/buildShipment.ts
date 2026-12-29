import * as THREE from 'three';
import { makeBox } from '../physics';
import { autoRoundedBox, castsShadowAtTier } from '../geometryKit';
import { mergeGroupByMaterial } from '../meshBatch';
import { addInkOutlines } from '../inkOutline';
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
 * Builds Royal Dock (mapId: 'shipment') — a medieval knight-era harbor yard
 * preserving the exact 40m x 40m symmetrical layout, collisions, and nav grid
 * while matching DE_CASTLE's toon/ink/limestone/timber visual pipeline.
 */
export function buildShipment(
  scene: THREE.Scene,
  interiorBoxes: THREE.Box3[],
  raySolids: RaySolid[],
  boundaryBoxes: THREE.Box3[],
  track: <T extends THREE.Material>(mat: T) => T,
): void {
  // Warm afternoon harbor sky and soft parchment horizon fog matching DE_CASTLE.
  scene.background = new THREE.Color('#c8d8e4');
  scene.fog = new THREE.Fog(0xdfd2b8, 28, 125);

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

  const oakMat = toon('#6b472b');
  paintDockMaterial(oakMat, 'timber', lightUniform);

  const darkOakMat = toon('#412a1a');
  paintDockMaterial(darkOakMat, 'timber', lightUniform);

  const ironMat = toon('#2c2f34');
  const brassMat = toon('#b89455');
  const canvasMat = toon('#e4d6b8');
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

  const bluePadMat = toon('#3e6993', {
    transparent: true,
    opacity: 0.28,
  });
  const redPadMat = toon('#a33b32', {
    transparent: true,
    opacity: 0.28,
  });

  const seaMat = toon('#295866');
  paintDockMaterial(seaMat, 'sea', lightUniform);

  // -------------------------------------------------------------------------
  // Quay floor & stone sea-wall battlements
  // -------------------------------------------------------------------------
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(SHIPMENT_DECK_HALF * 2, SHIPMENT_DECK_HALF * 2),
    floorMat,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallH = SHIPMENT_WALL_HEIGHT;
  const t = SHIPMENT_WALL_THICKNESS;
  const addSeaWall = (x: number, z: number, sx: number, sz: number, alongZ: boolean) => {
    addBox(scene, seaWallMat, sx, wallH, sz, x, wallH / 2, z, false);
    // Stone coping ledge & base plinth
    addBox(scene, seaWallTrimMat, sx + 0.16, 0.34, sz + 0.16, x, wallH + 0.1, z, false);
    addBox(scene, seaWallTrimMat, sx + 0.12, 0.22, sz + 0.12, x, wallH * 0.54, z, false);
    addBox(scene, seaWallTrimMat, sx + 0.22, 0.38, sz + 0.22, x, 0.19, z, false);

    // Battlement merlons along the top parapet (visual only, above playable height).
    const span = alongZ ? sz : sx;
    const count = Math.floor(span / 4.2);
    for (let i = 0; i < count; i++) {
      const off = -span / 2 + 2.1 + i * 4.2;
      if (alongZ) {
        addBox(scene, seaWallTrimMat, sx * 0.72, 1.05, 1.9, x, wallH + 0.78, z + off, false);
      } else {
        addBox(scene, seaWallTrimMat, 1.9, 1.05, sz * 0.72, x + off, wallH + 0.78, z, false);
      }
    }

    // Timber pier buttresses along the inner face.
    const innerDir = alongZ ? (x < 0 ? 1 : -1) : z < 0 ? 1 : -1;
    for (const off of [-12, -4, 4, 12]) {
      if (alongZ) {
        const bx = x + innerDir * (sx / 2 + 0.08);
        addBox(scene, oakMat, 0.28, wallH * 0.88, 0.42, bx, wallH * 0.44, z + off, false);
        addBox(scene, ironMat, 0.36, 0.16, 0.5, bx, 2.2, z + off, false);
      } else {
        const bz = z + innerDir * (sz / 2 + 0.08);
        addBox(scene, oakMat, 0.42, wallH * 0.88, 0.28, x + off, wallH * 0.44, bz, false);
        addBox(scene, ironMat, 0.5, 0.16, 0.36, x + off, 2.2, bz, false);
      }
    }

    const box = makeBox(x - sx / 2, x + sx / 2, 0, wallH, z - sz / 2, z + sz / 2);
    boundaryBoxes.push(box);
    raySolids.push({ box, kind: 'wall' });
  };

  const longNS = 2 * (SHIPMENT_HALF_Z + t);
  const longEW = 2 * (SHIPMENT_HALF_X + t);
  for (const side of [-1, 1]) {
    addSeaWall(side * (SHIPMENT_HALF_X + t / 2), 0, t, longNS, true);
    addSeaWall(0, side * (SHIPMENT_HALF_Z + t / 2), longEW, t, false);
  }

  // Mooring brass rings / decorative bands along inner stone wall corners.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(scene, brassMat, 0.12, 0.18, 0.9, sx * (SHIPMENT_HALF_X - 0.08), 1.3, sz * (SHIPMENT_HALF_Z - 1.4), false);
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
  // Waving royal pennants helper (animates via dockTime in royalDockArt.ts)
  // -------------------------------------------------------------------------
  const addPennant = (x: number, y: number, z: number, mat: THREE.Material, yaw = 0, len = 2.6, height = 0.9) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6), darkOakMat);
    pole.position.set(x, y + 1.1, z);
    pole.castShadow = false;
    scene.add(pole);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), brassMat);
    finial.position.set(x, y + 2.25, z);
    scene.add(finial);
    const clothGeo = new THREE.PlaneGeometry(len, height, 6, 1);
    clothGeo.translate(len / 2, 0, 0);
    const cloth = new THREE.Mesh(clothGeo, mat);
    cloth.position.set(x, y + 1.72, z);
    cloth.rotation.y = yaw;
    cloth.castShadow = false;
    scene.add(cloth);
  };

  // Wall parapet pennants around the harbor perimeter.
  addPennant(-21.2, wallH + 0.15, -10, bluePennantMat, 0.2);
  addPennant(-21.2, wallH + 0.15, 10, bluePennantMat, 0.15);
  addPennant(21.2, wallH + 0.15, -10, redPennantMat, Math.PI - 0.2);
  addPennant(21.2, wallH + 0.15, 10, redPennantMat, Math.PI - 0.15);
  addPennant(-8, wallH + 0.15, -21.2, bluePennantMat, -0.1);
  addPennant(8, wallH + 0.15, -21.2, redPennantMat, Math.PI + 0.1);

  // -------------------------------------------------------------------------
  // Medieval cargo box / shed helpers (exact same footprints as Shipment)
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
    // Horizontal iron binding straps across top and bottom edges
    for (const ry of [y0 + 0.1, y0 + h - 0.06]) {
      addBox(group, ironMat, w + 0.12, 0.12, 0.16, 0, ry, d / 2 - 0.01, false);
      addBox(group, ironMat, w + 0.12, 0.12, 0.16, 0, ry, -d / 2 + 0.01, false);
      addBox(group, ironMat, 0.16, 0.12, d + 0.12, w / 2 - 0.01, ry, 0, false);
      addBox(group, ironMat, 0.16, 0.12, d + 0.12, -w / 2 + 0.01, ry, 0, false);
    }
    // Mid vertical oak ribs along long faces
    for (const rx of [-w * 0.24, w * 0.24]) {
      addBox(group, darkOakMat, 0.14, h, 0.1, rx, cy, d / 2 + 0.02, false);
      addBox(group, darkOakMat, 0.14, h, 0.1, rx, cy, -d / 2 - 0.02, false);
    }
    // Heraldic crest plate on each end
    for (const sx of [-1, 1]) {
      addBox(group, brassMat, 0.06, Math.min(0.9, h * 0.3), Math.min(1.4, d * 0.32), sx * (w / 2 + 0.03), cy + h * 0.12, 0, false);
    }
  };

  const addStackLayers = (group: THREE.Group, def: ShipmentContainerDef) => {
    const extra = def.stackLayers ?? 0;
    if (extra <= 0) return;
    let lastSkin: ShipmentSkin = def.skin;
    let runLength = 1;
    for (let layer = 1; layer <= extra; layer++) {
      let skin: ShipmentSkin = Math.random() < 0.5 ? 'blue' : 'red';
      if (skin === lastSkin && runLength >= 2) skin = skin === 'blue' ? 'red' : 'blue';
      if (skin === lastSkin) runLength++;
      else {
        lastSkin = skin;
        runLength = 1;
      }
      const y = def.h * layer;
      addBox(group, containerMats[skin].body, def.w, def.h, def.d, 0, y + def.h / 2, 0);
      addCargoFrame(group, def.w, def.h, def.d, y);
    }
    // Pennant on top of each central supply tower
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
    // Long side walls (walk-through ends stay open)
    for (const sz of [-1, 1]) {
      addBox(group, mats.body, def.w, def.h, wallT, 0, def.h / 2, sz * (def.d / 2 - wallT / 2));
    }
    // Taut canvas awning roof overhead
    addBox(
      group,
      canvasMat,
      def.w,
      SHIPMENT_ROOF_THICKNESS,
      def.d,
      0,
      def.h + SHIPMENT_ROOF_THICKNESS / 2,
      0,
    );
    // Colored valance trim along both awning edges
    for (const sz of [-1, 1]) {
      addBox(group, mats.cloth, def.w + 0.08, 0.24, 0.08, 0, def.h - 0.02, sz * (def.d / 2 + 0.01), false);
    }
    // Corner timber posts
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
    // Heavy slatted wooden gate on the south face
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
    const light = new THREE.PointLight('#ffcf8c', 5.2, 8.5, 2);
    light.position.set(spot.x + spot.nx * 0.62, 3.3, spot.z + spot.nz * 0.62);
    scene.add(light);
  }

  // Small timber supply annex east of the NE half-open tower.
  {
    const annex = new THREE.Group();
    annex.position.set(SHIPMENT_NE_ANNEX.x, 0, SHIPMENT_NE_ANNEX.z);
    annex.rotation.y = -SHIPMENT_NE_ANNEX.rotDeg * DEG;
    addBox(annex, darkOakMat, SHIPMENT_NE_ANNEX.w, SHIPMENT_NE_ANNEX.h, SHIPMENT_NE_ANNEX.d, 0, SHIPMENT_NE_ANNEX.h / 2, 0);
    addBox(annex, ironMat, SHIPMENT_NE_ANNEX.w + 0.08, 0.1, SHIPMENT_NE_ANNEX.d + 0.08, 0, SHIPMENT_NE_ANNEX.h + 0.02, 0, false);
    scene.add(annex);
  }

  // -------------------------------------------------------------------------
  // Supply crates, oak barrels & dock ropes
  // -------------------------------------------------------------------------
  const addCrate = (x: number, z: number, w: number, h: number, d: number, rotDeg: number) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = -rotDeg * DEG;
    addBox(group, oakMat, w, h, d, 0, h / 2, 0);
    addBox(group, darkOakMat, w + 0.06, 0.08, d + 0.06, 0, h + 0.02, 0, false);
    addBox(group, ironMat, w + 0.08, 0.07, d + 0.08, 0, 0.1, 0, false);
    scene.add(group);
  };

  for (const def of SHIPMENT_CRATES) {
    addCrate(def.x, def.z, def.w, def.h, def.d, def.rotDeg);
  }

  const addBarrel = (x: number, z: number, r: number, h: number) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, h, 14), oakMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const bandGeo = new THREE.TorusGeometry(r * 0.94, 0.032, 6, 14);
    for (const y of [h * 0.24, h * 0.76]) {
      const band = new THREE.Mesh(bandGeo, ironMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      group.add(band);
    }
    scene.add(group);
  };

  for (const def of SHIPMENT_BARRELS) {
    addBarrel(def.x, def.z, def.r, def.h);
  }

  for (const d of SHIPMENT_DEBRIS) {
    if (d.kind === 'crate') {
      addCrate(d.x, d.z, d.w, d.h, d.d, d.rotDeg);
    } else if (d.kind === 'barrel') {
      addBarrel(d.x, d.z, d.r ?? d.w / 2, d.h);
    } else if (d.kind === 'plank') {
      const group = new THREE.Group();
      group.position.set(d.x, 0, d.z);
      group.rotation.y = -d.rotDeg * DEG;
      addBox(group, oakMat, d.w, d.h, d.d, 0, d.h / 2, 0, false);
      scene.add(group);
    } else {
      // Replace modern snow mounds with coiled harbor mooring ropes.
      const r = d.r ?? d.w / 2;
      const coil = new THREE.Mesh(new THREE.TorusGeometry(r * 0.65, Math.max(0.08, d.h * 0.32), 6, 12), ropeMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(d.x, Math.max(0.06, d.h * 0.3), d.z);
      coil.castShadow = false;
      coil.receiveShadow = true;
      scene.add(coil);
    }
  }

  // -------------------------------------------------------------------------
  // Distant harbor skyline: animated sea, medieval sailing ship, treadwheel crane & lighthouse
  // -------------------------------------------------------------------------
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -2.2;
  sea.receiveShadow = false;
  scene.add(sea);

  // Two-masted medieval wooden sailing ship moored off the east quay.
  {
    const ship = new THREE.Group();
    ship.position.set(36, -1.6, -4);
    ship.rotation.y = -0.14;
    addBox(ship, darkOakMat, 7.2, 4.2, 24, 0, 2.1, 0, false);
    addBox(ship, oakMat, 7.8, 1.4, 18, 0, 4.6, 0, false);
    // Stern castle & bowsprit
    addBox(ship, oakMat, 6.8, 3.2, 6.0, 0, 6.2, 8.6, false);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 9.5, 6), darkOakMat);
    bow.rotation.x = Math.PI / 2 - 0.32;
    bow.position.set(0, 6.2, -14.8);
    ship.add(bow);
    for (const mz of [-4.2, 3.8]) {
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
  }

  // Timber treadwheel dock crane rising behind the north sea-wall.
  {
    const crane = new THREE.Group();
    crane.position.set(-14, 0, -29);
    crane.rotation.y = 0.55;
    addBox(crane, oakMat, 3.8, 1.8, 3.8, 0, 0.9, 0, false);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 18, 8), darkOakMat);
    post.position.set(0, 9.5, 0);
    crane.add(post);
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
  }

  // Distant stone headland lighthouse linking visually to DE_CASTLE.
  {
    const tower = new THREE.Group();
    tower.position.set(-48, -2.0, -56);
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
  // Collision boxes (100% preserved — shared with nav / minimap / bullets)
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
