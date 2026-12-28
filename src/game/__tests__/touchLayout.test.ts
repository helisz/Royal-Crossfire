import { describe, expect, it } from 'vitest';
import {
  TOUCH_CONTROL_IDS,
  TOUCH_LAYOUT_STORAGE_KEY,
  clampTouchControlPosition,
  defaultTouchControlPosition,
  loadTouchLayout,
  parseTouchLayout,
  resolveTouchControlPositions,
  sanitizeTouchLayout,
  saveTouchLayout,
  touchControlBoxSize,
  type TouchViewport,
} from '../touchLayout';

function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(seed));
  return {
    getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

const viewport: TouchViewport = {
  width: 844,
  height: 390,
  safe: { top: 0, right: 44, bottom: 21, left: 44 },
};

describe('touch button layout preferences', () => {
  it('produces defaults for every control inside the safe viewport', () => {
    const positions = resolveTouchControlPositions({ enabled: false, positions: {} }, viewport);
    expect(Object.keys(positions).sort()).toEqual([...TOUCH_CONTROL_IDS].sort());
    for (const id of TOUCH_CONTROL_IDS) {
      const pos = positions[id];
      expect(pos.right).toBeGreaterThanOrEqual(viewport.safe.right + 4);
      expect(pos.bottom).toBeGreaterThanOrEqual(viewport.safe.bottom + 4);
    }
    // Reference layout: AIM bottom-right; JUMP above AIM; RELOAD upper-left; FIRE lower-left.
    const aimSize = Math.min(115.2, Math.max(86.4, viewport.width * 0.168));
    const satSize = Math.max(66, aimSize * 0.625);
    const halfSat = satSize / 2;
    const safeRight = Math.max(14, viewport.safe.right) + 4;
    const safeBottom = Math.max(12, viewport.safe.bottom) + 4;
    expect(positions.aim.right).toBe(Math.round(safeRight));
    expect(positions.aim.bottom).toBe(Math.round(safeBottom));
    expect(positions.jump.right).toBe(Math.round(safeRight + (aimSize - satSize) / 2));
    expect(positions.jump.bottom).toBe(Math.round(safeBottom + aimSize * 1.37 - halfSat));
    expect(positions.reload.right).toBe(Math.round(safeRight + aimSize * 1.20 - halfSat));
    expect(positions.reload.bottom).toBe(Math.round(safeBottom + aimSize * 1.06 - halfSat));
    expect(positions.fire.right).toBe(Math.round(safeRight + aimSize * 1.33 - halfSat));
    expect(positions.fire.bottom).toBe(Math.round(safeBottom + aimSize * 0.32 - halfSat));
    const center = (id: 'aim' | 'fire' | 'reload' | 'jump') => {
      const box = touchControlBoxSize(id, viewport);
      const p = positions[id];
      return {
        x: viewport.width - p.right - box.width / 2,
        y: viewport.height - p.bottom - box.height / 2,
      };
    };
    const ac = center('aim');
    const jc = center('jump');
    const rc = center('reload');
    const fc = center('fire');
    expect(Math.abs(jc.x - ac.x)).toBeLessThan(1);
    expect(jc.y).toBeLessThan(ac.y - aimSize * 0.82);
    expect(rc.x).toBeLessThan(ac.x);
    expect(rc.y).toBeLessThan(ac.y);
    expect(fc.x).toBeLessThan(ac.x);
    expect(fc.x).toBeLessThan(rc.x);
    expect(rc.y).toBeLessThan(fc.y);
    expect(ac.x).toBeGreaterThan(fc.x);
    expect(fc.y).toBeGreaterThan(ac.y);
  });

  it('uses saved right/bottom offsets and clamps them inside the viewport', () => {
    const positions = resolveTouchControlPositions(
      { enabled: true, positions: { fire: { right: 500, bottom: 500 }, aim: { right: -20, bottom: 0 } } },
      viewport,
    );
    expect(positions.fire.right).toBeLessThanOrEqual(viewport.width);
    expect(positions.fire.bottom).toBeLessThanOrEqual(viewport.height);
    expect(positions.aim.right).toBe(viewport.safe.right + 4);
    expect(positions.aim.bottom).toBe(viewport.safe.bottom + 4);
  });

  it('clamps individual positions by control size and safe area', () => {
    const clamped = clampTouchControlPosition('aim', { right: 9999, bottom: -30 }, viewport);
    expect(clamped.right).toBeLessThan(viewport.width);
    expect(clamped.bottom).toBe(viewport.safe.bottom + 4);
    const def = defaultTouchControlPosition('aim', viewport);
    expect(def.right).toBeCloseTo(Math.max(14, viewport.safe.right) + 4, 5);
    expect(def.bottom).toBeCloseTo(Math.max(12, viewport.safe.bottom) + 4, 5);
  });

  it('sanitizes invalid persisted data', () => {
    expect(sanitizeTouchLayout(null)).toEqual({ enabled: false, positions: {} });
    expect(
      sanitizeTouchLayout({
        enabled: true,
        positions: {
          fire: { right: '40', bottom: 55.4 },
          aim: { right: 'nope', bottom: 10 },
          nope: { right: 10, bottom: 10 },
        },
      }),
    ).toEqual({ enabled: true, positions: { fire: { right: 40, bottom: 55 } } });
    expect(parseTouchLayout('{bad json')).toEqual({ enabled: false, positions: {} });
  });

  it('loads and saves to local storage without throwing when unavailable', () => {
    const storage = memoryStorage();
    saveTouchLayout({ enabled: true, positions: { jump: { right: 120, bottom: 80 } } }, storage);
    expect(storage.getItem(TOUCH_LAYOUT_STORAGE_KEY)).toContain('"jump"');
    expect(loadTouchLayout(storage)).toEqual({
      enabled: true,
      positions: { jump: { right: 120, bottom: 80 } },
    });
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadTouchLayout(broken)).toEqual({ enabled: false, positions: {} });
    expect(() =>
      saveTouchLayout({ enabled: true, positions: {} }, broken),
    ).not.toThrow();
  });

  it('sizes AIM at +20% and FIRE/RELOAD/JUMP at 0.625× AIM/50% larger satellites', () => {
    const aim = touchControlBoxSize('aim', viewport);
    expect(aim.width).toBe(115.2);
    for (const id of ['fire', 'reload', 'jump'] as const) {
      const box = touchControlBoxSize(id, viewport);
      expect(box.width).toBe(72);
      expect(box.width).toBeCloseTo(aim.width * 0.625, 5);
    }
    // smaller phone width: clamps stay proportionally scaled (0.168 * 667 = 112.056, sat = 70.035)
    const narrow = { width: 667, height: 375, safe: viewport.safe };
    expect(touchControlBoxSize('aim', narrow).width).toBeCloseTo(112.056, 3);
    expect(touchControlBoxSize('fire', narrow).width).toBeCloseTo(70.035, 3);
  });
});
