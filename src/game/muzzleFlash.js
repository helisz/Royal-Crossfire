import * as THREE from 'three';

/**
 * Royal Crossfire comic muzzle flash.
 * A single hand-inked starburst sprite (parchment core, brass mid burst, team-red
 * outer spikes, ink contour/creases/halftone) that pops for one or two frames and
 * fades out immediately. No additive halo, lingering heat glow, embers or smoke.
 */

export const FLASH_CONFIGS = {
  pistol: {
    color: '#B89455',
    coreColor: '#EFE5CE',
    lightColor: '#B89455',
    duration: 0.045,
    adsDuration: 0.04,
    lightIntensity: 3.2,
    lightDistance: 4.0,
    scaleMin: 0.58,
    scaleMax: 0.7,
    baseScale: [0.24, 0.24, 0.2],
    adsScale: 0.5,
    adsZPush: 0.065,
    adsLightMult: 0.42,
    outlineScale: 1.12,
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
    sparkCount: 4,
    smokeCount: 0,
    glowScale: 1.9,
    starScale: 1.55,
  },
  smg: {
    color: '#B89455',
    coreColor: '#EFE5CE',
    lightColor: '#B89455',
    duration: 0.045,
    adsDuration: 0.04,
    lightIntensity: 4.4,
    lightDistance: 5.0,
    scaleMin: 0.78,
    scaleMax: 0.94,
    baseScale: [0.34, 0.34, 0.3],
    adsScale: 0.6,
    adsZPush: 0.08,
    adsLightMult: 0.42,
    outlineScale: 1.12,
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
    sparkCount: 5,
    smokeCount: 0,
    glowScale: 2.0,
    starScale: 1.6,
  },
  shotgun: {
    color: '#A63A32',
    coreColor: '#EFE5CE',
    lightColor: '#B89455',
    duration: 0.07,
    adsDuration: 0.06,
    lightIntensity: 8.0,
    lightDistance: 7.5,
    scaleMin: 1.0,
    scaleMax: 1.12,
    baseScale: [0.62, 0.62, 0.4],
    adsScale: 0.58,
    adsZPush: 0.09,
    adsLightMult: 0.4,
    outlineScale: 1.1,
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
    sparkCount: 10,
    smokeCount: 0,
    glowScale: 2.3,
    starScale: 1.85,
  },
  hmg: {
    color: '#B89455',
    coreColor: '#EFE5CE',
    lightColor: '#B89455',
    duration: 0.05,
    adsDuration: 0.04,
    lightIntensity: 6.2,
    lightDistance: 6.5,
    scaleMin: 0.98,
    scaleMax: 1.1,
    baseScale: [0.42, 0.42, 0.5],
    adsScale: 0.6,
    adsZPush: 0.095,
    adsLightMult: 0.42,
    outlineScale: 1.11,
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
    sparkCount: 7,
    smokeCount: 0,
    glowScale: 2.15,
    starScale: 1.7,
  },
  rifle: {
    color: '#B89455',
    coreColor: '#EFE5CE',
    lightColor: '#B89455',
    duration: 0.065,
    adsDuration: 0.05,
    lightIntensity: 7.2,
    lightDistance: 7.2,
    scaleMin: 0.92,
    scaleMax: 1.04,
    baseScale: [0.44, 0.44, 0.36],
    adsScale: 0.56,
    adsZPush: 0.085,
    adsLightMult: 0.42,
    outlineScale: 1.12,
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
    sparkCount: 8,
    smokeCount: 0,
    glowScale: 2.15,
    starScale: 1.78,
  },
  sniper: {
    color: '#B89455',
    coreColor: '#EFE5CE',
    lightColor: '#B89455',
    duration: 0.075,
    adsDuration: 0.075,
    lightIntensity: 8.5,
    lightDistance: 8.0,
    scaleMin: 1.0,
    scaleMax: 1.1,
    baseScale: [0.48, 0.36, 0.5],
    adsScale: 0.6,
    adsZPush: 0.1,
    adsLightMult: 0.42,
    outlineScale: 1.14,
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
    sparkCount: 6,
    smokeCount: 0,
    glowScale: 2.35,
    starScale: 1.95,
  },
};

