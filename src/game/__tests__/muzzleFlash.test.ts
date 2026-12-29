import { describe, expect, it, vi } from 'vitest';
import { FLASH_CONFIGS, createMuzzleFlash, burstFrames } from '../muzzleFlash.js';

describe('muzzleFlash (Borderlands cel-shaded)', () => {
  it('defines distinct configs for all 6 weapon types', () => {
    expect(Object.keys(FLASH_CONFIGS)).toEqual(['pistol', 'smg', 'shotgun', 'hmg', 'rifle', 'sniper']);
    expect(FLASH_CONFIGS.rifle.duration).toBe(0.065);
    expect(FLASH_CONFIGS.pistol.duration).toBe(0.045);
    expect(FLASH_CONFIGS.smg.duration).toBe(0.045);
    expect(FLASH_CONFIGS.shotgun.duration).toBe(0.07);
    expect(FLASH_CONFIGS.hmg.duration).toBe(0.05);
    expect(FLASH_CONFIGS.hmg.adsDuration).toBe(0.04);
    expect(FLASH_CONFIGS.sniper.color).toBe('#B89455');
    expect(FLASH_CONFIGS.sniper.lightColor).toBe('#B89455');
  });

  it('triggers, decays light linearly, and hides group after duration', () => {
    const flash = createMuzzleFlash('shotgun');
    expect(flash.group.visible).toBe(false);
    expect(flash.light?.intensity).toBe(0);

    flash.trigger(false);
    expect(flash.group.visible).toBe(true);
    expect(flash.light?.intensity).toBeCloseTo(FLASH_CONFIGS.shotgun.lightIntensity, 4);

    flash.update(FLASH_CONFIGS.shotgun.duration / 2);
    expect(flash.group.visible).toBe(true);
    expect(flash.light?.intensity).toBeCloseTo(FLASH_CONFIGS.shotgun.lightIntensity * 0.5, 4);

    flash.update(FLASH_CONFIGS.shotgun.duration);
    expect(flash.light?.intensity).toBe(0);
    // Lingering embers / smoke keep the FX group alive briefly, then fully hide it.
    flash.update(1.5);
    expect(flash.group.visible).toBe(false);
    flash.dispose();
  });

  it('reduces light intensity and pushes flash along -Z in ADS mode', () => {
    const flash = createMuzzleFlash('pistol');
    flash.trigger(true);
    expect(flash.group.visible).toBe(true);
    expect(flash.light?.intensity).toBeCloseTo(
      FLASH_CONFIGS.pistol.lightIntensity * FLASH_CONFIGS.pistol.adsLightMult,
      4,
    );
    const offsetGroup = flash.group.children[0];
    expect(offsetGroup.position.z).toBeLessThan(0);
    flash.dispose();
  });

  it('hides 3D mesh and emits onScopeFlash when sniper fires in full Scope-In ADS', () => {
    const onScopeFlash = vi.fn();
    const flash = createMuzzleFlash('sniper', { onScopeFlash });
    flash.trigger(true, { scopeIn: true });

    const offsetGroup = flash.group.children[0];
    const meshRoot = offsetGroup.children[0];
    expect(meshRoot.visible).toBe(false);
    expect(onScopeFlash).toHaveBeenCalledWith({
      color: '#B89455',
      duration: FLASH_CONFIGS.sniper.adsDuration,
    });
    expect(flash.light?.intensity).toBeGreaterThan(0);

    // Half-ADS keeps side muzzle-brake vents visible
    flash.trigger(true, { scopeIn: false });
    expect(meshRoot.visible).toBe(true);
    flash.dispose();
  });

  it('adds castle palette overrides without changing base colors', () => {
    const onScopeBase = vi.fn();
    const onScopeCastle = vi.fn();
    const b = createMuzzleFlash('sniper', { onScopeFlash: onScopeBase });
    const c = createMuzzleFlash('sniper', { variant: 'castle', onScopeFlash: onScopeCastle });
    b.trigger(true, { scopeIn: true });
    c.trigger(true, { scopeIn: true });
    expect(onScopeBase).toHaveBeenCalledWith(expect.objectContaining({ color: '#B89455' }));
    expect(onScopeCastle).toHaveBeenCalledWith(expect.objectContaining({ color: '#EFE5CE' }));
    b.dispose();
    c.dispose();
  });

  it('maps lmg alias cleanly to hmg config', () => {
    const flash = createMuzzleFlash('lmg');
    flash.trigger(false);
    expect(flash.light?.intensity).toBeCloseTo(FLASH_CONFIGS.hmg.lightIntensity, 4);
    flash.dispose();
  });
});

describe('castle burst sheets', () => {
  it('shares the three drawings for each gun and keeps all six patterns distinct', () => {
    const weapons = ['pistol', 'smg', 'shotgun', 'lmg', 'sniper', 'rifle'] as const;
    const shapes = new Set<number>();
    for (const id of weapons) {
      const frames = burstFrames(id);
      expect(frames).toBe(burstFrames(id));
      expect(frames).toHaveLength(3);
      for (const texture of frames) {
        const data = texture.image.data as Uint8Array;
        shapes.add(data.reduce((sum, n) => sum + n, 0));
      }
    }
    expect(shapes.size).toBe(18);
    expect(burstFrames('lmg')).toBe(burstFrames('hmg'));
  });
  it('restarts a burst and respects a scoped shot', () => {
    const flash = createMuzzleFlash('sniper', { gold: true });
    flash.trigger(false);
    const root = flash.group.children[0].children[0];
    const sprite = root.children[0] as import('three').Sprite;
    flash.update(0.05);
    expect(sprite.material.map).toBe(burstFrames('sniper')[1]);
    flash.trigger(false);
    expect(sprite.material.map).toBe(burstFrames('sniper')[0]);
    flash.trigger(true);
    expect(root.visible).toBe(false);
    flash.dispose();
  });
});
