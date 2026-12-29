import * as THREE from 'three';
import { CASTLE_COLLIDERS } from './castleColliders';

// Both GLB variants share the same map coordinates and only the active world advances time.
export const castleTime = { value: 0 };
let stoneAtlas: THREE.DataTexture | undefined;

/** One texel per 10 cm. R = contact shade, G = mineral variation, B = moss.
 * Built once from ground-level obstacles, independent of dynamic shadow quality. */
export function bakeCastleGround(size = 512): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const scale = size / 68;
  for (let z = 0; z < size; z++) {
    const wz = (z + 0.5) / scale - 34;
    for (let x = 0; x < size; x++) {
      const wx = (x + 0.5) / scale - 34;
      const i = (z * size + x) * 4;
      const wash = Math.sin(wx * 1.42 + wz * 0.65) + Math.sin(wz * 2.3 - wx * 0.4);
      data[i] = 255;
      data[i + 1] = 127 + wash * 38 + Math.sin(wx * 5.7 + wz * 3.5) * 28;
      data[i + 3] = 255;
    }
  }
  for (const b of CASTLE_COLLIDERS) {
    if (b.mode !== 'solid' || b.minY > 0.15 || b.maxY < 0.25) continue;
    const radius = b.kind === 'crate' ? 0.48 : 1.05;
    const start = (v: number) => Math.max(0, Math.floor((v + 34 - radius) * scale));
    const end = (v: number) => Math.min(size, Math.ceil((v + 34 + radius) * scale));
    const right = end(b.maxX),
      bottom = end(b.maxZ);
    for (let z = start(b.minZ); z < bottom; z++) {
      const wz = (z + 0.5) / scale - 34;
      for (let x = start(b.minX); x < right; x++) {
        const wx = (x + 0.5) / scale - 34;
        const dx = Math.max(b.minX - wx, 0, wx - b.maxX);
        const dz = Math.max(b.minZ - wz, 0, wz - b.maxZ);
        const falloff = Math.max(0, 1 - Math.sqrt(dx * dx + dz * dz) / radius);
        const i = (z * size + x) * 4;
        data[i] = Math.min(data[i], 255 - 145 * falloff * falloff);
        if (b.kind === 'wall') data[i + 2] = Math.max(data[i + 2], falloff * data[i + 1]);
      }
    }
  }
  return data;
}

function groundAtlas() {
  if (!stoneAtlas) {
    stoneAtlas = new THREE.DataTexture(bakeCastleGround(), 512, 512);
    stoneAtlas.magFilter = THREE.LinearFilter;
    stoneAtlas.minFilter = THREE.LinearMipMapLinearFilter;
    stoneAtlas.generateMipmaps = true;
    stoneAtlas.needsUpdate = true;
  }
  return stoneAtlas;
}

