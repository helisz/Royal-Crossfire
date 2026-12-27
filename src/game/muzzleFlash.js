import * as THREE from 'three';

/**
 * Illustrated-Arcade muzzle flash module.
 * Layered cel-shaded starburst cones + additive white-hot core / halo sprites + flying
 * golden embers + drifting smoke wisps + a lingering muzzle heat glow + transient PointLight.
 * All meshes point along -Z with base origin aligned to muzzlePoint (0, 0, 0).
 */

export const FLASH_CONFIGS = {
  pistol: {
    color: '#FFAA22',
    coreColor: '#FFFCE0',
    lightColor: '#FFAA22',
    duration: 0.055,
    adsDuration: 0.05,
    lightIntensity: 3.2,
    lightDistance: 4.0,
    scaleMin: 0.58,
    scaleMax: 0.7,
    baseScale: [0.64, 0.64, 0.56],
    adsScale: 0.5,
    adsZPush: 0.065,
    adsLightMult: 0.42,
    outlineScale: 1.12,
    glowColor: '#FFB347',
    sparkColor: '#FFD27A',
    smokeColor: '#CFC6B8',
    sparkCount: 4,
    smokeCount: 1,
    glowScale: 1.9,
    starScale: 1.55,
  },
  smg: {
    color: '#FF8811',
    coreColor: '#FFFCE0',
    lightColor: '#FF8811',
    duration: 0.055,
    adsDuration: 0.05,
    lightIntensity: 4.4,
    lightDistance: 5.0,
    scaleMin: 0.78,
    scaleMax: 0.94,
    baseScale: [0.86, 0.86, 0.98],
    adsScale: 0.6,
    adsZPush: 0.08,
    adsLightMult: 0.42,
    outlineScale: 1.12,
    glowColor: '#FF9A2E',
    sparkColor: '#FFE0A0',
    smokeColor: '#CBC3B6',
    sparkCount: 5,
    smokeCount: 1,
    glowScale: 2.0,
    starScale: 1.6,
  },
  shotgun: {
    color: '#FF5511',
    coreColor: '#FFFCE0',
    lightColor: '#FF5511',
    duration: 0.09,
    adsDuration: 0.08,
    lightIntensity: 8.0,
    lightDistance: 7.5,
    scaleMin: 1.0,
    scaleMax: 1.12,
    baseScale: [1.58, 1.58, 0.96],
    adsScale: 0.58,
    adsZPush: 0.09,
    adsLightMult: 0.4,
    outlineScale: 1.1,
    glowColor: '#FF7A22',
    sparkColor: '#FFE3A8',
    smokeColor: '#C8BFB1',
    sparkCount: 10,
    smokeCount: 3,
    glowScale: 2.3,
    starScale: 1.85,
  },
  hmg: {
    color: '#FF6600',
    coreColor: '#FFFCE0',
    lightColor: '#FF6600',
    duration: 0.065,
    adsDuration: 0.05,
    lightIntensity: 6.2,
    lightDistance: 6.5,
    scaleMin: 0.98,
    scaleMax: 1.1,
    baseScale: [1.16, 1.16, 1.7],
    adsScale: 0.6,
    adsZPush: 0.095,
    adsLightMult: 0.42,
    outlineScale: 1.11,
    glowColor: '#FF8A1E',
    sparkColor: '#FFE2A2',
    smokeColor: '#C9C0B2',
    sparkCount: 7,
    smokeCount: 2,
    glowScale: 2.15,
    starScale: 1.7,
  },
  sniper: {
    color: '#33F0FF',
    coreColor: '#FFFCE0',
    lightColor: '#33F0FF',
    duration: 0.11,
    adsDuration: 0.11,
    lightIntensity: 8.5,
    lightDistance: 8.0,
    scaleMin: 1.0,
    scaleMax: 1.1,
    baseScale: [1.32, 0.94, 1.92],
    adsScale: 0.6,
    adsZPush: 0.1,
    adsLightMult: 0.42,
    outlineScale: 1.14,
    glowColor: '#7CF6FF',
    sparkColor: '#D8FCFF',
    smokeColor: '#B9CBD0',
    sparkCount: 6,
    smokeCount: 2,
    glowScale: 2.35,
    starScale: 1.95,
  },
};

