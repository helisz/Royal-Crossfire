import { describe, expect, it } from 'vitest';
import {
  CASTLE_BLUE_SPAWNS,
  CASTLE_HALF,
  CASTLE_MINIMAP,
  CASTLE_RED_SPAWNS,
  castleClearOfTowerCircles,
  castleGroundHeightAt,
} from '../world/castleData';
import { CASTLE_COLLIDERS } from '../world/castleColliders';

const SOLID = CASTLE_COLLIDERS.filter((c) => c.mode === 'solid');

function solidAt(x: number, z: number, feetY: number, radius = 0.27): boolean {
  for (const c of SOLID) {
    if (c.maxY <= feetY + 0.45 || c.minY >= feetY + 1.8) continue;
    if (x >= c.minX - radius && x <= c.maxX + radius && z >= c.minZ - radius && z <= c.maxZ + radius) {
      return true;
    }
  }
  return false;
}

function openPoint(x: number, z: number): boolean {
  const y = castleGroundHeightAt(x, z);
  return !solidAt(x, z, y) && castleClearOfTowerCircles(x, z, 0.25, y);
}

describe('de-castle floor audit (no sealed pits / unreachable walkable areas)', () => {
  it('every moat / ramp cell is connected to the main walkable surface', () => {
    const step = 0.35;
    const count = Math.floor((CASTLE_HALF * 2) / step) + 1;
    const grid = new Map<number, number>();
    const idx = (ix: number, iz: number) => iz * count + ix;
    const heights = new Float32Array(count * count).fill(NaN);
    for (let iz = 0; iz < count; iz++) {
      for (let ix = 0; ix < count; ix++) {
        const x = -CASTLE_HALF + ix * step;
        const z = -CASTLE_HALF + iz * step;
        const y = castleGroundHeightAt(x, z);
        if (solidAt(x, z, y, 0.25)) continue;
        if (!castleClearOfTowerCircles(x, z, 0.22, y)) continue;
        heights[idx(ix, iz)] = y;
        grid.set(idx(ix, iz), y);
      }
    }
    const seen = new Set<number>();
    const components: number[][] = [];
    for (const start of grid.keys()) {
      if (seen.has(start)) continue;
      const stack = [start];
      seen.add(start);
      const comp: number[] = [];
      while (stack.length) {
        const cur = stack.pop()!;
        comp.push(cur);
        const h = grid.get(cur)!;
        const ix = cur % count;
        const iz = Math.floor(cur / count);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = ix + dx;
          const nz = iz + dz;
          if (nx < 0 || nx >= count || nz < 0 || nz >= count) continue;
          const ni = idx(nx, nz);
          const nh = grid.get(ni);
          if (nh === undefined || seen.has(ni)) continue;
          if (Math.abs(nh - h) > 0.42) continue;
          seen.add(ni);
          stack.push(ni);
        }
      }
      components.push(comp);
    }
    components.sort((a, b) => b.length - a.length);
    const main = new Set(components[0]);
    const isMain = (x: number, z: number) => {
      const ix = Math.round((x + CASTLE_HALF) / step);
      const iz = Math.round((z + CASTLE_HALF) / step);
      return main.has(idx(ix, iz));
    };
    // Moat cells must all be escapable (connected through ramps to the main surface).
    const trapped: Array<[number, number, number]> = [];
    for (const [i, h] of grid) {
      if (h > -0.5) continue;
      if (main.has(i)) continue;
      const ix = i % count;
      const iz = Math.floor(i / count);
      trapped.push([-CASTLE_HALF + ix * step, -CASTLE_HALF + iz * step, h]);
    }
    const tb = trapped.length
      ? ` x[${Math.min(...trapped.map((t) => t[0])).toFixed(1)},${Math.max(...trapped.map((t) => t[0])).toFixed(1)}] z[${Math.min(...trapped.map((t) => t[1])).toFixed(1)},${Math.max(...trapped.map((t) => t[1])).toFixed(1)}]`
      : '';
    expect(trapped, `sealed moat cells${tb} e.g. ${JSON.stringify(trapped.slice(0, 4))}`).toHaveLength(0);
    // Spawns, all bridges, A platform and rampart must sit in the main component.
    for (const p of [...CASTLE_BLUE_SPAWNS, ...CASTLE_RED_SPAWNS]) {
      expect(isMain(p.x, p.z), `spawn ${p.x},${p.z}`).toBe(true);
    }
    for (const b of CASTLE_MINIMAP.bridges) {
      expect(isMain(b.x, b.z), `bridge ${b.x},${b.z}`).toBe(true);
    }
    expect(isMain(20.15, -19.5)).toBe(true);
    const rampartReachable = [...main].some((i) => Math.abs((grid.get(i) ?? 0) - 4.6) < 0.02);
    expect(rampartReachable, 'north rampart must be reachable from the stairs').toBe(true);
  });

  it('opens all new routes with clear walkable thresholds', () => {
    const routePoints: Array<[string, number, number]> = [
      ['CT bridge', -25.675, -16.38],
      ['Main Gate outside', -29.12, -7.28],
      ['Main Gate bridge', -25.675, -7.28],
      ['Main Gate inside', -21.06, -7.28],
      ['B-hall west postern outside', -29.12, 11.7],
      ['B-hall west postern bridge', -25.675, 11.7],
      ['B-hall west postern inside', -21.06, 11.7],
      ['T east postern outside', 28.08, 11.7],
      ['T east postern bridge', 25.675, 11.7],
      ['T east postern inside', 21.06, 11.7],
      ['Well left side arch', -7.15, -10.66],
      ['Well right side arch', 8.84, -10.66],
      ['B-hall second east door', -11.05, 4.29],
      ['Inner gate east side arch', 9.815, 17.68],
      ['East gate', 25.675, 1.3],
      ['South gate bridge', 2.6, 25.675],
    ];
    for (const [name, x, z] of routePoints) {
      expect(castleGroundHeightAt(x, z), `${name} height`).toBe(0);
      expect(openPoint(x, z), `${name} clearance`).toBe(true);
    }
  });
});
