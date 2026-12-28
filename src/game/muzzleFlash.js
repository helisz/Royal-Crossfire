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
  sniper: { color: '#EFE5CE', lightColor: '#EFE5CE', glowColor: '#B89455', sparkColor: '#EFE5CE', smokeColor: '#8C6C38' },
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
let goldFlash;

/** Layered flame, tapered rays and the amber envelope share one sprite draw. */
export function getGoldFlash() {
  if (goldFlash) return goldFlash;
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let i=0; i<size*size; i++) {
    const x = (i%size+.5)/64-1, y = (Math.floor(i/size)+.5)/64-1;
    const a = Math.atan2(y,x), r = Math.hypot(x,y);
    const rays = .29 + (.48+.15*Math.cos(a*3))*Math.pow(1-Math.abs(Math.sin(a*5)),2);
    const hot = r<rays*.72;
    const orange = r<rays;
    pixels.set([255,hot?245:orange?183:124,hot?172:orange?52:21,
      hot?255:orange?247:Math.round(180*Math.max(0,1-r)**2)],4*i);
  }
  const tex = new THREE.DataTexture(pixels,size,size);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.magFilter=tex.minFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  goldFlash=tex;
  return tex;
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
        0.54 +
        0.4 * Math.pow(Math.abs(Math.cos(a * 3.5 + 0.25)), 2.2) +
        0.05 * Math.cos(a * 7.0 + 0.7);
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

  const material = new THREE.SpriteMaterial({
    map: options.gold ? getGoldFlash() : getComicFlashTexture(),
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

    if (options.gold) {
      material.rotation = Math.random() * Math.PI;
      material.color.setRGB(2.3,1.7,1.1);
      sx *= .84;
      sy *= .84;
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
      // brief comic pop: expands slightly while fading
      const pop = 0.86 + 0.3 * (1 - Math.pow(t, 0.45));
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
