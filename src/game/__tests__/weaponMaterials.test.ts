import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cloneMeshMaterials } from '../cloneMaterials';
import { stylizeObject } from '../stylized';
import { finishWeapon } from '../weaponFinish';

function makeWeaponClone(): { group: THREE.Group; sourceMat: THREE.MeshStandardMaterial; tex: THREE.Texture } {
  const tex = new THREE.Texture();
  const sourceMat = new THREE.MeshStandardMaterial({ color: '#b07a3c', map: tex, name: 'Weapon_Castle' });
  const source = new THREE.Group();
  source.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sourceMat));
  const clone = source.clone(true) as THREE.Group;
  cloneMeshMaterials(clone);
  return { group: clone, sourceMat, tex };
}

describe('per-instance weapon materials', () => {
  it('clones materials for every mesh clone but keeps the source map shared', () => {
    const { group, sourceMat, tex } = makeWeaponClone();
    const mesh = group.children[0] as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    expect(mat).not.toBe(sourceMat);
    expect(mat.map).toBe(tex);
    expect(mat.color.getHexString()).toBe(sourceMat.color.getHexString());
    mat.color.set('#ff0000');
    expect(sourceMat.color.getHexString()).not.toBe('ff0000');
    expect(mat.map).toBe(sourceMat.map);
  });

  it('lets FP sunlit and bot plain rim shaders coexist across weapon clones', () => {
    const fp = makeWeaponClone();
    const bot = makeWeaponClone();
    stylizeObject(fp.group, { rim: { color: '#ffe2ba', strength: 0.26, key: 'weapon', saturation: 1.26, contrast: 1.1, sunlit: true } });
    stylizeObject(bot.group, { rim: { color: '#ffd9a8', strength: 0.2, key: 'botgun', saturation: 1.22, contrast: 1.08 } });
    const fpMat = (fp.group.children[0] as THREE.Mesh).material as THREE.MeshToonMaterial;
    const botMat = (bot.group.children[0] as THREE.Mesh).material as THREE.MeshToonMaterial;
    expect(fpMat).not.toBe(botMat);
    expect(fpMat.isMeshToonMaterial).toBe(true);
    expect(fpMat.map).toBe(fp.tex);
    expect(fpMat.color.getHexString()).toBe(fp.sourceMat.color.getHexString());
    expect(fpMat.customProgramCacheKey()).toContain('-sun');
    expect(botMat.customProgramCacheKey()).toContain('-plain');
  });
});


it('keeps matte ink attached to moving and hidden parts even on small arms', () => {
  for (const fp of [true, false]) {
    const { group, tex } = makeWeaponClone();
    const mesh = group.children[0] as THREE.Mesh;
    mesh.scale.setScalar(.23);
    mesh.visible = false;
    finishWeapon(group, fp);
    const mat = mesh.material as THREE.MeshToonMaterial;
    expect(mat.map).toBe(tex);
    expect(mat.isMeshToonMaterial).toBe(true);
    expect(mat.customProgramCacheKey()).toContain('matte');
    const shader = { fragmentShader: THREE.ShaderLib.toon.fragmentShader };
    mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    expect(shader.fragmentShader).not.toMatch(/sunSpec|glint|sunFresnel/);
    expect(shader.fragmentShader).toContain('walnut');
    expect(mesh.children[0].userData.isInkOutline).toBe(true);
    expect(mesh.children[0].position.length()).toBe(0);
  }
});
