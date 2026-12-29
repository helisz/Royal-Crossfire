import * as THREE from 'three';
import { rayBox } from '../physics';
import type { SurfaceKind } from './World';

export interface LadderDef {
  x: number;
  z: number;
  /** Horizontal grab radius in metres. */
  radius: number;
  minY: number;
  maxY: number;
  /** Gentle step-off point when reaching the top of the ladder. */
  exitX: number;
  exitZ: number;
}

interface TriRec {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  nx: number; ny: number; nz: number;
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
  kind: SurfaceKind;
}

export interface TriMeshRayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  kind: SurfaceKind;
}

/**
 * Shared 2D spatial-grid triangle collider for GLB-authored Classic maps
 * (Dust II, Royal Arena, Royal Assault). Supports optional static seal boxes
 * (e.g. sealing vents & hostage room in Royal Assault) in both circle movement
 * resolution and bullet raycasting.
 */
export class TriMeshCollider {
  private readonly tris: TriRec[];
  private readonly cells: Int32Array[];
  private readonly minX: number;
  private readonly minZ: number;
  private readonly cell: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly seenStamp: Int32Array;
  private readonly extraBoxes: THREE.Box3[];
  private readonly maxWalkableY: number;
  private stamp = 0;

  constructor(
    root: THREE.Object3D,
    opts: { cell?: number; extraBoxes?: THREE.Box3[]; maxWalkableY?: number } = {},
  ) {
    const cell = opts.cell ?? 2.4;
    this.cell = cell;
    this.extraBoxes = opts.extraBoxes ?? [];
    this.maxWalkableY = opts.maxWalkableY ?? 14.0;

    const tris: TriRec[] = [];
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const nrm = new THREE.Vector3();

    root.updateWorldMatrix(true, true);
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const pos = mesh.geometry.getAttribute('position');
      if (!pos) return;
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const name = `${mesh.name ?? ''} ${(mat as THREE.Material | undefined)?.name ?? ''}`;
      const kind: SurfaceKind = /crate|wood|door|slat|barrel|ladder/i.test(name)
        ? 'crate'
        : /floor|cobble|turf/i.test(name)
          ? 'floor'
          : 'wall';
      const idx = mesh.geometry.getIndex();
      const count = idx ? idx.count : pos.count;
      const wm = mesh.matrixWorld;

      for (let t = 0; t + 2 < count; t += 3) {
        const i0 = idx ? idx.getX(t) : t;
        const i1 = idx ? idx.getX(t + 1) : t + 1;
        const i2 = idx ? idx.getX(t + 2) : t + 2;
        va.fromBufferAttribute(pos, i0).applyMatrix4(wm);
        vb.fromBufferAttribute(pos, i1).applyMatrix4(wm);
        vc.fromBufferAttribute(pos, i2).applyMatrix4(wm);
        ab.subVectors(vb, va);
        ac.subVectors(vc, va);
        nrm.crossVectors(ab, ac);
        const len = nrm.length();
        if (len < 1e-6) continue;
        nrm.multiplyScalar(1 / len);
        tris.push({
          ax: va.x, ay: va.y, az: va.z,
          bx: vb.x, by: vb.y, bz: vb.z,
          cx: vc.x, cy: vc.y, cz: vc.z,
          nx: nrm.x, ny: nrm.y, nz: nrm.z,
          minX: Math.min(va.x, vb.x, vc.x),
          maxX: Math.max(va.x, vb.x, vc.x),
          minY: Math.min(va.y, vb.y, vc.y),
          maxY: Math.max(va.y, vb.y, vc.y),
          minZ: Math.min(va.z, vb.z, vc.z),
          maxZ: Math.max(va.z, vb.z, vc.z),
          kind,
        });
      }
    });

    this.tris = tris;
    this.seenStamp = new Int32Array(tris.length);

    let gMinX = -46;
    let gMaxX = 46;
    let gMinZ = -54;
    let gMaxZ = 54;
    for (const tr of tris) {
      if (tr.minX < gMinX) gMinX = tr.minX;
      if (tr.maxX > gMaxX) gMaxX = tr.maxX;
      if (tr.minZ < gMinZ) gMinZ = tr.minZ;
      if (tr.maxZ > gMaxZ) gMaxZ = tr.maxZ;
    }
    this.minX = gMinX - 1;
    this.minZ = gMinZ - 1;
    this.cols = Math.max(1, Math.ceil((gMaxX - gMinX + 2) / cell));
    this.rows = Math.max(1, Math.ceil((gMaxZ - gMinZ + 2) / cell));

    const buckets: number[][] = Array.from({ length: this.cols * this.rows }, () => []);
    for (let i = 0; i < tris.length; i++) {
      const tr = tris[i];
      const c0 = Math.max(0, Math.min(this.cols - 1, Math.floor((tr.minX - this.minX) / cell)));
      const c1 = Math.max(0, Math.min(this.cols - 1, Math.floor((tr.maxX - this.minX) / cell)));
      const r0 = Math.max(0, Math.min(this.rows - 1, Math.floor((tr.minZ - this.minZ) / cell)));
      const r1 = Math.max(0, Math.min(this.rows - 1, Math.floor((tr.maxZ - this.minZ) / cell)));
      for (let r = r0; r <= r1; r++) {
        const ro = r * this.cols;
        for (let c = c0; c <= c1; c++) {
          buckets[ro + c].push(i);
        }
      }
    }
    this.cells = buckets.map((b) => Int32Array.from(b));
  }

  get triangleCount(): number {
    return this.tris.length;
  }

  private nextStamp(): number {
    this.stamp++;
    if (this.stamp >= 0x7fffffff) {
      this.seenStamp.fill(0);
      this.stamp = 1;
    }
    return this.stamp;
  }

  groundHeight(x: number, z: number, feetY?: number, fallbackY = 0): number {
    const ci = Math.floor((x - this.minX) / this.cell);
    const ri = Math.floor((z - this.minZ) / this.cell);
    if (ci < 0 || ci >= this.cols || ri < 0 || ri >= this.rows) return fallbackY;
    const list = this.cells[ri * this.cols + ci];
    let bestBelow = -Infinity;
    let lowestAny = Infinity;

    for (let k = 0; k < list.length; k++) {
      const tr = this.tris[list[k]];
      if (tr.ny < 0.62) continue;
      if (x < tr.minX - 1e-4 || x > tr.maxX + 1e-4 || z < tr.minZ - 1e-4 || z > tr.maxZ + 1e-4) continue;
      const v0x = tr.cx - tr.ax;
      const v0z = tr.cz - tr.az;
      const v1x = tr.bx - tr.ax;
      const v1z = tr.bz - tr.az;
      const denom = v0x * v1z - v1x * v0z;
      if (Math.abs(denom) < 1e-8) continue;
      const v2x = x - tr.ax;
      const v2z = z - tr.az;
      const u = (v2x * v1z - v1x * v2z) / denom;
      const v = (v0x * v2z - v2x * v0z) / denom;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0002) continue;
      const y = tr.ay + u * (tr.cy - tr.ay) + v * (tr.by - tr.ay);
      if (y > this.maxWalkableY) continue;
      if (y < lowestAny) lowestAny = y;
      if (feetY !== undefined && y <= feetY + 0.56 && y > bestBelow) {
        bestBelow = y;
      }
    }

    if (feetY !== undefined && bestBelow > -Infinity) return bestBelow;
    return lowestAny < Infinity ? lowestAny : fallbackY;
  }

  resolveCircle(
    x: number,
    z: number,
    radius: number,
    feetY: number,
  ): { x: number; z: number; collided: boolean } {
    let px = x;
    let pz = z;
    let collided = false;
    const yLo = feetY + 0.42;
    const yHi = feetY + 1.68;
    const r2 = radius * radius;

    for (let pass = 0; pass < 3; pass++) {
      // 1. Extra static seal boxes (e.g. sealed vents & hostage room in Royal Assault)
      for (let b = 0; b < this.extraBoxes.length; b++) {
        const box = this.extraBoxes[b];
        if (box.max.y < yLo - 0.35 || box.min.y > yHi) continue;
        const cx = Math.max(box.min.x, Math.min(box.max.x, px));
        const cz = Math.max(box.min.z, Math.min(box.max.z, pz));
        const dx = px - cx;
        const dz = pz - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = radius - d + 0.002;
          px += (dx / d) * push;
          pz += (dz / d) * push;
        } else {
          // Inside box: push out along nearest face
          const dL = Math.abs(px - box.min.x);
          const dR = Math.abs(box.max.x - px);
          const dN = Math.abs(pz - box.min.z);
          const dS = Math.abs(box.max.z - pz);
          const m = Math.min(dL, dR, dN, dS);
          if (m === dL) px = box.min.x - radius - 0.002;
          else if (m === dR) px = box.max.x + radius + 0.002;
          else if (m === dN) pz = box.min.z - radius - 0.002;
          else pz = box.max.z + radius + 0.002;
        }
        collided = true;
      }

      // 2. Mesh wall & crate triangles
      const c0 = Math.max(0, Math.min(this.cols - 1, Math.floor((px - radius - this.minX) / this.cell)));
      const c1 = Math.max(0, Math.min(this.cols - 1, Math.floor((px + radius - this.minX) / this.cell)));
      const r0 = Math.max(0, Math.min(this.rows - 1, Math.floor((pz - radius - this.minZ) / this.cell)));
      const r1 = Math.max(0, Math.min(this.rows - 1, Math.floor((pz + radius - this.minZ) / this.cell)));
      const mark = this.nextStamp();

      for (let r = r0; r <= r1; r++) {
        const ro = r * this.cols;
        for (let c = c0; c <= c1; c++) {
          const list = this.cells[ro + c];
          for (let k = 0; k < list.length; k++) {
            const tidx = list[k];
            if (this.seenStamp[tidx] === mark) continue;
            this.seenStamp[tidx] = mark;
            const tr = this.tris[tidx];
            if (Math.abs(tr.ny) > 0.62) continue;
            if (tr.maxY < yLo || tr.minY > yHi) continue;
            if (px + radius < tr.minX || px - radius > tr.maxX || pz + radius < tr.minZ || pz - radius > tr.maxZ) {
              continue;
            }

            let bestD2 = r2;
            let bestDx = 0;
            let bestDz = 0;

            const testSeg = (x0: number, z0: number, x1: number, z1: number) => {
              const ex = x1 - x0;
              const ez = z1 - z0;
              const len2 = ex * ex + ez * ez;
              let cx: number;
              let cz: number;
              if (len2 < 1e-8) {
                cx = x0;
                cz = z0;
              } else {
                const t = Math.max(0, Math.min(1, ((px - x0) * ex + (pz - z0) * ez) / len2));
                cx = x0 + t * ex;
                cz = z0 + t * ez;
              }
              const dx = px - cx;
              const dz = pz - cz;
              const d2 = dx * dx + dz * dz;
              if (d2 < bestD2) {
                bestD2 = d2;
                bestDx = dx;
                bestDz = dz;
              }
            };

            testSeg(tr.ax, tr.az, tr.bx, tr.bz);
            testSeg(tr.bx, tr.bz, tr.cx, tr.cz);
            testSeg(tr.cx, tr.cz, tr.ax, tr.az);

            if (bestD2 < r2) {
              const dist = Math.sqrt(bestD2);
              let nx: number;
              let nz: number;
              if (dist > 1e-5) {
                nx = bestDx / dist;
                nz = bestDz / dist;
              } else {
                const nLen = Math.hypot(tr.nx, tr.nz);
                nx = nLen > 1e-5 ? tr.nx / nLen : 1;
                nz = nLen > 1e-5 ? tr.nz / nLen : 0;
              }
              const push = radius - dist + 0.0015;
              px += nx * push;
              pz += nz * push;
              collided = true;
            }
          }
        }
      }
    }

    return { x: px, z: pz, collided };
  }

  raycast(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): TriMeshRayHit | null {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = direction.x;
    const dy = direction.y;
    const dz = direction.z;

    let bestT = maxDistance;
    let bestHit: TriMeshRayHit | null = null;

    // 1. Check extra static seal boxes
    for (let b = 0; b < this.extraBoxes.length; b++) {
      const hit = rayBox(origin, direction, this.extraBoxes[b], bestT);
      if (hit && hit.distance < bestT) {
        bestT = hit.distance;
        bestHit = { distance: hit.distance, point: hit.point, normal: hit.normal, kind: 'wall' };
      }
    }

    // 2. Grid-accelerated triangle intersection
    let bestTri: TriRec | null = null;
    const mark = this.nextStamp();
    const horizLen = Math.hypot(dx * maxDistance, dz * maxDistance);
    const steps = Math.max(1, Math.ceil(horizLen / (this.cell * 0.55)));
    let prevCell = -1;

    for (let s = 0; s <= steps; s++) {
      const rayT = (s / steps) * maxDistance;
      if (rayT > bestT + this.cell) break;
      const sx = ox + dx * rayT;
      const sz = oz + dz * rayT;
      const ci = Math.floor((sx - this.minX) / this.cell);
      const ri = Math.floor((sz - this.minZ) / this.cell);
      if (ci < 0 || ci >= this.cols || ri < 0 || ri >= this.rows) continue;
      const cid = ri * this.cols + ci;
      if (cid === prevCell) continue;
      prevCell = cid;

      const list = this.cells[cid];
      for (let k = 0; k < list.length; k++) {
        const tidx = list[k];
        if (this.seenStamp[tidx] === mark) continue;
        this.seenStamp[tidx] = mark;
        const tr = this.tris[tidx];

        const e1x = tr.bx - tr.ax;
        const e1y = tr.by - tr.ay;
        const e1z = tr.bz - tr.az;
        const e2x = tr.cx - tr.ax;
        const e2y = tr.cy - tr.ay;
        const e2z = tr.cz - tr.az;

        const hx = dy * e2z - dz * e2y;
        const hy = dz * e2x - dx * e2z;
        const hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-7) continue;

        const invDet = 1 / det;
        const tx = ox - tr.ax;
        const ty = oy - tr.ay;
        const tz = oz - tr.az;
        const u = (tx * hx + ty * hy + tz * hz) * invDet;
        if (u < 0 || u > 1) continue;

        const qx = ty * e1z - tz * e1y;
        const qy = tz * e1x - tx * e1z;
        const qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * invDet;
        if (v < 0 || u + v > 1) continue;

        const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
        if (t >= 0.001 && t < bestT) {
          bestT = t;
          bestTri = tr;
        }
      }
    }

    if (bestTri) {
      const dot = bestTri.nx * dx + bestTri.ny * dy + bestTri.nz * dz;
      const flip = dot > 0 ? -1 : 1;
      return {
        distance: bestT,
        point: new THREE.Vector3(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT),
        normal: new THREE.Vector3(bestTri.nx * flip, bestTri.ny * flip, bestTri.nz * flip),
        kind: bestTri.kind,
      };
    }
    return bestHit;
  }
}

/** Finds the active ladder volume touching (x, y, z), if any. */
export function findTouchingLadder(
  ladders: readonly LadderDef[],
  x: number,
  y: number,
  z: number,
): LadderDef | null {
  for (let i = 0; i < ladders.length; i++) {
    const l = ladders[i];
    if (y < l.minY - 0.45 || y > l.maxY + 0.35) continue;
    const dx = x - l.x;
    const dz = z - l.z;
    if (dx * dx + dz * dz <= l.radius * l.radius) return l;
  }
  return null;
}
