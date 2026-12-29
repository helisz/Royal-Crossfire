import * as THREE from 'three';

/** World XZ span covered by public/maps/de_dust2_light.png ([-48,+48] x [-56,+56]). */
export const DUST2_LIGHT_SPAN_X = 96.0;
export const DUST2_LIGHT_SPAN_Z = 112.0;

let cachedLight: Promise<THREE.Texture> | undefined;

/**
 * Loads the baked RGB sunlight/AO map for Classic Dust II.
 * R = direct sun visibility from (+28, +34, +18), G = diffuse sky AO, B = contact AO.
 */
export function loadDust2Light(): Promise<THREE.Texture> {
  return (cachedLight ??= new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}maps/de_dust2_light.png`)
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

export function createDust2LightPlaceholder(): THREE.DataTexture {
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  return white;
}

export type Dust2ShaderKind = 'floor' | 'wall' | 'wood';

/**
 * Applies DE_CASTLE-aligned Ligne Claire desert sandstone stylization:
 * - floor: baked golden desert sun (R), cool desert shadow, sky AO (G), contact AO (B)
 * - wall: warm ochre plaster/sandstone tonal variation + subtle lower sand drift darkening
 * - wood: subtle warm oak plank grain modulation
 */
export function paintDust2Material(
  mat: THREE.MeshToonMaterial,
  kind: Dust2ShaderKind,
  atlas: THREE.Texture,
): void {
  mat.onBeforeCompile = (shader) => {
    if (kind === 'floor') shader.uniforms.uDust2Light = { value: atlas };

    shader.vertexShader =
      'varying vec3 vD2Pos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vD2Pos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      );

    const fragPatch =
      kind === 'floor'
        ? `
          vec2 d2Uv = vec2(vD2Pos.x / ${DUST2_LIGHT_SPAN_X.toFixed(1)} + 0.5, vD2Pos.z / ${DUST2_LIGHT_SPAN_Z.toFixed(1)} + 0.5);
          vec3 d2Wash = texture2D(uDust2Light, clamp(d2Uv, 0.002, 0.998)).rgb;
          vec3 d2Shade = mix(vec3(0.55, 0.62, 0.78), vec3(1.08, 1.03, 0.94), d2Wash.r);
          d2Shade *= mix(vec3(0.60, 0.66, 0.74), vec3(1.0), d2Wash.g) * (0.44 + 0.56 * d2Wash.b);
          diffuseColor.rgb *= d2Shade;
        `
        : kind === 'wall'
          ? `
          float d2Stain = 0.5 + 0.25 * sin(dot(vD2Pos, vec3(0.45, 0.65, 0.55))) + 0.25 * sin(dot(vD2Pos, vec3(1.5, -1.1, 0.9)));
          diffuseColor.rgb *= mix(vec3(0.92, 0.94, 0.99), vec3(1.07, 1.03, 0.95), d2Stain);
        `
          : `
          float d2Grain = 0.94 + 0.06 * sin(vD2Pos.y * 12.0 + vD2Pos.x * 2.2 + vD2Pos.z * 2.2);
          diffuseColor.rgb *= d2Grain;
        `;

    shader.fragmentShader =
      'varying vec3 vD2Pos; uniform sampler2D uDust2Light;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + fragPatch);
  };
  mat.customProgramCacheKey = () => `dust2-${kind}`;
}
