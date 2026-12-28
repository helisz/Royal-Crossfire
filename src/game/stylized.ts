import * as THREE from 'three';

/**
 * Shared art-direction helpers for the "Illustrated Arcade" stylized look:
 * - MeshToonMaterial with a 4-band occlusion ramp (replaces expensive PBR/HDRI shading)
 * - hand-painted albedo-driven shading, keeping baked vertex AO / team recolour maps
 * - cheap Fresnel rim injection for weapons and characters
 */

let gradientTex: THREE.DataTexture | null = null;

/** 3-band nearest toon ramp (shadow -> mid -> light) shared by every stylized material. */
export function toonGradientMap(): THREE.DataTexture {
  if (gradientTex) return gradientTex;
  const steps = [0.42, 0.74, 1.0];
  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    const v = Math.round(steps[i] * 255);
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  gradientTex = tex;
  return tex;
}

const convertedCache = new WeakMap<THREE.Material, THREE.Material>();

/**
 * Convert a PBR material into a toon material, preserving base colour map, emissive
 * maps, team colour, vertex colours, transparency and sidedness. Normal/ORM maps are
 * dropped deliberately: hand-painted colour + banded lighting is both cheaper and
 * more coherent for the Illustrated Arcade style.
 */
export function toToonMaterial(source: THREE.Material): THREE.Material {
  const pbr = source as THREE.MeshStandardMaterial;
  if (!pbr || !pbr.isMeshStandardMaterial) return source;
  const cached = convertedCache.get(source);
  if (cached) return cached;

  const toon = new THREE.MeshToonMaterial({
    name: pbr.name,
    color: pbr.color ? pbr.color.clone() : new THREE.Color(1, 1, 1),
    map: pbr.map ?? null,
    gradientMap: toonGradientMap(),
    emissive: pbr.emissive ? pbr.emissive.clone() : new THREE.Color(0, 0, 0),
    emissiveMap: pbr.emissiveMap ?? null,
    emissiveIntensity: pbr.emissiveIntensity ?? 1,
    transparent: pbr.transparent,
    opacity: pbr.opacity,
    alphaTest: pbr.alphaTest,
    alphaHash: pbr.alphaHash,
    side: pbr.side,
    vertexColors: pbr.vertexColors,
    depthWrite: pbr.depthWrite,
    depthTest: pbr.depthTest,
    blending: pbr.blending,
    fog: pbr.fog,
    toneMapped: pbr.toneMapped,
  });
  toon.userData = { ...pbr.userData };
  convertedCache.set(source, toon);
  return toon;
}

/** Shared view-space sun/environment uniforms driving first-person weapon lighting. */
export const WEAPON_SUN_UNIFORMS = {
  uSunViewDir: { value: new THREE.Vector3(0.4, 0.7, 0.55).normalize() },
  uSunColor: { value: new THREE.Color('#ffe9c8') },
  uSkyColor: { value: new THREE.Color('#bfd6ec') },
  uGroundColor: { value: new THREE.Color('#475664') },
  uSunStrength: { value: 1 },
  uEnvStrength: { value: 0.9 },
  uShadowStrength: { value: 0.55 },
};

export interface StylizeOptions {
  /** Optional warm Fresnel rim + colour punch applied to converted materials (weapons etc.). */
  rim?: { color: string; strength: number; key?: string; saturation?: number; contrast?: number; sunlit?: boolean };
  skip?: (mesh: THREE.Mesh) => boolean;
}

/** Convert every PBR mesh under root (geometry references are untouched). */
export function stylizeObject(root: THREE.Object3D, opts: StylizeOptions = {}): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (opts.skip?.(mesh)) return;
    const convert = (mat: THREE.Material) => {
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return mat;
      const toon = toToonMaterial(mat) as THREE.MeshToonMaterial;
      if (opts.rim && toon.isMeshToonMaterial) {
        applyToonRim(
          toon,
          opts.rim.color,
          opts.rim.strength,
          opts.rim.key ?? 'default',
          opts.rim.saturation ?? 1.2,
          opts.rim.contrast ?? 1.06,
          opts.rim.sunlit ?? false,
        );
      }
      return toon;
    };
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(convert);
    } else if (mesh.material) {
      mesh.material = convert(mesh.material);
    }
  });
}

