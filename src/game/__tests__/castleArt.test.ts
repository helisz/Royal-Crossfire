import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addCastleSkyline } from '../world/castleArt';
import { addMountainPass, addCourtyardGallery, addVault } from '../world/castleMasonry';
import { castleScale } from '../frameLimit';

describe('Castle rendering', () => {
  it('bakes the gate shadows, open courtyard and shaded chapel in game coordinates', () => {
    // sunlight.py writes one RGB IDAT, filter zero on each row, no colour transform.
    const png = readFileSync('public/maps/de_castle_light.png');
    expect(png.readUInt32BE(16)).toBe(1024);
    const rows = inflateSync(png.subarray(41, 41+png.readUInt32BE(33)));
    const sample = (x: number,z: number,channel = 0) =>
      rows[Math.floor((z+34)*1024/68)*3073 + Math.floor((x+34)*1024/68)*3 + 1 + channel];
    expect(sample(1,-22,2)).toBeLessThan(160);
    expect(sample(-17,9)).toBeLessThan(32);
    expect(sample(1,4)).toBeGreaterThan(235);
    expect(sample(-17,9,1)).toBeLessThan(sample(1,4,1));
  });
  it.each([
    ['de_castle', 190000, 65, 14],
    ['de_castle_mobile', 120000, 60, 9],
  ] as const)('keeps %s inside the castle geometry and download budget', (name, triangles, groups, mib) => {
    const file = readFileSync(`public/maps/${name}.glb`);
    const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    let total = 0;
    let count = 0;
    for (const mesh of gltf.meshes) {
      for (const p of mesh.primitives) {
        expect(p.attributes.COLOR_0).toBeDefined();
        total += gltf.accessors[p.indices].count / 3;
        count++;
      }
    }
    expect(total).toBeLessThanOrEqual(triangles);
    expect(count).toBeLessThanOrEqual(groups);
    const atlas = readFileSync('public/maps/de_castle_light.png');
    expect(file.length + atlas.length).toBeLessThanOrEqual(mib * 1024 * 1024);
  });

  it('keeps the new skyline in one visual-only mesh', () => {
    const scene = new THREE.Scene();
    addCastleSkyline(scene);
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0].userData.collisionType).toBe('VisualOnly');
    expect(scene.children[0].castShadow).toBe(false);
  });
  it('batches each architectural addition into one visual-only mesh', () => {
    const scene = new THREE.Scene();
    for (const build of [addMountainPass, addCourtyardGallery, addVault]) build(scene);
    expect(scene.children).toHaveLength(3);
    for (const child of scene.children) {
      const mesh = child as THREE.Mesh;
      expect(mesh.userData.collisionType).toBe('VisualOnly');
      expect(mesh.castShadow).toBe(false);
      expect(Array.isArray(mesh.material)).toBe(false);
      const positions = mesh.geometry.getAttribute('position');
      expect(positions.count).toBeGreaterThan(0);
      expect(positions.array.every(Number.isFinite)).toBe(true);
    }
  });
  it('degrades faster under sustained overload and keeps a dead band', () => {
    expect(castleScale(1, 35, 60)).toBeLessThan(castleScale(1, 50, 60));
    expect(castleScale(0.8, 57, 60)).toBe(0.8);
    expect(castleScale(0.66, 20, 60)).toBe(0.65);
    expect(castleScale(0.8, 60, 120)).toBeCloseTo(0.84);
    expect(castleScale(0.99, 60, 0)).toBe(1);
  });
});
