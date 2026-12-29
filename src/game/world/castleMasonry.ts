import * as THREE from 'three';

type Point = [number, number, number];
const ink = 0x544238;
const light = 0xe4cda8;
const stone = 0xb19b82;
const shade = 0x776963;

/** Static, vertex-coloured stonework. Separate bounds let the renderer cull the
 * interior independently. Nothing here is registered as cover or a walkable face. */
class Masonry {
  positions: number[] = [];
  colors: number[] = [];
  color = new THREE.Color();
  seed = 1789;
  random() {
    return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  tri(a: Point, b: Point, c: Point, tint: number, k = 1) {
    this.positions.push(...a, ...b, ...c);
    this.color.setHex(tint).multiplyScalar(k);
    for (let i = 0; i < 3; i++) this.colors.push(this.color.r, this.color.g, this.color.b);
  }
  quad(a: Point, b: Point, c: Point, d: Point, tint: number, k = 1) {
    this.tri(a, b, c, tint, k);
    this.tri(a, c, d, tint, k);
  }
  block(x: number, y: number, z: number, w: number, h: number, d: number, tint: number) {
    const l = x - w / 2,
      r = x + w / 2,
      n = z - d / 2,
      f = z + d / 2,
      t = y + h;
    this.quad([l, y, f], [r, y, f], [r, t, f], [l, t, f], tint);
    this.quad([l, y, n], [r, y, n], [r, t, n], [l, t, n], tint, 0.63);
    this.quad([l, y, n], [l, y, f], [l, t, f], [l, t, n], tint, 0.82);
    this.quad([r, y, n], [r, y, f], [r, t, f], [r, t, n], tint, 0.56);
    this.quad([l, t, n], [l, t, f], [r, t, f], [r, t, n], tint, 1.22);
    this.quad([l, y, n], [l, y, f], [r, y, f], [r, y, n], tint, 0.44);
  }
  // A continuous curved intrados with cut voussoirs. Optional spandrels fill to deck level.
  arch(
    x: number,
    y: number,
    z: number,
    r: number,
    rise: number,
    w: number,
    d: number,
    count: number,
    deck?: number,
  ) {
    for (let i = 0; i < count; i++) {
      const point = (u: number, offset: number, back = false): Point => {
        const a = (Math.PI * (i + u)) / count;
        return [
          x - (r + offset) * Math.cos(a),
          y + (rise + offset) * Math.sin(a),
          z + (back ? -0.5 : 0.5) * d,
        ];
      };
      const a = point(0, 0),
        b = point(1, 0),
        c = point(1, w),
        e = point(0, w);
      this.quad(a, b, point(1, 0, true), point(0, 0, true), shade, 0.76);
      this.quad(e, c, point(1, w, true), point(0, w, true), light);
      for (const back of [true, false]) {
        const k = back ? 0.64 : 1;
        this.quad(
          point(0, 0, back),
          point(1, 0, back),
          point(1, w, back),
          point(0, w, back),
          light,
          k * (0.88 + this.random() * 0.22),
        );
        if (deck) {
          const p = point(0, w, back),
            q = point(1, w, back);
          this.quad(p, q, [q[0], deck, q[2]], [p[0], deck, p[2]], stone, k);
        }
      }
      const lip = (u: number, v: number): Point => {
        const p = point(u, v);
        p[2] += 0.004;
        return p;
      };
      this.quad(lip(0, 0), lip(1, 0), lip(1, 0.018), lip(0, 0.018), ink);
      this.quad(lip(0, w), lip(1, w), lip(1, w - 0.014), lip(0, w - 0.014), ink);
      this.quad(lip(0, 0), lip(0.035, 0), lip(0.035, w), lip(0, w), ink);
    }
  }
  finish(scene: THREE.Scene, name: string) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.userData.collisionType = 'VisualOnly';
    mesh.scale.set(1.3, 1, 1.3);
    scene.add(mesh);
    return mat;
  }
}

