import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAPS, sanitizeConfig } from '../config';
import { createDust2LightPlaceholder, paintDust2Material } from '../world/dust2Art';
import { Dust2MeshCollider } from '../world/dust2Collider';
import {
  DUST2_BLUE_SPAWNS,
  DUST2_MINIMAP_RECTS,
  DUST2_OVERPASS,
  DUST2_RED_SPAWNS,
  DUST2_SITES,
  dust2GroundHeightAt,
  dust2Path,
  onDust2Catwalk,
} from '../world/dust2Data';
import { World } from '../world/World';

describe('Classic Dust II (mapId: de-dust2)', () => {
  it('registers as a Classic TDM map and survives config sanitization', () => {
    const entry = MAPS.find((m) => m.id === 'de-dust2');
    expect(entry).toBeDefined();
    expect(entry?.name).toBe('Dust II');
    expect(entry?.mode).toBe('tdm');
    expect(entry?.classic).toBe(true);
    expect(entry?.tag).toContain('Classic');
    expect(sanitizeConfig({ mapId: 'de-dust2' }).mapId).toBe('de-dust2');
  });

  it('ships the stylized GLB, baked desert lightmap, and illustrated cover art', () => {
    const glbPath = resolve(process.cwd(), 'public/maps/de_dust2.glb');
    expect(existsSync(glbPath)).toBe(true);
    const glbBytes = readFileSync(glbPath);
    expect(glbBytes.subarray(0, 4).toString('ascii')).toBe('glTF');
    expect(glbBytes.length).toBeGreaterThan(300_000);

    const lightPath = resolve(process.cwd(), 'public/maps/de_dust2_light.png');
    expect(existsSync(lightPath)).toBe(true);
    const lightBytes = readFileSync(lightPath);
    expect(lightBytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(lightBytes.length).toBeGreaterThan(20_000);

    const thumbPath = resolve(process.cwd(), 'public/arenas/de-dust2.webp');
    expect(existsSync(thumbPath)).toBe(true);
    expect(readFileSync(thumbPath).length).toBeGreaterThan(10_000);
  });

  it('builds a connected Dust II NavGrid linking CT/T spawns, A/B sites, and Catwalk overpass', () => {
    const world = new World('de-dust2');
    expect(world.nav.getWalkableCount()).toBeGreaterThan(3000);
    expect(DUST2_MINIMAP_RECTS.length).toBeGreaterThan(100);

    for (const s of [...DUST2_BLUE_SPAWNS, ...DUST2_RED_SPAWNS]) {
      const p = world.nav.nearestPoint(s.x, s.z);
      expect(p, `dust2 spawn ${s.x},${s.z}`).not.toBeNull();
      expect(Math.hypot(p!.x - s.x, p!.z - s.z)).toBeLessThan(1.5);
    }

    const blue = DUST2_BLUE_SPAWNS[0];
    const red = DUST2_RED_SPAWNS[0];
    const ctToT = world.nav.findPath(blue.x, blue.z, red.x, red.z);
    expect(ctToT).not.toBeNull();

    const toA = world.nav.findPath(blue.x, blue.z, DUST2_SITES.A.x, DUST2_SITES.A.z);
    const toB = world.nav.findPath(red.x, red.z, DUST2_SITES.B.x, DUST2_SITES.B.z);
    expect(toA).not.toBeNull();
    expect(toB).not.toBeNull();

    // Dual-level Catwalk overpass check
    const catX = (DUST2_OVERPASS.minX + DUST2_OVERPASS.maxX) / 2;
    const catZ = (DUST2_OVERPASS.minZ + DUST2_OVERPASS.maxZ) / 2;
    expect(onDust2Catwalk(catX, catZ, DUST2_OVERPASS.upperY)).toBe(true);
    expect(onDust2Catwalk(catX, catZ, 1.2)).toBe(false);
    expect(world.groundHeight(catX, catZ, DUST2_OVERPASS.upperY)).toBeCloseTo(DUST2_OVERPASS.upperY, 2);
    expect(world.groundHeight(catX, catZ, 1.2)).toBeLessThan(3.0);

    const catRoute = dust2Path(
      world.nav,
      { x: catX, z: catZ, y: DUST2_OVERPASS.upperY },
      { x: DUST2_SITES.A.x, z: DUST2_SITES.A.z, y: dust2GroundHeightAt(DUST2_SITES.A.x, DUST2_SITES.A.z) },
    );
    expect(catRoute).not.toBeNull();
    world.dispose();
  });

  it('resolves multi-level floors, wall sliding, and exact raycasts in Dust2MeshCollider', () => {
    const root = new THREE.Group();
    const lowerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial(),
    );
    lowerFloor.name = 'D2_floor_cobble';
    lowerFloor.position.set(0, 1.2, 0);

    const upperDeck = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial(),
    );
    upperDeck.name = 'D2_floor_sand_a';
    upperDeck.position.set(0, 5.5, 0);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 4, 8),
      new THREE.MeshBasicMaterial(),
    );
    wall.name = 'D2_wall_sandstone';
    wall.position.set(3, 3.2, 0);

    root.add(lowerFloor, upperDeck, wall);
    const collider = new Dust2MeshCollider(root, 2.4);
    expect(collider.triangleCount).toBeGreaterThan(10);

    // Multi-level floor separation
    expect(collider.groundHeight(0, 0, 1.2)).toBeCloseTo(1.2, 2);
    expect(collider.groundHeight(0, 0, 5.5)).toBeCloseTo(5.5, 2);

    // Circle pushes cleanly out of the vertical wall at x = 3 (minX = 2.7)
    const pushed = collider.resolveCircle(2.6, 0, 0.38, 1.2);
    expect(pushed.collided).toBe(true);
    expect(pushed.x).toBeLessThanOrEqual(2.33);

    // Raycast hits the exact wall face at x = 2.7
    const hit = collider.raycast(new THREE.Vector3(0, 2.5, 0), new THREE.Vector3(1, 0, 0), 20);
    expect(hit).not.toBeNull();
    expect(hit!.distance).toBeCloseTo(2.7, 2);
    expect(hit!.kind).toBe('wall');

    // Shader cache key check
    const mat = new THREE.MeshToonMaterial({ color: '#d8b88a' });
    paintDust2Material(mat, 'floor', createDust2LightPlaceholder());
    expect(mat.customProgramCacheKey()).toBe('dust2-floor');
  });
});
