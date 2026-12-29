import * as THREE from 'three';
import type { Team } from './types';

/** Timing constants (seconds) for the 4-phase Gundam Fin Funnel Attacker sequence. */
export const FUNNEL_COUNT = 8;
export const FUNNEL_FLY_IN_DUR = 0.55;
export const FUNNEL_AIM_DUR = 3.0;
export const FUNNEL_FIRE_DUR = 3.0;
export const FUNNEL_DEPART_STAGGER = 0.085;
export const FUNNEL_DEPART_FLIGHT = 1.05;
export const FUNNEL_TOTAL_DUR =
  FUNNEL_FLY_IN_DUR +
  FUNNEL_AIM_DUR +
  FUNNEL_FIRE_DUR +
  FUNNEL_DEPART_STAGGER * (FUNNEL_COUNT - 1) +
  FUNNEL_DEPART_FLIGHT;

export const FUNNEL_AIM_END = FUNNEL_FLY_IN_DUR + FUNNEL_AIM_DUR; // 3.55s
export const FUNNEL_FIRE_END = FUNNEL_AIM_END + FUNNEL_FIRE_DUR; // 6.55s
export const FUNNEL_BEAM_RANGE = 92;
export const FUNNEL_RING_RADIUS_X = 1.28;
export const FUNNEL_RING_RADIUS_Y = 0.88;
export const FUNNEL_RING_FORWARD = 1.48;

export interface FinFunnelUnit {
  index: number;
  angle: number;
  /** World-space root of this articulated Gundam Fin Funnel (local -Z = firing muzzle). */
  root: THREE.Group;
  /** Thin red targeting sight laser active during the 3s calibration phase. */
  aimLaser: THREE.Mesh;
  /** Star Wars lightsaber thick 3-layer energy beam active during the 3s firing phase. */
  saberGroup: THREE.Group;
  /** Glowing plasma impact orb placed where this lightsaber beam strikes a wall or enemy. */
  impactOrb: THREE.Mesh;
  /** Rear cyan thruster cone that flares during fly-in and staggered departure. */
  thruster: THREE.Mesh;
  /** Distinct entry trajectory offset in caster local frame (right, up, forward). */
  entryOffset: THREE.Vector3;
  /** Distinct departure velocity vector in world space (computed when firing ends). */
  departDir: THREE.Vector3;
  departCurve: THREE.Vector3;
  departOrigin: THREE.Vector3;
  departStarted: boolean;
}

/**
 * Builds one Gundam-inspired articulated Fin Funnel / Bit mesh (oriented with muzzle along -Z)
 * plus its thin red calibration laser, 3-layer Star Wars lightsaber plasma beam, and impact flare.
 */
