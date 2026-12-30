import { describe, expect, it } from 'vitest';
import { getAllMenuImageUrls, MENU_IMAGE_CACHE_NAME } from '../menuImages';

describe('menuImages preloader', () => {
  it('includes title background, logo, all class portraits, all arena previews, and all weapon art/silhouettes', () => {
    const urls = getAllMenuImageUrls('./');
    expect(MENU_IMAGE_CACHE_NAME).toBe('royal-crossfire-menu-images-v1');
    expect(urls.some((u) => u.includes('main_menu_bg'))).toBe(true);
    expect(urls.some((u) => u.includes('logo-royal-crossfire.svg'))).toBe(true);
    for (const arena of [
      'de-castle',
      'de-dust2',
      'italian-town',
      'royal-arena',
      'royal-assault',
      'shipment',
      'spooky-house',
    ]) {
      expect(urls).toContain(`./arenas/${arena}.webp`);
    }
    for (const weapon of ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'lmg']) {
      expect(urls).toContain(`./guns/${weapon}.png`);
      expect(urls).toContain(`./guns/small/${weapon}.png`);
      expect(urls).toContain(`./guns/${weapon}.svg`);
      expect(urls).toContain(`./guns/small/${weapon}.svg`);
    }
    // No duplicates
    expect(new Set(urls).size).toBe(urls.length);
  });
});
