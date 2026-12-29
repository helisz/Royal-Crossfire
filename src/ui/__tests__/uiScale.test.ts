import { describe, expect, it } from 'vitest';
import { computeResponsiveUiScale } from '../uiScale';

describe('computeResponsiveUiScale', () => {
  it('scales desktop UI synchronously around the 1280x720 baseline', () => {
    expect(computeResponsiveUiScale(1280, 720, false)).toBe(1);
    expect(computeResponsiveUiScale(1920, 1080, false)).toBe(1.5);
    expect(computeResponsiveUiScale(2560, 1440, false)).toBe(2);
    expect(computeResponsiveUiScale(960, 540, false)).toBe(0.75);
  });

  it('clamps extreme desktop sizes cleanly', () => {
    expect(computeResponsiveUiScale(640, 360, false)).toBe(0.72);
    expect(computeResponsiveUiScale(3840, 2160, false)).toBe(2.2);
  });

  it('uses limiting dimension on ultrawide and narrow aspect ratios', () => {
    expect(computeResponsiveUiScale(2560, 1080, false)).toBe(1.5);
    expect(computeResponsiveUiScale(1280, 1024, false)).toBe(1);
  });

  it('preserves ergonomic touch targets on small phones while scaling up tablets', () => {
    expect(computeResponsiveUiScale(844, 390, true)).toBe(1);
    expect(computeResponsiveUiScale(667, 375, true)).toBe(0.96);
    expect(computeResponsiveUiScale(1024, 768, true)).toBeCloseTo(1.213, 3);
  });

  it('guards invalid dimensions', () => {
    expect(computeResponsiveUiScale(0, 0, false)).toBe(1);
    expect(computeResponsiveUiScale(Number.NaN, 720, false)).toBe(1);
  });
});
