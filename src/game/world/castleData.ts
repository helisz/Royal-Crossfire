import type { BotLane, Team } from '../types';
import type { SpawnDef } from './mapData';
import type { NavGrid } from '../nav';
import type { NavPoint } from '../types';
import { CASTLE_COLLIDERS, CASTLE_TOWER_CIRCLES } from './castleColliders';

/**
 * DE_CASTLE (Castle Defense) — 65m x 65m asymmetric TDM map.
 *
 * Coordinate convention: game x = Blender x (east +), game z = -Blender y
 * (so north = -z, south = +z), y = up. Spawns/bomb sites were converted from
 * blender/de_castle/layout.json with the same mapping.
 */

/** Playable half extent (bounds clamp keeps players inside the 65x65 footprint). */
export const CASTLE_HALF = 32.3;
/** Navigation grid half extent. */
export const CASTLE_NAV_HALF = 32.3;
export const CASTLE_NAV_CELL = 0.625;

/** Wall-walk height of the north rampart. */
export const CASTLE_RAMPART_Y = 4.6;
/** A-site raised stone platform height. */
export const CASTLE_A_PLATFORM_Y = 0.95;
/** Dry moat floor height. */
export const CASTLE_MOAT_Y = -1.7;

/** Blue = CT (north-west terrace) */
export const CASTLE_BLUE_SPAWNS: SpawnDef[] = [
  { x: -29.12, z: -24.96 },
  { x: -30.16, z: -26.78 },
  { x: -28.6, z: -28.08 },
  { x: -30.42, z: -29.64 },
  { x: -29.38, z: -31.2 },
  { x: -30.68, z: -25.74 },
  { x: -31.46, z: -28.6 },
  { x: -28.47, z: -23.66 },
  { x: -30.94, z: -30.94 },
  { x: -31.2, z: -27.3 },
];

/** Red = T (south-east terrace) */
export const CASTLE_RED_SPAWNS: SpawnDef[] = [
  { x: 28.08, z: 29.12 },
  { x: 29.25, z: 27.95 },
  { x: 30.55, z: 27.04 },
  { x: 27.56, z: 31.2 },
  { x: 29.9, z: 30.42 },
  { x: 31.33, z: 28.86 },
  { x: 28.6, z: 26 },
  { x: 31.07, z: 30.68 },
  { x: 28.21, z: 25.09 },
  { x: 30.94, z: 25.35 },
];

export const CASTLE_TEAM_SPAWNS: Record<Team, SpawnDef[]> = {
  blue: CASTLE_BLUE_SPAWNS,
  red: CASTLE_RED_SPAWNS,
};

/** Bomb-site landmarks (A = NE courtyard, B = SW vaulted hall) — used as TDM landmarks / minimap labels. */
export const CASTLE_SITES = {
  a: { x: 17.42, z: -13.78 },
  b: { x: -16.77, z: 11.7 },
} as const;

/** Fallback spawn yaw (facing convention matches the rest of the game: forward = (-sin yaw, -cos yaw)). */
export function castleSpawnYaw(team: Team): number {
  // Blue CT (NW) faces south-east toward the T terrace; Red T (SE) faces north-west.
  return team === 'blue' ? -2.356 : 0.785;
}

/**
 * Walkable surface height at (x, z) in game space.
 *
 * Order matters: A platform / steps, rampart stairs, north wall walk,
 * bridges, moat rubble ramps, then the dry moat trench, else 0.
 */