export function addMountainPass(scene: THREE.Scene) {
  const m = new Masonry();
  // Layered sandstone pinnacles, outside the 65 m playable footprint.
  function crag(x: number, z: number, r: number, h: number) {
    const sides = 11;
    let last: Point[] = [];
    const irregular = Array.from({ length: sides }, () => 0.7 + m.random() * 0.55);
    for (const [height, width] of [
      [-5, 1.55],
      [h * 0.35, 1.3],
      [h * 0.47, 1],
      [h * 0.64, 0.95],
      [h * 0.72, 0.86],
      [h * 0.88, 0.77],
      [h, 0.55],
    ]) {
      const row = irregular.map((v, i): Point => {
        const t = (i * 2 * Math.PI) / sides,
          radius = v * r * width;
        return [x + Math.cos(t) * radius, height + m.random() * 1.4, z + Math.sin(t) * radius];
      });
      for (let i = 0; i < sides && last.length; i++) {
        const n = (i + 1) % sides;
        const k = 0.42 + 0.62 * Math.max(0, Math.sin((i * 2 * Math.PI) / sides + 0.6)) + m.random() * 0.12;
        m.quad(last[i], last[n], row[n], row[i], 0xd3976e, k);
        // Broken ledges on the rock faces, with thin dark fissures.
        const along = (a: Point, b: Point, u: number): Point => [
          a[0] + (b[0] - a[0]) * u,
          a[1] + (b[1] - a[1]) * u,
          a[2] + (b[2] - a[2]) * u,
        ];
        const a = along(last[i], row[i], 0.78),
          b = along(last[i], row[i], 0.82);
        const c = along(a, along(last[n], row[n], 0.75), 0.22 + m.random() * 0.7);
        c[2] += 0.06;
        m.tri(a, b, c, 0x855737, k);
        const seam: Point = [
          row[i][0] * 0.98 + row[n][0] * 0.02,
          row[i][1],
          row[i][2] * 0.98 + row[n][2] * 0.02,
        ];
        seam[2] += 0.02;
        m.tri(last[i], row[i], seam, ink);
      }
      last = row;
    }
    last.forEach((p, i) => m.tri(p, last[(i + 1) % sides], [x, h + 1, z], 0xd6bc85));
  }
  for (const [x, z, r, h] of [
    [-32, -42, 8, 25],
    [-21, -46, 6, 17],
    [-15, -54, 6, 23],
    [-5, -55, 6, 14],
    [27, -43, 7, 19],
    [36, -32, 6, 24],
    [40, -18, 7, 17],
    [46, 9, 9, 25],
    [-48, 6, 11, 24],
    [-43, 20, 6, 17],
    [25, 47, 10, 18],
    [-21, 45, 8, 24],
    [1, 56, 9, 15],
  ])
    crag(x, z, r, h);
  for (let i = 0; i < 5; i++) {
    const x = -28 + i * 8;
    m.block(x, -4, -35, 1.6, 16, 2.1, 0xd9bf98);
    m.block(x, 11.5, -35, 2, 0.48, 2.5, 0xb19679);
    if (i < 4) m.arch(x + 4, 12, -35, 3.2, 3.8, 0.48, 1.9, 16, 16.7);
  }
  m.block(-12, 16.68, -35, 34, 0.45, 2.25, light);
  for (let i = 0; i < 34; i++) m.block(-28.5 + i, 17.13, -34.3, 0.52, 0.56, 0.68, 0xdac29d);
  // Opposite skyline, facing players coming from the north.
  for (let i = 0; i < 5; i++) {
    m.block(-18 + i * 9, -5, 38, 2, 15, 2.3, stone);
    if (i < 4) m.arch(-13.5 + i * 9, 10, 38, 3.5, 4, 0.55, 2, 12, 15);
  }
  m.block(0, 15, 38, 38, 0.6, 2.4, light);
  // Small silhouettes in the gaps above the aqueduct, batched with the cliffs.
  for (const [x, y, z] of [[4, 17, -32], [6, 17.6, -33], [6.9, 17.2, -32],
                           [-8, 19, 34], [-9.4, 18.5, 33], [-10, 19.4, 33]]) {
    for (const sign of [-1, 1]) {
      const tip: Point = [x + sign * .36, y + .095, z];
      const joint: Point = [x + sign * .15, y + .14, z];
      m.tri([x, y, z], joint, [x + sign * .15, y + .08, z], ink);
      m.tri(joint, tip, [x + sign * .15, y + .08, z], ink);
    }
  }
  return m.finish(scene, 'Sandstone pass');
}

