import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addCastleSkyline, bakeCastleGround } from '../world/castleArt';
import { addMountainPass, addCourtyardGallery, addVault } from '../world/castleMasonry';
import { castleScale } from '../frameLimit';

describe('Castle rendering', () => {
  it('shades the north wall without darkening the centre of the courtyard', () => {
    const atlas = bakeCastleGround(260);
    const shade = (x: number, z: number) =>
      atlas[(Math.floor((z + 26) * 5) * 260 + Math.floor((x + 26) * 5)) * 4];
    expect(shade(1, -16.9)).toBeLessThan(200);
    expect(shade(1, 0)).toBe(255);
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
