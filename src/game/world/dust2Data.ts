import type { NavGrid } from '../nav';
import type { BotLane, NavPoint, Team } from '../types';
import type { SpawnDef } from './mapData';
import {
  DUST2_BLUE_SPAWNS,
  DUST2_HALF_X,
  DUST2_HALF_Z,
  DUST2_MINIMAP_RECTS,
  DUST2_NAV_CELL,
  DUST2_NAV_COLS,
  DUST2_NAV_MIN_X,
  DUST2_NAV_MIN_Z,
  DUST2_NAV_RLE_B64,
  DUST2_NAV_ROWS,
  DUST2_OVERPASS,
  DUST2_RED_SPAWNS,
} from './dust2NavData';

export {
  DUST2_BLUE_SPAWNS,
  DUST2_HALF_X,
  DUST2_HALF_Z,
  DUST2_MINIMAP_RECTS,
  DUST2_NAV_CELL,
  DUST2_NAV_COLS,
  DUST2_NAV_MIN_X,
  DUST2_NAV_MIN_Z,
  DUST2_NAV_ROWS,
  DUST2_OVERPASS,
  DUST2_RED_SPAWNS,
};

export const DUST2_NAV_MAX_X = DUST2_NAV_MIN_X + (DUST2_NAV_COLS - 1) * DUST2_NAV_CELL;
export const DUST2_NAV_MAX_Z = DUST2_NAV_MIN_Z + (DUST2_NAV_ROWS - 1) * DUST2_NAV_CELL;

export const DUST2_TEAM_SPAWNS: Record<Team, SpawnDef[]> = {
  blue: DUST2_BLUE_SPAWNS,
  red: DUST2_RED_SPAWNS,
};

/** Iconic A & B site markers for HUD minimap clarity. */
export const DUST2_SITES: Record<'A' | 'B', { x: number; z: number }> = {
  A: { x: 26.5, z: -30.5 },
  B: { x: -28.0, z: -28.5 },
};

/** Decoded RLE grid: 0 = blocked/void, 1..255 = (val - 1) / 30 metres. */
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
  const rle = decodeBase64(DUST2_NAV_RLE_B64);
  const out = new Uint8Array(DUST2_NAV_COLS * DUST2_NAV_ROWS);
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
  const i = Math.round((x - DUST2_NAV_MIN_X) / DUST2_NAV_CELL);
  const j = Math.round((z - DUST2_NAV_MIN_Z) / DUST2_NAV_CELL);
  if (i < 0 || i >= DUST2_NAV_COLS || j < 0 || j >= DUST2_NAV_ROWS) return 0;
  return getNavGridData()[j * DUST2_NAV_COLS + i];
}

/** True when an actor is on the upper A-Short Catwalk overpass above CT Spawn ramp. */
export function onDust2Catwalk(x: number, z: number, feetY: number): boolean {
  return (
    feetY >= 4.1 &&
    x >= DUST2_OVERPASS.minX &&
    x <= DUST2_OVERPASS.maxX &&
    z >= DUST2_OVERPASS.minZ &&
    z <= DUST2_OVERPASS.maxZ
  );
}

/** Primary walkable ground elevation from the baked Dust2 heightfield (smooth bilinear fallback). */
export function dust2GroundHeightAt(x: number, z: number): number {
  const code = cellCodeAt(x, z);
  if (code > 0) return (code - 1) / 30;
  // Nearest valid neighbor within 2 cells so edge queries stay grounded
  const data = getNavGridData();
  const ci = Math.round((x - DUST2_NAV_MIN_X) / DUST2_NAV_CELL);
  const cj = Math.round((z - DUST2_NAV_MIN_Z) / DUST2_NAV_CELL);
  for (let r = 1; r <= 3; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        const ni = ci + di;
        const nj = cj + dj;
        if (ni < 0 || ni >= DUST2_NAV_COLS || nj < 0 || nj >= DUST2_NAV_ROWS) continue;
        const c = data[nj * DUST2_NAV_COLS + ni];
        if (c > 0) return (c - 1) / 30;
      }
    }
  }
  return 0;
}

/** Blocks NavGrid cells outside the flood-filled playable Dust II arena. */
export function dust2NavExtraBlocked(x: number, z: number): boolean {
  return cellCodeAt(x, z) === 0;
}

/** Dual-level path helper bridging upper A-Short Catwalk to A-Site & Short Stairs. */
export function dust2Path(nav: NavGrid, from: NavPoint, to: NavPoint): NavPoint[] | null {
  const fromCat = onDust2Catwalk(from.x, from.z, from.y);
  const toCat = onDust2Catwalk(to.x, to.z, to.y);
  if (fromCat && toCat) {
    return [{ x: to.x, z: to.z, y: DUST2_OVERPASS.upperY }];
  }
  const catNorth: NavPoint = { x: 14.5, z: -29.8, y: DUST2_OVERPASS.upperY };
  const catSouth: NavPoint = { x: 13.5, z: -17.6, y: DUST2_OVERPASS.upperY };
  const pickBridge = (p: NavPoint) =>
    Math.hypot(p.x - catNorth.x, p.z - catNorth.z) < Math.hypot(p.x - catSouth.x, p.z - catSouth.z)
      ? catNorth
      : catSouth;

  const start = fromCat ? pickBridge(to) : from;
  const end = toCat ? pickBridge(from) : to;
  const path = nav.findPath(start.x, start.z, end.x, end.z);
  if (!path) return null;
  if (fromCat) path.unshift(start);
  if (toCat) path.push({ x: to.x, z: to.z, y: DUST2_OVERPASS.upperY });
  return path;
}

export function dust2SpawnYaw(team: Team): number {
  // Forward convention is (-sin(yaw), -cos(yaw)):
  // Blue (CT, North z ~ -26) faces South (+Z -> yaw = Math.PI);
  // Red (T, South z ~ +35) faces North (-Z -> yaw = 0).
  return team === 'blue' ? Math.PI : 0;
}

/**
 * Tactical goal rectangles for bots on Classic Dust II:
 * - west = B Tunnels & B Site
 * - mid = Mid Doors, Lower Tunnels & A-Short
 * - east = A Long & A Site
 */
export function dust2BotGoalRect(
  team: Team,
  lane: BotLane,
  isSniper: boolean,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  if (isSniper) {
    return team === 'blue'
      ? { minX: -14, maxX: 10, minZ: -28, maxZ: -12 } // CT Mid / Mid Doors watch
      : { minX: -8, maxX: 10, minZ: 6, maxZ: 26 }; // Top Mid / Palm watch
  }
  if (lane === 'west') {
    return team === 'blue'
      ? { minX: -35, maxX: -20, minZ: -34, maxZ: 12 } // B Site -> Upper B Tunnels
      : { minX: -35, maxX: -20, minZ: -36, maxZ: -14 }; // Push into B Site
  }
  if (lane === 'east') {
    return team === 'blue'
      ? { minX: 16, maxX: 38, minZ: -34, maxZ: 14 } // A Site -> A Long
      : { minX: 18, maxX: 38, minZ: -36, maxZ: -12 }; // Push A Long -> A Site
  }
  // Mid lane: Mid Doors, X-Box, A Short & CT Mid clash
  return { minX: -14, maxX: 16, minZ: -24, maxZ: 10 };
}