export function castleGroundHeightAt(x: number, z: number): number {
  // A-site raised platform (Blender x[13.8,17], y[12.8,17] -> game z[-17,-12.8]) and its two south steps.
  if (x >= 17.94 && x <= 22.1 && z >= -22.1 && z <= -16.64) return CASTLE_A_PLATFORM_Y;
  if (x >= 18.72 && x <= 21.32) {
    if (z > -16.64 && z < -16.25) return 0.62;
    if (z >= -16.25 && z <= -15.86) return 0.3;
  }

  // Two flights in the well court, well clear of the side doorways.
  if (z <= -13 && z >= -22.1) {
    if ((x >= -7.15 && x <= -4.55) || (x >= 5.85 && x <= 8.45)) {
      return CASTLE_RAMPART_Y * ((-13 - z) / 9.1);
    }
  }

  // Garden switchbacks rise away from the centre to two flat landings.
  if (z >= -28.145 && z < -25.545 && Math.abs(x) >= 5.85 && Math.abs(x) <= 18.2) {
    return CASTLE_RAMPART_Y * Math.min(1, (Math.abs(x) - 5.85) / 9.1);
  }
  // North wall walkway top.
  if (x >= -24.05 && x <= 24.05 && z >= -25.545 && z <= -22.1) return CASTLE_RAMPART_Y;

  // Bridges and stone bridge stub across the dry moat (deck level 0).
  if (x >= -27.3 && x <= -24.05 && z >= -17.81 && z <= -14.95) return 0; // CT west bridge
  if (x >= -27.3 && x <= -24.05 && z >= -8.905 && z <= -5.655) return 0; // Open Main Gate bridge
  if (x >= -27.3 && x <= -24.05 && z >= 10.14 && z <= 13.26) return 0; // B-hall west postern bridge
  if (x >= 0.52 && x <= 4.68 && z >= 24.05 && z <= 27.3) return 0; // South gatehouse bridge
  if (x >= 24.05 && x <= 27.3 && z >= -0.39 && z <= 2.99) return 0; // East wooden bridge
  if (x >= 24.05 && x <= 27.3 && z >= 10.27 && z <= 13.13) return 0; // T-side east postern bridge
  if (z >= 26.325 && z <= 27.3 && x >= -0.715 && x <= 5.915) return 0; // South bridge shoulders
  // Two former west-moat pockets beside the CT bridge were filled as solid embankment.
  if (x >= -27.3 && x <= -24.05 && ((z >= -14.95 && z <= -8.905) || (z >= -24.05 && z <= -17.81))) return 0;

  // Rubble ramps out of the dry moat.
  if (x >= -16.64 && x <= -14.04 && z >= 24.05 && z <= 27.3) {
    return CASTLE_MOAT_Y * ((27.3 - z) / 3.25); // south ramp: 0 at z=21 -> -1.7 at z=18.5
  }
  if (z >= 16.9 && z <= 19.5 && x >= -27.3 && x <= -24.05) {
    return CASTLE_MOAT_Y * ((x + 27.3) / 3.25); // west ramp: 0 at x=-21 -> -1.7 at x=-18.5
  }
  if (z >= -16.9 && z <= -14.3 && x >= 24.05 && x <= 27.3) {
    return CASTLE_MOAT_Y * ((27.3 - x) / 3.25); // east ramp: 0 at x=21 -> -1.7 at x=18.5
  }
  if (x >= 13 && x <= 15.6 && z >= 24.05 && z <= 27.3) {
    return CASTLE_MOAT_Y * ((27.3 - z) / 3.25); // second south ramp (east of gatehouse)
  }
  if (z >= 7.15 && z <= 9.75 && x >= 24.05 && x <= 27.3) {
    return CASTLE_MOAT_Y * ((27.3 - x) / 3.25); // second east ramp (south of east gate)
  }
  if (z >= 1.95 && z <= 4.55 && x >= -27.3 && x <= -24.05) {
    return CASTLE_MOAT_Y * ((x + 27.3) / 3.25); // west ramp between Main Gate and west postern
  }
  if (z >= 13.78 && z <= 16.12 && x >= 24.05 && x <= 27.3) {
    return CASTLE_MOAT_Y * ((27.3 - x) / 3.25); // east ramp south of T postern
  }
  if (z >= 18.2 && z <= 20.28 && x >= 24.05 && x <= 27.3) {
    return CASTLE_MOAT_Y * ((27.3 - x) / 3.25); // east-moat pocket ramp by SE corner tower
  }
  // Solid embankment fills at the two south moat corners beside the corner towers.
  if (z >= 20.28 && z <= 27.3 && Math.abs(x) >= 24.7 && Math.abs(x) <= 27.3) return 0;

  // Dry moat trench floor (west / east / south strips).
  if (
    (x >= -27.3 && x <= -24.05 && z >= -24.05 && z <= 27.3) ||
    (x >= 24.05 && x <= 27.3 && z >= -24.05 && z <= 27.3) ||
    (z >= 24.05 && z <= 27.3 && x >= -24.05 && x <= 24.05)
  ) {
    return CASTLE_MOAT_Y;
  }

  return 0;
}

