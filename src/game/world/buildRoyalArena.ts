import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { addInkOutlines } from '../inkOutline';
import { stylizeObject } from '../stylized';
import {
  ROYAL_ARENA_LIGHT_SPAN_X,
  ROYAL_ARENA_LIGHT_SPAN_Z,
} from './royalArenaData';
import { TriMeshCollider } from './triMeshCollider';

let gltfPromise: Promise<GLTF> | null = null;
let loadedGltf: GLTF | null = null;
let cachedCollider: TriMeshCollider | null = null;
let cachedLight: Promise<THREE.Texture> | undefined;

export function loadRoyalArenaLight(): Promise<THREE.Texture> {
  return (cachedLight ??= new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}maps/royal_arena_light.png`)
    .then((tex) => {
      tex.flipY = false;
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 2;
      return tex;
    })
    .catch(() => {
      cachedLight = undefined;
      const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      white.needsUpdate = true;
      return white;
    }));
}

export function paintRoyalArenaMaterial(
  mat: THREE.MeshToonMaterial,
  kind: 'floor' | 'wall' | 'wood',
  atlas: THREE.Texture,
): void {
  mat.onBeforeCompile = (shader) => {
    if (kind === 'floor') shader.uniforms.uRaLight = { value: atlas };
    shader.vertexShader =
      'varying vec3 vRaPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n',
      );
    const patch =
      kind === 'floor'
        ? `
          vec2 raUv = vec2(vRaPos.x / ${ROYAL_ARENA_LIGHT_SPAN_X.toFixed(1)} + 0.5, vRaPos.z / ${ROYAL_ARENA_LIGHT_SPAN_Z.toFixed(1)} + 0.5);
          vec3 raWash = texture2D(uRaLight, clamp(raUv, 0.002, 0.998)).rgb;
          vec3 raShade = mix(vec3(0.56, 0.64, 0.80), vec3(1.07, 1.03, 0.96), raWash.r);
          raShade *= mix(vec3(0.62, 0.68, 0.75), vec3(1.0), raWash.g) * (0.44 + 0.56 * raWash.b);
          diffuseColor.rgb *= raShade;
        `
        : kind === 'wall'
          ? `
          float raStain = 0.5 + 0.25 * sin(dot(vRaPos, vec3(0.55, 0.72, 0.62))) + 0.25 * sin(dot(vRaPos, vec3(1.7, -1.2, 0.9)));
          float raBase = 1.0 - smoothstep(0.0, 1.1, vRaPos.y + raStain * 0.35);
          diffuseColor.rgb *= mix(vec3(0.92, 0.95, 1.02), vec3(1.07, 1.04, 0.96), raStain);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.60, 0.66, 0.60), raBase * 0.65);
        `
          : `
          float raGrain = 0.94 + 0.06 * sin(vRaPos.y * 13.0 + vRaPos.x * 2.5 + vRaPos.z * 2.5);
          diffuseColor.rgb *= raGrain;
        `;
    shader.fragmentShader =
      'varying vec3 vRaPos; uniform sampler2D uRaLight;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + patch);
  };
  mat.customProgramCacheKey = () => `royal-arena-${kind}`;
}

export function preloadRoyalArenaGltf(): Promise<GLTF> {
  if (gltfPromise) return gltfPromise;
  const url = `${import.meta.env.BASE_URL}maps/royal_arena.glb`;
  gltfPromise = Promise.all([new GLTFLoader().loadAsync(url), loadRoyalArenaLight()])
    .then(([gltf, atlas]) => {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry) mesh.geometry.userData.shared = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) if (mat) mat.userData.authoredCastle = true;
      });
      cachedCollider = new TriMeshCollider(gltf.scene, { cell: 2.0, maxWalkableY: 9.5 });
      stylizeObject(gltf.scene);
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const toon = mat as THREE.MeshToonMaterial;
          if (toon && toon.isMeshToonMaterial && !toon.userData.inkGraded) {
            toon.userData.inkGraded = true;
            toon.shadowSide = THREE.FrontSide;
            toon.side = THREE.DoubleSide;
            const kind = /RA_floor/.test(toon.name)
              ? 'floor'
              : /RA_wood/.test(toon.name)
                ? 'wood'
                : 'wall';
            paintRoyalArenaMaterial(toon, kind, atlas);
            toon.needsUpdate = true;
          }
        }
      });
      loadedGltf = gltf;
      return gltf;
    })
    .catch((err) => {
      gltfPromise = null;
      throw err;
    });
  return gltfPromise;
}

export function getLoadedRoyalArenaGltf(): GLTF | null {
  return loadedGltf;
}

export function getRoyalArenaCollider(): TriMeshCollider | null {
  return cachedCollider;
}

export function addRoyalArenaVisuals(
  scene: THREE.Scene,
  track: <T extends THREE.Material>(mat: T) => T,
): boolean {
  const gltf = getLoadedRoyalArenaGltf();
  if (!gltf) return false;
  const root = gltf.scene.clone(true);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const isFloor = /RA_floor/.test(mesh.name);
    mesh.castShadow = !isFloor;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    mesh.userData.collisionType = 'VisualOnly';
  });

  addInkOutlines(root, {
    width: 0.0016,
    maxWidth: 0.058,
    color: '#2B241E',
    skip: (mesh) => {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const ident = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      return /RA_floor/.test(ident);
    },
  });
  scene.add(root);

  // Outer medieval highland hills surrounding the courtyard arena
  const hillMat = track(new THREE.MeshToonMaterial({ color: '#7a8c58' }));
  const stoneMat = track(new THREE.MeshToonMaterial({ color: '#c8bc9e' }));
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), hillMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.35;
  outer.userData.collisionType = 'VisualOnly';
  scene.add(outer);

  const hills: Array<[number, number, number, number]> = [
    [-72, -78, 48, 22], [18, -86, 56, 25], [82, -62, 50, 21],
    [84, 16, 48, 22], [68, 80, 52, 24], [-22, 86, 54, 23], [-82, 48, 48, 20], [-84, -18, 46, 21],
  ];
  for (const [hx, hz, hr, hh] of hills) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(hr, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), hillMat);
    h.position.set(hx, -2.5, hz);
    h.scale.set(1.2, hh / hr, 0.95);
    h.userData.collisionType = 'VisualOnly';
    scene.add(h);
  }
  for (const [tx, tz] of [[-48, -48], [48, -52], [52, 44], [-46, 52]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(6.5, 18, 6.5), stoneMat);
    t.position.set(tx, 8.5, tz);
    t.userData.collisionType = 'VisualOnly';
    scene.add(t);
  }
  return true;
}
