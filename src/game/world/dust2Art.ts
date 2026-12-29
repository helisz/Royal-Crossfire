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
 * Applies rich 3D pre-baked golden-hour Mediterranean desert shading:
 * - Vertex colors (`COLOR_0`) carry full 3D raytraced sunlight, cool cobalt sky AO,
 *   corner crevice AO, warm sandstone bounce, and B-Tunnel/Underpass lantern pools.
 * - `floor` additionally blends the crisp 512x512 contact-shadow & sun-edge map (`uDust2Light`).
 * - `wall` & `wood` add subtle sunlit micro-relief, warm-vs-cool directional sheen, and base sand drift.
 */
export function paintDust2Material(
  mat: THREE.MeshBasicMaterial | THREE.MeshToonMaterial,
  kind: Dust2ShaderKind,
  atlas: THREE.Texture,
): void {
  mat.onBeforeCompile = (shader) => {
    if (kind === 'floor') shader.uniforms.uDust2Light = { value: atlas };

    shader.vertexShader =
      'varying vec3 vD2Pos;\nvarying vec3 vD2Nrm;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vD2Pos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vD2Nrm = normalize(mat3(modelMatrix) * normal);
        `,
      );

    const fragPatch =
      kind === 'floor'
        ? `
          vec2 d2Uv = vec2(vD2Pos.x / ${DUST2_LIGHT_SPAN_X.toFixed(1)} + 0.5, vD2Pos.z / ${DUST2_LIGHT_SPAN_Z.toFixed(1)} + 0.5);
          vec3 d2Wash = texture2D(uDust2Light, clamp(d2Uv, 0.002, 0.998)).rgb;
          // Crisp high-res floor shadow edge & contact occlusion layered gently over 3D vertex GI
          vec3 d2SunTint = mix(vec3(0.74, 0.80, 0.92), vec3(1.10, 1.05, 0.96), d2Wash.r);
          float d2Contact = 0.68 + 0.32 * d2Wash.b;
          float d2Micro = 0.96 + 0.04 * sin(vD2Pos.x * 3.7 + sin(vD2Pos.z * 2.9));
          diffuseColor.rgb *= d2SunTint * d2Contact * d2Micro;
        `
        : kind === 'wall'
          ? `
          vec3 d2SunDir = normalize(vec3(34.0, 25.0, 22.0));
          float d2Face = dot(normalize(vD2Nrm), d2SunDir) * 0.5 + 0.5;
          float d2Stain = 0.5 + 0.25 * sin(dot(vD2Pos, vec3(0.52, 0.72, 0.61))) + 0.25 * sin(dot(vD2Pos, vec3(1.8, -1.2, 1.1)));
          float d2Drift = 1.0 - smoothstep(0.0, 1.3, vD2Pos.y + d2Stain * 0.35);
          vec3 d2WallTone = mix(vec3(0.88, 0.91, 0.99), vec3(1.10, 1.04, 0.94), d2Face * 0.65 + d2Stain * 0.35);
          diffuseColor.rgb *= d2WallTone * mix(vec3(1.0), vec3(0.84, 0.78, 0.68), d2Drift * 0.45);
        `
          : `
          vec3 d2SunDir = normalize(vec3(34.0, 25.0, 22.0));
          float d2Face = dot(normalize(vD2Nrm), d2SunDir) * 0.5 + 0.5;
          float d2Grain = 0.93 + 0.07 * sin(vD2Pos.y * 14.0 + vD2Pos.x * 2.6 + vD2Pos.z * 2.6);
          diffuseColor.rgb *= d2Grain * mix(vec3(0.88, 0.90, 0.96), vec3(1.09, 1.04, 0.94), d2Face);
        `;

    shader.fragmentShader =
      'varying vec3 vD2Pos;\nvarying vec3 vD2Nrm;\nuniform sampler2D uDust2Light;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + fragPatch);
  };
  mat.customProgramCacheKey = () => `dust2-${kind}`;
}
