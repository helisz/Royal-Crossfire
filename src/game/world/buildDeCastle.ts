import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { stylizeObject } from '../stylized';
import { addInkOutlines } from '../inkOutline';

/** Two texture-budget variants of the DE_CASTLE GLB (same geometry/layout, different texture res + foliage LOD). */
export type CastleVariant = 'mobile' | 'desktop';

const CASTLE_URLS: Record<CastleVariant, string> = {
  mobile: 'maps/de_castle_mobile.glb',
  desktop: 'maps/de_castle.glb',
};

const gltfCache = new Map<CastleVariant, Promise<GLTF>>();
const loadedGltf = new Map<CastleVariant, GLTF>();

/**
 * Asset variant selection. Old logic forced every touch device (even a flagship tablet
 * running at 63 FPS) onto the 5MB / 512px mobile GLB, which looked blurry on big screens.
 * Now: high tier always gets desktop; high-end touch devices get desktop even on auto/low;
 * low-end phones keep the mobile GLB.
 */
export function castleVariantFor(
  tier: 'high' | 'balanced' | 'low',
  touchMode: boolean,
  highEndTouch = false,
): CastleVariant {
  if (tier === 'high') return 'desktop';
  if (tier === 'low') return highEndTouch ? 'desktop' : 'mobile';
  return !touchMode || highEndTouch ? 'desktop' : 'mobile';
}

/**
 * Preload the castle GLB into memory (deduped). Called from Game.prepareMap behind the
 * loading curtain before the synchronous World constructor instantiates the map.
 */
export function preloadCastleGltf(variant: CastleVariant): Promise<GLTF> {
  const cached = gltfCache.get(variant);
  if (cached) return cached;
  const url = `${import.meta.env.BASE_URL}${CASTLE_URLS[variant]}`;
  const promise = new GLTFLoader()
    .loadAsync(url)
    .then((gltf) => {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) mesh.geometry.userData.shared = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            mat.userData.authoredCastle = true;
          }
        }
      });
      // Illustrated Arcade style: convert all castle PBR materials to hand-painted toon
      // shading (base map + vertex AO + toon ramp); drop HDRI/normal/ORM sampling cost.
      stylizeObject(gltf.scene);
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const toon = mat as THREE.MeshToonMaterial;
          if (toon.isMeshToonMaterial) {
            if (mesh.geometry?.hasAttribute('color')) toon.vertexColors = true;
            toon.shadowSide = THREE.FrontSide;
            // Illustrated parchment grade: desaturate the authored grey PBR stone a little,
            // lift the shadows and push it toward warm sandstone/cream before lighting.
            if (!toon.userData.inkGraded) {
              toon.userData.inkGraded = true;
              toon.color.multiply(new THREE.Color().setRGB(1.0, 1.0, 0.98));
              toon.onBeforeCompile = (shader) => {
                shader.fragmentShader = shader.fragmentShader.replace(
                  '#include <map_fragment>',
                  `#include <map_fragment>
                  float inkGradeLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
                  diffuseColor.rgb = mix( vec3( inkGradeLuma ), diffuseColor.rgb, 0.95 );
                  diffuseColor.rgb = diffuseColor.rgb * vec3( 1.06, 1.025, 0.965 ) + vec3( 0.012, 0.01, 0.006 );`,
                );
              };
              toon.customProgramCacheKey = () => 'castle-ink-parchment-grade';
            }
            toon.needsUpdate = true;
          }
        }
      });
      loadedGltf.set(variant, gltf);
      return gltf;
    });
  promise.catch(() => {
    gltfCache.delete(variant);
  });
  gltfCache.set(variant, promise);
  return promise;
}

export function getLoadedCastleGltf(variant: CastleVariant): GLTF | null {
  return loadedGltf.get(variant) ?? null;
}

/** True once the GLB for that variant is in memory. */
export function isCastleGltfLoaded(variant: CastleVariant): boolean {
  return loadedGltf.has(variant);
}

/**
 * Clone the cached GLB scene into the World scene. Returns false if the GLB has not been
 * preloaded yet (the World still gets colliders/nav/lights so headless tests keep working).
 */
export function addCastleVisuals(scene: THREE.Scene, variant: CastleVariant): boolean {
  const gltf = getLoadedCastleGltf(variant);
  if (!gltf) return false;
  const root = gltf.scene.clone(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // de-castle enables real shadows even on touch Low (castle-only budget), so the map
    // geometry must cast; emissive flames/windows and water are skipped to save shadow fill.
    mesh.castShadow = !/(flame|forge_glow|rose_window|stained_glass|water_dark)/.test(mesh.name);
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const sm = mat as THREE.MeshToonMaterial;
      if (sm && sm.isMeshToonMaterial && mesh.geometry?.hasAttribute('color') && !sm.vertexColors) {
        sm.vertexColors = true;
        sm.needsUpdate = true;
      }
    }
    // Debug wireframes / minimap data come from the generated collider layer, not the GLB meshes.
    mesh.userData.collisionType = 'VisualOnly';
  });
  // Hand-drawn sepia ink contour pass for the picture-book castle look. Emissive flames,
  // glass, water, ground planes and foliage keep their clean silhouettes; architecture,
  // crates, barrels, ironwork and cloth get the ink outline.
  addInkOutlines(root, {
    width: 0.003,
    maxWidth: 0.17,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return !/DE_(stone|wood|iron|gold|roof|bark|cloth|straw|coal)/.test(ident);
    },
  });
  scene.add(root);
  return true;
}