export function addCourtyardGallery(scene: THREE.Scene) {
  const m = new Masonry();
  const z = -8.18;
  m.block(0.5, 4.52, z, 18.16, 0.18, 0.94, shade);
  m.block(0.5, 4.7, z, 18.28, 0.14, 1.05, light);
  for (let i = 0; i <= 20; i++) {
    const x = -8.5 + i * 0.9;
    m.block(x, 4.84, z, 0.16, 0.52, 0.23, stone);
    m.block(x, 5.26, z, 0.22, 0.1, 0.29, light);
    if (i < 20) m.arch(x + 0.45, 5.36, z, 0.37, 0.32, 0.075, 0.24, 7, 5.81);
  }
  m.block(0.5, 5.8, z, 18.4, 0.14, 0.44, light);
  for (const x of [-8.5, -4, 5, 9.5]) {
    m.block(x, 4.84, z, 0.44, 1.18, 0.5, 0xd6bf9e);
    m.block(x, 6.02, z, 0.55, 0.16, 0.63, light);
  }
  // Ivy follows the coping and narrows to uneven trails against the wall.
  function ivy(x: number, y: number, z: number, length: number) {
    for (let j = 0; j < 12; j++) {
      const left = x + (j - 6) * 0.18;
      const h = length * (1 - Math.abs(j - 6) / 7) * (0.24 + m.random() * 0.8);
      for (let dy = 0; dy < h; dy += 0.1) {
        const px = left + 0.12 * Math.sin(dy * 4) + m.random() * 0.12,
          py = y - dy,
          pz = z + m.random() * 0.09;
        const w = 0.08 + m.random() * 0.095;
        const color = [0x5c6035, 0x828044, 0x969452, 0x727339][Math.floor(m.random() * 4)];
        m.tri([px - w, py, pz], [px + w, py + 0.025, pz], [px + 0.03, py - 0.19, pz + 0.06], color);
        m.tri(
          [px, py, pz + 0.01],
          [px + w, py + 0.025, pz + 0.01],
          [px + 0.03, py - 0.19, pz + 0.07],
          color,
          0.67,
        );
      }
    }
  }
  ivy(-3.6, 4.81, -7.62, 2.22);
  ivy(4.5, 4.82, -7.62, 1.62);
  ivy(8.25, 4.71, -7.62, 2.28);
  for (const x of [-7.3, -3.55, 4.45, 8.52]) {
    for (let i = 0; i < 36; i++) {
      const a = x + (m.random() - 0.5) * 1.5,
        b = -7.8 + m.random() * 0.36;
      m.tri(
        [a, 0.01, b],
        [a + 0.07, 0.01, b],
        [a + m.random() * 0.26 - 0.12, 0.09 + m.random() * 0.18, b + 0.06],
        0x777641,
      );
    }
  }
  // Corbels and recessed lancets on the solid stretch of the east divider.
  for (let i = 0; i < 16; i++) {
    const z = -7.1 + i * 0.84;
    m.block(9.025, 4.16, z, 0.24, 0.46, 0.29, 0xb2997e);
    m.block(9.005, 4.48, z, 0.29, 0.11, 0.35, 0xdbc3a0);
  }
  for (const z of [-6.65, -4.26, -1.8, 0.25, 2.18]) {
    const x = 9.08;
    const face = (u: number, v: number, d = 0): Point => [x - d, v, z + u];
    const arc = (i: number, r: number, d = 0): Point =>
      face(Math.cos((i * Math.PI) / 12) * r, 3.38 + Math.sin((i * Math.PI) / 12) * r, d);
    m.quad(face(-0.29, 2.3), face(0.29, 2.3), face(0.29, 3.39), face(-0.29, 3.39), 0x342f33);
    for (let i = 0; i < 12; i++) {
      m.tri(arc(i, 0.3), arc(i + 1, 0.3), face(0, 3.38), 0x342f33);
      m.quad(
        arc(i, 0.29, 0.04),
        arc(i + 1, 0.29, 0.04),
        arc(i + 1, 0.435, 0.04),
        arc(i, 0.435, 0.04),
        stone,
        0.7 + (i % 3) * 0.09,
      );
    }
    for (const side of [-1, 1]) m.block(9.035, 2.3, z + side * 0.36, 0.095, 1.09, 0.14, stone);
    for (const delta of [-0.16, 0, 0.16]) m.block(9.035, 2.36, z + delta, 0.04, 1.26, 0.022, shade);
    m.block(9, 2.26, z, 0.25, 0.12, 1, light);
  }
  return m.finish(scene, 'Well gallery');
}

