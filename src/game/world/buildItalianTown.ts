import * as THREE from 'three';
import { canvasTexture, mulberry32 } from '../artKit';
import { addInkOutlines } from '../inkOutline';
import { mergeGroupByMaterial } from '../meshBatch';
import { makeBox } from '../physics';
import { addCastleSkyline } from './castleArt';
import {
  createTownLightPlaceholder,
  loadTownLight,
  paintTownMaterial,
  type TownShaderKind,
} from './italianTownArt';
import {
  CASTLE_MAX_Z,
  CASTLE_MIN_X,
  CASTLE_RAMPS,
  ITALIAN_CASTLE_HEIGHT,
  ITALIAN_HALF_X,
  ITALIAN_HALF_Z,
  ITALIAN_HEALTH_PADS,
  ITALIAN_LOGGIA,
  ITALIAN_LOGGIA_HEIGHT,
  ITALIAN_PIAZZA,
  ITALIAN_SOLIDS,
  ITALIAN_TEAM_SPAWNS,
  LOGGIA_RAMPS,
  type HealthPadDef,
  type TownSolidDef,
} from './italianTownData';
import { limestone } from './limestone';
import { WALL_THICKNESS } from './mapData';
import type { SurfaceKind } from './World';

export interface RaySolid {
  box: THREE.Box3;
  kind: SurfaceKind;
}

export interface HealthPadVisual {
  def: HealthPadDef;
  floatingGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  cooldownUntil: number;
}

export interface ItalianTownBuildResult {
  healthPads: HealthPadVisual[];
  fountainWater: THREE.Mesh | null;
}

export type CollisionLayer = 'BulletHitbox' | 'VisualOnly' | 'OutOfBounds';

/** Warm Tuscan / Florentine medieval palette aligned with DE_CASTLE's illustrated look. */
const FLORENCE_COLORS = {
  ochre: '#ddb882',
  sienna: '#cf926e',
  cream: '#e6d6bc',
  pietraSerena: '#8c9295',
  pietraDark: '#697074',
  travertine: '#e2d4bc',
  terracotta: '#b35134',
  terracottaDark: '#923f28',
  timber: '#5c412d',
  timberLight: '#8a623f',
  shutterGreen: '#3b5745',
  florentineRed: '#a8332c',
  guildBlue: '#395c88',
  guildGold: '#c99b44',
  bronze: '#7f673e',
  iron: '#2d2b2a',
  cypress: '#375135',
  olive: '#617648',
  hillNear: '#7a8c57',
  hillFar: '#93a17a',
};

const hasDom = () => typeof document !== 'undefined';

function makeStuccoTexture(base: string, warm: string, seed: number): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const rng = mulberry32(seed);
      // Soft hand-brushed Tuscan limewash washes
      for (let i = 0; i < 42; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 36 + rng() * 110;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rng() > 0.45 ? warm : 'rgba(72,48,32,0.085)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // Subtle plaster hairlines and dry-brush flecks
      ctx.strokeStyle = 'rgba(66,46,32,0.16)';
      for (let i = 0; i < 14; i++) {
        ctx.lineWidth = 0.8 + rng() * 1.1;
        let x = rng() * w;
        let y = rng() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (rng() - 0.5) * 44;
          y += 8 + rng() * 24;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // Faint lower water-stain gradient along the bottom edge
      const damp = ctx.createLinearGradient(0, h * 0.72, 0, h);
      damp.addColorStop(0, 'rgba(68,52,38,0)');
      damp.addColorStop(1, 'rgba(68,52,38,0.18)');
      ctx.fillStyle = damp;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
    },
    { repeat: [1.5, 1.5], srgb: true, anisotropy: 4 },
  );
}

function makeTerracottaTexture(base = FLORENCE_COLORS.terracotta, seed = 404): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const rng = mulberry32(seed);
      const cols = 12;
      const rows = 10;
      const cw = w / cols;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw;
          const y = r * rh;
          const v = (rng() - 0.5) * 28;
          ctx.fillStyle = `rgb(${Math.round(179 + v)},${Math.round(82 + v * 0.6)},${Math.round(52 + v * 0.45)})`;
          ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
          // Barrel-tile ridge highlight & shadow
          const grad = ctx.createLinearGradient(x, y, x + cw, y);
          grad.addColorStop(0, 'rgba(42,20,12,0.34)');
          grad.addColorStop(0.32, 'rgba(255,214,170,0.22)');
          grad.addColorStop(0.75, 'rgba(255,196,145,0.08)');
          grad.addColorStop(1, 'rgba(38,18,10,0.36)');
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, cw, rh);
          // Overlapping curved lip at bottom of each coppo tile
          ctx.strokeStyle = 'rgba(44,24,16,0.52)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(x + cw * 0.5, y + rh - 3, cw * 0.44, 0.1 * Math.PI, 0.9 * Math.PI);
          ctx.stroke();
        }
      }
    },
    { repeat: [2, 2], srgb: true, anisotropy: 4 },
  );
}

function makePiazzaRosetteTexture(): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      ctx.fillStyle = '#ddd0b8';
      ctx.fillRect(0, 0, w, h);

      // Outer Prato dark-green serpentine border ring & white Carrara bands
      const ring = (r: number, color: string) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      };
      ring(248, '#5a6659');
      ring(236, '#e7dcc8');
      ring(212, '#cbbba0');
      ring(198, '#5a6659');
      ring(188, '#e8decb');

      // 16 radial marble paving rays
      ctx.strokeStyle = 'rgba(66,52,38,0.45)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62);
        ctx.lineTo(cx + Math.cos(a) * 236, cy + Math.sin(a) * 236);
        ctx.stroke();
      }

      // 8-point Renaissance compass star inlaid in marble & serpentine
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, -172);
        ctx.lineTo(22, -70);
        ctx.lineTo(0, -56);
        ctx.lineTo(-22, -70);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#687667' : '#a9553c';
        ctx.fill();
        ctx.strokeStyle = '#3b2e22';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
      ring(64, '#5a6659');
      ring(56, '#ece3d0');
    },
    { srgb: true, anisotropy: 4 },
  );
}

function makeTimberTexture(base = FLORENCE_COLORS.timber, seed = 88): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const rng = mulberry32(seed);
      const planks = 6;
      const ph = h / planks;
      for (let p = 0; p < planks; p++) {
        const y = p * ph;
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,220,175,0.06)' : 'rgba(22,12,6,0.09)';
        ctx.fillRect(0, y, w, ph);
        ctx.strokeStyle = 'rgba(28,16,8,0.52)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
        for (let i = 0; i < 16; i++) {
          ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,226,188,0.08)' : 'rgba(24,14,8,0.16)';
          ctx.lineWidth = 1;
          const gy = y + rng() * ph;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy + (rng() - 0.5) * 4);
          ctx.stroke();
        }
      }
    },
    { repeat: [1, 1], srgb: true, anisotropy: 4 },
  );
}

function makeAwningTexture(stripeA: string, stripeB = '#eee2cc'): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const stripes = 8;
      const sw = w / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
        ctx.fillRect(i * sw, 0, sw, h);
      }
      // Subtle linen weave & scalloped bottom hem line
      ctx.fillStyle = 'rgba(42,28,18,0.14)';
      ctx.fillRect(0, h - 22, w, 6);
      ctx.fillStyle = '#c99b44';
      ctx.fillRect(0, h - 16, w, 10);
    },
    { repeat: [1, 1], srgb: true, anisotropy: 4 },
  );
}

function makeBannerTexture(bg: string, emblem: string): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      // Gold vertical borders
      ctx.fillStyle = emblem;
      ctx.fillRect(16, 0, 12, h);
      ctx.fillRect(w - 28, 0, 12, h);
      ctx.fillRect(16, 18, w - 32, 12);
      ctx.fillRect(16, h - 56, w - 32, 12);
      // Stylized Florentine fleur-de-lis (Giglio) crest
      const cx = w / 2;
      const cy = h * 0.44;
      ctx.fillStyle = emblem;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 86);
      ctx.quadraticCurveTo(cx + 28, cy - 34, cx + 10, cy + 28);
      ctx.lineTo(cx - 10, cy + 28);
      ctx.quadraticCurveTo(cx - 28, cy - 34, cx, cy - 86);
      ctx.fill();
      for (const s of [-1, 1] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + s * 8, cy + 8);
        ctx.quadraticCurveTo(cx + s * 64, cy - 42, cx + s * 46, cy + 36);
        ctx.quadraticCurveTo(cx + s * 32, cy + 12, cx + s * 8, cy + 24);
        ctx.fill();
      }
      ctx.fillRect(cx - 34, cy + 20, 68, 12);
      ctx.beginPath();
      ctx.moveTo(cx, cy + 68);
      ctx.lineTo(cx + 20, cy + 32);
      ctx.lineTo(cx - 20, cy + 32);
      ctx.closePath();
      ctx.fill();
    },
    { srgb: true, anisotropy: 4 },
  );
}

function makeRuinBrickTexture(): THREE.CanvasTexture | undefined {
  if (!hasDom()) return undefined;
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#a3876e';
      ctx.fillRect(0, 0, w, h);
      const rng = mulberry32(612);
      const rows = 12;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * 24;
        for (let x = -24; x < w; x += 48) {
          const v = (rng() - 0.5) * 26;
          ctx.fillStyle = `rgb(${Math.round(166 + v)},${Math.round(120 + v * 0.7)},${Math.round(94 + v * 0.55)})`;
          ctx.fillRect(x + off + 2, r * rh + 2, 44, rh - 4);
        }
      }
    },
    { repeat: [2, 2], srgb: true, anisotropy: 4 },
  );
}

