import { describe, expect, it } from 'vitest';
import { KILL_SKULL_DISPLAY_MS, KILL_STREAK_WINDOW } from '../config';
import { applyKillToStreak, isKillstreakId, killstreakChargeGain } from '../killStreak';

describe('BF1-style kill streak scoring', () => {
  const fresh = { streak: 0, points: 0, lastKillAt: -10 };

  it('awards 100 for a kill and +50 for a headshot', () => {
    const first = applyKillToStreak(fresh, 1.0, false);
    expect(first.streak).toBe(1);
    expect(first.points).toBe(100);
    const head = applyKillToStreak(fresh, 1.0, true);
    expect(head.streak).toBe(1);
    expect(head.points).toBe(150);
  });

  it('accumulates the streak score across double/triple/quad kills', () => {
    let s = applyKillToStreak(fresh, 1.0, false);
    s = applyKillToStreak(s, 1.8, false);
    expect(s.streak).toBe(2);
    expect(s.points).toBe(200); // DOUBLE KILL +200
    s = applyKillToStreak(s, 2.5, true);
    expect(s.streak).toBe(3);
    expect(s.points).toBe(350); // 100 + 100 + 150
    s = applyKillToStreak(s, 3.1, false);
    expect(s.streak).toBe(4);
    expect(s.points).toBe(450);
  });

  it('starts a new streak after the multi-kill window and keeps skull display longer than the window', () => {
    const first = applyKillToStreak(fresh, 1.0, false);
    const late = applyKillToStreak(first, 1.0 + KILL_STREAK_WINDOW + 0.01, false);
    expect(late.streak).toBe(1);
    expect(late.points).toBe(100);
    // Each skull stays visible for its own fixed lifetime, longer than the streak window so
    // every skull in an active streak is still on screen when the next kill lands.
    expect(KILL_SKULL_DISPLAY_MS).toBeGreaterThan(KILL_STREAK_WINDOW * 1000);
  });
});

describe('CoD-style killstreak charge ramp', () => {
  it('requires 2+ kills to charge and fills to 100% at 5 kills', () => {
    expect(killstreakChargeGain(0)).toBe(0);
    expect(killstreakChargeGain(1)).toBe(0);
    expect(killstreakChargeGain(2)).toBe(15);
    expect(killstreakChargeGain(3)).toBe(20);
    expect(killstreakChargeGain(4)).toBe(30);
    expect(killstreakChargeGain(5)).toBe(35);
    const total = [1, 2, 3, 4, 5].reduce((sum, k) => sum + killstreakChargeGain(k), 0);
    expect(total).toBe(100);
  });

  it('validates killstreak IDs', () => {
    expect(isKillstreakId('clusterStrike')).toBe(true);
    expect(isKillstreakId('cruiseMissile')).toBe(true);
    expect(isKillstreakId('attacker')).toBe(true);
    expect(isKillstreakId('invalid')).toBe(false);
  });
});
