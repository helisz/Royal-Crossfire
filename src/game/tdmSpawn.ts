import type { Team } from './types';

export interface TdmSpawnCandidate {
  x: number;
  z: number;
  y: number;
  /** 0..1 precomputed openness (clear space around the point on every side). */
  openness: number;
}

export interface TdmSpawnActor {
  id: string;
  team: Team;
  x: number;
  z: number;
  y: number;
  yaw?: number;
}

export interface RecentTdmSpawn {
  x: number;
  z: number;
  at: number;
}

export interface TdmSpawnQuery {
  candidates: readonly TdmSpawnCandidate[];
  team: Team;
  excludeId: string;
  /** Living combatants other than the actor being spawned (y is feet height). */
  actors: readonly TdmSpawnActor[];
  time: number;
  recent: readonly RecentTdmSpawn[];
  /** Recent kill/firefight locations to treat as active combat zones. */
  recentCombat?: readonly RecentTdmSpawn[];
  /** True when an enemy has an unobstructed line to the candidate's torso. */
  hasLineOfSight?: (enemy: TdmSpawnActor, candidate: TdmSpawnCandidate) => boolean;
  rng?: () => number;
}

export const TDM_SPAWN_MIN_SEPARATION = 1.5;
export const TDM_SPAWN_RECENT_WINDOW = 11;
export const TDM_COMBAT_MEMORY_WINDOW = 10;
/** Number of spatially spread candidates that get full line-of-sight re-scoring. */
const LOS_SHORTLIST_SIZE = 96;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Deterministic TDM spawn score for one candidate.
 *
 * Priorities:
 *  1. Stay out of active firefights, enemy proximity, and direct enemy line-of-sight (dominant penalty).
 *  2. Prefer open, roomy non-combat ground across the whole map (do NOT bias toward clustering on teammates).
 *  3. Avoid reusing recently used spawn areas (anti spawn-trap & map-wide variety).
 */
export function scoreTdmSpawnCandidate(
  candidate: TdmSpawnCandidate,
  team: Team,
  excludeId: string,
  actors: readonly TdmSpawnActor[],
  time: number,
  recent: readonly RecentTdmSpawn[],
  hasLineOfSight?: (enemy: TdmSpawnActor, candidate: TdmSpawnCandidate) => boolean,
  recentCombat: readonly RecentTdmSpawn[] = [],
): number {
  let score = 0;
  let enemyPressure = 0;

  for (const actor of actors) {
    if (!actor.id || actor.id === excludeId) continue;
    const d = dist2D(actor.x, actor.z, candidate.x, candidate.z);
    if (actor.team === team) {
      // Do not prefer spawning near teammates; only keep slight breathing room so teammates don't stack.
      if (d < 2.4) score -= (2.4 - d) * 35;
      continue;
    }
    if (d < 30) {
      const t = clamp01(1 - d / 30);
      enemyPressure += 65 * t * t;
      if (d < 14) enemyPressure += 185 * ((14 - d) / 14) ** 2;
      if (d < 7) enemyPressure += 260 * ((7 - d) / 7);
    }
    if (hasLineOfSight && d < 42 && hasLineOfSight(actor, candidate)) {
      const t = clamp01(1 - d / 42);
      let facing = 0.8;
      if (typeof actor.yaw === 'number') {
        const fx = -Math.sin(actor.yaw);
        const fz = -Math.cos(actor.yaw);
        const dx = candidate.x - actor.x;
        const dz = candidate.z - actor.z;
        const len = Math.max(0.001, Math.hypot(dx, dz));
        const dot = (dx * fx + dz * fz) / len;
        facing = dot > 0.25 ? 1.4 : 0.7;
      }
      enemyPressure += 150 * t * t * facing;
      if (d < 18) enemyPressure += 160 * ((18 - d) / 18) * facing;
    }
  }
  score -= enemyPressure;

  // Avoid active firefight / recent kill zones.
  for (const c of recentCombat) {
    const age = time - c.at;
    if (age < 0 || age > TDM_COMBAT_MEMORY_WINDOW) continue;
    const d = dist2D(c.x, c.z, candidate.x, candidate.z);
    if (d < 12.5) {
      score -= 125 * (1 - age / TDM_COMBAT_MEMORY_WINDOW) * (1 - d / 12.5);
    }
  }

  // Prefer open, roomy non-combat ground across the map.
  score += 42 * clamp01(candidate.openness);

  // Don't immediately reuse the same spawn zone (anti spawn-trap & map-wide spread).
  for (const r of recent) {
    const age = time - r.at;
    if (age < 0 || age > TDM_SPAWN_RECENT_WINDOW) continue;
    const d = dist2D(r.x, r.z, candidate.x, candidate.z);
    if (d < 7.5) {
      score -= 78 * (1 - age / TDM_SPAWN_RECENT_WINDOW) * (1 - d / 7.5);
    }
  }

  return score;
}