/** Castle (steampunk) palette overrides: warm powder fire with brass-gold embers. */
const CASTLE_OVERRIDES = {
  pistol: { color: '#FFB347', lightColor: '#FFB347', glowColor: '#FFC66B', sparkColor: '#FFE6B0' },
  smg: { color: '#FF9A2E', lightColor: '#FF9A2E', glowColor: '#FFB04A', sparkColor: '#FFE8BC' },
  shotgun: { color: '#FF6A22', lightColor: '#FF6A22', glowColor: '#FF8C3A', sparkColor: '#FFE9C2' },
  hmg: { color: '#FF7A1A', lightColor: '#FF7A1A', glowColor: '#FF9C32', sparkColor: '#FFE7B8' },
  sniper: { color: '#FFD27A', lightColor: '#FFD27A', glowColor: '#FFE3A8', sparkColor: '#FFF4D6', smokeColor: '#CEC4B4' },
};

const CORE_HEX = 0xfffce0;
const OUTLINE_HEX = 0x111111;

function normalizeWeaponType(weaponType) {
  if (weaponType === 'lmg') return 'hmg';
  if (Object.prototype.hasOwnProperty.call(FLASH_CONFIGS, weaponType)) return weaponType;
  return 'pistol';
}

function resolveConfig(type, variant) {
  const base = FLASH_CONFIGS[type];
  if (variant !== 'castle') return base;
  return { ...base, ...(CASTLE_OVERRIDES[type] ?? {}) };
}

function makeUnlitMat(color) {
  return new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
    depthTest: true,
    depthWrite: false,
  });
}