export function addVault(scene: THREE.Scene) {
  const m = new Masonry();
  const xs = [-14.5, -11.4],
    zs = [4, 8, 12];
  // Intersecting stone ribs run between the existing six capitals.
  function rib(ax: number, az: number, bx: number, bz: number, rise: number) {
    const len = Math.hypot(bx - ax, bz - az),
      nx = (az - bz) / len,
      nz = (bx - ax) / len;
    const path = (i: number, w: number, d: number): Point => {
      const a = (i * Math.PI) / 16,
        t = (1 - Math.cos(a)) * 0.5;
      return [ax + t * (bx - ax) + w * nx, 3.99 + rise * Math.sin(a) + d, az + t * (bz - az) + w * nz];
    };
    for (let i = 0; i < 16; i++) {
      for (const side of [-0.105, 0.105]) {
        m.quad(
          path(i, side, 0),
          path(i + 1, side, 0),
          path(i + 1, side, 0.25),
          path(i, side, 0.25),
          0xbca485,
          0.86 + (i % 3) * 0.055,
        );
        m.quad(path(i, side, -0.018), path(i + 1, side, -0.018), path(i + 1, side, 0), path(i, side, 0), ink);
      }
      m.quad(path(i, -0.105, 0), path(i + 1, -0.105, 0), path(i + 1, 0.105, 0), path(i, 0.105, 0), shade);
    }
  }
  for (const z of zs) {
    rib(xs[0], z, xs[1], z, 1.85);
    for (const x of xs) {
      m.block(x, 3.47, z, 0.76, 0.1, 0.76, 0xb8a184);
      m.block(x, 3.8, z, 0.99, 0.07, 0.99, light);
      m.block(x, 0.48, z, 0.73, 0.095, 0.73, stone);
      if (z < 12) rib(x, z, x, z + 4, 1.59);
    }
    if (z < 12) {
      rib(xs[0], z, xs[1], z + 4, 1.95);
      rib(xs[1], z, xs[0], z + 4, 1.95);
    }
  }
  // Central royal standard on the solid back wall.
  m.block(-12.95, 5.42, 16.92, 2.22, 0.08, 0.09, 0xbb8741);
  for (const dir of [-1, 1]) {
    const x = -12.95,
      a = x + 0.9 * dir;
    m.quad(
      [x, 5.4, 16.89],
      [a, 5.4, 16.89],
      [a, 2.35, 16.89],
      [x, 1.8, 16.89],
      dir < 0 ? 0x365582 : 0x983c32,
    );
    m.block(a, 2.35, 16.87, 0.045, 3.05, 0.02, 0xdba75f);
  }
  m.quad([-13.48, 4.3, 16.86], [-12.42, 4.3, 16.86], [-12.52, 3.48, 16.86], [-13.38, 3.48, 16.86], 0xdbaf65);
  m.tri([-13.38, 3.48, 16.86], [-12.52, 3.48, 16.86], [-12.95, 3.04, 16.86], 0xdbaf65);
  m.block(-12.95, 3.42, 16.84, 0.13, 0.78, 0.02, ink);
  m.block(-12.95, 3.87, 16.82, 0.67, 0.13, 0.02, ink);
  for (const x of [-15.45, -10.45]) {
    m.block(x, 4.96, 16.88, 1.6, 0.08, 0.09, 0x96652c);
    for (const dir of [-1, 1]) {
      const a = x + 0.63 * dir;
      m.quad(
        [x, 4.96, 16.85],
        [a, 4.96, 16.85],
        [a, 2.35, 16.85],
        [x, 1.96, 16.85],
        dir < 0 ? 0x385987 : 0x963c32,
      );
    }
    m.tri([x - 0.37, 4.15, 16.82], [x + 0.37, 4.15, 16.82], [x, 3.28, 16.82], 0xe7c376);
  }
  return m.finish(scene, 'Cross vault');
}
