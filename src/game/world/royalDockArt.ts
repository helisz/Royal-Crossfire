import * as THREE from 'three';

/** Shared shader time uniform advanced by World.update() while Royal Dock is active. */
export const dockTime = { value: 0 };

let cachedLight: Promise<THREE.Texture> | undefined;

/**
 * Loads the baked RGB ground lightmap for Royal Dock (48m span covering [-24, +24]).
 * R = direct sun visibility, G = diffuse sky AO, B = short-range contact occlusion.
 */
export function loadDockLight(): Promise<THREE.Texture> {
  return (cachedLight ??= new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}maps/shipment_light.png`)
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

/** Synchronous accessor returning a placeholder 1x1 white texture until the baked PNG loads. */
export function createDockLightPlaceholder(): THREE.DataTexture {
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  return white;
}

export type DockShaderKind = 'floor' | 'masonry' | 'timber' | 'sea' | 'pennant';

/**
 * Applies lightweight onBeforeCompile stylization matching DE_CASTLE:
 * - floor: multiplies baked R/G/B sunlight, sky AO, and contact occlusion
 * - masonry / timber: damp sea-wall base darkening & warm/cool stone stain variation
 * - sea: animated harbor wave ripples and gentle shore glint
 * - pennant: wind-animated banner cloth wave
 */
export function paintDockMaterial(
  mat: THREE.MeshToonMaterial,
  kind: DockShaderKind,
  lightUniform: { value: THREE.Texture },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDockTime = dockTime;
    if (kind === 'floor') shader.uniforms.uDockLight = lightUniform;

    shader.vertexShader =
      'varying vec3 vDockPos; uniform float uDockTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vDockPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        ${
          kind === 'pennant'
            ? `
          float span = max(0.0, uv.x);
          float flap = span * span * sin(uDockTime * 4.2 - span * 3.8 + vDockPos.x * 0.35 + vDockPos.z * 0.35);
          transformed.z += flap * 0.16;
          transformed.y += flap * 0.05;
        `
            : ''
        }
        `,
      );

    const fragPatch =
      kind === 'floor'
        ? `
          vec3 dWash = texture2D(uDockLight, vDockPos.xz / 48.0 + 0.5).rgb;
          vec3 dShade = mix(vec3(0.56, 0.65, 0.78), vec3(1.06, 1.03, 0.97), dWash.r);
          dShade *= mix(vec3(0.62, 0.68, 0.74), vec3(1.0), dWash.g) * (0.42 + 0.58 * dWash.b);
          diffuseColor.rgb *= dShade;
        `
        : kind === 'masonry'
          ? `
          float dStain = 0.5 + 0.25 * sin(dot(vDockPos, vec3(0.78, 1.05, 1.32))) + 0.25 * sin(dot(vDockPos, vec3(2.4, -1.6, 0.9)));
          float dBase = 1.0 - smoothstep(0.0, 1.5, vDockPos.y + dStain * 0.45);
          diffuseColor.rgb *= mix(vec3(0.92, 0.95, 1.02), vec3(1.07, 1.04, 0.96), dStain);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.60, 0.54), dBase);
        `
          : kind === 'timber'
            ? `
          float dBase = 1.0 - smoothstep(0.0, 0.85, vDockPos.y);
          float dGrain = 0.94 + 0.06 * sin(vDockPos.y * 14.0 + vDockPos.x * 2.5 + vDockPos.z * 2.5);
          diffuseColor.rgb *= dGrain * mix(vec3(1.0), vec3(0.62, 0.60, 0.56), dBase);
        `
            : kind === 'sea'
              ? `
          vec2 wp = vDockPos.xz * 0.14;
          float waveA = sin(wp.x * 2.4 + wp.y * 1.1 + uDockTime * 1.6);
          float waveB = sin(wp.x * -1.3 + wp.y * 2.9 - uDockTime * 1.25);
          float crest = smoothstep(1.25, 1.85, waveA + waveB);
          float nearWall = 1.0 - smoothstep(23.2, 27.5, max(abs(vDockPos.x), abs(vDockPos.z)));
          diffuseColor.rgb = mix(vec3(0.11, 0.27, 0.34), vec3(0.18, 0.38, 0.44), 0.5 + 0.3 * waveA);
          diffuseColor.rgb += vec3(0.32, 0.36, 0.34) * crest * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.80, 0.78), nearWall * (0.4 + 0.35 * sin(uDockTime * 2.4 + wp.x * 3.0)));
        `
              : '';

    shader.fragmentShader =
      'varying vec3 vDockPos; uniform float uDockTime; uniform sampler2D uDockLight;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + fragPatch);
  };
  mat.customProgramCacheKey = () => `royal-dock-${kind}`;
}