export function createFinFunnelUnit(index: number, team: Team): FinFunnelUnit {
  const angle = (index / FUNNEL_COUNT) * Math.PI * 2;
  const root = new THREE.Group();

  // Gundam Nu / Strike Freedom inspired armor palette (white/ivory plates, gunmetal chassis, brass trim, team accent)
  const armorMat = new THREE.MeshStandardMaterial({
    color: '#ebe6dc',
    roughness: 0.42,
    metalness: 0.25,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#2e3138',
    roughness: 0.55,
    metalness: 0.65,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#d4a644',
    roughness: 0.28,
    metalness: 0.78,
  });
  const teamAccentMat = new THREE.MeshBasicMaterial({
    color: team === 'blue' ? '#3cb4ff' : '#ff3844',
  });
  const coreGlowMat = new THREE.MeshBasicMaterial({ color: '#ff2838' });

  // Central gunmetal spine chassis
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.66), frameMat);
  root.add(spine);

  // Twin iconic Gundam Fin Funnel hinged armor wing blades (top & bottom plates angled forward)
  const topBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.58), armorMat);
  topBlade.position.set(0, 0.13, -0.02);
  topBlade.rotation.x = 0.08;
  const botBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.58), armorMat);
  botBlade.position.set(0, -0.13, -0.02);
  botBlade.rotation.x = -0.08;
  root.add(topBlade, botBlade);

  // Side armor shrouds & golden collar fins
  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.44), armorMat);
  sideL.position.set(-0.08, 0, -0.05);
  const sideR = sideL.clone();
  sideR.position.x = 0.08;
  const goldCollar = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.22, 0.09), goldMat);
  goldCollar.position.set(0, 0, -0.22);
  const teamStripeL = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.05, 0.34), teamAccentMat);
  teamStripeL.position.set(-0.105, 0, -0.04);
  const teamStripeR = teamStripeL.clone();
  teamStripeR.position.x = 0.105;
  root.add(sideL, sideR, goldCollar, teamStripeL, teamStripeR);

  // Glowing crimson psychoframe inner emitter core & recessed muzzle lens at -Z
  const psychoCore = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.5), coreGlowMat);
  psychoCore.position.set(0, 0, -0.06);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.1, 8), frameMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0, -0.35);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), coreGlowMat);
  lens.position.set(0, 0, -0.38);
  root.add(psychoCore, muzzle, lens);

  // Rear vernier thruster bell & glowing cyan thruster plume at +Z
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.11, 8), frameMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, 0, 0.36);
  const thruster = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.38, 8),
    new THREE.MeshBasicMaterial({
      color: '#5ce4ff',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  thruster.rotation.x = Math.PI / 2;
  thruster.position.set(0, 0, 0.58);
  root.add(nozzle, thruster);

  // --- Phase 2: Thin crimson calibration laser (extends along local -Z from z=-0.38) ---
  const aimGeo = new THREE.CylinderGeometry(0.011, 0.014, 1, 6, 1, true);
  // Shift cylinder so base sits at z=0 and extends to z=-1 (scaling Z sets exact beam length!)
  aimGeo.rotateX(Math.PI / 2);
  aimGeo.translate(0, 0, -0.5);
  const aimLaser = new THREE.Mesh(
    aimGeo,
    new THREE.MeshBasicMaterial({
      color: '#ff1f2e',
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  aimLaser.position.set(0, 0, -0.38);
  aimLaser.visible = false;
  root.add(aimLaser);

  // --- Phase 3: Star Wars Lightsaber 3-layer thick plasma beam (extends along local -Z) ---
  const saberGroup = new THREE.Group();
  saberGroup.position.set(0, 0, -0.38);
  saberGroup.visible = false;

  const makeBeamCylinder = (radius: number, color: string, opacity: number, additive: boolean) => {
    const geo = new THREE.CylinderGeometry(radius, radius, 1, 10, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, -0.5);
    return new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: !additive,
        side: THREE.DoubleSide,
      }),
    );
  };

  // Pure white blazing core + intense crimson saber blade + wide outer plasma bloom aura
  const saberCore = makeBeamCylinder(0.068, '#ffffff', 1.0, false);
  const saberMid = makeBeamCylinder(0.145, '#ff2233', 0.78, true);
  const saberOuter = makeBeamCylinder(0.255, '#ff0818', 0.34, true);
  const muzzleFlare = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshBasicMaterial({
      color: '#ffe8ea',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  muzzleFlare.name = 'muzzleFlare';
  saberCore.name = 'saberCore';
  saberMid.name = 'saberMid';
  saberOuter.name = 'saberOuter';
  saberGroup.add(saberOuter, saberMid, saberCore, muzzleFlare);
  root.add(saberGroup);

  // World-space impact plasma orb (added directly to scene so it sits cleanly on hit surfaces)
  const impactOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 8),
    new THREE.MeshBasicMaterial({
      color: '#ff6658',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  impactOrb.visible = false;

  // Distinct curved fly-in starting offset in caster-local coordinates (right, up, forward)
  const entrySpread = 6.5 + (index % 3) * 2.2;
  const entryOffset = new THREE.Vector3(
    Math.cos(angle) * entrySpread + (index % 2 === 0 ? 1.5 : -1.5),
    Math.sin(angle) * entrySpread * 0.65 + 4.8 + (index % 4) * 1.1,
    -2.5 - (index % 3) * 1.8,
  );

  root.traverse((o) => {
    o.userData.collisionType = 'VisualOnly';
  });
  impactOrb.userData.collisionType = 'VisualOnly';

  return {
    index,
    angle,
    root,
    aimLaser,
    saberGroup,
    impactOrb,
    thruster,
    entryOffset,
    departDir: new THREE.Vector3(),
    departCurve: new THREE.Vector3(),
    departOrigin: new THREE.Vector3(),
    departStarted: false,
  };
}

/**
 * Shortest distance squared from point P to line segment AB (used for exact lightsaber beam kills).
 */
export function pointToSegmentDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const len2 = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (len2 > 1e-8) {
    t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / len2;
    t = Math.max(0, Math.min(1, t));
  }
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dy * dy + dz * dz;
}

/** Disposes all geometries & materials belonging to a single FinFunnelUnit. */
export function disposeFinFunnelUnit(unit: FinFunnelUnit, scene: THREE.Scene): void {
  scene.remove(unit.root);
  scene.remove(unit.impactOrb);
  unit.root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose();
    }
  });
  unit.impactOrb.geometry.dispose();
  (unit.impactOrb.material as THREE.Material).dispose();
}