function makePitchedRoofGeometry(w: number, d: number, h: number, ridgeInset = 0.24): THREE.BufferGeometry {
  const hw = w / 2;
  const hd = d / 2;
  const rx = Math.max(0.08, hw * (1 - ridgeInset));
  const rz = Math.max(0.08, hd * (1 - ridgeInset));
  // Hipped roof pyramid/frustum with clean flat-shaded normals per face
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[], ua: number[], ub: number[], uc: number[]) => {
    positions.push(...a, ...b, ...c);
    uvs.push(...ua, ...ub, ...uc);
  };
  const b0 = [-hw, 0, -hd];
  const b1 = [hw, 0, -hd];
  const b2 = [hw, 0, hd];
  const b3 = [-hw, 0, hd];
  const t0 = [-rx, h, -rz];
  const t1 = [rx, h, -rz];
  const t2 = [rx, h, rz];
  const t3 = [-rx, h, rz];
  // North slope
  pushTri(b0, b1, t1, [0, 0], [w * 0.35, 0], [w * 0.3, h * 0.5]);
  pushTri(b0, t1, t0, [0, 0], [w * 0.3, h * 0.5], [w * 0.05, h * 0.5]);
  // South slope
  pushTri(b2, b3, t3, [0, 0], [w * 0.35, 0], [w * 0.3, h * 0.5]);
  pushTri(b2, t3, t2, [0, 0], [w * 0.3, h * 0.5], [w * 0.05, h * 0.5]);
  // East slope
  pushTri(b1, b2, t2, [0, 0], [d * 0.35, 0], [d * 0.3, h * 0.5]);
  pushTri(b1, t2, t1, [0, 0], [d * 0.3, h * 0.5], [d * 0.05, h * 0.5]);
  // West slope
  pushTri(b3, b0, t0, [0, 0], [d * 0.35, 0], [d * 0.3, h * 0.5]);
  pushTri(b3, t0, t3, [0, 0], [d * 0.3, h * 0.5], [d * 0.05, h * 0.5]);
  // Top ridge cap
  pushTri(t0, t1, t2, [0, 0], [1, 0], [1, 1]);
  pushTri(t0, t2, t3, [0, 0], [1, 1], [0, 1]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

interface FlorenceMats {
  floor: THREE.MeshToonMaterial;
  piazza: THREE.MeshToonMaterial;
  courtyardFloor: THREE.MeshToonMaterial;
  loggiaFloor: THREE.MeshToonMaterial;
  stuccoOchre: THREE.MeshToonMaterial;
  stuccoSienna: THREE.MeshToonMaterial;
  stuccoCream: THREE.MeshToonMaterial;
  pietra: THREE.MeshToonMaterial;
  pietraDark: THREE.MeshToonMaterial;
  travertine: THREE.MeshToonMaterial;
  serpentine: THREE.MeshToonMaterial;
  ruinBrick: THREE.MeshToonMaterial;
  terracotta: THREE.MeshToonMaterial;
  terracottaDark: THREE.MeshToonMaterial;
  timber: THREE.MeshToonMaterial;
  timberLight: THREE.MeshToonMaterial;
  shutterGreen: THREE.MeshToonMaterial;
  iron: THREE.MeshToonMaterial;
  bronze: THREE.MeshToonMaterial;
  gold: THREE.MeshToonMaterial;
  lanternGlow: THREE.MeshToonMaterial;
  awningRed: THREE.MeshToonMaterial;
  awningBlue: THREE.MeshToonMaterial;
  bannerRed: THREE.MeshToonMaterial;
  bannerBlue: THREE.MeshToonMaterial;
  water: THREE.MeshToonMaterial;
  cypress: THREE.MeshToonMaterial;
  olive: THREE.MeshToonMaterial;
  geranium: THREE.MeshToonMaterial;
  hillNear: THREE.MeshToonMaterial;
  hillFar: THREE.MeshToonMaterial;
}

function createFlorenceMats(
  track: <T extends THREE.Material>(mat: T) => T,
  lightUniform: { value: THREE.Texture },
): FlorenceMats {
  const dom = hasDom();
  const pavingTex = dom ? limestone(true, false) : undefined;
  const masonryTex = dom ? limestone(false, false) : undefined;

  const makeToon = (
    name: string,
    color: string,
    opts: Partial<THREE.MeshToonMaterialParameters> = {},
    shaderKind?: TownShaderKind,
  ): THREE.MeshToonMaterial => {
    const params: THREE.MeshToonMaterialParameters = { color, ...opts };
    if (params.map === undefined) delete params.map;
    const mat = track(new THREE.MeshToonMaterial(params));
    mat.name = name;
    mat.shadowSide = THREE.FrontSide;
    mat.userData.worldRealistic = true;
    if (shaderKind) paintTownMaterial(mat, shaderKind, lightUniform);
    return mat;
  };

  return {
    floor: makeToon('FL_floor_street', '#dfd1b8', pavingTex ? { map: pavingTex } : {}, 'floor'),
    piazza: makeToon('FL_floor_piazza', '#eee3cf', { map: makePiazzaRosetteTexture() }, 'floor'),
    courtyardFloor: makeToon('FL_floor_courtyard', '#d6c8af', pavingTex ? { map: pavingTex } : {}, 'floor'),
    loggiaFloor: makeToon('FL_floor_loggia', '#e6dac4', pavingTex ? { map: pavingTex } : {}, 'floor'),
    stuccoOchre: makeToon(
      'FL_stucco_ochre',
      '#e3c38e',
      { map: makeStuccoTexture(FLORENCE_COLORS.ochre, 'rgba(255,232,188,0.16)', 101) },
      'stucco',
    ),
    stuccoSienna: makeToon(
      'FL_stucco_sienna',
      '#d59a76',
      { map: makeStuccoTexture(FLORENCE_COLORS.sienna, 'rgba(255,210,170,0.15)', 202) },
      'stucco',
    ),
    stuccoCream: makeToon(
      'FL_stucco_cream',
      '#eadcc4',
      { map: makeStuccoTexture(FLORENCE_COLORS.cream, 'rgba(255,248,230,0.18)', 303) },
      'stucco',
    ),
    pietra: makeToon('FL_stone_pietra', '#9fa3a2', masonryTex ? { map: masonryTex } : {}, 'stone'),
    pietraDark: makeToon('FL_stone_pietra_dark', '#747a7c', masonryTex ? { map: masonryTex } : {}, 'stone'),
    travertine: makeToon('FL_stone_travertine', '#e5d8c2', masonryTex ? { map: masonryTex } : {}, 'stone'),
    serpentine: makeToon('FL_stone_serpentine', '#4c5c50', masonryTex ? { map: masonryTex } : {}, 'stone'),
    ruinBrick: makeToon('FL_stone_ruin', '#b79176', { map: makeRuinBrickTexture() }, 'stone'),
    terracotta: makeToon(
      'FL_roof_terracotta',
      '#c66242',
      { map: makeTerracottaTexture(FLORENCE_COLORS.terracotta, 404) },
      'terracotta',
    ),
    terracottaDark: makeToon(
      'FL_roof_terracotta_dark',
      '#a64e34',
      { map: makeTerracottaTexture(FLORENCE_COLORS.terracottaDark, 505) },
      'terracotta',
    ),
    timber: makeToon('FL_wood_timber', '#705038', { map: makeTimberTexture(FLORENCE_COLORS.timber, 88) }, 'timber'),
    timberLight: makeToon(
      'FL_wood_crate',
      '#9d734b',
      { map: makeTimberTexture(FLORENCE_COLORS.timberLight, 119) },
      'timber',
    ),
    shutterGreen: makeToon('FL_wood_shutter', FLORENCE_COLORS.shutterGreen, {}, 'timber'),
    iron: makeToon('FL_iron_dark', FLORENCE_COLORS.iron),
    bronze: makeToon('FL_bronze_trim', FLORENCE_COLORS.bronze),
    gold: makeToon('FL_gold_trim', FLORENCE_COLORS.guildGold),
    lanternGlow: makeToon('FL_emissive_lantern', '#fff0be', {
      emissive: new THREE.Color('#ffbd58'),
      emissiveIntensity: 1.35,
    }),
    awningRed: makeToon('FL_cloth_awning_red', '#ffffff', {
      map: makeAwningTexture(FLORENCE_COLORS.florentineRed),
      side: THREE.DoubleSide,
    }),
    awningBlue: makeToon('FL_cloth_awning_blue', '#ffffff', {
      map: makeAwningTexture(FLORENCE_COLORS.guildBlue),
      side: THREE.DoubleSide,
    }),
    bannerRed: makeToon(
      'FL_banner_red',
      '#ffffff',
      { map: makeBannerTexture(FLORENCE_COLORS.florentineRed, '#e4ba5d'), side: THREE.DoubleSide },
      'banner',
    ),
    bannerBlue: makeToon(
      'FL_banner_blue',
      '#ffffff',
      { map: makeBannerTexture(FLORENCE_COLORS.guildBlue, '#e4ba5d'), side: THREE.DoubleSide },
      'banner',
    ),
    water: makeToon('FL_water_arno', '#2e6a74', {}, 'water'),
    cypress: makeToon('FL_foliage_cypress', FLORENCE_COLORS.cypress, {}, 'foliage'),
    olive: makeToon('FL_foliage_olive', FLORENCE_COLORS.olive, {}, 'foliage'),
    geranium: makeToon('FL_foliage_geranium', '#c83f38'),
    hillNear: makeToon('FL_vista_hill_near', FLORENCE_COLORS.hillNear),
    hillFar: makeToon('FL_vista_hill_far', FLORENCE_COLORS.hillFar),
  };
}

export function buildItalianTown(
  scene: THREE.Scene,
  interiorBoxes: THREE.Box3[],
  raySolids: RaySolid[],
  boundaryBoxes: THREE.Box3[],
  track: <T extends THREE.Material>(mat: T) => T,
  makeRampGeo: (
    width: number,
    run: number,
    rise: number,
    capHigh?: boolean,
  ) => THREE.BufferGeometry,
  lowSky = false,
): ItalianTownBuildResult {
  // -------------------------------------------------------------------------
  // 1. Warm Tuscan afternoon daylight + hand-inked cloud sky (matches viewmodel sun [32,26,22])
  // -------------------------------------------------------------------------
  scene.background = new THREE.Color('#e8dcc2');
  scene.fog = new THREE.Fog(0xe8dcc2, 42, 165);

  scene.add(new THREE.AmbientLight('#d2dbe3', 0.34));
  const hemi = new THREE.HemisphereLight('#d6e9f8', '#6e5b46', 0.94);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffebd0', 2.25);
  sun.position.set(32, 26, 22);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = -44;
  cam.right = 44;
  cam.top = 40;
  cam.bottom = -40;
  cam.near = 1;
  cam.far = 135;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight('#7ea4c8', 0.28);
  fill.position.set(-34, 20, -26);
  scene.add(fill);

  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#5a91c4') },
        horizonColor: { value: new THREE.Color('#efe1c4') },
        lowColor: { value: new THREE.Color('#d9c7a4') },
        sunDir: { value: new THREE.Vector3(32, 26, 22).normalize() },
        sunColor: { value: new THREE.Color('#ffe0a8') },
        cloudAmount: { value: 0.72 },
        cloudColor: { value: new THREE.Color('#fff8e8') },
        cloudShade: { value: new THREE.Color('#d7bfa0') },
        cloudInk: { value: new THREE.Color('#3B2E22') },
        lowSky: { value: lowSky ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorldDir = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 lowColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float cloudAmount;
        uniform vec3 cloudColor;
        uniform vec3 cloudShade;
        uniform vec3 cloudInk;
        varying vec3 vWorldDir;

        uniform float lowSky;
        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = skyHash(i);
          float b = skyHash(i + vec2(1.0, 0.0));
          float c = skyHash(i + vec2(0.0, 1.0));
          float d = skyHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        vec2 cloudCluster(vec2 p, float density, vec2 lightDir, float lowDetail) {
          vec2 base = floor(p);
          float best = -1.0;
          float bestLit = 0.5;
          for (int j = -1; j <= 1; j++) {
            if (lowDetail > 0.5 && j > 0) break;
            for (int i = -1; i <= 1; i++) {
              if (lowDetail > 0.5 && (i < 0 || (j == 0 && i > 0))) continue;
              vec2 cell = base + vec2(float(i), float(j));
              float pick = skyHash(cell + vec2(17.3, 9.1));
              if (pick > density) continue;
              vec2 center = cell + vec2(
                0.24 + 0.5 * skyHash(cell + vec2(3.1, 5.7)),
                0.38 + 0.24 * skyHash(cell + vec2(8.4, 2.2))
              );
              float scale = 0.58 + 0.38 * skyHash(cell + vec2(6.2, 4.4));
              float ang = (skyHash(cell + vec2(1.9, 8.8)) - 0.5) * 0.28;
              float ca = cos(ang);
              float sa = sin(ang);
              vec2 q = p - center;
              q = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
              float wobble = (skyNoise(p * 4.6 + cell * 1.7) - 0.5) * 0.08;
              float d = -1.0;
              int lobes = lowDetail > 0.5 ? 3 : 5;
              for (int k = 0; k < 5; k++) {
                if (k >= lobes) break;
                float fk = float(k);
                float ox = (fk - float(lobes - 1) * 0.5) * 0.36;
                float arch = 1.0 - abs(fk - float(lobes - 1) * 0.5) * 0.2;
                vec2 lobe = q - vec2(ox, (arch - 0.82) * 0.15) * scale;
                float rx = (0.32 + 0.06 * skyHash(cell + vec2(fk, 2.7))) * scale * (0.88 + 0.2 * arch);
                float ry = (0.24 + 0.17 * arch) * scale;
                vec2 rel = lobe / vec2(rx, ry);
                float dd = 1.0 - length(rel) + wobble;
                if (dd > d) d = dd;
              }
              if (d > best) {
                best = d;
                vec2 qdir = normalize(q + vec2(0.0001, 0.0001));
                bestLit = clamp(0.5 + 0.5 * dot(qdir, lightDir), 0.0, 1.0);
              }
            }
          }
          return vec2(best, bestLit);
        }
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col = mix(horizonColor, topColor, smoothstep(0.0, 0.58, h));
          col = mix(lowColor, col, smoothstep(-0.22, 0.02, h));
          vec3 sunDirN = normalize(sunDir);
          float sunSide = smoothstep(-0.25, 0.8, dot(dir, sunDirN));
          vec2 light2 = normalize(sunDirN.xz + vec2(0.0001, 0.0001));
          if (cloudAmount > 0.001 && h > 0.004) {
            vec2 cuv = dir.xz / (max(h, 0.0) + 0.36);
            vec2 res = cloudCluster(cuv * 1.18, mix(0.2, 0.47, cloudAmount), light2, lowSky);
            float d = res.x;
            float mask = smoothstep(-0.011, 0.011, d);
            float outline = 1.0 - smoothstep(0.024, 0.055, abs(d));
            float band = smoothstep(0.08, 0.27, h) * (1.0 - smoothstep(0.76, 0.97, h));
            float litStep = smoothstep(0.44, 0.54, res.y);
            litStep = mix(litStep, 1.0, sunSide * 0.25);
            float rim = smoothstep(0.0, 0.16, d);
            vec3 shadeCol = mix(cloudColor, cloudShade, 0.9);
            vec3 fill = mix(shadeCol, cloudColor, mix(rim * 0.35, 1.0, litStep));
            float a = band * cloudAmount;
            col = mix(col, fill, mask * a);
            col = mix(col, cloudInk, outline * a * 0.86);
            if (lowSky < 0.5) {
              vec2 res2 = cloudCluster(cuv * 1.85 + vec2(4.2, 7.7), mix(0.18, 0.4, cloudAmount * 0.9), light2, 0.0);
              float d2 = res2.x;
              float mask2 = smoothstep(-0.01, 0.01, d2);
              float outline2 = 1.0 - smoothstep(0.018, 0.046, abs(d2));
              float band2 = smoothstep(0.16, 0.35, h) * (1.0 - smoothstep(0.6, 0.86, h));
              float lit2 = smoothstep(0.44, 0.54, res2.y);
              vec3 fill2 = mix(mix(cloudShade, cloudColor, 0.25), cloudColor, lit2);
              col = mix(col, fill2, mask2 * band2 * cloudAmount * 0.7);
              col = mix(col, cloudInk, outline2 * band2 * cloudAmount * 0.36);
            }
          }
          float sunDot = max(dot(dir, sunDirN), 0.0);
          float wideGlow = pow(sunDot, 7.0) * 0.18;
          float tightGlow = pow(sunDot, 96.0) * 0.25;
          float horizonMask = smoothstep(-0.1, 0.12, h);
          col += sunColor * (wideGlow + tightGlow) * horizonMask;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 12), skyMat);
  sky.name = 'sky';
  sky.userData.isSky = true;
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);

  // Baked sunlight / sky AO / contact AO texture (streams in asynchronously).
  const lightUniform: { value: THREE.Texture } = { value: createTownLightPlaceholder() };
  if (hasDom()) {
    void loadTownLight().then((tex) => {
      lightUniform.value = tex;
    });
  }

  const m = createFlorenceMats(track, lightUniform);

  const tagLayer = <T extends THREE.Object3D>(obj: T, layer: CollisionLayer): T => {
    obj.userData.collisionType = layer;
    return obj;
  };
  const centeredBox = (cx: number, baseY: number, cz: number, w: number, h: number, d: number): THREE.Box3 =>
    makeBox(cx - w / 2, cx + w / 2, baseY, baseY + h, cz - d / 2, cz + d / 2);

  const addMesh = <T extends THREE.BufferGeometry>(
    geo: T,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    layer: CollisionLayer = 'VisualOnly',
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh => {
    const mesh = tagLayer(new THREE.Mesh(geo, mat), layer);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    return mesh;
  };

  const bBox = (
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    layer: CollisionLayer = 'VisualOnly',
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true,
  ): THREE.Mesh => addMesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, layer, rx, ry, rz, castShadow, true);

  const addCypress = (x: number, y: number, z: number, height = 5.4, radius = 0.65, castShadow = true) => {
    addMesh(new THREE.CylinderGeometry(0.11, 0.16, height * 0.28, 7), m.timber, x, y + height * 0.14, z, 'VisualOnly', 0, 0, 0, castShadow, true);
    const crownA = addMesh(new THREE.ConeGeometry(radius, height * 0.78, 8), m.cypress, x, y + height * 0.56, z, 'VisualOnly', 0, x * 0.7, 0, castShadow, true);
    crownA.scale.set(1, 1, 0.94);
    const crownB = addMesh(new THREE.ConeGeometry(radius * 0.72, height * 0.52, 8), m.olive, x + 0.06, y + height * 0.72, z - 0.05, 'VisualOnly', 0, z * 0.5, 0, castShadow, true);
    crownB.scale.set(0.95, 1, 1);
  };

  const addHangingLantern = (x: number, y: number, z: number, bracketDir: 'n' | 's' | 'e' | 'w' | 'down' = 'down') => {
    if (bracketDir !== 'down') {
      const dx = bracketDir === 'e' ? 0.24 : bracketDir === 'w' ? -0.24 : 0;
      const dz = bracketDir === 's' ? 0.24 : bracketDir === 'n' ? -0.24 : 0;
      bBox(m.iron, Math.abs(dx) > 0 ? 0.52 : 0.06, 0.06, Math.abs(dz) > 0 ? 0.52 : 0.06, x - dx, y + 0.22, z - dz, 'VisualOnly', 0, 0, 0, false);
    } else {
      addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 6), m.iron, x, y + 0.28, z, 'VisualOnly', 0, 0, 0, false, false);
    }
    addMesh(new THREE.CylinderGeometry(0.14, 0.1, 0.28, 6), m.lanternGlow, x, y, z, 'VisualOnly', 0, 0, 0, false, false);
    addMesh(new THREE.ConeGeometry(0.19, 0.14, 6), m.iron, x, y + 0.19, z, 'VisualOnly', 0, 0, 0, false, false);
    addMesh(new THREE.CylinderGeometry(0.08, 0.03, 0.09, 6), m.iron, x, y - 0.17, z, 'VisualOnly', 0, 0, 0, false, false);
  };

  // -------------------------------------------------------------------------
  // 2. Street Paving, Piazza Marble Rosette, NE Palazzo Terrace, Loggia Terrace & Ramps
  // -------------------------------------------------------------------------
  // Main Florentine Pietraforte stone street floor (tiled UVs in metres)
  const floorGeo = new THREE.PlaneGeometry(ITALIAN_HALF_X * 2 + 4.4, ITALIAN_HALF_Z * 2 + 4.4);
  const fUv = floorGeo.attributes.uv;
  for (let i = 0; i < fUv.count; i++) {
    fUv.setXY(i, fUv.getX(i) * 14, fUv.getY(i) * 10);
  }
  const floor = new THREE.Mesh(floorGeo, m.floor);
  floor.name = 'FL_floor_street';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.castShadow = false;
  scene.add(floor);

  // Central Piazza marble rosette medallion (replaces neon HOT ZONE decal)
  const piazzaDisc = addMesh(
    new THREE.CylinderGeometry(ITALIAN_PIAZZA.radius + 0.25, ITALIAN_PIAZZA.radius + 0.35, 0.04, 48),
    m.piazza,
    ITALIAN_PIAZZA.x,
    0.015,
    ITALIAN_PIAZZA.z,
    'VisualOnly',
    0,
    0,
    0,
    false,
    true,
  );
  piazzaDisc.name = 'FL_floor_piazza';

  // NE Palazzo elevated courtyard (y = 1.6m) — exact footprint & height
  const castleW = ITALIAN_HALF_X - CASTLE_MIN_X;
  const castleD = CASTLE_MAX_Z + ITALIAN_HALF_Z;
  const castleCx = (CASTLE_MIN_X + ITALIAN_HALF_X) / 2;
  const castleCz = (-ITALIAN_HALF_Z + CASTLE_MAX_Z) / 2;
  bBox(m.pietra, castleW, ITALIAN_CASTLE_HEIGHT, castleD, castleCx, ITALIAN_CASTLE_HEIGHT / 2, castleCz, 'BulletHitbox');
  // Carved Pietra Serena coping cornice along exposed West & South terrace edges
  bBox(m.travertine, 0.34, 0.14, castleD + 0.12, CASTLE_MIN_X + 0.06, ITALIAN_CASTLE_HEIGHT - 0.06, castleCz);
  bBox(m.travertine, castleW + 0.12, 0.14, 0.34, castleCx, ITALIAN_CASTLE_HEIGHT - 0.06, CASTLE_MAX_Z - 0.06);
  const courtyardDeckGeo = new THREE.PlaneGeometry(castleW - 0.2, castleD - 0.2);
  const cUv = courtyardDeckGeo.attributes.uv;
  for (let i = 0; i < cUv.count; i++) cUv.setXY(i, cUv.getX(i) * 4, cUv.getY(i) * 3);
  const courtyardDeck = addMesh(
    courtyardDeckGeo,
    m.courtyardFloor,
    castleCx,
    ITALIAN_CASTLE_HEIGHT + 0.008,
    castleCz,
    'VisualOnly',
    -Math.PI / 2,
    0,
    0,
    false,
    true,
  );
  courtyardDeck.name = 'FL_floor_courtyard';

  // Reusable grand Florentine stone staircase builder (exact slope match for gameplay)
  const addStoneStaircase = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    rise: number,
    axis: 'x+' | 'x-' | 'z-',
  ) => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const alongX = axis === 'x+' || axis === 'x-';
    const width = alongX ? spanZ : spanX;
    const run = alongX ? spanX : spanZ;
    const geo = makeRampGeo(width, run, rise, false);
    const mesh = tagLayer(new THREE.Mesh(geo, m.courtyardFloor), 'VisualOnly');
    mesh.name = 'FL_floor_ramp';
    mesh.position.set(cx, rise / 2, cz);
    if (axis === 'x+') mesh.rotation.y = -Math.PI / 2;
    else if (axis === 'x-') mesh.rotation.y = Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Visual carved travertine step nosings flush along slope
    const slope = rise / run;
    const slopeAngle = Math.atan(slope);
    const normalY = 1 / Math.sqrt(1 + slope * slope);
    const normalZ = slope * normalY;
    const steps = Math.max(6, Math.round(rise / 0.22));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const zLocal = run / 2 - t * run;
      const off = 0.014;
      const stepStrip = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.34, 0.022, 0.14),
        i % 2 === 0 ? m.travertine : m.pietra,
      );
      stepStrip.rotation.x = slopeAngle;
      stepStrip.position.set(0, -slope * zLocal + normalY * off, zLocal + normalZ * off);
      stepStrip.receiveShadow = true;
      mesh.add(stepStrip);
    }

    // Carved Pietra Serena low stone cheek walls on both sides of the staircase
    for (const side of [-1, 1] as const) {
      const curbGeo = makeRampGeo(0.24, run, rise + 0.34, false);
      const curb = new THREE.Mesh(curbGeo, m.pietraDark);
      if (alongX) {
        curb.position.set(cx, (rise + 0.34) / 2, cz + side * (width / 2 - 0.12));
        curb.rotation.y = axis === 'x+' ? -Math.PI / 2 : Math.PI / 2;
      } else {
        curb.position.set(cx + side * (width / 2 - 0.12), (rise + 0.34) / 2, cz);
      }
      curb.castShadow = true;
      curb.receiveShadow = true;
      scene.add(curb);

      // Decorative low stone newel post at the foot of the stairs
      const footX = axis === 'x+' ? minX + 0.18 : axis === 'x-' ? maxX - 0.18 : cx + side * (width / 2 - 0.12);
      const footZ = alongX ? cz + side * (width / 2 - 0.12) : maxZ - 0.18;
      bBox(m.travertine, 0.34, 0.62, 0.34, footX, 0.31, footZ);
      addMesh(new THREE.SphereGeometry(0.14, 8, 6), m.bronze, footX, 0.72, footZ);
    }
  };

  addStoneStaircase(CASTLE_RAMPS.main.minX, CASTLE_RAMPS.main.maxX, CASTLE_RAMPS.main.minZ, CASTLE_RAMPS.main.maxZ, ITALIAN_CASTLE_HEIGHT, 'x+');
  addStoneStaircase(CASTLE_RAMPS.north.minX, CASTLE_RAMPS.north.maxX, CASTLE_RAMPS.north.minZ, CASTLE_RAMPS.north.maxZ, ITALIAN_CASTLE_HEIGHT, 'x+');
  addStoneStaircase(CASTLE_RAMPS.east.minX, CASTLE_RAMPS.east.maxX, CASTLE_RAMPS.east.minZ, CASTLE_RAMPS.east.maxZ, ITALIAN_CASTLE_HEIGHT, 'z-');

  // -------------------------------------------------------------------------
  // 2B. Climbable Florentine Loggia Terrace (Loggia dei Lanzi, South Piazza, y = 1.9m)
  // -------------------------------------------------------------------------
  {
    const lw = ITALIAN_LOGGIA.maxX - ITALIAN_LOGGIA.minX;
    const ld = ITALIAN_LOGGIA.maxZ - ITALIAN_LOGGIA.minZ;
    const lcx = (ITALIAN_LOGGIA.minX + ITALIAN_LOGGIA.maxX) / 2;
    const lcz = (ITALIAN_LOGGIA.minZ + ITALIAN_LOGGIA.maxZ) / 2;
    const deckY = ITALIAN_LOGGIA_HEIGHT;

    // Solid rusticated Pietra Serena stone podium (0..1.9m)
    bBox(m.pietra, lw, deckY, ld, lcx, deckY / 2, lcz, 'BulletHitbox');
    bBox(m.pietraDark, lw + 0.16, 0.28, ld + 0.16, lcx, 0.14, lcz);
    bBox(m.travertine, lw + 0.2, 0.16, ld + 0.2, lcx, deckY - 0.08, lcz);

    // Blind recessed arches & bronze Florentine heraldic shields on North & South podium faces
    for (const faceZ of [ITALIAN_LOGGIA.minZ - 0.03, ITALIAN_LOGGIA.maxZ + 0.03]) {
      for (let i = 0; i < 3; i++) {
        const ax = ITALIAN_LOGGIA.minX + (i + 0.5) * (lw / 3);
        bBox(m.pietraDark, 1.55, 1.15, 0.08, ax, 0.85, faceZ);
        bBox(m.travertine, 1.72, 0.12, 0.12, ax, 1.44, faceZ);
        // Bronze shield medallion
        addMesh(new THREE.CylinderGeometry(0.24, 0.2, 0.08, 6), m.bronze, ax, 0.92, faceZ + (faceZ < lcz ? -0.04 : 0.04), 'VisualOnly', Math.PI / 2, 0, 0);
      }
    }

    // Elevated travertine marble terrace deck floor (receives baked lightmap!)
    const loggiaDeckGeo = new THREE.PlaneGeometry(lw - 0.12, ld - 0.12);
    const lUv = loggiaDeckGeo.attributes.uv;
    for (let i = 0; i < lUv.count; i++) lUv.setXY(i, lUv.getX(i) * 3, lUv.getY(i) * 2);
    const loggiaDeck = addMesh(loggiaDeckGeo, m.loggiaFloor, lcx, deckY + 0.01, lcz, 'VisualOnly', -Math.PI / 2, 0, 0, false, true);
    loggiaDeck.name = 'FL_floor_loggia';

    // Dual West & East grand stone staircases ascending onto the Loggia Terrace
    addStoneStaircase(LOGGIA_RAMPS.west.minX, LOGGIA_RAMPS.west.maxX, LOGGIA_RAMPS.west.minZ, LOGGIA_RAMPS.west.maxZ, deckY, 'x+');
    addStoneStaircase(LOGGIA_RAMPS.east.minX, LOGGIA_RAMPS.east.maxX, LOGGIA_RAMPS.east.minZ, LOGGIA_RAMPS.east.maxZ, deckY, 'x-');

    // Four pairs of Florentine piers & three grand semicircular Pietra Serena arches overhead
    const colXs = [
      ITALIAN_LOGGIA.minX + 0.24,
      ITALIAN_LOGGIA.minX + lw / 3,
      ITALIAN_LOGGIA.minX + (2 * lw) / 3,
      ITALIAN_LOGGIA.maxX - 0.24,
    ];
    const colH = 3.25;
    const colTopY = deckY + colH;
    for (const cz of [ITALIAN_LOGGIA.minZ + 0.22, ITALIAN_LOGGIA.maxZ - 0.22]) {
      for (const cx of colXs) {
        // Fluted square Florentine pier rising from the balustrade corners
        bBox(m.travertine, 0.44, 0.22, 0.44, cx, deckY + 0.96, cz);
        bBox(m.pietra, 0.34, colH - 0.95, 0.34, cx, deckY + 0.95 + (colH - 0.95) / 2, cz);
        // Corinthian-inspired stone capital
        bBox(m.travertine, 0.52, 0.2, 0.52, cx, colTopY - 0.08, cz);
        bBox(m.pietraDark, 0.44, 0.12, 0.44, cx, colTopY - 0.22, cz);
      }
      // Three arched spandrels spanning between piers (above player head: y = 4.6..5.45)
      for (let b = 0; b < 3; b++) {
        const bx = (colXs[b] + colXs[b + 1]) / 2;
        const bayW = colXs[b + 1] - colXs[b];
        const archR = bayW * 0.42;
        const archMesh = addMesh(
          new THREE.TorusGeometry(archR, 0.14, 6, 12, Math.PI),
          m.pietraDark,
          bx,
          colTopY - 0.24,
          cz,
          'VisualOnly',
          0,
          0,
          0,
        );
        archMesh.scale.set(1, 0.62, 1.1);
        // Keystone block at arch crown
        bBox(m.travertine, 0.26, 0.36, 0.42, bx, colTopY + archR * 0.52, cz);
      }
      // Continuous upper stone entablature frieze above arches
      bBox(m.stuccoCream, lw + 0.24, 0.64, 0.46, lcx, colTopY + 0.42, cz);
      bBox(m.travertine, lw + 0.44, 0.16, 0.62, lcx, colTopY + 0.78, cz);
    }

    // End beams spanning West & East openings (headroom > 2.9m above deck!)
    for (const ex of [ITALIAN_LOGGIA.minX + 0.24, ITALIAN_LOGGIA.maxX - 0.24]) {
      bBox(m.stuccoCream, 0.44, 0.64, ld - 0.1, ex, colTopY + 0.42, lcz);
      bBox(m.travertine, 0.62, 0.16, ld + 0.24, ex, colTopY + 0.78, lcz);
    }

    // Coffered timber ceiling & pitched terracotta roof crowning the Loggia
    bBox(m.timber, lw - 0.2, 0.16, ld - 0.2, lcx, colTopY + 0.66, lcz);
    const roofH = 1.45;
    addMesh(
      makePitchedRoofGeometry(lw + 0.72, ld + 0.72, roofH, 0.26),
      m.terracotta,
      lcx,
      colTopY + 0.84,
      lcz,
    );
    // Bullet ray-blocker for the Loggia overhead frieze & roof (does NOT block walking!)
    raySolids.push({
      box: makeBox(ITALIAN_LOGGIA.minX, ITALIAN_LOGGIA.maxX, colTopY + 0.1, colTopY + 0.84 + roofH, ITALIAN_LOGGIA.minZ, ITALIAN_LOGGIA.maxZ),
      kind: 'wall',
    });

    // Hanging wrought-iron lanterns & Florentine crimson banners along the Piazza-facing arches
    for (let b = 0; b < 3; b++) {
      const bx = (colXs[b] + colXs[b + 1]) / 2;
      addHangingLantern(bx, colTopY - 0.35, lcz, 'down');
    }
    for (const bx of [colXs[1], colXs[2]]) {
      const banner = addMesh(
        new THREE.PlaneGeometry(0.68, 1.55, 2, 6),
        m.bannerRed,
        bx,
        colTopY - 0.28,
        ITALIAN_LOGGIA.minZ - 0.12,
        'VisualOnly',
        0,
        Math.PI,
        0,
        false,
        false,
      );
      banner.name = 'FL_banner_loggia';
    }
  }

  // -------------------------------------------------------------------------
  // 3. Semicircular Pietra Serena Stone Portal Arches (exact original clearance)
  // -------------------------------------------------------------------------
  const addFlorentineArch = (
    cx: number,
    baseY: number,
    cz: number,
    clearWidth: number,
    clearHeight: number,
    pillarW: number,
    depth: number,
    lintelH: number,
    axis: 'x' | 'z',
    bannerMat: THREE.Material,
  ) => {
    const offset = clearWidth / 2 + pillarW / 2;
    for (const s of [-1, 1] as const) {
      const px = axis === 'x' ? cx + s * offset : cx;
      const pz = axis === 'x' ? cz : cz + s * offset;
      const pw = axis === 'x' ? pillarW : depth;
      const pd = axis === 'x' ? depth : pillarW;
      bBox(m.pietra, pw, clearHeight, pd, px, baseY + clearHeight / 2, pz, 'BulletHitbox');
      bBox(m.pietraDark, pw + 0.14, 0.38, pd + 0.14, px, baseY + 0.19, pz);
      bBox(m.travertine, pw + 0.18, 0.2, pd + 0.18, px, baseY + clearHeight - 0.1, pz);
      const pBox = centeredBox(px, baseY, pz, pw, clearHeight, pd);
      interiorBoxes.push(pBox);
      raySolids.push({ box: pBox, kind: 'wall' });
    }
    const totalSpan = clearWidth + pillarW * 2;
    const lw = axis === 'x' ? totalSpan : depth;
    const ld = axis === 'x' ? depth : totalSpan;
    bBox(m.pietra, lw, lintelH, ld, cx, baseY + clearHeight + lintelH / 2, cz, 'BulletHitbox');
    bBox(m.travertine, lw + 0.28, 0.2, ld + 0.28, cx, baseY + clearHeight + lintelH + 0.08, cz);
    // Decorative terracotta rooflet cap over the stone portal
    addMesh(makePitchedRoofGeometry(lw + 0.42, ld + 0.42, 0.55, 0.25), m.terracottaDark, cx, baseY + clearHeight + lintelH + 0.18, cz);

    // Semicircular stone voussoir arch ring & keystone framing the opening
    const archR = clearWidth * 0.5;
    const archRing = addMesh(
      new THREE.TorusGeometry(archR, 0.16, 6, 14, Math.PI),
      m.travertine,
      cx,
      baseY + clearHeight - archR * 0.36,
      cz,
      'VisualOnly',
      0,
      axis === 'z' ? Math.PI / 2 : 0,
      0,
    );
    archRing.scale.set(1, 0.38, depth * 0.58);
    bBox(m.travertine, axis === 'x' ? 0.34 : depth + 0.18, 0.44, axis === 'x' ? depth + 0.18 : 0.34, cx, baseY + clearHeight + 0.14, cz);

    // Hanging iron lantern under archway + heraldic pennant
    addHangingLantern(cx, baseY + clearHeight - 0.34, cz, 'down');
    const bOff = depth / 2 + 0.08;
    addMesh(
      new THREE.PlaneGeometry(0.72, 1.35, 2, 6),
      bannerMat,
      axis === 'z' ? cx - bOff : cx,
      baseY + clearHeight + lintelH * 0.35,
      axis === 'x' ? cz + bOff : cz,
      'VisualOnly',
      0,
      axis === 'z' ? -Math.PI / 2 : 0,
      0,
      false,
      false,
    );
    raySolids.push({ box: centeredBox(cx, baseY + clearHeight, cz, lw, lintelH, ld), kind: 'wall' });
  };

  addFlorentineArch(15.6, ITALIAN_CASTLE_HEIGHT, -11.88, 4.08, 3.0, 0.9, 1.8, 1.1, 'z', m.bannerRed);
  addFlorentineArch(-16.8, 0, -13.68, 4.08, 2.9, 0.84, 1.08, 0.95, 'x', m.bannerBlue);

  // -------------------------------------------------------------------------
  // 4. Medieval Florentine Solids (1:1 collider alignment)
  // -------------------------------------------------------------------------
  let fountainWater: THREE.Mesh | null = null;
  let houseIndex = 0;

  const stuccoVariants = [m.stuccoOchre, m.stuccoSienna, m.stuccoCream];

  const addWindowWithShutters = (
    fx: number,
    fy: number,
    fz: number,
    alongX: boolean,
    sign: 1 | -1,
    ww: number,
    wh: number,
    addFlowers: boolean,
  ) => {
    const nx = alongX ? 0 : sign;
    const nz = alongX ? sign : 0;
    // Pietra Serena stone window sill & surround
    bBox(m.pietra, alongX ? ww + 0.22 : 0.1, wh + 0.22, alongX ? 0.1 : ww + 0.22, fx, fy, fz, 'VisualOnly', 0, 0, 0, false);
    bBox(m.travertine, alongX ? ww + 0.34 : 0.16, 0.1, alongX ? 0.16 : ww + 0.34, fx + nx * 0.04, fy - wh / 2 - 0.1, fz + nz * 0.04, 'VisualOnly', 0, 0, 0, false);
    // Dark recessed interior glass pane
    bBox(m.iron, alongX ? ww : 0.08, wh, alongX ? 0.08 : ww, fx + nx * 0.02, fy, fz + nz * 0.02, 'VisualOnly', 0, 0, 0, false);
    // Wooden cross mullion
    bBox(m.timber, alongX ? 0.06 : 0.1, wh, alongX ? 0.1 : 0.06, fx + nx * 0.035, fy, fz + nz * 0.035, 'VisualOnly', 0, 0, 0, false);
    // Paired Florentine green louvered shutters (persiane) hinged open on both sides
    const sw = ww * 0.44;
    for (const s of [-1, 1] as const) {
      const off = s * (ww / 2 + sw / 2 + 0.04);
      bBox(
        m.shutterGreen,
        alongX ? sw : 0.06,
        wh + 0.06,
        alongX ? 0.06 : sw,
        alongX ? fx + off : fx + nx * 0.045,
        fy,
        alongX ? fz + nz * 0.045 : fz + off,
        'VisualOnly',
        0,
        0,
        0,
        false,
      );
    }
    if (addFlowers) {
      // Terracotta flower box with crimson geraniums
      bBox(m.terracotta, alongX ? ww * 0.85 : 0.2, 0.16, alongX ? 0.2 : ww * 0.85, fx + nx * 0.12, fy - wh / 2 - 0.02, fz + nz * 0.12, 'VisualOnly', 0, 0, 0, false);
      for (const f of [-0.26, 0, 0.26]) {
        const bx = alongX ? fx + f * ww : fx + nx * 0.14;
        const bz = alongX ? fz + nz * 0.14 : fz + f * ww;
        addMesh(new THREE.DodecahedronGeometry(0.11, 0), m.olive, bx, fy - wh / 2 + 0.11, bz, 'VisualOnly', 0, f * 3, 0, false, false);
        addMesh(new THREE.DodecahedronGeometry(0.065, 0), m.geranium, bx + nx * 0.04, fy - wh / 2 + 0.16, bz + nz * 0.04, 'VisualOnly', 0, 0, 0, false, false);
      }
    }
  };

  const addTownhouseSegment = (
    cx: number,
    baseY: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    variant: number,
    idx: number,
    awning?: 'n' | 's' | 'e' | 'w',
  ) => {
    const wallMat = stuccoVariants[variant % 3];
    const roofMat = variant % 2 === 0 ? m.terracotta : m.terracottaDark;

    // Main stucco palazzo mass
    bBox(wallMat, w, h, d, cx, baseY + h / 2, cz, 'BulletHitbox');
    // Rusticated Pietra Serena ground-floor plinth (0..1.35m)
    bBox(m.pietra, w + 0.06, 1.35, d + 0.06, cx, baseY + 0.675, cz);
    bBox(m.travertine, w + 0.12, 0.14, d + 0.12, cx, baseY + 1.38, cz);
    // Horizontal marcapiano stone stringcourse & top cornice eaves
    bBox(m.travertine, w + 0.12, 0.14, d + 0.12, cx, baseY + h * 0.56, cz);
    bBox(m.timber, w + 0.34, 0.18, d + 0.34, cx, baseY + h - 0.04, cz);

    // Corner Pietra Serena quoins
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        bBox(m.pietraDark, 0.24, h - 0.2, 0.24, cx + sx * (w / 2 - 0.04), baseY + h / 2, cz + sz * (d / 2 - 0.04));
      }
    }

    // Pitched terracotta hip roof + brick Tuscan chimney
    const roofH = Math.min(2.1, Math.max(1.15, Math.min(w, d) * 0.28));
    addMesh(makePitchedRoofGeometry(w + 0.56, d + 0.56, roofH, 0.26), roofMat, cx, baseY + h + 0.02, cz);
    // Brick chimney with terracotta cap
    const chX = cx + (idx % 2 === 0 ? w * 0.2 : -w * 0.2);
    const chZ = cz + (variant % 2 === 0 ? -d * 0.16 : d * 0.16);
    bBox(m.stuccoSienna, 0.52, 1.25, 0.52, chX, baseY + h + roofH * 0.62, chZ);
    bBox(m.terracottaDark, 0.68, 0.1, 0.68, chX, baseY + h + roofH * 0.62 + 0.68, chZ);

    // Upper-floor shuttered Florentine windows on all 4 facades
    const faces: Array<'n' | 's' | 'e' | 'w'> = ['n', 's', 'e', 'w'];
    for (const face of faces) {
      const alongX = face === 'n' || face === 's';
      const faceLen = alongX ? w : d;
      const sign: 1 | -1 = face === 's' || face === 'e' ? 1 : -1;
      const count = Math.max(1, Math.floor(faceLen / 2.9));
      for (let i = 0; i < count; i++) {
        const along = (alongX ? cx : cz) - faceLen / 2 + ((i + 0.5) * faceLen) / count;
        const fx = alongX ? along : cx + sign * (w / 2 + 0.03);
        const fz = alongX ? cz + sign * (d / 2 + 0.03) : along;
        const wy = baseY + h * 0.74;
        addWindowWithShutters(fx, wy, fz, alongX, sign, Math.min(0.86, faceLen / count - 0.9), 1.15, (i + idx) % 2 === 0);
        // Optional lower second-tier window if tall enough
        if (h >= 5.6 && (i + variant) % 2 === 0) {
          addWindowWithShutters(fx, baseY + h * 0.39, fz, alongX, sign, Math.min(0.78, faceLen / count - 1.0), 0.92, false);
        }
      }
    }

    // Street-facing arched bottega doorway, striped cloth market awning & wrought-iron wall lantern
    if (awning) {
      const alongX = awning === 'n' || awning === 's';
      const sign: 1 | -1 = awning === 's' || awning === 'e' ? 1 : -1;
      const fx = alongX ? cx : cx + sign * (w / 2 + 0.03);
      const fz = alongX ? cz + sign * (d / 2 + 0.03) : cz;
      const doorW = 1.32;
      const doorH = 2.22;
      // Pietra Serena arched portal frame & heavy timber double door
      bBox(m.pietraDark, alongX ? doorW + 0.3 : 0.14, doorH + 0.24, alongX ? 0.14 : doorW + 0.3, fx, baseY + (doorH + 0.24) / 2, fz);
      bBox(m.timber, alongX ? doorW : 0.12, doorH, alongX ? 0.12 : doorW, fx + (alongX ? 0 : sign * 0.02), baseY + doorH / 2, fz + (alongX ? sign * 0.02 : 0));
      bBox(m.iron, alongX ? 0.05 : 0.14, doorH - 0.1, alongX ? 0.14 : 0.05, fx + (alongX ? 0 : sign * 0.03), baseY + doorH / 2, fz + (alongX ? sign * 0.03 : 0), 'VisualOnly', 0, 0, 0, false);

      // Sloped striped Renaissance canvas awning on timber brackets
      const awnMat = variant % 2 === 0 ? m.awningRed : m.awningBlue;
      const awnSpan = Math.min(3.4, (alongX ? w : d) * 0.68);
      const awnProj = 1.05;
      const awnY = baseY + doorH + 0.56;
      const tilt = 0.36;
      if (alongX) {
        addMesh(new THREE.PlaneGeometry(awnSpan, awnProj), awnMat, fx, awnY, fz + sign * (awnProj * 0.45), 'VisualOnly', -Math.PI / 2 + sign * tilt, 0, 0);
        for (const s of [-1, 1] as const) {
          bBox(m.timber, 0.08, 0.08, awnProj, fx + s * (awnSpan * 0.46), awnY - 0.16, fz + sign * (awnProj * 0.44), 'VisualOnly', 0, 0, 0, false);
        }
      } else {
        addMesh(new THREE.PlaneGeometry(awnProj, awnSpan), awnMat, fx + sign * (awnProj * 0.45), awnY, fz, 'VisualOnly', -Math.PI / 2, 0, -sign * tilt);
        for (const s of [-1, 1] as const) {
          bBox(m.timber, awnProj, 0.08, 0.08, fx + sign * (awnProj * 0.44), awnY - 0.16, fz + s * (awnSpan * 0.46), 'VisualOnly', 0, 0, 0, false);
        }
      }
      addHangingLantern(
        alongX ? fx + doorW * 0.72 : fx + sign * 0.36,
        baseY + doorH + 0.05,
        alongX ? fz + sign * 0.36 : fz + doorW * 0.72,
        awning,
      );
    }
  };

  const addSolid = (def: TownSolidDef) => {
    const baseY = def.baseY ?? 0;

    if (def.kind === 'barrel') {
      const offsets = [
        [-def.w * 0.24, -def.d * 0.2],
        [def.w * 0.24, def.d * 0.18],
        [0, -def.d * 0.14],
      ];
      for (const [ox, oz] of offsets) {
        const r = 0.34;
        const bx = def.x + ox;
        const bz = def.z + oz;
        // Bulging oak Chianti wine cask with wrought-iron hoops
        addMesh(new THREE.CylinderGeometry(r * 0.9, r * 0.92, def.h, 12), m.timber, bx, baseY + def.h / 2, bz, 'BulletHitbox');
        addMesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, def.h * 0.44, 12), m.timber, bx, baseY + def.h / 2, bz);
        for (const hy of [0.16, def.h * 0.48, def.h - 0.15]) {
          addMesh(new THREE.CylinderGeometry(r * 1.0, r * 1.0, 0.055, 12), m.iron, bx, baseY + hy, bz);
        }
        const bBoxCol = centeredBox(bx, baseY, bz, r * 1.9, def.h, r * 1.9);
        interiorBoxes.push(bBoxCol);
        raySolids.push({ box: bBoxCol, kind: 'crate' });
      }
      return;
    }

    const box = centeredBox(def.x, baseY, def.z, def.w, def.h, def.d);
    interiorBoxes.push(box);

    if (def.kind === 'wall') {
      // Carved Pietra Serena balustrade (used along the Loggia Terrace North & South rims)
      raySolids.push({ box, kind: 'wall' });
      // Base plinth & top coping rail
      bBox(m.pietraDark, def.w, 0.2, def.d, def.x, baseY + 0.1, def.z, 'BulletHitbox');
      bBox(m.travertine, def.w + 0.08, 0.14, def.d + 0.08, def.x, baseY + def.h - 0.07, def.z, 'BulletHitbox');
      // Turned stone balusters along the span
      const alongX = def.w >= def.d;
      const span = alongX ? def.w : def.d;
      const count = Math.max(4, Math.floor(span / 0.48));
      for (let i = 0; i < count; i++) {
        const along = (alongX ? def.x : def.z) - span / 2 + ((i + 0.5) * span) / count;
        const bx = alongX ? along : def.x;
        const bz = alongX ? def.z : along;
        addMesh(new THREE.CylinderGeometry(0.07, 0.095, def.h - 0.26, 7), m.pietra, bx, baseY + def.h / 2, bz);
      }
      return;
    }

    if (def.kind === 'house') {
      raySolids.push({ box, kind: 'wall' });
      const idx = houseIndex++;
      const v = (def.variant ?? 0) % 3;

      // Subdivide long street blocks visually into adjoining Florentine townhouses for authentic silhouette!
      if (!def.bellTower && def.d >= 11.5) {
        const segD = def.d / 2;
        addTownhouseSegment(def.x, baseY, def.z - segD / 2, def.w, segD - 0.04, def.h + 0.35, v, idx, def.awning);
        addTownhouseSegment(def.x, baseY, def.z + segD / 2, def.w, segD - 0.04, def.h - 0.25, (v + 1) % 3, idx + 7, def.awning);
      } else if (!def.bellTower && def.w >= 9.6) {
        const segW = def.w / 2;
        addTownhouseSegment(def.x - segW / 2, baseY, def.z, segW - 0.04, def.d, def.h + 0.3, v, idx, def.awning);
        addTownhouseSegment(def.x + segW / 2, baseY, def.z, segW - 0.04, def.d, def.h - 0.3, (v + 2) % 3, idx + 11, def.awning);
      } else {
        addTownhouseSegment(def.x, baseY, def.z, def.w, def.d, def.h, v, idx, def.awning);
      }

      // NE Landmark: Giotto's Campanile / Palazzo Vecchio Florentine Bell Tower
      if (def.bellTower) {
        const towerH = 9.4;
        const towerW = 3.1;
        const towerX = def.x - def.w * 0.26;
        const towerZ = def.z + def.d * 0.12;
        const towerBottom = baseY + def.h;
        const towerTop = towerBottom + towerH;

        // Marble & Prato serpentine striped tower shaft
        bBox(m.travertine, towerW, towerH, towerW, towerX, towerBottom + towerH / 2, towerZ);
        for (let b = 0; b < 5; b++) {
          const by = towerBottom + 0.9 + b * 1.65;
          bBox(m.serpentine, towerW + 0.08, 0.22, towerW + 0.08, towerX, by, towerZ);
        }
        // Dark Gothic bifora belfry openings on all 4 sides + hanging bronze bell
        const belfryY = towerTop - 1.75;
        for (const s of [-1, 1] as const) {
          bBox(m.iron, 1.35, 1.7, 0.12, towerX, belfryY, towerZ + s * (towerW / 2 + 0.02), 'VisualOnly', 0, 0, 0, false);
          bBox(m.travertine, 0.14, 1.72, 0.18, towerX, belfryY, towerZ + s * (towerW / 2 + 0.04));
          bBox(m.iron, 0.12, 1.7, 1.35, towerX + s * (towerW / 2 + 0.02), belfryY, towerZ, 'VisualOnly', 0, 0, 0, false);
          bBox(m.travertine, 0.18, 1.72, 0.14, towerX + s * (towerW / 2 + 0.04), belfryY, towerZ);
        }
        addMesh(new THREE.ConeGeometry(0.42, 0.72, 10), m.bronze, towerX, belfryY + 0.05, towerZ);

        // Corbelled stone gallery parapet & terracotta pyramidal spire
        bBox(m.pietra, towerW + 0.45, 0.44, towerW + 0.45, towerX, towerTop + 0.12, towerZ);
        bBox(m.travertine, towerW + 0.56, 0.28, towerW + 0.56, towerX, towerTop + 0.48, towerZ);
        addMesh(new THREE.ConeGeometry(towerW * 0.76, 3.2, 4), m.terracotta, towerX, towerTop + 2.15, towerZ, 'VisualOnly', 0, Math.PI / 4, 0);
        // Spire finial pole + fluttering Florentine crimson pennant
        addMesh(new THREE.CylinderGeometry(0.05, 0.07, 2.3, 6), m.gold, towerX, towerTop + 4.4, towerZ);
        addMesh(new THREE.PlaneGeometry(1.7, 0.82, 4, 2), m.bannerRed, towerX + 0.85, towerTop + 4.85, towerZ, 'VisualOnly', 0, 0, 0, false, false);
      }
      return;
    }

    if (def.kind === 'castle') {
      raySolids.push({ box, kind: 'wall' });
      // Florentine ashlar courtyard curtain wall with Guelf merlons & stone machicolation cornice
      bBox(m.pietra, def.w, def.h, def.d, def.x, baseY + def.h / 2, def.z, 'BulletHitbox');
      const topY = baseY + def.h;
      bBox(m.pietraDark, def.w + 0.14, 0.34, def.d + 0.14, def.x, baseY + 0.17, def.z);
      bBox(m.travertine, def.w + 0.22, 0.22, def.d + 0.22, def.x, topY - 0.14, def.z);

      // Crenellations (merli) along wall crown
      const alongX = def.w >= def.d;
      const span = alongX ? def.w : def.d;
      const count = Math.max(2, Math.round(span / 1.55));
      for (let i = 0; i < count; i++) {
        const along = (alongX ? def.x : def.z) - span / 2 + ((i + 0.5) * span) / count;
        const mw = alongX ? Math.min(0.86, span / count - 0.32) : def.w * 0.42;
        const md = alongX ? def.d * 0.42 : Math.min(0.86, span / count - 0.32);
        const mx = alongX ? along : def.x;
        const mz = alongX ? def.z : along;
        bBox(m.pietra, mw, 0.62, md, mx, topY + 0.31, mz);
        bBox(m.terracottaDark, mw + 0.08, 0.1, md + 0.08, mx, topY + 0.66, mz);
      }
      return;
    }

    if (def.kind === 'ruin') {
      raySolids.push({ box, kind: 'wall' });
      // Weathered Roman/Florentine brick & travertine ruin wall with broken column stubs
      bBox(m.ruinBrick, def.w, def.h, def.d, def.x, baseY + def.h / 2, def.z, 'BulletHitbox');
      bBox(m.pietra, def.w + 0.08, 0.36, def.d + 0.08, def.x, baseY + 0.18, def.z);
      // Stepped weathered masonry crown + mossy stone blocks
      bBox(m.travertine, def.w * 0.42, 0.34, def.d * 0.85, def.x - def.w * 0.2, baseY + def.h + 0.17, def.z);
      bBox(m.ruinBrick, def.w * 0.26, 0.24, def.d * 0.72, def.x + def.w * 0.24, baseY + def.h + 0.12, def.z);
      addMesh(new THREE.CylinderGeometry(0.24, 0.28, 0.68, 10), m.travertine, def.x + def.w * 0.32, baseY + def.h + 0.34, def.z);
      return;
    }

    if (def.kind === 'fountain') {
      raySolids.push({ box, kind: 'wall' });
      raySolids.push({ box: centeredBox(def.x, def.h, def.z, 0.7, 1.05, 0.7), kind: 'wall' });
      // Octagonal Carrara marble Florentine Piazza Fountain (1:1 half-cover h = 0.92m)
      addMesh(new THREE.CylinderGeometry(1.56, 1.66, def.h, 8), m.travertine, def.x, def.h / 2, def.z, 'BulletHitbox');
      addMesh(new THREE.CylinderGeometry(1.74, 1.82, 0.2, 8), m.pietra, def.x, 0.1, def.z);
      addMesh(new THREE.TorusGeometry(1.54, 0.13, 6, 8), m.pietra, def.x, def.h - 0.03, def.z, 'VisualOnly', Math.PI / 2, Math.PI / 8, 0);

      // Animated turquoise fountain basin water (preserved in dynamicExclude for World.update bob)
      const water = addMesh(new THREE.CylinderGeometry(1.36, 1.36, 0.08, 24), m.water, def.x, 0.79, def.z, 'VisualOnly', 0, 0, 0, false, false);
      water.name = 'FL_water_fountain';
      fountainWater = water;

      // Sculpted Renaissance double-bowl pedestal + bronze Florentine finial
      addMesh(new THREE.CylinderGeometry(0.26, 0.38, 1.05, 8), m.travertine, def.x, def.h + 0.525, def.z, 'BulletHitbox');
      addMesh(new THREE.CylinderGeometry(0.76, 0.32, 0.22, 10), m.travertine, def.x, def.h + 0.98, def.z);
      addMesh(new THREE.CylinderGeometry(0.16, 0.22, 0.62, 8), m.travertine, def.x, def.h + 1.38, def.z);
      addMesh(new THREE.CylinderGeometry(0.46, 0.18, 0.16, 10), m.travertine, def.x, def.h + 1.68, def.z);
      addMesh(new THREE.OctahedronGeometry(0.24, 0), m.bronze, def.x, def.h + 2.02, def.z, 'VisualOnly', 0, Math.PI / 4, 0);
      addMesh(new THREE.ConeGeometry(0.14, 0.42, 6), m.gold, def.x, def.h + 2.34, def.z);
      return;
    }

    if (def.kind === 'barricade') {
      raySolids.push({ box, kind: 'wall' });
      // Overturned medieval Tuscan merchant wagon + stacked ashlar stone & iron spikes (>= 2.7m)
      const baseH = def.h * 0.48;
      bBox(m.pietra, def.w, baseH, def.d, def.x, baseY + baseH / 2, def.z, 'BulletHitbox');
      const upperH = def.h - baseH;
      bBox(m.timber, def.w * 0.92, upperH, def.d * 0.74, def.x, baseY + baseH + upperH / 2, def.z, 'BulletHitbox');
      // Timber crossbeams & iron-banded spoked wagon wheels
      bBox(m.timberLight, def.w * 0.96, 0.16, def.d * 0.82, def.x, baseY + baseH + upperH * 0.3, def.z);
      bBox(m.timberLight, def.w * 0.96, 0.16, def.d * 0.82, def.x, baseY + def.h - 0.14, def.z);
      const alongX = def.w >= def.d;
      for (const s of [-0.28, 0.28]) {
        const wx = alongX ? def.x + def.w * s : def.x + def.w * 0.44;
        const wz = alongX ? def.z + def.d * 0.44 : def.z + def.d * s;
        addMesh(
          new THREE.TorusGeometry(0.58, 0.08, 6, 12),
          m.timber,
          wx,
          baseY + 0.92,
          wz,
          'VisualOnly',
          0,
          alongX ? 0 : Math.PI / 2,
          0,
        );
        addMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 8), m.iron, wx, baseY + 0.92, wz, 'VisualOnly', alongX ? Math.PI / 2 : 0, 0, alongX ? 0 : Math.PI / 2);
      }
      return;
    }

    // Default: medieval iron-bound merchant supply crate (half-cover 0.95–1.0m)
    raySolids.push({ box, kind: 'crate' });
    const crateIdx = houseIndex++;
    const crateMat = crateIdx % 2 === 0 ? m.timberLight : m.timber;
    bBox(crateMat, def.w, def.h, def.d, def.x, baseY + def.h / 2, def.z, 'BulletHitbox');
    // Corner iron straps & top cross battens
    bBox(m.iron, def.w + 0.04, 0.09, def.d + 0.04, def.x, baseY + 0.12, def.z);
    bBox(m.iron, def.w + 0.04, 0.09, def.d + 0.04, def.x, baseY + def.h - 0.1, def.z);
    // Draped colored Florentine merchant cloth over half the crate
    bBox(
      crateIdx % 3 === 0 ? m.awningRed : crateIdx % 3 === 1 ? m.awningBlue : m.travertine,
      def.w * 0.52,
      0.04,
      def.d + 0.06,
      def.x + def.w * 0.14,
      baseY + def.h + 0.02,
      def.z,
      'VisualOnly',
      0,
      0,
      0,
      false,
    );
  };

  for (const solid of ITALIAN_SOLIDS) addSolid(solid);

  // -------------------------------------------------------------------------
  // 4B. Street Dressing: Cypresses, Olive Planters, Riverbank Bollards, Market Stalls (VisualOnly)
  // -------------------------------------------------------------------------
  // Tall Tuscan cypresses behind North Ruins & NE Palazzo Courtyard
  const cypressSpots: Array<[number, number, number, number]> = [
    [-14.2, 0, -22.2, 6.2],
    [-1.2, 0, -22.4, 5.8],
    [8.2, 0, -22.5, 6.4],
    [33.8, ITALIAN_CASTLE_HEIGHT, -22.2, 5.6],
    [34.2, ITALIAN_CASTLE_HEIGHT, -12.6, 5.2],
    [-33.6, 0, -21.8, 6.0],
    [-33.6, 0, 14.5, 5.5],
  ];
  for (const [cx, cy, cz, ch] of cypressSpots) addCypress(cx, cy, cz, ch, 0.68);

  // Overhead medieval guild pennants strung across East Alley & West Port Passage (high above eye level!)
  const addStreetGarland = (x1: number, z1: number, x2: number, z2: number, y: number, count: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const yaw = Math.atan2(dx, dz);
    const sagDepth = 0.32;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x1, y, z1),
      new THREE.Vector3((x1 + x2) / 2, y - sagDepth * 2, (z1 + z2) / 2),
      new THREE.Vector3(x2, y, z2),
    );
    addMesh(
      new THREE.TubeGeometry(curve, 12, 0.022, 5, false),
      m.iron,
      0,
      0,
      0,
      'VisualOnly',
      0,
      0,
      0,
      false,
      false,
    );
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      const pt = curve.getPoint(t);
      addMesh(
        new THREE.ConeGeometry(0.24, 0.52, 3),
        i % 2 === 0 ? m.awningRed : m.awningBlue,
        pt.x,
        pt.y - 0.26,
        pt.z,
        'VisualOnly',
        Math.PI,
        yaw,
        0,
        false,
        false,
      );
    }
  };
  addStreetGarland(16.4, 2.5, 28.6, 2.5, 5.1, 7);
  addStreetGarland(16.4, 6.2, 28.6, 6.2, 5.1, 7);
  addStreetGarland(-30.4, 2.8, -23.3, 2.8, 4.9, 5);
  addStreetGarland(-17.5, -6.5, -8.8, -6.5, 5.0, 5);

  // Subtle heraldic spawn markers (stone inlay discs, no neon rings)
  for (const s of ITALIAN_TEAM_SPAWNS.blue) {
    addMesh(new THREE.RingGeometry(0.42, 0.56, 16), m.awningBlue, s.x, 0.02, s.z, 'VisualOnly', -Math.PI / 2, 0, 0, false, false);
  }
  for (const s of ITALIAN_TEAM_SPAWNS.red) {
    addMesh(new THREE.RingGeometry(0.42, 0.56, 16), m.awningRed, s.x, ITALIAN_CASTLE_HEIGHT + 0.025, s.z, 'VisualOnly', -Math.PI / 2, 0, 0, false, false);
  }

  // -------------------------------------------------------------------------
  // 5. Open Perimeter Seawalls & Low Florentine City Wall (No Concrete Box!)
  // -------------------------------------------------------------------------
  const t = WALL_THICKNESS;
  const fullW = ITALIAN_HALF_X * 2 + t * 2;
  const fullD = ITALIAN_HALF_Z * 2 + t * 2;

  const addBoundaryCollider = (x: number, z: number, w: number, d: number, h: number) => {
    const bBoxCol = centeredBox(x, 0, z, w, h, d);
    boundaryBoxes.push(bBoxCol);
    raySolids.push({ box: bBoxCol, kind: 'wall' });
  };

  // North & East: 3.1m weathered Florentine stone city wall with blind arches & terracotta coping
  // (low enough to reveal the Duomo Dome, distant towers, and Tuscan hills!)
  const cityWallH = 3.1;
  bBox(m.pietra, fullW, cityWallH, t, 0, cityWallH / 2, -ITALIAN_HALF_Z - t / 2, 'OutOfBounds');
  bBox(m.terracottaDark, fullW + 0.2, 0.22, t + 0.24, 0, cityWallH + 0.11, -ITALIAN_HALF_Z - t / 2, 'OutOfBounds');
  addBoundaryCollider(0, -ITALIAN_HALF_Z - t / 2, fullW, t, 5.2);

  bBox(m.pietra, t, cityWallH, fullD, ITALIAN_HALF_X + t / 2, cityWallH / 2, 0, 'OutOfBounds');
  bBox(m.terracottaDark, t + 0.24, 0.22, fullD + 0.2, ITALIAN_HALF_X + t / 2, cityWallH + 0.11, 0, 'OutOfBounds');
  addBoundaryCollider(ITALIAN_HALF_X + t / 2, 0, t, fullD, 5.2);

  // Stone pilasters along North & East walls for visual rhythm
  for (let x = -32; x <= 32; x += 6.4) {
    bBox(m.pietraDark, 0.56, cityWallH + 0.15, 0.24, x, cityWallH / 2, -ITALIAN_HALF_Z - 0.04, 'OutOfBounds');
  }
  for (let z = -20; z <= 20; z += 6.4) {
    bBox(m.pietraDark, 0.24, cityWallH + 0.15, 0.56, ITALIAN_HALF_X + 0.04, cityWallH / 2, z, 'OutOfBounds');
  }

  // West & South: Low irregular Florentine Arno riverbank stone parapet (1.28–1.55m) opening onto the Arno River!
  const riverWallH = 1.38;
  bBox(m.pietra, t, riverWallH, fullD, -ITALIAN_HALF_X - t / 2, riverWallH / 2, 0, 'OutOfBounds');
  bBox(m.travertine, t + 0.18, 0.14, fullD + 0.1, -ITALIAN_HALF_X - t / 2, riverWallH + 0.07, 0, 'OutOfBounds');
  addBoundaryCollider(-ITALIAN_HALF_X - t / 2, 0, t, fullD, 1.65);

  bBox(m.pietra, fullW, riverWallH, t, 0, riverWallH / 2, ITALIAN_HALF_Z + t / 2, 'OutOfBounds');
  bBox(m.travertine, fullW + 0.1, 0.14, t + 0.18, 0, riverWallH + 0.07, ITALIAN_HALF_Z + t / 2, 'OutOfBounds');
  addBoundaryCollider(0, ITALIAN_HALF_Z + t / 2, fullW, t, 1.65);

  // Irregular stone parapet piers & wrought-iron lamps along the Arno promenade
  for (let x = -32; x <= 32; x += 8) {
    const hVar = 1.62 + ((Math.abs(x) * 7) % 3) * 0.08;
    bBox(m.pietraDark, 0.85, hVar, t + 0.22, x, hVar / 2, ITALIAN_HALF_Z + t / 2, 'OutOfBounds');
    bBox(m.travertine, 0.96, 0.14, t + 0.34, x, hVar + 0.07, ITALIAN_HALF_Z + t / 2, 'OutOfBounds');
    if (x % 16 === 0) addHangingLantern(x, hVar + 0.95, ITALIAN_HALF_Z + t / 2, 'down');
  }
  for (let z = -20; z <= 20; z += 8) {
    const hVar = 1.6 + ((Math.abs(z) * 5) % 3) * 0.08;
    bBox(m.pietraDark, t + 0.22, hVar, 0.85, -ITALIAN_HALF_X - t / 2, hVar / 2, z, 'OutOfBounds');
    bBox(m.travertine, t + 0.34, 0.14, 0.96, -ITALIAN_HALF_X - t / 2, hVar + 0.07, z, 'OutOfBounds');
  }

  // -------------------------------------------------------------------------
  // 6. 360° Florentine Outer Vista: Arno River, Ponte Vecchio, Duomo Dome & Tuscan Hills
  // -------------------------------------------------------------------------
  // Animated Arno River water plane surrounding the South & West quays
  const arnoPlane = addMesh(
    new THREE.PlaneGeometry(360, 360),
    m.water,
    -24,
    -0.58,
    24,
    'VisualOnly',
    -Math.PI / 2,
    0,
    0,
    false,
    false,
  );
  arnoPlane.name = 'FL_water_arno';

  // Moored medieval wooden river barges along the South & West Arno embankment
  const bargeSpots: Array<[number, number, number]> = [
    [-26, 30.5, 0.12],
    [-8, 31.2, -0.08],
    [12, 30.8, 0.18],
    [-43.5, 10, 1.48],
    [-44.0, -8, 1.64],
  ];
  for (const [bx, bz, rot] of bargeSpots) {
    const g = new THREE.Group();
    g.position.set(bx, -0.35, bz);
    g.rotation.y = rot;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.9, 2.2), m.timber);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.75, 1.4), m.awningRed);
    cargo.position.set(0.5, 0.7, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 6), m.timberLight);
    mast.position.set(-1.1, 2.0, 0);
    g.add(hull, cargo, mast);
    scene.add(g);
  }

  // Iconic Ponte Vecchio arched stone bridge with overhanging goldsmith shops across the South Arno!
  {
    const bz = 52;
    const bridgeW = 84;
    bBox(m.pietra, bridgeW, 4.2, 7.6, -4, 1.5, bz, 'VisualOnly', 0, 0, 0, false);
    // Three wide stone piers dropping into the river
    for (const px of [-26, -4, 18]) {
      bBox(m.pietraDark, 3.6, 5.2, 8.6, px, 1.2, bz, 'VisualOnly', 0, 0, 0, false);
    }
    // Colorful medieval overhanging shops along both sides of Ponte Vecchio
    const shopColors = [m.stuccoOchre, m.stuccoSienna, m.stuccoCream];
    for (let i = 0; i < 11; i++) {
      const sx = -39 + i * 6.8;
      const sh = 3.8 + (i % 3) * 0.75;
      bBox(shopColors[i % 3], 6.3, sh, 8.4, sx, 3.6 + sh / 2, bz, 'VisualOnly', 0, 0, 0, false);
      addMesh(makePitchedRoofGeometry(6.6, 8.9, 1.35, 0.22), i % 2 === 0 ? m.terracotta : m.terracottaDark, sx, 3.6 + sh, bz, 'VisualOnly', 0, 0, 0, false, false);
    }
    // Central open panoramic gallery arch on Ponte Vecchio
    bBox(m.travertine, 9.2, 4.6, 8.6, -4, 5.9, bz, 'VisualOnly', 0, 0, 0, false);
    addMesh(makePitchedRoofGeometry(9.6, 9.0, 1.6, 0.2), m.terracotta, -4, 8.2, bz, 'VisualOnly', 0, 0, 0, false, false);
  }

  // Iconic Florentine Duomo (Santa Maria del Fiore) red terracotta octagonal dome rising to the NE!
  {
    const dx = 56;
    const dz = -64;
    // Marble octagonal drum with round oculi
    addMesh(new THREE.CylinderGeometry(13.5, 14.2, 16, 8), m.travertine, dx, 7.5, dz, 'VisualOnly', 0, Math.PI / 8, 0, false, false);
    addMesh(new THREE.CylinderGeometry(13.9, 13.9, 1.2, 8), m.serpentine, dx, 14.6, dz, 'VisualOnly', 0, Math.PI / 8, 0, false, false);
    // Terracotta ribbed octagonal cupola (Brunelleschi's Dome)
    const domeLower = addMesh(new THREE.CylinderGeometry(9.6, 13.6, 10.5, 8), m.terracotta, dx, 20.6, dz, 'VisualOnly', 0, Math.PI / 8, 0, false, false);
    domeLower.name = 'FL_duomo_dome';
    addMesh(new THREE.CylinderGeometry(3.2, 9.6, 8.2, 8), m.terracotta, dx, 29.8, dz, 'VisualOnly', 0, Math.PI / 8, 0, false, false);
    // White marble vertical ribs along the 8 corners of the dome
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      addMesh(
        new THREE.BoxGeometry(0.65, 19.5, 0.9),
        m.travertine,
        dx + Math.cos(a) * 9.8,
        24.2,
        dz + Math.sin(a) * 9.8,
        'VisualOnly',
        0,
        -a,
        -0.36,
        false,
        false,
      );
    }
    // White marble cupola lantern + golden orb & cross
    addMesh(new THREE.CylinderGeometry(2.3, 2.7, 5.4, 8), m.travertine, dx, 36.2, dz, 'VisualOnly', 0, 0, 0, false, false);
    addMesh(new THREE.ConeGeometry(2.5, 3.8, 8), m.travertine, dx, 40.7, dz, 'VisualOnly', 0, 0, 0, false, false);
    addMesh(new THREE.SphereGeometry(0.95, 8, 6), m.gold, dx, 43.2, dz, 'VisualOnly', 0, 0, 0, false, false);
  }

  // Distant Florentine palazzi rooftops & medieval stone towers beyond North & East city walls
  const bgHouses: Array<[number, number, number, number, number, number]> = [
    [-46, -38, 12, 10, 11, 0],
    [-28, -42, 14, 11, 13, 1],
    [-8, -44, 15, 12, 10, 2],
    [14, -44, 13, 10, 12, 0],
    [36, -42, 12, 11, 14, 2],
    [54, -22, 12, 14, 12, 1],
    [54, 4, 14, 13, 11, 0],
    [52, 26, 13, 12, 10, 2],
    [-54, -24, 11, 12, 10, 1],
  ];
  for (const [hx, hz, hw, hd, hh, v] of bgHouses) {
    bBox(stuccoVariants[v % 3], hw, hh, hd, hx, hh / 2 - 1, hz, 'VisualOnly', 0, 0, 0, false);
    addMesh(makePitchedRoofGeometry(hw + 0.8, hd + 0.8, 2.4, 0.25), v % 2 === 0 ? m.terracotta : m.terracottaDark, hx, hh - 1, hz, 'VisualOnly', 0, 0, 0, false, false);
  }

  // Reuse DE_CASTLE distant royal keep skyline on the far northern ridge for world continuity!
  const distantKeep = new THREE.Group();
  distantKeep.position.set(-22, 4, -46);
  distantKeep.scale.setScalar(1.05);
  const skylineMat = addCastleSkyline(distantKeep as unknown as THREE.Scene);
  track(skylineMat);
  scene.add(distantKeep);

  // Rolling sunlit Tuscan cypress hills framing the 360° horizon (replaces alpine snow mountains!)
  const hillSpecs: Array<[number, number, number, number, boolean]> = [
    [-95, -82, 54, 24, false],
    [-34, -92, 62, 29, false],
    [26, -95, 58, 26, false],
    [88, -78, 56, 28, false],
    [104, -18, 54, 25, true],
    [102, 44, 58, 27, false],
    [54, 96, 62, 24, true],
    [-12, 102, 68, 26, false],
    [-76, 88, 56, 23, true],
    [-106, 30, 58, 25, false],
    [-104, -30, 56, 26, true],
  ];
  for (const [hx, hz, hr, hh, far] of hillSpecs) {
    const hill = addMesh(
      new THREE.SphereGeometry(hr, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      far ? m.hillFar : m.hillNear,
      hx,
      -4.5,
      hz,
      'VisualOnly',
      0,
      hx * 0.05,
      0,
      false,
      false,
    );
    hill.name = 'FL_vista_hill';
    hill.scale.set(1.25, hh / hr, 0.95);
    // Decorative cypress ridges silhouetted along the hill crests
    for (let k = -1; k <= 1; k++) {
      addCypress(hx + k * 7.5, hh * 0.58 - 4.5, hz + (k % 2) * 4, 7.5, 1.05, false);
    }
  }

  // -------------------------------------------------------------------------
  // 7. Interactive Renaissance Apothecary Health Pad (exact runtime contract)
  // -------------------------------------------------------------------------
  const healthPads: HealthPadVisual[] = [];
  const padGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: '#5ec99a',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  padGlowMat.userData.worldRealistic = true;
  const crossMat = track(
    new THREE.MeshToonMaterial({
      color: '#5ec99a',
      emissive: new THREE.Color('#2fb47a'),
      emissiveIntensity: 1.4,
    }),
  );
  crossMat.userData.worldRealistic = true;

  for (const def of ITALIAN_HEALTH_PADS) {
    addMesh(new THREE.CylinderGeometry(0.86, 0.98, 0.14, 8), m.travertine, def.x, 0.07, def.z);
    addMesh(new THREE.CylinderGeometry(0.72, 0.78, 0.04, 8), m.pietraDark, def.x, 0.14, def.z);
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 24), padGlowMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(def.x, 0.165, def.z);
    scene.add(ringMesh);

    const floatingGroup = new THREE.Group();
    floatingGroup.position.set(def.x, 0.88, def.z);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.4, 0.3), m.travertine);
    chest.castShadow = true;
    floatingGroup.add(chest);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.32), m.gold);
    band.position.y = 0.12;
    floatingGroup.add(band);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.32), crossMat);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.32), crossMat);
    floatingGroup.add(crossH, crossV);
    scene.add(floatingGroup);
    healthPads.push({ def, floatingGroup, ringMesh, cooldownUntil: 0 });
  }

  // Batch static meshes by material while keeping dynamic fountain water & health pads separate.
  const dynamicExclude = new Set<THREE.Object3D>();
  if (fountainWater) dynamicExclude.add(fountainWater);
  for (const hp of healthPads) {
    dynamicExclude.add(hp.floatingGroup);
    dynamicExclude.add(hp.ringMesh);
  }
  mergeGroupByMaterial(scene, { exclude: dynamicExclude });

  // Hand-drawn sepia ink contours matching DE_CASTLE & Royal Dock (skip sky, floors, water, hills, foliage).
  addInkOutlines(scene, {
    width: 0.00165,
    maxWidth: 0.064,
    color: '#2B241E',
    skip: (mesh) => {
      if (mesh.userData.isSky) return true;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      if (/(FL_floor|FL_water|FL_vista|FL_foliage|FL_emissive|FL_banner|Royal keep)/.test(ident)) {
        return true;
      }
      return !(mat instanceof THREE.MeshToonMaterial);
    },
  });

  return { healthPads, fountainWater };
}
