import * as THREE from 'three';

/**
 * Inverted-hull ink outlines for the illustrated (Ligne Claire / picture-book) look.
 * - Back-face hull extruded along the view-space normal with distance-compensated
 *   thickness, so far silhouettes keep a crisp ~1-2px sepia line instead of a black blob.
 * - Works for static merged world meshes and skinned knights/zombies (shares skeleton,
 *   geometry and materials with the source mesh, so memory cost is near zero).
 * - Outline meshes carry userData.isInkOutline so the game can toggle them per quality tier.
 */

export interface InkOutlineOptions {
  /** View-space thickness per metre of camera distance (roughly constant px width). */
  width?: number;
  /** Maximum view-space extrusion in metres (clamps very distant outlines). */
  maxWidth?: number;
  color?: string;
  minRadius?: number;
  /** Parent the hull to a moving rigid part, including its visibility. */
  followMesh?: boolean;
  skip?: (mesh: THREE.Mesh) => boolean;
  visible?: boolean;
}

const outlineMaterialCache = new Map<string, THREE.MeshBasicMaterial>();

function createOutlineMaterial(width: number, maxWidth: number, color: string): THREE.MeshBasicMaterial {
  const key = `${width.toFixed(5)}:${maxWidth.toFixed(4)}:${color}`;
  const cached = outlineMaterialCache.get(key);
  if (cached) return cached;
  const material = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
    fog: true,
    toneMapped: false,
    depthTest: true,
    depthWrite: true,
    transparent: false,
  });
  material.name = `ink-outline-${key}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uInkWidth = { value: width };
    shader.uniforms.uInkMaxWidth = { value: maxWidth };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uInkWidth;
uniform float uInkMaxWidth;`,
      )
      // Remove three's conditional normal/skinning block: we always need objectNormal,
      // and for skinned meshes skinning_pars_vertex already declares the bone matrices.
      .replace(
        /#if defined \( USE_ENVMAP \) \|\| defined \( USE_SKINNING \)\s*#include <beginnormal_vertex>\s*#include <morphnormal_vertex>\s*#include <skinbase_vertex>\s*#include <skinnormal_vertex>\s*#include <defaultnormal_vertex>\s*#endif/,
        '',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
vec3 inkObjectNormal = normalize( objectNormal );`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
float inkDistance = max( 0.05, -mvPosition.z );
float inkExtrude = min( uInkWidth * inkDistance, uInkMaxWidth );
vec3 inkViewNormal = normalize( normalMatrix * inkObjectNormal );
mvPosition.xyz += inkViewNormal * inkExtrude;
gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  material.customProgramCacheKey = () => `ink-outline-${key}`;
  outlineMaterialCache.set(key, material);
  return material;
}

function copyMeshTransform(dst: THREE.Object3D, src: THREE.Object3D): void {
  dst.position.copy(src.position);
  dst.quaternion.copy(src.quaternion);
  dst.scale.copy(src.scale);
  dst.matrixAutoUpdate = src.matrixAutoUpdate;
  if (!src.matrixAutoUpdate) dst.matrix.copy(src.matrix);
  dst.renderOrder = src.renderOrder;
}

function makeOutlineMesh(
  source: THREE.Mesh,
  material: THREE.MeshBasicMaterial,
  visible: boolean,
  followMesh = false,
): THREE.Mesh | null {
  const parent = source.parent;
  if (!parent) return null;
  let outline: THREE.Mesh;
  if ((source as THREE.SkinnedMesh).isSkinnedMesh) {
    const skinnedSource = source as THREE.SkinnedMesh;
    const skinnedOutline = new THREE.SkinnedMesh(source.geometry, material);
    skinnedOutline.bindMode = skinnedSource.bindMode;
    skinnedOutline.bind(skinnedSource.skeleton, skinnedSource.bindMatrix);
    skinnedOutline.bindMatrix.copy(skinnedSource.bindMatrix);
    skinnedOutline.bindMatrixInverse.copy(skinnedSource.bindMatrixInverse);
    skinnedOutline.frustumCulled = false;
    outline = skinnedOutline;
  } else {
    outline = new THREE.Mesh(source.geometry, material);
    outline.frustumCulled = source.frustumCulled;
  }
  if (!followMesh) copyMeshTransform(outline, source);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.userData.isInkOutline = true;
  outline.userData.collisionType = 'VisualOnly';
  outline.visible = visible;
  (followMesh ? source : parent).add(outline);
  return outline;
}

/** Adds ink outline siblings for every eligible mesh under root. Safe to call repeatedly. */
export function addInkOutlines(root: THREE.Object3D, options: InkOutlineOptions = {}): number {
  const width = options.width ?? 0.0022;
  const maxWidth = options.maxWidth ?? 0.14;
  const color = options.color ?? '#2B241E';
  const visible = options.visible ?? true;
  const material = createOutlineMaterial(width, maxWidth, color);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.isInkOutline) return;
    meshes.push(mesh);
  });
  let added = 0;
  for (const mesh of meshes) {
    if (mesh.userData.hasInkOutline) continue;
    if (!mesh.visible && !options.followMesh) continue;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const mat = rawMat as THREE.Material | undefined;
    if (!mat) continue;
    if ((mat as THREE.Material & { isShaderMaterial?: boolean }).isShaderMaterial) continue;
    const withMap = mat as THREE.Material & { transparent?: boolean; opacity?: number; alphaTest?: number; depthWrite?: boolean };
    if (withMap.transparent || (withMap.opacity ?? 1) < 0.85 || (withMap.alphaTest ?? 0) > 0) continue;
    if (withMap.depthWrite === false) continue;
    if (mesh.renderOrder < 0) continue;
    const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
    if (!geometry) continue;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const bs = geometry.boundingSphere;
    const maxScale = Math.max(Math.abs(mesh.scale.x), Math.abs(mesh.scale.y), Math.abs(mesh.scale.z));
    if (bs && bs.radius * maxScale < (options.minRadius ?? 0.32)) continue;
    if (options.skip?.(mesh)) continue;
    if (makeOutlineMesh(mesh, material, visible, options.followMesh)) {
      mesh.userData.hasInkOutline = true;
      added++;
    }
  }
  return added;
}

/** Toggle every ink outline under root. */
export function setInkOutlinesVisible(root: THREE.Object3D, visible: boolean): void {
  root.traverse((obj) => {
    if (obj.userData.isInkOutline) obj.visible = visible;
  });
}
