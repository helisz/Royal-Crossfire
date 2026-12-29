import type { BotLane, Team } from '../types';
import type { SpawnDef } from './mapData';
import {
  ROYAL_ARENA_BLUE_SPAWNS,
  ROYAL_ARENA_HALF_X,
  ROYAL_ARENA_HALF_Z,
  ROYAL_ARENA_LADDERS,
  ROYAL_ARENA_LIGHT_SPAN_X,
  ROYAL_ARENA_LIGHT_SPAN_Z,
  ROYAL_ARENA_MINIMAP_RECTS,
  ROYAL_ARENA_NAV_CELL,
  ROYAL_ARENA_NAV_COLS,
  ROYAL_ARENA_NAV_MIN_X,
  ROYAL_ARENA_NAV_MIN_Z,
  ROYAL_ARENA_NAV_RLE_B64,
  ROYAL_ARENA_NAV_ROWS,
  ROYAL_ARENA_RED_SPAWNS,
} from './royalArenaNavData';

export {
  ROYAL_ARENA_BLUE_SPAWNS,
  ROYAL_ARENA_HALF_X,
  ROYAL_ARENA_HALF_Z,
  ROYAL_ARENA_LADDERS,
  ROYAL_ARENA_LIGHT_SPAN_X,
  ROYAL_ARENA_LIGHT_SPAN_Z,
  ROYAL_ARENA_MINIMAP_RECTS,
  ROYAL_ARENA_NAV_CELL,
  ROYAL_ARENA_NAV_COLS,
  ROYAL_ARENA_NAV_MIN_X,
  ROYAL_ARENA_NAV_MIN_Z,
  ROYAL_ARENA_NAV_ROWS,
  ROYAL_ARENA_RED_SPAWNS,
};

export const ROYAL_ARENA_NAV_MAX_X = ROYAL_ARENA_NAV_MIN_X + (ROYAL_ARENA_NAV_COLS - 1) * ROYAL_ARENA_NAV_CELL;
export const ROYAL_ARENA_NAV_MAX_Z = ROYAL_ARENA_NAV_MIN_Z + (ROYAL_ARENA_NAV_ROWS - 1) * ROYAL_ARENA_NAV_CELL;

export const ROYAL_ARENA_TEAM_SPAWNS: Record<Team, SpawnDef[]> = {
  blue: ROYAL_ARENA_BLUE_SPAWNS,
  red: ROYAL_ARENA_RED_SPAWNS,
};

let decodedGrid: Uint8Array | null = null;

function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

function getNavGridData(): Uint8Array {
  if (decodedGrid) return decodedGrid;
  const rle = decodeBase64(ROYAL_ARENA_NAV_RLE_B64);
  const out = new Uint8Array(ROYAL_ARENA_NAV_COLS * ROYAL_ARENA_NAV_ROWS);
  let pos = 0;
  for (let i = 0; i + 1 < rle.length; i += 2) {
    const val = rle[i];
    const run = rle[i + 1];
    const end = Math.min(out.length, pos + run);
    for (let k = pos; k < end; k++) out[k] = val;
    pos = end;
  }
  decodedGrid = out;
  return out;
}

function cellCodeAt(x: number, z: number): number {
  const i = Math.round((x - ROYAL_ARENA_NAV_MIN_X) / ROYAL_ARENA_NAV_CELL);
  const j = Math.round((z - ROYAL_ARENA_NAV_MIN_Z) / ROYAL_ARENA_NAV_CELL);
  if (i < 0 || i >= ROYAL_ARENA_NAV_COLS || j < 0 || j >= ROYAL_ARENA_NAV_ROWS) return 0;
  return getNavGridData()[j * ROYAL_ARENA_NAV_COLS + i];
}

export function royalArenaGroundHeightAt(x: number, z: number): number {
  const code = cellCodeAt(x, z);
  if (code > 0) return (code - 1) / 30;
  const data = getNavGridData();
  const ci = Math.round((x - ROYAL_ARENA_NAV_MIN_X) / ROYAL_ARENA_NAV_CELL);
  const cj = Math.round((z - ROYAL_ARENA_NAV_MIN_Z) / ROYAL_ARENA_NAV_CELL);
  for (let r = 1; r <= 3; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || ni >= ROYAL_ARENA_NAV_COLS || nj < 0 || nj >= ROYAL_ARENA_NAV_ROWS) continue;
        const c = data[nj * ROYAL_ARENA_NAV_COLS + ni];
        if (c > 0) return (c - 1) / 30;
      }
    }
  }
  return 0;
}

export function royalArenaNavExtraBlocked(x: number, z: number): boolean {
  return cellCodeAt(x, z) === 0;
}

export function royalArenaSpawnYaw(team: Team): number {
  // Blue spawns North (-Z) facing South (+Z -> Math.PI); Red spawns South (+Z) facing North (0).
  return team === 'blue' ? Math.PI : 0;
}

export function royalArenaBotGoalRect(
  team: Team,
  lane: BotLane,
  isSniper: boolean,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  if (isSniper) {
    return team === 'blue'
      ? { minX: -12, maxX: 12, minZ: -20, maxZ: -8 }
      : { minX: -12, maxX: 12, minZ: 8, maxZ: 20 };
  }
  if (lane === 'west') {
    return { minX: -14.5, maxX: -4.5, minZ: -16, maxZ: 16 };
  }
  if (lane === 'east') {
    return { minX: 4.5, maxX: 14.5, minZ: -16, maxZ: 16 };
  }
  return { minX: -7.5, maxX: 7.5, minZ: -12, maxZ: 12 };
}
