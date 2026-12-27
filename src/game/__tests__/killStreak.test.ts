import { describe, expect, it } from 'vitest';
import { KILL_SKULL_DISPLAY_MS, KILL_STREAK_WINDOW } from '../config';
import { applyKillToStreak } from '../killStreak';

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
