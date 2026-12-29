import { describe, expect, it } from 'vitest';
import { formatBuildVersion } from '../../../vite.config';

describe('build version', () => {
  it('uses UTC+8 and distinguishes commits made in the same minute', () => {
    const time = String(Date.parse('2026-12-31T16:00:15Z') / 1000);
    expect(formatBuildVersion(time, 'a123456')).toBe('2027.01.01.0000-a123456');
    expect(formatBuildVersion(time, 'b123456')).toBe('2027.01.01.0000-b123456');
  });
  it('uses a clear fallback when Git metadata is unavailable', () => {
    expect(formatBuildVersion('', '')).toBe('development');
    expect(formatBuildVersion('999999999999999999999999', 'a1')).toBe('development');
  });
});