/** The side galleries share XZ with two west gates and the A platform. */
export function onCastleGallery(x: number, z: number, feetY: number): boolean {
  return feetY >= 4.35 && Math.abs(x) >= 18.2 && Math.abs(x) <= 22.1 && z >= -22.1 && z <= -5.2;
}

// The regular height grid includes the north wall and both sets of stairs.
// Link each straight upper aisle to its turn on the north wall without
// masking the separate ground-floor route under the same coordinates.
export function castlePath(nav: NavGrid, from: NavPoint, to: NavPoint): NavPoint[] | null {
  const aisle = (p: NavPoint) => onCastleGallery(p.x, p.z, p.y) ? Math.sign(p.x) * 20.2 : 0;
  const start = aisle(from), end = aisle(to);
  const deck = (x: number, z: number) => ({ x, z, y: CASTLE_RAMPART_Y });
  if (start && start === end) return [deck(start, to.z)];
  const entry = start ? deck(start, -23.55) : from;
  const exit = end ? deck(end, -23.55) : to;
  const path = nav.findPath(entry.x, entry.z, exit.x, exit.z);
  if (!path) return null;
  if (start) path.unshift(deck(start, from.z), entry);
  if (end) path.push(exit, deck(end, to.z));
  return path;
}

/** Circle collision against round towers (exact footprint vs the conservative bullet ray boxes). */
export function castleClearOfTowerCircles(
  x: number,
  z: number,
  clearance: number,
  feetY = 0,
): boolean {
  for (const c of CASTLE_TOWER_CIRCLES) {
    if (feetY + 1.8 < c.minY || feetY > c.maxY) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const rr = c.r + clearance;
    if (dx * dx + dz * dz < rr * rr) return false;
  }
  return true;
}

/** Push a circle (player/bot) out of round tower footprints. */
export function resolveCastleTowerCircles(
  x: number,
  z: number,
  radius: number,
  feetY = 0,
): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (let iter = 0; iter < 2; iter++) {
    for (const c of CASTLE_TOWER_CIRCLES) {
      if (feetY + 1.8 < c.minY || feetY > c.maxY) continue;
      const dx = px - c.x;
      const dz = pz - c.z;
      const minD = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-5) {
        px = c.x + minD;
        pz = c.z;
      } else {
        const push = minD / d;
        px = c.x + dx * push;
        pz = c.z + dz * push;
      }
    }
  }
  return { x: px, z: pz };
}

const upperBlockers = CASTLE_COLLIDERS.filter(c => c.mode === 'solid' && c.minY >= 4.5);
export function castleNavExtraBlocked(x: number, z: number): boolean {
  const h = castleGroundHeightAt(x, z);
  if (h < -0.6 || h === CASTLE_A_PLATFORM_Y) return true;
  if (!castleClearOfTowerCircles(x, z, 0.48, h)) return true;
  if (h > 3.2) {
    for (const c of upperBlockers) {
      if (x > c.minX - .45 && x < c.maxX + .45 && z > c.minZ - .45 && z < c.maxZ + .45) return true;
    }
  }
  return false;
}

/**
 * Bot lane goal rectangles (same contested regions for both teams; team-specific sniper spots).
 * west = Bombsite B vaulted hall, mid = Middle + Well courtyard, east = A courtyard + east lane.
 */
