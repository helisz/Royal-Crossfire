import * as THREE from 'three';
import { makeBox } from '../physics';
import type { BotLane, Team } from '../types';
import type { SpawnDef } from './mapData';
import {
  ROYAL_ASSAULT_BLUE_SPAWNS,
  ROYAL_ASSAULT_HALF_X,
  ROYAL_ASSAULT_HALF_Z,
  ROYAL_ASSAULT_LADDERS,
  ROYAL_ASSAULT_MINIMAP_RECTS,
  ROYAL_ASSAULT_NAV_CELL,
  ROYAL_ASSAULT_NAV_COLS,
  ROYAL_ASSAULT_NAV_MIN_X,
  ROYAL_ASSAULT_NAV_MIN_Z,
  ROYAL_ASSAULT_NAV_RLE_B64,
  ROYAL_ASSAULT_NAV_ROWS,
  ROYAL_ASSAULT_RED_SPAWNS,
  ROYAL_ASSAULT_SEAL_BOXES,
} from './royalAssaultNavData';

export {
  ROYAL_ASSAULT_BLUE_SPAWNS,
  ROYAL_ASSAULT_HALF_X,
  ROYAL_ASSAULT_HALF_Z,
  ROYAL_ASSAULT_LADDERS,
  ROYAL_ASSAULT_MINIMAP_RECTS,
  ROYAL_ASSAULT_NAV_CELL,
  ROYAL_ASSAULT_NAV_COLS,
  ROYAL_ASSAULT_NAV_MIN_X,
  ROYAL_ASSAULT_NAV_MIN_Z,
  ROYAL_ASSAULT_NAV_ROWS,
  ROYAL_ASSAULT_RED_SPAWNS,
  ROYAL_ASSAULT_SEAL_BOXES,
};

export const ROYAL_ASSAULT_NAV_MAX_X = ROYAL_ASSAULT_NAV_MIN_X + (ROYAL_ASSAULT_NAV_COLS - 1) * ROYAL_ASSAULT_NAV_CELL;
export const ROYAL_ASSAULT_NAV_MAX_Z = ROYAL_ASSAULT_NAV_MIN_Z + (ROYAL_ASSAULT_NAV_ROWS - 1) * ROYAL_ASSAULT_NAV_CELL;

export const ROYAL_ASSAULT_TEAM_SPAWNS: Record<Team, SpawnDef[]> = {
  blue: ROYAL_ASSAULT_BLUE_SPAWNS,
  red: ROYAL_ASSAULT_RED_SPAWNS,
};

/** THREE.Box3 instances sealing air ducts/vents and the upper Hostage Room. */
export function getRoyalAssaultSealBoxes(): THREE.Box3[] {
  return ROYAL_ASSAULT_SEAL_BOXES.map((b) => makeBox(b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ));
}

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
  const rle = decodeBase64(ROYAL_ASSAULT_NAV_RLE_B64);
  const out = new Uint8Array(ROYAL_ASSAULT_NAV_COLS * ROYAL_ASSAULT_NAV_ROWS);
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
  const i = Math.round((x - ROYAL_ASSAULT_NAV_MIN_X) / ROYAL_ASSAULT_NAV_CELL);
  const j = Math.round((z - ROYAL_ASSAULT_NAV_MIN_Z) / ROYAL_ASSAULT_NAV_CELL);
  if (i < 0 || i >= ROYAL_ASSAULT_NAV_COLS || j < 0 || j >= ROYAL_ASSAULT_NAV_ROWS) return 0;
  return getNavGridData()[j * ROYAL_ASSAULT_NAV_COLS + i];
}

export function royalAssaultGroundHeightAt(x: number, z: number): number {
  const code = cellCodeAt(x, z);
  if (code > 0) return (code - 1) / 30;
  const data = getNavGridData();
  const ci = Math.round((x - ROYAL_ASSAULT_NAV_MIN_X) / ROYAL_ASSAULT_NAV_CELL);
  const cj = Math.round((z - ROYAL_ASSAULT_NAV_MIN_Z) / ROYAL_ASSAULT_NAV_CELL);
  for (let r = 1; r <= 3; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || ni >= ROYAL_ASSAULT_NAV_COLS || nj < 0 || nj >= ROYAL_ASSAULT_NAV_ROWS) continue;
        const c = data[nj * ROYAL_ASSAULT_NAV_COLS + ni];
        if (c > 0) return (c - 1) / 30;
      }
    }
  }
  return 0;
}

export function royalAssaultNavExtraBlocked(x: number, z: number): boolean {
  return cellCodeAt(x, z) === 0;
}

export function royalAssaultSpawnYaw(team: Team): number {
  // Blue spawns South street facing North (-Z -> 0); Red spawns North warehouse facing South (Math.PI).
  return team === 'blue' ? 0 : Math.PI;
}

export function royalAssaultBotGoalRect(
  team: Team,
  lane: BotLane,
  isSniper: boolean,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  if (isSniper) {
    return team === 'blue'
      ? { minX: -19, maxX: -12, minZ: -18, maxZ: 6 } // Street Overpass Bridge watch
      : { minX: 6, maxX: 24, minZ: -20, maxZ: -12 }; // Warehouse Main Gate watch
  }
  if (lane === 'west') {
    // West street & back warehouse door flank
    return { minX: -32, maxX: -2, minZ: -22, maxZ: 8 };
  }
  if (lane === 'east') {
    // Main warehouse loading bay & east yard
    return { minX: 10, maxX: 26, minZ: -28, maxZ: 10 };
  }
  // Mid lane: Street plaza <-> Warehouse front gate clash
  return { minX: -10, maxX: 22, minZ: -22, maxZ: 8 };
}
