import * as THREE from 'three';
import type { WeaponId } from './types';

// GLB-local bore centres (Y), outside radius and sleeve length, in metres.
// The pump gun has a lower magazine tube, not a second firing bore.
const fittings: Record<WeaponId, [number, number, number]> = {
  pistol: [0, 0.032, 0.021],
  smg: [0, 0.032, 0.037],
  lmg: [0, 0.038, 0.049],
  shotgun: [0.007, 0.029, 0.028],
  sniper: [0.011, 0.024, 0.043],
  rifle: [0, 0, 0.03],
};

const collars = new Map<WeaponId, THREE.BufferGeometry>();

/** Octagonal brass lip and a recessed steel band. One vertex-colour
 * mesh per gun, with the same bore position for muzzle FX and tracer origins. */
export function fitBarrel(id: WeaponId, gun: THREE.Group, front: number) {
  const [y, r, l] = fittings[id];
  let geometry = collars.get(id);
  if (!geometry) {
    const profile = [
      [0.54, 0.22, 0x281f1b],
      [0.54, -0.09, 0x392823],
      [0.96, -0.09, 0xb58a52],
      [1, 0, 0xc29c69],
      [1, 0.21, 0x976838],
      [0.94, 0.24, 0x392f2b],
      [0.94, 0.34, 0x383330],
      [1, 0.36, 0x525054],
      [1, 0.94, 0x666668],
      [0.91, 1, 0x4e3726],
    ];
    geometry = new THREE.LatheGeometry(
      profile.map(([x, z]) => new THREE.Vector2(x * r, z * l)),
      8,
    );
    geometry.rotateX(Math.PI / 2);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    const tint = new THREE.Color();
    for (let i = 0; i < colors.length / 3; i++) {
      tint.setHex(profile[i % profile.length][2]).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.userData.shared = true;
    collars.set(id, geometry);
  }
  const trim = new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ vertexColors: true }));
  trim.name = 'Crown ferrule';
  trim.position.set(0, y, front);
  gun.add(trim);
  const anchor = gun.userData.muzzle as THREE.Object3D;
  anchor.position.set(0, y, front - 0.09 * l);
}