/** Castle (steampunk) palette overrides: continuous brass/warm light, cream scope flash. */
const CASTLE_OVERRIDES = {
  pistol: { color: '#B89455', lightColor: '#B89455', glowColor: '#B89455', sparkColor: '#EFE5CE' },
  smg: { color: '#B89455', lightColor: '#B89455', glowColor: '#B89455', sparkColor: '#EFE5CE' },
  shotgun: { color: '#A63A32', lightColor: '#B89455', glowColor: '#B89455', sparkColor: '#EFE5CE' },
  hmg: { color: '#B89455', lightColor: '#B89455', glowColor: '#B89455', sparkColor: '#EFE5CE' },
  rifle: { color: '#B89455', lightColor: '#B89455', glowColor: '#B89455', sparkColor: '#EFE5CE' },
  sniper: {
    color: '#EFE5CE',
    lightColor: '#EFE5CE',
    glowColor: '#B89455',
    sparkColor: '#EFE5CE',
    smokeColor: '#8C6C38',
  },
};

const INK = [0x2b, 0x24, 0x1e];
const PARCHMENT = [0xef, 0xe5, 0xce];
const BRASS = [0xb8, 0x94, 0x55];
const RED = [0xa6, 0x3a, 0x32];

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

let comicFlashTextureCache = null;
// One cached sprite per pose, shared by the view gun and every knight.
// [teeth, lateral jets, satellite bursts, stretch, angular bias]
const cuts = {
  pistol: [5, 0, 2, 1, 0.28],
  smg: [7, 3, 3, 0.89, 0.1],
  shotgun: [11, 2, 6, 1.22, 0.35],
  hmg: [9, 4, 4, 1, 0],
  rifle: [8, 2, 3, 1.18, 0.12],
  sniper: [6, 2, 2, 1.55, 0],
};
const sheets = new Map();
export function burstFrames(weapon) {
  const type = normalizeWeaponType(weapon);
  if (sheets.has(type)) return sheets.get(type);
  const [teeth, jets, plumes, stretch, bias] = cuts[type];
  const frames = [0, 1, 2].map((stage) => {
    const size = 160;
    const pixels = new Uint8Array(size * size * 4);
    const paint = (x, y, band) => {
      if (x < 0 || x >= size || y < 0 || y >= size) return;
      const i = (y * size + x) * 4;
      if (pixels[i + 1] >= band[1]) return;
      pixels.set(band, i);
    };
    const ink = [79, 31, 18, 240],
      rim = [245, 74, 16, 255],
      amber = [255, 161, 27, 255];
    const gold = [255, 224, 75, 255],
      core = [255, 252, 211, 255];
    function star(cx, cy, r, n, angle, aspect) {
      const reach = Math.ceil(r * Math.max(aspect, 1));
      for (let j = -reach; j <= reach; j++)
        for (let i = -reach; i <= reach; i++) {
          const a = Math.atan2(j, i / aspect) - angle;
          const tooth = 1 - Math.abs(Math.sin(a * n * 0.5));
          const d = Math.hypot(i / aspect, j);
          const edge = r * (0.3 + (0.55 + 0.14 * Math.cos(3 * a)) * tooth * tooth);
          if (d > edge + 1.3) continue;
          const u = d / edge;
          paint(cx + i, cy + j, u > 1 ? ink : u > 0.87 ? rim : u > 0.68 ? amber : u > 0.45 ? gold : core);
        }
    }
    const c = size / 2;
    const radius = [51, 63, 31][stage];
    star(c, c, radius, teeth, bias + stage * 0.11, Math.min(stretch, 1.19));
    for (let i = 0; i < plumes; i++) {
      const a = bias + (i * 2 * Math.PI) / plumes + 0.32;
      const d = [21, 37, 55][stage] + (i % 2) * 5;
      star(
        c + Math.round(Math.cos(a) * d),
        c + Math.round((Math.sin(a) * d) / stretch),
        [14, 24, 12][stage] + (i % 2) * 4,
        4 + (i % 3),
        a,
        1,
      );
    }
    // Muzzle-brake jets, then separate tapered streaks outside the core.
    for (let i = 0; i < jets + teeth; i++) {
      const jet = i < jets;
      const a = jet ? (2 * Math.PI * i) / jets + bias : i * 2.4 + bias + 0.17 * stage;
      const start = jet ? 8 : 40 + stage * 6 + (i % 4) * 3;
      const end = jet ? 76 : start + 8 + (i % 3) * 4;
      for (let t = start; t < end; t++) {
        const width = ((jet ? 6 : 2) * (end - t)) / (end - start);
        for (let s = -width; s <= width; s += 0.5) {
          paint(
            c + Math.round(Math.cos(a) * t - Math.sin(a) * s),
            c + Math.round(Math.sin(a) * t + Math.cos(a) * s),
            Math.abs(s) > width * 0.65 ? rim : jet ? core : gold,
          );
        }
      }
    }
    const tex = new THREE.DataTexture(pixels, size, size);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  });
  sheets.set(type, frames);
  return frames;
}

