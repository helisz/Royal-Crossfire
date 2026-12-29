import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAPS } from '../config';
import { buildShipment } from '../world/buildShipment';
import type { RaySolid } from '../world/buildItalianTown';
import { createDockLightPlaceholder, paintDockMaterial } from '../world/royalDockArt';

describe('Royal Dock (mapId: shipment) medieval overhaul', () => {
  it('keeps mapId shipment while exposing the Royal Dock display name', () => {
    const entry = MAPS.find((m) => m.id === 'shipment');
    expect(entry).toBeDefined();
    expect(entry?.name).toBe('Royal Dock');
    expect(entry?.size).toBe('40×40m');
  });

  it('ships the baked RGB ground lightmap and map thumbnail', () => {
    const lightPath = resolve(process.cwd(), 'public/maps/shipment_light.png');
    expect(existsSync(lightPath)).toBe(true);
    const bytes = readFileSync(lightPath);
    // Valid PNG header and non-trivial compressed payload.
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(bytes.length).toBeGreaterThan(20_000);

    const thumbPath = resolve(process.cwd(), 'public/arenas/shipment.webp');
    expect(existsSync(thumbPath)).toBe(true);
    expect(readFileSync(thumbPath).length).toBeGreaterThan(10_000);
  });

  it('builds toon-shaded materials and attaches ink outlines without breaking colliders', () => {
    const scene = new THREE.Scene();
    const interiorBoxes: THREE.Box3[] = [];
    const boundaryBoxes: THREE.Box3[] = [];
    const raySolids: RaySolid[] = [];
    const mats: THREE.Material[] = [];

    buildShipment(scene, interiorBoxes, raySolids, boundaryBoxes, (m) => {
      mats.push(m);
      return m;
    });

    expect(boundaryBoxes.length).toBe(4);
    expect(interiorBoxes.length).toBeGreaterThan(20);
    expect(raySolids.length).toBeGreaterThan(interiorBoxes.length);

    // Every non-emissive solid surface uses MeshToonMaterial aligned with DE_CASTLE.
    const toonMats = mats.filter((m) => m instanceof THREE.MeshToonMaterial);
    const standardMats = mats.filter((m) => m instanceof THREE.MeshStandardMaterial);
    expect(toonMats.length).toBeGreaterThanOrEqual(10);
    expect(standardMats.length).toBe(0);

    // Shader hook attaches cleanly and caches per kind.
    const sample = new THREE.MeshToonMaterial({ color: '#cfc3ab' });
    paintDockMaterial(sample, 'floor', { value: createDockLightPlaceholder() });
    expect(sample.customProgramCacheKey()).toBe('royal-dock-floor');
  });
});