export function castleBotGoalRect(
  team: Team,
  lane: BotLane,
  isSniper: boolean,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  if (isSniper) {
    return team === 'blue'
      ? { minX: -9.1, maxX: 10.66, minZ: -20.02, maxZ: -11.44 } // Well Courtyard
      : { minX: 13.26, maxX: 21.06, minZ: -20.54, maxZ: -5.2 }; // A Courtyard
  }
  if (lane === 'west') {
    return { minX: -20.8, maxX: -12.48, minZ: 1.82, maxZ: 21.06 }; // Bombsite B hall
  }
  if (lane === 'east') {
    return { minX: 13.26, maxX: 21.06, minZ: -20.54, maxZ: 15.6 }; // A courtyard + east lane
  }
  return { minX: -9.1, maxX: 10.66, minZ: -20.02, maxZ: 8.06 }; // Middle + Well courtyard
}

// ---------------------------------------------------------------------------
// Minimap outline data (game coordinates; rects are {x, z, w, d} centered).
// ---------------------------------------------------------------------------
export interface CastleMapRect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface CastleMapCircle {
  x: number;
  z: number;
  r: number;
}

export const CASTLE_MINIMAP = {
  half: 32.5,
  moat: [
    { x: -25.675, z: 1.625, w: 3.25, d: 51.35 },
    { x: 25.675, z: 1.625, w: 3.25, d: 51.35 },
    { x: 0, z: 25.675, w: 48.1, d: 3.25 },
  ] as CastleMapRect[],
  bridges: [
    { x: -25.675, z: -16.38, w: 3.25, d: 2.86 }, // CT west bridge
    { x: -25.675, z: -7.28, w: 3.25, d: 3.25 }, // Main Gate bridge (open route)
    { x: -25.675, z: 11.7, w: 3.25, d: 3.12 }, // B-hall west postern bridge
    { x: 2.6, z: 25.675, w: 4.16, d: 3.25 }, // South gatehouse
    { x: 25.675, z: 1.3, w: 3.25, d: 3.38 }, // East wooden bridge
    { x: 25.675, z: 11.7, w: 3.25, d: 2.86 }, // T-side east postern bridge
  ] as CastleMapRect[],
  walls: [
    // north wall
    { x: 0, z: -23.8225, w: 48.1, d: 3.445 },
    // west wall (segments around postern / main gate / CT gate)
    { x: -23.075, z: 18.6225, w: 1.95, d: 10.855 },
    { x: -23.075, z: 2.4375, w: 1.95, d: 15.535 },
    { x: -23.075, z: -12.09, w: 1.95, d: 5.72 },
    { x: -23.075, z: -20.93, w: 1.95, d: 6.24 },
    // east wall (segments around south postern / east gate)
    { x: 23.075, z: 18.6225, w: 1.95, d: 10.855 },
    { x: 23.075, z: 6.5975, w: 1.95, d: 7.215 },
    { x: 23.075, z: -12.22, w: 1.95, d: 23.66 },
    // south wall (two segments around gatehouse)
    { x: -11.765, z: 23.075, w: 24.57, d: 1.95 },
    { x: 14.365, z: 23.075, w: 19.37, d: 1.95 },
    // B hall east + north (second east door added)
    { x: -11.05, z: 1.69, w: 1.04, d: 2.34 },
    { x: -11.05, z: 8.84, w: 1.04, d: 6.24 },
    { x: -11.05, z: 18.85, w: 1.04, d: 6.5 },
    { x: -20.241, z: 0, w: 3.705, d: 1.04 },
    { x: -12.896, z: 0, w: 3.705, d: 1.04 },
    // divider west (NW courtyard <-> middle / well)
    { x: -11.05, z: -20.41, w: 1.04, d: 3.38 },
    { x: -11.05, z: -11.7, w: 1.04, d: 6.76 },
    { x: -11.05, z: -2.34, w: 1.04, d: 4.68 },
    // divider east (A / east lane)
    { x: 12.35, z: -19.11, w: 1.04, d: 5.98 },
    { x: 12.35, z: -9.75, w: 1.04, d: 5.46 },
    { x: 12.35, z: 5.265, w: 1.04, d: 17.29 },
    { x: 12.35, z: 20.215, w: 1.04, d: 3.77 },
    // A south wall
    { x: 12.935, z: -3.9, w: 1.17, d: 1.04 },
    { x: 18.265, z: -3.9, w: 1.17, d: 1.04 },
    // transverse inner gate wall (extra east side arch)
    { x: -5.395, z: 17.68, w: 11.31, d: 1.17 },
    { x: 6.7925, z: 17.68, w: 3.705, d: 1.17 },
    { x: 11.6675, z: 17.68, w: 1.365, d: 1.17 },
    // well/middle arch wall (two side arches added)
    { x: -9.685, z: -10.66, w: 2.73, d: 0.91 },
    { x: -4.29, z: -10.66, w: 3.38, d: 0.91 },
    { x: 5.785, z: -10.66, w: 3.77, d: 0.91 },
    { x: 11.18, z: -10.66, w: 2.34, d: 0.91 },
    // crypt tunnel west wall
    { x: 18.525, z: 0, w: 0.65, d: 7.8 },
    ...[-5.5,-3.5,4.5,6.5].map(x => ({ x: x * 1.3, z: -17.55, w: 0.234, d: 9.1 })),
  ] as CastleMapRect[],
  towers: [
    { x: -24.05, z: -24.05, r: 3.315 },
    { x: 24.05, z: -24.05, r: 3.315 },
    { x: -24.05, z: 24.05, r: 3.315 },
    { x: 24.05, z: 24.05, r: 3.315 },
    { x: -24.96, z: -3.575, r: 2.47 },
    { x: -24.96, z: -10.985, r: 2.47 },
    { x: -24.96, z: -13.715, r: 1.716 },
    { x: -24.96, z: -19.045, r: 1.716 },
    { x: -1.56, z: 24.96, r: 2.275 },
    { x: 6.76, z: 24.96, r: 2.275 },
    { x: 24.96, z: 4.355, r: 1.625 },
    { x: 24.96, z: -1.755, r: 1.625 },
  ] as CastleMapCircle[],
  zones: [
    { x: -16.835, z: 11.31, w: 10.53, d: 21.58 }, // B hall
    { x: 17.485, z: -13.26, w: 9.23, d: 17.68 }, // A courtyard
    { x: 0.65, z: -16.614, w: 22.36, d: 10.985 }, // Well courtyard
    { x: 0.65, z: 0, w: 22.36, d: 20.54 }, // Middle
    { x: 17.485, z: 9.1, w: 9.23, d: 26 }, // East lane
    { x: -16.835, z: -11.31, w: 10.53, d: 21.58 }, // NW courtyard
    { x: 0.65, z: 13.689, w: 22.36, d: 6.825 }, // South approach
    { x: 0.65, z: 20.189, w: 22.36, d: 3.835 }, // Vestibule
    { x: 30.615, z: 8.19, w: 3.51, d: 6.5 }, // Blacksmith
  ] as CastleMapRect[],
  galleries: [
    { x: 0, z: -23.8225, w: 41, d: 3.445 },
    ...[-20.15,20.15].map(x => ({ x, z: -13.65, w: 3.9, d: 16.9 })),
  ],
  platforms: [
    ...[-5.85,7.15].map(x => ({ x, z: -17.55, w: 2.6, d: 9.1 })),
    ...[-12.025,12.025].map(x => ({ x, z: -26.845, w: 12.35, d: 2.6 })),
    { x: 20.02, z: -19.37, w: 4.16, d: 5.46 }, // A raised platform
  ] as CastleMapRect[],
  circles: [
    { x: 1.56, z: -17.42, r: 1.235 }, // Well
    { x: 17.16, z: -14.04, r: 1.04 }, // A basin
    { x: 0.65, z: -0.325, r: 3.25 }, // Central courtyard pool
  ] as CastleMapCircle[],
};