/**
 * Hand-drawn comic starburst texture (DataTexture, no canvas dependency):
 * ink contour + radial ink creases + halftone dots on the red outer burst,
 * brass middle burst and parchment core.
 */
export function getComicFlashTexture() {
  if (comicFlashTextureCache) return comicFlashTextureCache;
  const size = 160;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const r = Math.hypot(u * 1.05, v * 1.18);
      const a = Math.atan2(v, u);
      const lobes =
        0.54 + 0.4 * Math.pow(Math.abs(Math.cos(a * 3.5 + 0.25)), 2.2) + 0.05 * Math.cos(a * 7.0 + 0.7);
      const R = 0.78 * lobes + 0.07;
      let color = null;
      if (r <= R) {
        if (r > R - 0.055) {
          color = INK;
        } else if (r > R * 0.58) {
          const spoke = Math.abs(Math.sin(a * 4.0 + 0.35)) < 0.085;
          const dot =
            Math.floor((u + 1) * 11) % 2 === 0 && Math.floor((v + 1) * 11) % 2 === 0 && r > R * 0.76;
          color = spoke || dot ? INK : RED;
        } else if (r > R * 0.58 - 0.042) {
          color = INK;
        } else if (r > R * 0.34) {
          color = BRASS;
        } else if (r > R * 0.34 - 0.038) {
          color = INK;
        } else {
          color = PARCHMENT;
        }
      }
      const i = (y * size + x) * 4;
      if (color) {
        data[i] = color[0];
        data[i + 1] = color[1];
        data[i + 2] = color[2];
        data[i + 3] = 255;
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  comicFlashTextureCache = tex;
  return tex;
}

/**
 * Creates one reusable muzzle flash instance.
 * Hierarchy kept stable for callers/tests: group.children[0] is offsetGroup,
 * offsetGroup.children[0] is meshRoot (the Sprite parent).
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

  const offsetGroup = new THREE.Group();
  group.add(offsetGroup);
  const meshRoot = new THREE.Group();
  offsetGroup.add(meshRoot);

  const frames = options.gold ? burstFrames(type) : null;
  const material = new THREE.SpriteMaterial({
    map: frames ? frames[0] : getComicFlashTexture(),
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(0, 0, -0.08);
  sprite.renderOrder = renderOrder;
  meshRoot.add(sprite);

  let light = null;
  if (withLight) {
    light = new THREE.PointLight(cfg.lightColor, 0, cfg.lightDistance, 2);
    light.position.set(0, 0.02, -0.12);
    light.visible = false;
    group.add(light);
  }

  let remaining = 0;
  let activeDuration = cfg.duration;
  let activeADS = false;
  let peakLight = 0;
  const peakScale = new THREE.Vector3(1, 1, 1);

  function trigger(isADS = false, triggerOpts = {}) {
    activeADS = Boolean(isADS);
    activeDuration = Math.max(0.02, activeADS ? cfg.adsDuration : cfg.duration);
    if (frames && !activeADS) activeDuration *= type === 'smg' ? 1.45 : 1.65;
    remaining = activeDuration;

    const randScale = cfg.scaleMin + Math.random() * (cfg.scaleMax - cfg.scaleMin);
    let sx = cfg.baseScale[0] * randScale;
    let sy = cfg.baseScale[1] * randScale;
    let hideFxForScope = false;

    if (activeADS) {
      offsetGroup.position.set(0, 0, -cfg.adsZPush);
      sx *= cfg.adsScale * 0.84;
      sy *= cfg.adsScale * 0.84;
      if (type === 'sniper') {
        const scopeIn = triggerOpts.scopeIn !== false;
        if (scopeIn) {
          meshRoot.visible = false;
          hideFxForScope = true;
          if (onScopeFlash) onScopeFlash({ color: cfg.color, duration: activeDuration });
        } else {
          meshRoot.visible = true;
        }
        meshRoot.rotation.z = 0;
      } else {
        meshRoot.visible = true;
        meshRoot.rotation.z = (Math.random() - 0.5) * 0.55;
      }
    } else {
      offsetGroup.position.set(0, 0, 0);
      meshRoot.visible = true;
      meshRoot.rotation.z = type === 'sniper' ? (Math.random() - 0.5) * 0.3 : Math.random() * Math.PI * 2;
    }

    if (frames) {
      material.map = frames[0];
      const directional = type === 'sniper' || type === 'shotgun';
      material.rotation = (Math.random() - 0.5) * (directional ? 0.22 : 1.7);
      material.color.setRGB(1.48, 1.19, 1);
      const scale = activeADS ? 0.78 : type === 'shotgun' ? 1.22 : 1.13;
      sx *= scale;
      sy *= scale;
    }
    peakScale.set(sx, sy, 1);
    meshRoot.scale.copy(peakScale);
    material.opacity = 1;

    peakLight = cfg.lightIntensity * (activeADS ? cfg.adsLightMult : 1);
    if (light) {
      light.intensity = peakLight;
      light.distance = cfg.lightDistance;
      light.color.set(cfg.lightColor);
      light.position.set((Math.random() - 0.5) * 0.04, 0.02, -0.12 - Math.random() * 0.03);
      light.visible = !hideFxForScope;
    }
    group.visible = !hideFxForScope || peakLight > 0;
    if (hideFxForScope) group.visible = true;
  }

  function update(dt) {
    if (remaining <= 0) {
      if (group.visible) {
        group.visible = false;
        meshRoot.visible = false;
        if (light) {
          light.intensity = 0;
          light.visible = false;
        }
      }
      return;
    }
    remaining = Math.max(0, remaining - dt);
    const t = remaining / Math.max(0.0001, activeDuration);
    if (light) light.intensity = peakLight * t;
    if (remaining <= 0) {
      group.visible = false;
      meshRoot.visible = false;
      if (light) {
        light.intensity = 0;
        light.visible = false;
      }
      return;
    }
    if (meshRoot.visible) {
      if (frames) material.map = frames[t > 0.78 ? 0 : t > 0.38 ? 1 : 2];
      // The diminishing core leaves the outlying sparks visible for one beat.
      const pop = frames ? (t > 0.78 ? 0.91 : t > 0.38 ? 1.08 : 1.18) : 0.86 + 0.3 * (1 - Math.pow(t, 0.45));
      meshRoot.scale.set(peakScale.x * pop, peakScale.y * pop, 1);
      material.opacity = Math.min(1, Math.pow(t, 0.55) * 1.3);
    }
    group.visible = true;
  }

  function dispose() {
    material.dispose();
    if (light) light.dispose?.();
  }

  return { group, light, trigger, update, dispose };
}