/** Choose a TDM respawn point in an open, safe non-combat area across the whole walkable map. */
export function chooseTdmSpawn(query: TdmSpawnQuery): TdmSpawnCandidate | null {
  const { candidates, team, excludeId, actors, time, recent, hasLineOfSight } = query;
  const recentCombat = query.recentCombat ?? [];
  const rng = query.rng ?? Math.random;
  if (candidates.length === 0) return null;

  // Hard separation from living combatants; relax only if the map is impossibly crowded.
  const living = actors.filter((a) => a.id && a.id !== excludeId);
  let pool: TdmSpawnCandidate[] = [];
  for (const minSep of [TDM_SPAWN_MIN_SEPARATION, 1.0, 0.6, 0]) {
    pool = candidates.filter((c) => {
      for (const a of living) {
        if (dist2D(a.x, a.z, c.x, c.z) < minSep) return false;
      }
      return true;
    });
    if (pool.length > 0) break;
  }
  if (pool.length === 0) pool = [...candidates];

  // Pass 1: cheap scoring (no line-of-sight raycasts yet).
  const cheap = pool.map((candidate) => ({
    candidate,
    score:
      scoreTdmSpawnCandidate(candidate, team, excludeId, actors, time, recent, undefined, recentCombat) +
      rng() * 4,
  }));
  cheap.sort((a, b) => b.score - a.score);

  // Adaptive spatial spread so large maps like Dust II sample open non-combat regions across the whole map.
  const minSpacing = Math.max(1.25, Math.min(5.0, Math.sqrt(pool.length) * 0.085));
  const shortlist: TdmSpawnCandidate[] = [];
  for (const entry of cheap) {
    if (shortlist.length >= LOS_SHORTLIST_SIZE) break;
    let tooClose = false;
    for (const picked of shortlist) {
      if (dist2D(picked.x, picked.z, entry.candidate.x, entry.candidate.z) < minSpacing) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) shortlist.push(entry.candidate);
  }
  if (shortlist.length < Math.min(LOS_SHORTLIST_SIZE, cheap.length)) {
    for (const entry of cheap) {
      if (shortlist.length >= Math.min(LOS_SHORTLIST_SIZE, cheap.length)) break;
      if (!shortlist.includes(entry.candidate)) shortlist.push(entry.candidate);
    }
  }

  // Pass 2: full scoring including enemy line-of-sight / facing pressure.
  const final = shortlist.map((candidate) => ({
    candidate,
    score:
      scoreTdmSpawnCandidate(candidate, team, excludeId, actors, time, recent, hasLineOfSight, recentCombat) +
      rng() * 3.0,
  }));
  final.sort((a, b) => b.score - a.score);
  if (final.length === 0) return null;
  // Pick randomly among near-tied top open safe spots so consecutive respawns vary across the map.
  const best = final[0].score;
  const top = final.filter((entry) => entry.score >= best - 3.0).slice(0, 5);
  const chosen = top[Math.floor(rng() * top.length)] ?? final[0];
  return chosen.candidate;
}
