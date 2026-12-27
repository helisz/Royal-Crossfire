import * as THREE from 'three';

/**
 * Clone every mesh material under root while keeping geometry and texture maps shared.
 * GLB templates share materials across clones; without this, the first context that
 * stylizes a weapon (e.g. a bot's third-person gun) locks the toon shader for the
 * first-person viewmodel too, losing its sunlit shading.
 */
export function cloneMeshMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((mat) => mat.clone());
    } else {
      mesh.material = mesh.material.clone();
    }
  });
}