// Modify only the relevant materials of the merged map. No additional geometry passes.
export function paintCastle(mat: THREE.MeshToonMaterial) {
  const name = mat.name;
  const ground = name.includes('ground_cobble');
  const masonry = name.includes('stone_');
  const water = name.includes('water_dark');
  const cloth = /cloth_(blue|red)/.test(name);
  if (cloth) mat.color.multiplyScalar(1.15);
  if (name.includes('wood_')) mat.color.multiply(new THREE.Color().setRGB(1.85,1.62,1.37));
  if (name.includes('foliage')) mat.color.multiply(new THREE.Color().setRGB(2.1,1.6,1.07));
  if (/stained_glass|rose_window/.test(name)) mat.emissiveIntensity *= 1.55;
  if (!ground && !masonry && !water && !cloth) return;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCastleTime = castleTime;
    if (ground) shader.uniforms.uStoneAtlas = { value: groundAtlas() };
    shader.vertexShader =
      'varying vec3 vCastle; uniform float uCastleTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vCastle = (modelMatrix * vec4(transformed, 1.)).xyz;
        ${
          cloth
            ? `
        // Only pennants above the towers move. Leave finials, poles and wall crests anchored.
        if (vCastle.y > 8.45) {
          vCastle.xz /= 1.3;
          bool east = vCastle.x > 18.8 && abs(vCastle.z) < 4.;
          float pole = vCastle.x < -18.8 ? -19.2 : vCastle.x < 0.6 && vCastle.x > -2. ? -1.2 :
            vCastle.x > 4. && vCastle.x < 8. ? 5.2 : sign(vCastle.x) * 18.5;
          float span = east ? (vCastle.z > 0. ? 3.35 : -1.35) - vCastle.z : vCastle.x - pole;
          float wave = smoothstep(.32, 1.65, span) * sin(uCastleTime * 3.8 - span * 3.2 + vCastle.z * .45);
          transformed += east ? vec3(.23, .085, 0.) * wave : vec3(0., .085, .23) * wave;
        }`
            : ''
        }
      `,
      );
    const paint = ground
      ? `
      vec3 wash = texture2D(uStoneAtlas, vCastle.xz / 68. + .5).rgb;
      diffuseColor.rgb *= mix(vec3(.89,.91,.99), vec3(1.08,1.05,.95), wash.g);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.53,.83,.46), wash.b) * wash.r;
    `
      : masonry
        ? `
      float stain = .5 + .25 * sin(dot(vCastle,vec3(.84,1.1,1.4))) + .25 * sin(dot(vCastle,vec3(2.6,-1.8,.8)));
      float base = 1. - smoothstep(.0, 1.25, vCastle.y + stain * .42);
      diffuseColor.rgb *= mix(vec3(.93,.96,1.04), vec3(1.08,1.05,.97), stain);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.53,.64,.54), base);
    `
        : water
          ? `
      vec2 p = vCastle.xz - vec2(.65,-.325);
      float rings = sin(11. * length(p) - uCastleTime * 2.8 + sin(p.x * 7. + uCastleTime));
      float facets = sin(p.y * 23. + sin(p.x * 6.) + uCastleTime);
      diffuseColor.rgb = mix(vec3(.045,.102,.105), vec3(.105,.19,.16), .5 + .32 * rings);
      diffuseColor.rgb += vec3(.16,.18,.13) * smoothstep(1.66,1.92, rings + facets);
    `
          : '';
    shader.fragmentShader =
      'varying vec3 vCastle; uniform float uCastleTime; uniform sampler2D uStoneAtlas;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + paint);
  };
  mat.customProgramCacheKey = () => 'castle-' + name;
}

/** Reuse the actual west windows as a coloured light projection across the vault floor. */
export function addChapelLight(scene: THREE.Scene, low: boolean) {
  const glass = scene.getObjectByName('DE_stained_glass') as THREE.Mesh | undefined;
  const texture = (glass?.material as THREE.MeshToonMaterial | undefined)?.map;
  if (!texture) return;
  const vertices: number[] = [],
    uv: number[] = [],
    colors: number[] = [];
  function quad(x: number, y: number, z: number, length: number, drop: number, strength: number) {
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 1],
      [0, 1],
      [0, 0],
    ]) {
      vertices.push(x + v * length, y - drop * v, z + (u - 0.5) * (1 + v * 0.45) - v * length * 0.36);
      uv.push(u, v);
      const a = strength * (drop ? 1 - v : 1);
      colors.push(a, a, a);
    }
  }
  for (const z of [2.3, 6, 10, 14.5]) {
    quad(-15.5, 0.025, z - 0.52, 2.85, 0, 0.49);
    if (!low) quad(-16.9, 3.18, z, 4.25, 3.14, 0.19);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  mat.forceSinglePass = true;
  const glassLight = new THREE.Mesh(geo, mat);
  glassLight.userData.collisionType = 'VisualOnly';
  glassLight.name = 'Chapel light';
  glassLight.scale.set(1.3, 1, 1.3);
  scene.add(glassLight);
  return mat;
}

/** A distant royal keep with steep slate roofs in one static batch.
 * No shadow casters, blockers or changes to the playable silhouette below the arches. */
export function addCastleSkyline(scene: THREE.Scene) {
  const xyz: number[] = [],
    rgb: number[] = [];
  const tone = new THREE.Color();
  function triangle(a: number[], b: number[], c: number[], hex: number, brightness = 1) {
    xyz.push(...a, ...b, ...c);
    tone.setHex(hex).multiplyScalar(brightness);
    for (let k = 0; k < 3; k++) rgb.push(tone.r, tone.g, tone.b);
  }
  function tower(x: number, z: number, r: number, h: number, roof: number) {
    const ring = (rad: number, y: number, i: number) => [
      x + rad * Math.cos((i * Math.PI) / 6),
      y,
      z + rad * Math.sin((i * Math.PI) / 6),
    ];
    function shell(bottom: number, top: number, y: number, height: number, color: number) {
      for (let i = 0; i < 12; i++) {
        const shade = 0.52 + 0.54 * Math.max(0, Math.sin(((i - 1) * Math.PI) / 6));
        const a = ring(bottom, y, i),
          b = ring(bottom, y, i + 1);
        const c = ring(top, y + height, i + 1),
          d = ring(top, y + height, i);
        triangle(a, b, c, color, shade);
        if (top) triangle(a, d, c, color, shade);
      }
    }
    shell(r, r, -4, h + 4, 0xd5b78d);
    shell(r * 1.24, r, -4, 7, 0x938778);
    shell(r * 1.08, r * 1.08, 3, 0.32, 0xa09080);
    shell(r * 1.055, r * 1.055, h - 4.35, 0.24, 0x886e5f);
    shell(r, r * 1.14, h - 0.9, 0.7, 0x887261);
    shell(r * 1.14, r * 1.14, h - 0.2, 1, 0xf0d09d);
    shell(r * 1.3, 0, h + 0.8, roof, 0x46597b);
    shell(r * 1.32, r * 1.32, h + 0.62, 0.22, 0x393543);
    shell(0.14, 0, h + roof + 0.75, 2.1, 0x7d542b);
    for (let i = 0; i < 12; i++) {
      if (i % 2 === 0) {
        const p = (offset: number, y: number) => ring(r * 1.05, y, i + offset);
        const a = p(0.25, h - 4.1),
          b = p(0.75, h - 4.1);
        const c = p(0.75, h - 6.6),
          d = p(0.25, h - 6.6);
        triangle(a, b, c, 0x933336);
        triangle(a, d, c, 0x933336);
        triangle(c, d, p(0.5, h - 7.2), 0xddaf69);
      }
      const y = h - 3.6;
      const a = ring(r * 1.01, y, i + 0.36),
        b = ring(r * 1.01, y, i + 0.64);
      const c = ring(r * 1.01, y + 1.75, i + 0.5);
      triangle(a, b, c, 0x342f3a);
    }
    triangle([x, h + roof + 2.8, z], [x, h + roof + 1.7, z], [x + 2.8, h + roof + 2.1, z], 0xb4312d);
  }
  tower(8, -39, 4, 16, 8);
  tower(3, -36, 2.3, 13, 5);
  tower(13, -37, 2.6, 12, 6);
  tower(9, -35, 1.6, 11, 4);
  tower(-36, 9, 3, 14, 7);
  tower(-37, 14, 2, 11, 5);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  mesh.name = 'Royal keep';
  mesh.userData.collisionType = 'VisualOnly';
  mesh.scale.set(1.3, 1, 1.3);
  scene.add(mesh);
  return mesh.material;
}
