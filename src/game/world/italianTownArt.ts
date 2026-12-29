import * as THREE from 'three';

/** Shared shader time uniform advanced by World.update() while Italian Town is active. */
export const townTime = { value: 0 };

/** World XZ span covered by public/maps/italian_town_light.png ([-40,+40] x [-28,+28]). */
export const TOWN_LIGHT_SPAN_X = 80.0;
export const TOWN_LIGHT_SPAN_Z = 56.0;

let cachedLight: Promise<THREE.Texture> | undefined;

/**
 * Loads the baked RGB ground lightmap for Italian Town (Medieval Florence).
 * R = direct sun visibility from (+32, +26, +22), G = diffuse sky AO, B = contact AO.
 * North (-Z) is row 0, West (-X) is column 0 (flipY = false).
 */
export function loadTownLight(): Promise<THREE.Texture> {
  return (cachedLight ??= new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}maps/italian_town_light.png`)
    .then((texture) => {
      texture.flipY = false;
      texture.colorSpace = THREE.NoColorSpace;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy = 2;
      return texture;
    })
    .catch(() => {
      cachedLight = undefined;
      const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      white.needsUpdate = true;
      return white;
    }));
}

/** Synchronous 1x1 white placeholder while the baked RGB lightmap streams in. */
export function createTownLightPlaceholder(): THREE.DataTexture {
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  return white;
}

export type TownShaderKind =
  | 'floor'
  | 'stucco'
  | 'stone'
  | 'terracotta'
  | 'timber'
  | 'water'
  | 'banner'
  | 'foliage';

/**
 * Applies lightweight onBeforeCompile stylization matching DE_CASTLE & Royal Dock:
 * - floor: multiplies baked Tuscan sun (R), diffuse sky AO (G), and contact AO (B)
 * - stucco: warm plaster patina + damp lower-wall grime near street level
 * - stone: Pietra Serena / ashlar stain variation + mossy base darkening
 * - terracotta: subtle warm clay tile mottling across Florentine rooftops
 * - timber: wood grain variation + damp base shadow
 * - water: animated Arno river / Piazza fountain ripples and sunlit glint
 * - banner: gentle wind-rippled guild flags & cloth banners
 * - foliage: Tuscan cypress / olive breeze sway + sunlit crown mottling
 */
export function paintTownMaterial(
  mat: THREE.MeshToonMaterial,
  kind: TownShaderKind,
  lightUniform: { value: THREE.Texture },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTownTime = townTime;
    if (kind === 'floor') shader.uniforms.uTownLight = lightUniform;

    shader.vertexShader =
      'varying vec3 vTownPos; uniform float uTownTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vTownPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        ${
          kind === 'banner'
            ? `
          float bSpan = clamp(1.0 - uv.y, 0.0, 1.0);
          float bWave = bSpan * bSpan * sin(uTownTime * 3.8 - bSpan * 4.2 + vTownPos.x * 0.45 + vTownPos.z * 0.35);
          transformed.x += bWave * 0.14;
          transformed.z += bWave * 0.10;
        `
            : kind === 'foliage'
              ? `
          float fSway = smoothstep(0.6, 4.0, vTownPos.y) * sin(uTownTime * 1.9 + vTownPos.x * 0.6 + vTownPos.z * 0.5);
          transformed.x += fSway * 0.055;
          transformed.z += fSway * 0.035;
        `
              : ''
        }
        `,
      );

    const fragPatch =
      kind === 'floor'
        ? `
          vec2 tUv = vec2(vTownPos.x / ${TOWN_LIGHT_SPAN_X.toFixed(1)} + 0.5, vTownPos.z / ${TOWN_LIGHT_SPAN_Z.toFixed(1)} + 0.5);
          vec3 tWash = texture2D(uTownLight, clamp(tUv, 0.002, 0.998)).rgb;
          vec3 tShade = mix(vec3(0.55, 0.63, 0.78), vec3(1.07, 1.03, 0.96), tWash.r);
          tShade *= mix(vec3(0.62, 0.68, 0.75), vec3(1.0), tWash.g) * (0.42 + 0.58 * tWash.b);
          diffuseColor.rgb *= tShade;
        `
        : kind === 'stucco'
          ? `
          float sPatch = 0.5 + 0.25 * sin(dot(vTownPos, vec3(0.55, 0.72, 0.68))) + 0.25 * sin(dot(vTownPos, vec3(1.85, -1.2, 1.15)));
          float sBase = 1.0 - smoothstep(0.0, 1.15, vTownPos.y + sPatch * 0.35);
          diffuseColor.rgb *= mix(vec3(0.93, 0.94, 0.98), vec3(1.06, 1.02, 0.95), sPatch);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.69, 0.63), sBase * 0.65);
        `
          : kind === 'stone'
            ? `
          float mStain = 0.5 + 0.25 * sin(dot(vTownPos, vec3(0.82, 1.05, 1.28))) + 0.25 * sin(dot(vTownPos, vec3(2.45, -1.65, 0.85)));
          float mBase = 1.0 - smoothstep(0.0, 1.35, vTownPos.y + mStain * 0.42);
          diffuseColor.rgb *= mix(vec3(0.92, 0.95, 1.03), vec3(1.07, 1.04, 0.96), mStain);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.54, 0.63, 0.56), mBase * 0.78);
        `
            : kind === 'terracotta'
              ? `
          float rTile = 0.5 + 0.3 * sin(vTownPos.x * 2.1 + vTownPos.z * 1.4) + 0.2 * sin(vTownPos.x * -1.3 + vTownPos.z * 2.8);
          diffuseColor.rgb *= mix(vec3(0.88, 0.84, 0.82), vec3(1.10, 1.04, 0.96), rTile);
        `
              : kind === 'timber'
                ? `
          float wBase = 1.0 - smoothstep(0.0, 0.85, vTownPos.y);
          float wGrain = 0.94 + 0.06 * sin(vTownPos.y * 13.0 + vTownPos.x * 2.4 + vTownPos.z * 2.4);
          diffuseColor.rgb *= wGrain * mix(vec3(1.0), vec3(0.64, 0.60, 0.56), wBase);
        `
                : kind === 'water'
                  ? `
          vec2 wp = vTownPos.xz * 0.16;
          float wA = sin(wp.x * 2.6 + wp.y * 1.15 + uTownTime * 1.7);
          float wB = sin(wp.x * -1.4 + wp.y * 2.8 - uTownTime * 1.3);
          float crest = smoothstep(1.22, 1.85, wA + wB);
          float shore = 1.0 - smoothstep(0.5, 4.2, max(max(0.0, -36.0 - vTownPos.x), max(0.0, vTownPos.z - 24.0)));
          float inRiver = step(0.1, max(-36.0 - vTownPos.x, vTownPos.z - 24.0));
          diffuseColor.rgb = mix(vec3(0.13, 0.33, 0.38), vec3(0.22, 0.46, 0.49), 0.5 + 0.3 * wA);
          diffuseColor.rgb += vec3(0.36, 0.38, 0.33) * crest * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.80), inRiver * shore * (0.35 + 0.28 * sin(uTownTime * 2.2 + wp.x * 3.0)));
        `
                  : kind === 'foliage'
                    ? `
          float lVar = 0.5 + 0.5 * sin(vTownPos.x * 2.7 + vTownPos.y * 1.9 + vTownPos.z * 2.3);
          diffuseColor.rgb *= mix(vec3(0.82, 0.88, 0.80), vec3(1.12, 1.08, 0.92), lVar);
        `
                    : '';

    shader.fragmentShader =
      'varying vec3 vTownPos; uniform float uTownTime; uniform sampler2D uTownLight;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + fragPatch);
  };
  mat.customProgramCacheKey = () => `florence-town-${kind}`;
}
