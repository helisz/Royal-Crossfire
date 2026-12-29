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
 * Deterministic COD-style TDM spawn score for one candidate.
 *
 * Priorities:
 *  1. Stay out of active firefights, enemy proximity, and direct enemy line-of-sight (dominant penalty).
 *  2. Anchor near living out-of-combat teammates (sweet spot 3.5-16m, gentle falloff to 28m).
 *  3. Otherwise prefer roomy, open non-combat areas across the map (high precomputed openness).
 *  4. Avoid reusing recently used spawn areas (anti spawn-trap & map-wide variety).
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

  let nearestMate = Infinity;
  let nearestCalmMate = Infinity;
  let matesNear = 0;
  let enemyPressure = 0;

  const enemies: TdmSpawnActor[] = [];
  const teammates: TdmSpawnActor[] = [];
  for (const actor of actors) {
    if (!actor.id || actor.id === excludeId) continue;
    if (actor.team === team) teammates.push(actor);
    else enemies.push(actor);
  }

  for (const mate of teammates) {
    const d = dist2D(mate.x, mate.z, candidate.x, candidate.z);
    if (d < nearestMate) nearestMate = d;
    if (d <= 16) matesNear++;
    // Treat a teammate as "calm / out-of-combat" if no enemy is right on top of them.
    let mateInDanger = false;
    for (const enemy of enemies) {
      if (dist2D(mate.x, mate.z, enemy.x, enemy.z) < 10.5) {
        mateInDanger = true;
        break;
      }
    }
    if (!mateInDanger && d < nearestCalmMate) nearestCalmMate = d;
  }

  for (const enemy of enemies) {
    const d = dist2D(enemy.x, enemy.z, candidate.x, candidate.z);
    if (d < 26) {
      // Gentle radial pressure through walls beyond 13m so walled safe rooms near teammates remain viable.
      const t = clamp01(1 - d / 26);
      enemyPressure += 38 * t * t;
      if (d < 13) enemyPressure += 175 * ((13 - d) / 13) ** 2;
      if (d < 6.5) enemyPressure += 260 * ((6.5 - d) / 6.5);
    }
    if (hasLineOfSight && d < 42 && hasLineOfSight(enemy, candidate)) {
      const t = clamp01(1 - d / 42);
      let facing = 0.8;
      if (typeof enemy.yaw === 'number') {
        const fx = -Math.sin(enemy.yaw);
        const fz = -Math.cos(enemy.yaw);
        const dx = candidate.x - enemy.x;
        const dz = candidate.z - enemy.z;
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
    if (d < 11.5) {
      score -= 115 * (1 - age / TDM_COMBAT_MEMORY_WINDOW) * (1 - d / 11.5);
    }
  }

  const anchorDist = nearestCalmMate < Infinity ? nearestCalmMate : nearestMate;
  if (anchorDist < Infinity) {
    // Reward closeness to living teammates (sweet spot 3-16m, gentle falloff out to 28m for large maps like Dust II).
    const closeness = clamp01(1 - Math.max(0, anchorDist - 3) / 25);
    const weight = nearestCalmMate < Infinity ? 92 : 56;
    score += weight * Math.pow(closeness, 1.1);
    score += Math.min(3, matesNear) * 10;
    if (nearestMate < 2.4) score -= (2.4 - nearestMate) * 48;
  }

  // Open, roomy ground is much better than tight corners / doorway choke points.
  score += 36 * clamp01(candidate.openness);

  // Don't immediately reuse the same spawn zone (anti spawn-trap & map-wide spread).
  for (const r of recent) {
    const age = time - r.at;
    if (age < 0 || age > TDM_SPAWN_RECENT_WINDOW) continue;
    const d = dist2D(r.x, r.z, candidate.x, candidate.z);
    if (d < 7.0) {
      score -= 72 * (1 - age / TDM_SPAWN_RECENT_WINDOW) * (1 - d / 7.0);
    }
  }

  return score;
}

/** Choose a TDM respawn point across the whole walkable map using COD-style rules. */
export function chooseTdmSpawn(query: TdmSpawnQuery): TdmSpawnCandidate | null {
  const { candidates, team, excludeId, actors, time, recent, hasLineOfSight } = query;
  const recentCombat = query.recentCombat ?? [];
  const rng = query.rng ?? Math.random;
  if (candidates.length === 0) return null;

  // Hard separation from living combatants; relax only if the map is impossibly crowded.
  const living = actors.filter((a) => a.id && a.id !== excludeId);
  const teammates = living.filter((a) => a.team === team);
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

  // Adaptive spatial spread so large maps like Dust II (~3800 cells) sample the whole map
  // rather than filling the entire shortlist inside one far-away base corner.
  const minSpacing = Math.max(1.25, Math.min(5.0, Math.sqrt(pool.length) * 0.085));
  const shortlist: TdmSpawnCandidate[] = [];
  const tryAddSpaced = (entry: { candidate: TdmSpawnCandidate }, spacing: number): boolean => {
    for (const picked of shortlist) {
      if (dist2D(picked.x, picked.z, entry.candidate.x, entry.candidate.z) < spacing) {
        return false;
      }
    }
    shortlist.push(entry.candidate);
    return true;
  };

  // Bucket A: up to half the shortlist reserved for spatially spread candidates near living teammates.
  if (teammates.length > 0) {
    const mateQuota = Math.floor(LOS_SHORTLIST_SIZE / 2);
    for (const entry of cheap) {
      if (shortlist.length >= mateQuota) break;
      let nearMate = false;
      for (const mate of teammates) {
        const d = dist2D(mate.x, mate.z, entry.candidate.x, entry.candidate.z);
        if (d >= 2.2 && d <= 26) {
          nearMate = true;
          break;
        }
      }
      if (nearMate) tryAddSpaced(entry, Math.min(minSpacing, 3.2));
    }
  }

  // Bucket B: fill the rest with spatially spread open non-combat zones across the whole map.
  for (const entry of cheap) {
    if (shortlist.length >= LOS_SHORTLIST_SIZE) break;
    tryAddSpaced(entry, minSpacing);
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
  // Pick randomly among near-tied top safe spots so consecutive respawns feel fresh and natural.
  const best = final[0].score;
  const top = final.filter((entry) => entry.score >= best - 3.0).slice(0, 5);
  const chosen = top[Math.floor(rng() * top.length)] ?? final[0];
  return chosen.candidate;
}
