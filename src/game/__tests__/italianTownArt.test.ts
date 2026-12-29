import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAPS } from '../config';
import { buildItalianTown, type RaySolid } from '../world/buildItalianTown';
import { createTownLightPlaceholder, paintTownMaterial } from '../world/italianTownArt';
import {
  ITALIAN_LOGGIA,
  ITALIAN_LOGGIA_HEIGHT,
  italianGroundHeightAt,
} from '../world/italianTownData';
import { makeRampGeometry } from '../world/World';

describe('Italian Town (Medieval Florence) overhaul', () => {
  it('keeps mapId italian-town and display name Italian Town', () => {
    const entry = MAPS.find((m) => m.id === 'italian-town');
    expect(entry).toBeDefined();
    expect(entry?.name).toBe('Italian Town');
    expect(entry?.size).toBe('72×48m');
  });

  it('ships the baked RGB ground lightmap and illustrated Florence thumbnail', () => {
    const lightPath = resolve(process.cwd(), 'public/maps/italian_town_light.png');
    expect(existsSync(lightPath)).toBe(true);
    const bytes = readFileSync(lightPath);
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(bytes.length).toBeGreaterThan(20_000);

    const thumbPath = resolve(process.cwd(), 'public/arenas/italian-town.webp');
    expect(existsSync(thumbPath)).toBe(true);
    expect(readFileSync(thumbPath).length).toBeGreaterThan(10_000);
  });

  it('builds toon-shaded Florentine materials, ink outlines, and Loggia Terrace without standard PBR mats', () => {
    const scene = new THREE.Scene();
    const interiorBoxes: THREE.Box3[] = [];
    const boundaryBoxes: THREE.Box3[] = [];
    const raySolids: RaySolid[] = [];
    const mats: THREE.Material[] = [];

    const result = buildItalianTown(
      scene,
      interiorBoxes,
      raySolids,
      boundaryBoxes,
      (m) => {
        mats.push(m);
        return m;
      },
      makeRampGeometry,
      false,
    );

    expect(boundaryBoxes.length).toBe(4);
    expect(interiorBoxes.length).toBeGreaterThan(25);
    expect(raySolids.length).toBeGreaterThan(interiorBoxes.length);
    expect(result.fountainWater).not.toBeNull();
    expect(result.healthPads).toHaveLength(1);

    // Every opaque surface uses MeshToonMaterial aligned with DE_CASTLE & Royal Dock.
    const toonMats = mats.filter((m) => m instanceof THREE.MeshToonMaterial);
    const standardMats = mats.filter((m) => m instanceof THREE.MeshStandardMaterial);
    expect(toonMats.length).toBeGreaterThanOrEqual(15);
    expect(standardMats.length).toBe(0);

    // Climbable Florentine Loggia Terrace elevation matches constant.
    const cx = (ITALIAN_LOGGIA.minX + ITALIAN_LOGGIA.maxX) / 2;
    const cz = (ITALIAN_LOGGIA.minZ + ITALIAN_LOGGIA.maxZ) / 2;
    expect(italianGroundHeightAt(cx, cz)).toBeCloseTo(ITALIAN_LOGGIA_HEIGHT, 3);

    // Shader hook attaches cleanly and caches per kind.
    const sample = new THREE.MeshToonMaterial({ color: '#dfd1b8' });
    paintTownMaterial(sample, 'floor', { value: createTownLightPlaceholder() });
    expect(sample.customProgramCacheKey()).toBe('florence-town-floor');
  });
});