function makeOutlineMat() {
  return new THREE.MeshBasicMaterial({
    color: OUTLINE_HEX,
    side: THREE.BackSide,
    toneMapped: false,
    depthTest: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Shared procedural sprite textures (generated from data arrays, no canvas).
// Cached for the whole session; never disposed with individual flash instances.
// ---------------------------------------------------------------------------
const TEXTURE_CACHE = new Map();

function makeTexture(key, size, fn) {
  let tex = TEXTURE_CACHE.get(key);
  if (tex) return tex;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 2 - 1;
      const v = (y + 0.5) / size * 2 - 1;
      const px = fn(u, v);
      const i = (y * size + x) * 4;
      data[i] = px[0];
      data[i + 1] = px[1];
      data[i + 2] = px[2];
      data[i + 3] = px[3];
    }
  }
  tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

function smooth01(t) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function glowTexture() {
  return makeTexture('muzzleGlow', 64, (u, v) => {
    const r = Math.hypot(u, v);
    const a = Math.pow(Math.max(0, 1 - r), 2.4);
    const core = Math.pow(Math.max(0, 1 - r * 2.3), 2.0);
    const val = Math.min(1, a * 0.72 + core * 0.55);
    return [255, 255, 255, Math.round(val * 255)];
  });
}

function starTexture() {
  return makeTexture('muzzleStar', 64, (u, v) => {
    const r = Math.hypot(u, v);
    const ang = Math.atan2(v, u);
    const rays = Math.pow(Math.abs(Math.cos(ang * 2.0)), 9.0) + Math.pow(Math.abs(Math.cos(ang * 4.0 + 0.55)), 16.0) * 0.45;
    const core = Math.pow(Math.max(0, 1 - r * 2.15), 2.6);
    const ray = rays * Math.pow(Math.max(0, 1 - r), 2.2);
    const val = Math.min(1, core + ray * 0.95);
    return [255, 255, 255, Math.round(val * 255)];
  });
}

function sparkTexture() {
  return makeTexture('muzzleSpark', 32, (u, v) => {
    const r = Math.hypot(u, v * 1.8);
    const val = Math.pow(Math.max(0, 1 - r), 1.9);
    return [255, 255, 255, Math.round(val * 255)];
  });
}

function smokeTexture() {
  return makeTexture('muzzleSmoke', 64, (u, v) => {
    const r = Math.hypot(u * 0.95, v * 0.85);
    const w1 = Math.sin(u * 11.0 + 1.3) * Math.cos(v * 9.0 - 0.7) * 0.10;
    const w2 = Math.sin((u + v) * 17.0) * 0.05;
    const wobble = 1 + w1 + w2;
    const a = Math.pow(Math.max(0, 1 - r * wobble), 1.55);
    const grain = 0.88 + 0.12 * Math.sin(u * 31.0 + v * 27.0);
    return [255, 255, 255, Math.round(Math.min(1, a * grain) * 255)];
  });
}

function makeSprite(texture, color, blending, renderOrder, opacity = 1) {
  const mat = new THREE.SpriteMaterial({
    map: texture,
    color,
    transparent: true,
    opacity,
    blending,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = renderOrder;
  sprite.visible = false;
  return { sprite, mat };
}

/**
 * Builds a single hard-edged cone petal with inner white-cream core and black inverted-hull outline.
 */
function buildLayeredCone({
  radius,
  length,
  radialSegments = 4,
  flattenZ = 0.45,
  coreScale = 0.56,
  outlineScale = 1.12,
  outerMat,
  coreMat,
  outlineMat,
  renderOrder = 20,
}) {
  const holder = new THREE.Group();

  const geo = new THREE.ConeGeometry(radius, length, radialSegments, 1);
  geo.translate(0, length * 0.5, 0);
  if (flattenZ !== 1) geo.scale(1, 1, flattenZ);

  const outer = new THREE.Mesh(geo, outerMat);
  outer.renderOrder = renderOrder;
  outer.castShadow = false;
  outer.receiveShadow = false;

  const core = new THREE.Mesh(geo, coreMat);
  core.scale.set(coreScale, coreScale * 0.78, coreScale * 1.18);
  core.position.z = -0.002;
  core.renderOrder = renderOrder + 1;
  core.castShadow = false;
  core.receiveShadow = false;

  holder.add(outer, core);
  return holder;
}

/** Builds a forward-pointing spike whose base sits at z = 0 and tip points down -Z. */
function buildForwardSpike({
  radius,
  length,
  radialSegments = 5,
  coreScale = 0.52,
  outlineScale = 1.12,
  outerMat,
  coreMat,
  outlineMat,
  renderOrder = 20,
}) {
  const holder = new THREE.Group();
  const geo = new THREE.ConeGeometry(radius, length, radialSegments, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -length * 0.5);

  const outer = new THREE.Mesh(geo, outerMat);
  outer.renderOrder = renderOrder;
  outer.castShadow = false;
  outer.receiveShadow = false;

  const core = new THREE.Mesh(geo, coreMat);
  core.scale.set(coreScale, coreScale, coreScale * 0.72);
  core.renderOrder = renderOrder + 1;
  core.castShadow = false;
  core.receiveShadow = false;

  holder.add(outer, core);
  return holder;
}

/** Builds a small triangular spark shard (for shotgun blast perimeter). */
function buildSparkShard({ outerMat, coreMat, outlineMat, outlineScale = 1.14, renderOrder = 20 }) {
  const holder = new THREE.Group();
  const geo = new THREE.ConeGeometry(0.032, 0.085, 3, 1);
  geo.scale(1, 1, 0.35);

  const outer = new THREE.Mesh(geo, outerMat);
  outer.renderOrder = renderOrder;

  const core = new THREE.Mesh(geo, coreMat);
  core.scale.set(0.48, 0.52, 1.15);
  core.renderOrder = renderOrder + 1;

  holder.add(outer, core);
  return holder;
}

/**
 * Creates a stylized muzzle flash for one of 5 weapon archetypes.
 * @param {'pistol' | 'smg' | 'shotgun' | 'hmg' | 'lmg' | 'sniper'} weaponType
 * @param {{ withLight?: boolean; renderOrder?: number; variant?: 'base' | 'castle'; onScopeFlash?: (info: { color: string; duration: number }) => void }} [options]
 */
export function createMuzzleFlash(weaponType, options = {}) {
  const type = normalizeWeaponType(weaponType);
  const variant = options.variant === 'castle' ? 'castle' : 'base';
  const cfg = resolveConfig(type, variant);
  const withLight = options.withLight !== false;
  const renderOrder = options.renderOrder ?? 20;
  const onScopeFlash = typeof options.onScopeFlash === 'function' ? options.onScopeFlash : null;

  const group = new THREE.Group();
  group.name = `muzzleFlash_${type}`;
  group.visible = false;

  // offsetGroup keeps caller's muzzle position; children[0] is always meshRoot.
  const offsetGroup = new THREE.Group();
  group.add(offsetGroup);

  const meshRoot = new THREE.Group();
  offsetGroup.add(meshRoot);

  // FX root holds camera-facing additive glow, embers and smoke (not shrunk with the cones).
  const fxRoot = new THREE.Group();
  offsetGroup.add(fxRoot);

  const outerMat = makeUnlitMat(cfg.color);
  const coreMat = makeUnlitMat(cfg.coreColor ?? CORE_HEX);
  const outlineMat = makeOutlineMat();

  /** @type {THREE.Object3D[]} */
  const petals = [];
  /** @type {THREE.Object3D | null} */
  let topPetal = null;
  /** @type {THREE.Object3D | null} */
  let bottomPetal = null;
  /** @type {THREE.Object3D | null} */
  let forwardSpike = null;
  /** @type {THREE.Object3D[]} */
  const sideVents = [];
  /** @type {Array<{ mesh: THREE.Object3D; dir: THREE.Vector3; baseDist: number; spreadDist: number }>} */
  const sparks = [];

  if (type === 'pistol') {
    const angles = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
    for (let i = 0; i < angles.length; i++) {
      const p = buildLayeredCone({
        radius: 0.056, length: 0.2, radialSegments: 4, flattenZ: 0.42,
        outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
      });
      p.rotation.z = angles[i];
      p.position.z = -0.025;
      meshRoot.add(p);
      petals.push(p);
      if (i === 0) topPetal = p;
      if (i === 2) bottomPetal = p;
    }
    forwardSpike = buildForwardSpike({
      radius: 0.046, length: 0.18, radialSegments: 4,
      outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
    });
    meshRoot.add(forwardSpike);
  } else if (type === 'smg') {
    const angles = [Math.PI / 4, (Math.PI * 3) / 4, (Math.PI * 5) / 4, (Math.PI * 7) / 4];
    for (let i = 0; i < angles.length; i++) {
      const p = buildLayeredCone({
        radius: 0.048, length: 0.29, radialSegments: 4, flattenZ: 0.38,
        outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
      });
      p.rotation.z = angles[i];
      p.position.z = -0.02;
      meshRoot.add(p);
      petals.push(p);
    }
    forwardSpike = buildForwardSpike({
      radius: 0.055, length: 0.35, radialSegments: 4,
      outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
    });
    meshRoot.add(forwardSpike);
  } else if (type === 'shotgun') {
    const angles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, (4 * Math.PI) / 3, (5 * Math.PI) / 3];
    for (let i = 0; i < angles.length; i++) {
      const p = buildLayeredCone({
        radius: 0.076, length: 0.27, radialSegments: 4, flattenZ: 0.5,
        outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
      });
      p.rotation.z = angles[i];
      p.position.z = -0.03;
      meshRoot.add(p);
      petals.push(p);
      if (i === 0) topPetal = p;
      if (i === 3) bottomPetal = p;
    }
    forwardSpike = buildForwardSpike({
      radius: 0.082, length: 0.27, radialSegments: 5,
      outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
    });
    meshRoot.add(forwardSpike);

    const sparkAngles = [Math.PI * 0.2, Math.PI * 0.78, Math.PI * 1.22, Math.PI * 1.76];
    for (let i = 0; i < sparkAngles.length; i++) {
      const shard = buildSparkShard({
        outerMat, coreMat, outlineMat, outlineScale: cfg.outlineScale, renderOrder,
      });
      const a = sparkAngles[i];
      const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), -0.35).normalize();
      shard.rotation.z = a - Math.PI / 2;
      meshRoot.add(shard);
      sparks.push({
        mesh: shard,
        dir,
        baseDist: 0.17 + (i % 2) * 0.03,
        spreadDist: 0.16 + (i % 2) * 0.04,
      });
    }
  } else if (type === 'hmg') {
    const angles = [Math.PI / 4, (Math.PI * 3) / 4, (Math.PI * 5) / 4, (Math.PI * 7) / 4];
    for (let i = 0; i < angles.length; i++) {
      const p = buildLayeredCone({
        radius: 0.07, length: 0.28, radialSegments: 4, flattenZ: 0.48,
        outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
      });
      p.rotation.z = angles[i];
      p.position.z = -0.025;
      meshRoot.add(p);
      petals.push(p);
    }
    forwardSpike = buildForwardSpike({
      radius: 0.078, length: 0.42, radialSegments: 5,
      outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
    });
    meshRoot.add(forwardSpike);
  } else {
    forwardSpike = buildForwardSpike({
      radius: 0.058, length: 0.44, radialSegments: 4, coreScale: 0.54,
      outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
    });
    meshRoot.add(forwardSpike);

    for (const side of [-1, 1]) {
      const vent = buildForwardSpike({
        radius: 0.054, length: 0.36, radialSegments: 4, coreScale: 0.52,
        outlineScale: cfg.outlineScale, outerMat, coreMat, outlineMat, renderOrder,
      });
      vent.scale.set(1.0, 0.42, 1.0);
      vent.rotation.y = side * (Math.PI / 2);
      vent.position.set(side * 0.03, 0, -0.035);
      meshRoot.add(vent);
      sideVents.push(vent);
    }
  }

  // -----------------------------------------------------------------------
  // Additive firelight sprites, embers, smoke and lingering heat glow.
  // -----------------------------------------------------------------------
  const glow = makeSprite(glowTexture(), cfg.glowColor ?? cfg.color, THREE.AdditiveBlending, renderOrder - 2, 0);
  const star = makeSprite(starTexture(), '#FFF7DC', THREE.AdditiveBlending, renderOrder + 2, 0);
  const heat = makeSprite(glowTexture(), cfg.color, THREE.AdditiveBlending, renderOrder - 1, 0);
  fxRoot.add(glow.sprite, star.sprite, heat.sprite);

  const sparkSprites = [];
  const sparkTex = sparkTexture();
  for (let i = 0; i < (cfg.sparkCount ?? 4); i++) {
    const s = makeSprite(sparkTex, i % 3 === 0 ? '#FFF6D8' : (cfg.sparkColor ?? cfg.color), THREE.AdditiveBlending, renderOrder + 1, 0);
    fxRoot.add(s.sprite);
    sparkSprites.push({
      ...s,
      active: false,
      life: 0,
      maxLife: 0,
      vx: 0, vy: 0, vz: 0,
      baseSize: 0.03,
      gravity: 0.8,
      drag: 2.2,
    });
  }

  const smokePuffs = [];
  const smokeTex = smokeTexture();
  for (let i = 0; i < (cfg.smokeCount ?? 1); i++) {
    const s = makeSprite(smokeTex, cfg.smokeColor ?? '#CCC3B5', THREE.NormalBlending, renderOrder - 3, 0);
    fxRoot.add(s.sprite);
    smokePuffs.push({
      ...s,
      active: false,
      life: 0,
      maxLife: 0,
      vx: 0, vy: 0, vz: 0,
      baseSize: 0.12,
      maxSize: 0.34,
      peakOpacity: 0.28,
      spread: 0.04,
    });
  }

  let light = null;
  if (withLight) {
    light = new THREE.PointLight(cfg.lightColor, 0, cfg.lightDistance, 2);
    light.position.set(0, 0.02, -0.14);
    offsetGroup.add(light);
  }

  // Runtime state
  let remaining = 0;
  let activeDuration = cfg.duration;
  let peakLight = 0;
  let shotCount = 0;
  let activeADS = false;
  let heatLevel = 0;
  let mainVisible = false;
  let starBaseW = 0.8;
  let starBaseH = 0.7;
  const peakScale = new THREE.Vector3(1, 1, 1);
  const baseGlow = Math.max(0.45, (cfg.baseScale[0] + cfg.baseScale[2]) * 0.5);

  function spawnEffects() {
    const rand = Math.random;
    // Turn off lingering effects from previous shot, then respawn fresh ones.
    for (const s of sparkSprites) s.active = false;
    for (const s of smokePuffs) s.active = false;

    const count = cfg.sparkCount ?? 4;
    for (let i = 0; i < count; i++) {
      const s = sparkSprites[i];
      if (!s) continue;
      const a = rand() * Math.PI * 2;
      const spread = (type === 'shotgun' ? 0.95 : type === 'hmg' ? 0.62 : 0.55) * (0.35 + rand() * 0.65);
      const side = Math.cos(a) * spread;
      const up = Math.sin(a) * spread;
      const fwd = 0.65 + rand() * 0.7;
      const speed = (type === 'shotgun' ? 2.5 : type === 'hmg' ? 2.0 : 1.75) * (0.65 + rand() * 0.9);
      const len = Math.hypot(side, up, fwd) || 1;
      s.vx = (side / len) * speed;
      s.vy = (up / len) * speed;
      s.vz = -(fwd / len) * speed;
      s.maxLife = (type === 'shotgun' ? 0.2 : 0.14) * (0.7 + rand() * 0.7);
      s.life = s.maxLife;
      s.baseSize = (type === 'shotgun' ? 0.042 : 0.032) * (0.65 + rand() * 0.8);
      s.sprite.position.set((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.03, -0.03 - rand() * 0.05);
      s.sprite.scale.set(s.baseSize * 0.7, s.baseSize * 1.9, 1);
      s.sprite.material.rotation = a;
      s.mat.opacity = 1;
      s.sprite.visible = true;
      s.active = true;
    }

    const smokeCount = cfg.smokeCount ?? 1;
    for (let i = 0; i < smokeCount; i++) {
      const s = smokePuffs[i];
      if (!s) continue;
      s.vx = (rand() - 0.5) * 0.12;
      s.vy = 0.11 + rand() * 0.12;
      s.vz = -(0.32 + rand() * 0.22);
      s.maxLife = (type === 'shotgun' ? 0.55 : type === 'sniper' ? 0.48 : 0.36) * (0.8 + rand() * 0.45);
      s.life = s.maxLife;
      s.baseSize = (type === 'shotgun' ? 0.16 : 0.11) * (0.8 + rand() * 0.5);
      s.maxSize = s.baseSize * (2.3 + rand() * 0.9);
      s.peakOpacity = (type === 'shotgun' ? 0.34 : 0.24) * (0.8 + rand() * 0.4) * (activeADS ? 0.65 : 1);
      s.sprite.position.set((rand() - 0.5) * 0.05, (rand() - 0.5) * 0.04, -0.08 - i * 0.05);
      s.sprite.scale.setScalar(s.baseSize);
      s.sprite.material.rotation = rand() * Math.PI * 2;
      s.mat.opacity = 0;
      s.sprite.visible = true;
      s.active = true;
    }
  }

  /**
   * Triggers a muzzle flash burst.
   */
  function trigger(isADS = false, triggerOpts = {}) {
    shotCount += 1;
    activeADS = Boolean(isADS);
    activeDuration = activeADS ? cfg.adsDuration : cfg.duration;
    remaining = activeDuration;
    heatLevel = 1;

    const randScale = cfg.scaleMin + Math.random() * (cfg.scaleMax - cfg.scaleMin);
    let sx = cfg.baseScale[0] * randScale;
    let sy = cfg.baseScale[1] * randScale;
    let sz = cfg.baseScale[2] * randScale;

    if (type === 'smg') {
      sz *= 0.86 + Math.random() * 0.32;
    } else if (type === 'hmg' && shotCount % 3 === 0) {
      sx *= 1.2;
      sy *= 1.2;
      sz *= 1.2;
    }

    meshRoot.visible = true;
    mainVisible = true;
    fxRoot.visible = true;
    for (const p of petals) p.visible = true;
    if (forwardSpike) forwardSpike.visible = true;
    for (const v of sideVents) v.visible = true;

    let hideFxForScope = false;
    if (activeADS) {
      offsetGroup.position.set(0, 0, -cfg.adsZPush);
      sx *= cfg.adsScale * 0.84;
      sy *= cfg.adsScale * 0.84;
      sz *= cfg.adsScale * 1.08;

      if (type === 'pistol') {
        if (topPetal) topPetal.visible = false;
        meshRoot.rotation.z = (Math.random() - 0.5) * 0.12;
      } else if (type === 'smg') {
        meshRoot.rotation.z = (Math.random() - 0.5) * 0.24;
      } else if (type === 'shotgun') {
        if (topPetal) topPetal.visible = false;
        if (bottomPetal) bottomPetal.visible = false;
        meshRoot.rotation.z = (Math.random() - 0.5) * 0.16;
      } else if (type === 'hmg') {
        meshRoot.rotation.z = (Math.random() - 0.5) * 0.22;
      } else if (type === 'sniper') {
        const scopeIn = triggerOpts.scopeIn !== false;
        if (scopeIn) {
          meshRoot.visible = false;
          fxRoot.visible = false;
          mainVisible = false;
          heatLevel = 0;
          hideFxForScope = true;
          if (onScopeFlash) onScopeFlash({ color: cfg.color, duration: activeDuration });
        } else {
          if (forwardSpike) forwardSpike.visible = false;
          meshRoot.rotation.z = 0;
        }
      }
    } else {
      offsetGroup.position.set(0, 0, 0);
      if (type === 'sniper') {
        meshRoot.rotation.z = (Math.random() - 0.5) * 0.14;
      } else {
        meshRoot.rotation.z = Math.random() * Math.PI * 2;
      }
    }

    peakScale.set(sx, sy, sz);
    meshRoot.scale.copy(peakScale);

    const sparkMult = activeADS ? 1.25 : 1.0;
    for (const s of sparks) {
      s.mesh.position.copy(s.dir).multiplyScalar(s.baseDist * sparkMult);
      s.mesh.scale.setScalar(1);
    }

    // Fire light sprites
    const glowSize = baseGlow * (cfg.glowScale ?? 1.9) * (0.92 + Math.random() * 0.2);
    glow.sprite.position.set(0, 0, -0.045);
    glow.sprite.scale.set(glowSize, glowSize, 1);
    glow.sprite.material.rotation = Math.random() * Math.PI * 2;
    glow.mat.opacity = 0.85;
    glow.sprite.visible = !hideFxForScope;

    const starSize = baseGlow * (cfg.starScale ?? 1.55) * (0.9 + Math.random() * 0.24);
    starBaseW = starSize;
    starBaseH = starSize * (type === 'sniper' ? 0.72 : 0.86);
    star.sprite.position.set((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.02, -0.07);
    star.sprite.scale.set(starBaseW, starBaseH, 1);
    star.sprite.material.rotation = Math.random() * Math.PI * 2;
    star.mat.opacity = 0.96;
    star.sprite.visible = !hideFxForScope;

    heat.sprite.position.set(0, 0.0, -0.035);
    heat.sprite.scale.setScalar(baseGlow * 0.55);
    heat.mat.opacity = 0;
    heat.sprite.visible = !hideFxForScope;

    if (!hideFxForScope) spawnEffects();

    peakLight = cfg.lightIntensity * (activeADS ? cfg.adsLightMult : 1);
    if (light) {
      light.intensity = peakLight;
      light.distance = cfg.lightDistance * (0.95 + Math.random() * 0.1);
      light.position.set((Math.random() - 0.5) * 0.04, 0.02 + (Math.random() - 0.5) * 0.03, -0.12 - Math.random() * 0.04);
    }
    group.visible = true;
  }

  /**
   * Advances flash decay + particles by dt seconds.
   */
  function update(dt) {
    let anyActive = false;

    if (remaining > 0) {
      remaining = Math.max(0, remaining - dt);
      const t = remaining / Math.max(0.0001, activeDuration);
      anyActive = remaining > 0;
      if (light) light.intensity = peakLight * t;

      if (remaining <= 0) {
        meshRoot.visible = false;
        if (light) light.intensity = 0;
      } else if (mainVisible) {
        // Crisp comic shrinkage (fast snap-out)
        const shrink = Math.pow(t, 0.72);
        meshRoot.scale.set(
          peakScale.x * shrink,
          peakScale.y * shrink,
          peakScale.z * (0.35 + 0.65 * shrink),
        );

        if (sparks.length > 0) {
          const progress = 1 - t;
          const sparkMult = activeADS ? 1.25 : 1.0;
          for (const s of sparks) {
            const dist = (s.baseDist + s.spreadDist * progress) * sparkMult;
            s.mesh.position.copy(s.dir).multiplyScalar(dist);
            s.mesh.scale.setScalar(0.4 + 0.6 * t);
          }
        }

        // Additive firelight: hot core pops then shrinks, halo swells slightly and fades.
        const flare = Math.pow(t, 0.55);
        glow.mat.opacity = 0.85 * flare;
        star.mat.opacity = 0.96 * Math.pow(t, 0.75);
        glow.sprite.scale.setScalar(baseGlow * (cfg.glowScale ?? 1.9) * (0.78 + 0.34 * (1 - t)));
        const starPop = 0.82 + 0.34 * Math.sin((1 - t) * Math.PI * 0.55);
        star.sprite.scale.set(starBaseW * starPop, starBaseH * starPop, 1);
        anyActive = true;
      }
    } else if (meshRoot.visible) {
      meshRoot.visible = false;
      if (light) light.intensity = 0;
    }

    // Lingering hot muzzle glow (helps rapid-fire cadence read as glowing embers).
    if (heatLevel > 0.005) {
      heatLevel = Math.max(0, heatLevel - dt * 3.4);
      heat.mat.opacity = 0.34 * Math.pow(heatLevel, 1.4);
      heat.sprite.scale.setScalar(baseGlow * 0.55 * (0.5 + 0.5 * heatLevel));
      heat.sprite.visible = heatLevel > 0.005 && fxRoot.visible;
      anyActive = anyActive || heatLevel > 0.005;
    } else if (heat.sprite.visible) {
      heat.sprite.visible = false;
      heat.mat.opacity = 0;
    }

    // Embers
    for (const s of sparkSprites) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.sprite.visible = false;
        s.mat.opacity = 0;
        continue;
      }
      const drag = Math.exp(-s.drag * dt);
      s.vx *= drag;
      s.vy *= drag;
      s.vz *= drag;
      s.vy -= s.gravity * dt;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      const k = s.life / s.maxLife;
      s.mat.opacity = Math.min(1, k * 1.8);
      s.mat.rotation = Math.atan2(s.vy, -s.vz || 0.001);
      s.sprite.scale.set(s.baseSize * (0.6 + 0.9 * k), s.baseSize * (1.2 + 1.2 * k), 1);
      anyActive = true;
    }

    // Smoke wisps
    for (const s of smokePuffs) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.sprite.visible = false;
        s.mat.opacity = 0;
        continue;
      }
      const drag = Math.exp(-1.6 * dt);
      s.vx *= drag;
      s.vy *= drag;
      s.vz *= drag;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      const k = 1 - s.life / s.maxLife;
      const fadeIn = smooth01(k / 0.16);
      const fadeOut = 1 - smooth01((k - 0.55) / 0.45);
      s.mat.opacity = s.peakOpacity * fadeIn * fadeOut;
      const size = s.baseSize + (s.maxSize - s.baseSize) * Math.pow(k, 0.65);
      s.sprite.scale.set(scalarSafe(size), scalarSafe(size), 1);
      anyActive = true;
    }

    if (!anyActive) {
      meshRoot.visible = false;
      group.visible = false;
      if (light) light.intensity = 0;
      return;
    }
    group.visible = true;
  }

  function scalarSafe(v) {
    return Math.max(0.001, v);
  }

  function dispose() {
    const geos = new Set();
    group.traverse((obj) => {
      if (obj.isMesh && obj.geometry) geos.add(obj.geometry);
    });
    for (const g of geos) g.dispose();
    outerMat.dispose();
    coreMat.dispose();
    outlineMat.dispose();
    for (const m of [glow.mat, star.mat, heat.mat, ...sparkSprites.map((s) => s.mat), ...smokePuffs.map((s) => s.mat)]) {
      m.dispose();
    }
  }

  return {
    group,
    light,
    trigger,
    update,
    dispose,
  };
}
