import { KILL_STREAK_WINDOW } from './config';
import type { KillstreakId } from './types';

export interface KillStreakState {
  streak: number;
  points: number;
  lastKillAt: number;
}

/**
 * Battlefield-style multi-kill streak update:
 * - kills within KILL_STREAK_WINDOW continue the streak;
 * - every kill contributes its base score (100, +50 headshot) to the cumulative streak total;
 * - kills outside the window start a fresh streak/score.
 */
export function applyKillToStreak(
  state: KillStreakState,
  now: number,
  headshot: boolean,
  windowSeconds = KILL_STREAK_WINDOW,
): KillStreakState {
  const baseKillPoints = 100 + (headshot ? 50 : 0);
  const inStreak = now - state.lastKillAt <= windowSeconds;
  return {
    streak: inStreak ? state.streak + 1 : 1,
    points: inStreak ? state.points + baseKillPoints : baseKillPoints,
    lastKillAt: now,
  };
}

export interface KillstreakDef {
  id: KillstreakId;
  name: string;
  shortName: string;
  blurb: string;
}

export const KILLSTREAK_ORDER: readonly KillstreakId[] = [
  'clusterStrike',
  'cruiseMissile',
  'attacker',
];

export const DEFAULT_KILLSTREAK: KillstreakId = 'clusterStrike';

export const KILLSTREAKS: Record<KillstreakId, KillstreakDef> = {
  clusterStrike: {
    id: 'clusterStrike',
    name: 'Cluster Strike',
    shortName: 'CLUSTER',
    blurb: 'Pull out a laser designator and mark a spot for 3 rounds of lethal airstrikes over 3s.',
  },
  cruiseMissile: {
    id: 'cruiseMissile',
    name: 'Cruise Missile',
    shortName: 'CRUISE',
    blurb: 'Overhead view for 5s. Enemies are framed in red; steer impact angle after the first second.',
  },
  attacker: {
    id: 'attacker',
    name: 'Attacker',
    shortName: 'ATTACKER',
    blurb: 'Summon 8 Fin Funnels in a ring: 3s red laser calibration followed by 3s of 8 lethal plasma beams.',
  },
};

export function isKillstreakId(value: unknown): value is KillstreakId {
  return value === 'clusterStrike' || value === 'cruiseMissile' || value === 'attacker';
}

/**
 * CoD-style killstreak charge gain for a single-life kill count:
 * - Kill 1: 0% (needs 2+ streak to start charging)
 * - Kill 2: +15% (15%)
 * - Kill 3: +20% (35%)
 * - Kill 4: +30% (65%)
 * - Kill 5+: +35% (100% — full at 5 kills)
 */
export function killstreakChargeGain(lifeStreak: number): number {
  if (lifeStreak < 2) return 0;
  if (lifeStreak === 2) return 15;
  if (lifeStreak === 3) return 20;
  if (lifeStreak === 4) return 30;
  return 35;
}
