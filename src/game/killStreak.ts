import { KILL_STREAK_WINDOW } from './config';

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