/** Add a cheap additive Fresnel rim to a MeshToonMaterial via shader injection. */
export function applyToonRim(
  mat: THREE.MeshToonMaterial,
  color: string | THREE.Color,
  strength: number,
  key = 'default',
  saturation = 1.18,
  contrast = 1.05,
  sunlit = false,
): void {
  const rimColor = color instanceof THREE.Color ? color.clone() : new THREE.Color(color);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uToonRimColor = { value: rimColor };
    shader.uniforms.uToonRimStrength = { value: strength };
    shader.uniforms.uToonSat = { value: saturation };
    shader.uniforms.uToonContrast = { value: contrast };
    if (sunlit) {
      shader.uniforms.uSunViewDir = WEAPON_SUN_UNIFORMS.uSunViewDir;
      shader.uniforms.uSunColor = WEAPON_SUN_UNIFORMS.uSunColor;
      shader.uniforms.uSkyColor = WEAPON_SUN_UNIFORMS.uSkyColor;
      shader.uniforms.uGroundColor = WEAPON_SUN_UNIFORMS.uGroundColor;
      shader.uniforms.uSunStrength = WEAPON_SUN_UNIFORMS.uSunStrength;
      shader.uniforms.uEnvStrength = WEAPON_SUN_UNIFORMS.uEnvStrength;
      shader.uniforms.uShadowStrength = WEAPON_SUN_UNIFORMS.uShadowStrength;
    }
    const sunDecls = sunlit
      ? 'uniform vec3 uSunViewDir;\nuniform vec3 uSunColor;\nuniform vec3 uSkyColor;\nuniform vec3 uGroundColor;\nuniform float uSunStrength;\nuniform float uEnvStrength;\nuniform float uShadowStrength;\n'
      : '';
    const sunShading = sunlit
      ? `
         vec3 sunN = normalize(normal);
         vec3 sunV = normalize(vViewPosition);
         vec3 sunL = normalize(uSunViewDir);
         float sunNdotL = dot(sunN, sunL);
         float sunFront = smoothstep(-0.35, 0.65, sunNdotL);
         float sunLit = smoothstep(-0.15, 0.85, sunNdotL);
         float sunSpec = pow(max(dot(reflect(-sunL, sunN), sunV), 0.0), 28.0);
         float sunFresnel = pow(1.0 - clamp(dot(sunN, sunV), 0.0, 1.0), 2.4);
         // Multiplicative directional shading keeps the painted albedo hue; sun side is
         // brighter/warmer and the shadow side darkens instead of adding white wash.
         float sunShade = mix(1.0 - 0.36 * uShadowStrength, 1.04, sunFront);
         float groundShade = smoothstep(0.15, -0.7, sunN.y);
         outgoingLight *= sunShade * mix(1.0, 0.84, groundShade * 0.55);
         outgoingLight *= mix(vec3(1.0), uSunColor, (0.10 + 0.10 * sunLit) * clamp(uSunStrength, 0.0, 1.6));
         outgoingLight += uSunColor * sunSpec * 0.16 * uSunStrength;
         outgoingLight += uToonRimColor * sunFresnel * (0.08 + 0.08 * sunLit) * uSunStrength;`
      : '';
    shader.fragmentShader =
      'uniform vec3 uToonRimColor;\nuniform float uToonRimStrength;\nuniform float uToonSat;\nuniform float uToonContrast;\n' +
      sunDecls +
      shader.fragmentShader.replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
         float toonRimNdv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
         float toonRim = pow(1.0 - toonRimNdv, 2.1);
         float toonLuma = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
         outgoingLight = mix(vec3(toonLuma), outgoingLight, uToonSat);
         outgoingLight = max((outgoingLight - 0.16) * uToonContrast + 0.16, 0.0);
         outgoingLight += uToonRimColor * toonRim * uToonRimStrength;${sunShading}
         ${key === 'engraved' ? `
         // Preserve the baked colour separation of the receiver, brass fittings and steel.
         float warm = smoothstep(.035,.26,diffuseColor.r-diffuseColor.b);
         float sheen = abs(dot(sunN,normalize(vec3(.14,.81,.53))));
         float glint = smoothstep(.78,.83,sheen) * (1. - smoothstep(.91,.945,sheen));
         vec3 alloy = mix(vec3(.66,.76,.91),vec3(1.,.81,.47),warm);
         outgoingLight *= mix(vec3(.55,.59,.69),vec3(.78,.82,.56),warm);
         outgoingLight += alloy * (.34*glint + .54*sunSpec);
         outgoingLight *= .56 + .44*smoothstep(.04,.22,toonRimNdv);` : ''}`,
      );
  };
  mat.customProgramCacheKey = () =>
    `illustrated-toon-rim-${key}-${strength.toFixed(2)}-${saturation.toFixed(2)}-${contrast.toFixed(2)}-${rimColor.getHexString()}-${sunlit ? 'sun' : 'plain'}`;
  mat.needsUpdate = true;
}
