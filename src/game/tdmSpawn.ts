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
  /** True when an enemy has an unobstructed line to the candidate's torso. */
  hasLineOfSight?: (enemy: TdmSpawnActor, candidate: TdmSpawnCandidate) => boolean;
  rng?: () => number;
}

export const TDM_SPAWN_MIN_SEPARATION = 1.5;
export const TDM_SPAWN_RECENT_WINDOW = 7;
/** Number of top cheap-scored candidates that get full line-of-sight re-scoring. */
const LOS_SHORTLIST_SIZE = 64;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Deterministic COD-style TDM spawn score for one candidate.
 *
 * Priorities:
 *  1. Stay away from living enemies, especially close/visible/facing ones (dominant penalty).
 *  2. Spawn near living teammates (squad anchor), but not stacked on top of them.
 *  3. Prefer open space (high precomputed openness).
 *  4. Avoid reusing a recently used spawn pad (anti spawn-trap / variety).
 */
export function scoreTdmSpawnCandidate(
  candidate: TdmSpawnCandidate,
  team: Team,
  excludeId: string,
  actors: readonly TdmSpawnActor[],
  time: number,
  recent: readonly RecentTdmSpawn[],
  hasLineOfSight?: (enemy: TdmSpawnActor, candidate: TdmSpawnCandidate) => boolean,
): number {
  let score = 0;

  let nearestMate = Infinity;
  let matesNear = 0;
  let enemyPressure = 0;

  for (const actor of actors) {
    if (!actor.id || actor.id === excludeId) continue;
    const d = dist2D(actor.x, actor.z, candidate.x, candidate.z);
    if (actor.team === team) {
      if (d < nearestMate) nearestMate = d;
      if (d <= 14) matesNear++;
    } else {
      if (d < 30) {
        const t = clamp01(1 - d / 30);
        enemyPressure += 70 * t * t;
        if (d < 12) enemyPressure += 160 * ((12 - d) / 12) ** 2;
        if (d < 6) enemyPressure += 240 * (6 - d) / 6;
      }
      if (hasLineOfSight && d < 34 && hasLineOfSight(actor, candidate)) {
        const t = clamp01(1 - d / 34);
        let facing = 0.75;
        if (typeof actor.yaw === 'number') {
          const fx = -Math.sin(actor.yaw);
          const fz = -Math.cos(actor.yaw);
          const dx = candidate.x - actor.x;
          const dz = candidate.z - actor.z;
          const len = Math.max(0.001, Math.hypot(dx, dz));
          const dot = (dx * fx + dz * fz) / len;
          facing = dot > 0.25 ? 1.35 : 0.65;
        }
        enemyPressure += 95 * t * t * facing;
        if (d < 14) enemyPressure += 120 * ((14 - d) / 14) * facing;
      }
    }
  }
  score -= enemyPressure;

  if (nearestMate < Infinity) {
    // Reward closeness to the nearest living teammate (ideal 2-12m, gentle falloff farther away).
    const closeness = clamp01(1 - Math.max(0, nearestMate - 2) / 18);
    score += 70 * Math.pow(closeness, 1.15);
    score += Math.min(3, matesNear) * 9;
    if (nearestMate < 2.4) score -= (2.4 - nearestMate) * 45;
  }

  // Open, roomy ground is much better than corners / doorway choke points.
  score += 32 * clamp01(candidate.openness);

  // Don't immediately reuse a pad (anti spawn-trap and better spread).
  for (const r of recent) {
    const age = time - r.at;
    if (age < 0 || age > TDM_SPAWN_RECENT_WINDOW) continue;
    const d = dist2D(r.x, r.z, candidate.x, candidate.z);
    if (d < 3.2) {
      score -= 55 * (1 - age / TDM_SPAWN_RECENT_WINDOW) * (1 - d / 3.2);
    }
  }

  return score;
}

/** Choose a TDM respawn point across the whole walkable map using COD-style rules. */
export function chooseTdmSpawn(query: TdmSpawnQuery): TdmSpawnCandidate | null {
  const { candidates, team, excludeId, actors, time, recent, hasLineOfSight } = query;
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
      scoreTdmSpawnCandidate(candidate, team, excludeId, actors, time, recent) +
      rng() * 4,
  }));
  cheap.sort((a, b) => b.score - a.score);

  // Shortlist the best spread-out candidates so a hidden gem isn't crowded out by one hotspot.
  const shortlist: TdmSpawnCandidate[] = [];
  for (const entry of cheap) {
    if (shortlist.length >= LOS_SHORTLIST_SIZE) break;
    let tooClose = false;
    for (const picked of shortlist) {
      if (dist2D(picked.x, picked.z, entry.candidate.x, entry.candidate.z) < 1.25) {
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
      scoreTdmSpawnCandidate(candidate, team, excludeId, actors, time, recent, hasLineOfSight) +
      rng() * 2.5,
  }));
  final.sort((a, b) => b.score - a.score);
  if (final.length === 0) return null;
  // Pick randomly among a few near-tied best spots so consecutive respawns vary naturally.
  const best = final[0].score;
  const top = final.filter((entry) => entry.score >= best - 2.5).slice(0, 4);
  const chosen = top[Math.floor(rng() * top.length)] ?? final[0];
  return chosen.candidate;
}
