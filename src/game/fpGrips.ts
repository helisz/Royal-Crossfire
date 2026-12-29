import type { WeaponId, WeaponType } from './types';
import type { GripPresetName } from './fpArmRig';

export interface HandGripSpec {
  /** Palm contact point in weapon-local coordinates (scaled with the weapon group). */
  contact: [number, number, number];
  /** Direction the straight fingers extend in weapon-local space (canonical -Z). */
  forward: [number, number, number];
  /** Back-of-hand direction in weapon-local space (canonical +Y). */
  back: [number, number, number];
  /** Finger curl preset while gripping. */
  grip: GripPresetName;
  /** Hand scale multiplier relative to the canonical 1:1 hand. */
  scale?: number;
}

export interface ReloadHandSpec {
  kind: 'enBloc' | 'mag' | 'shotgun' | 'sniperBolt';
  /** Contact point on the magazine in magazine-local coordinates. */
  magGrab: [number, number, number];
  /** Gun-local waypoints for the support hand while it is off the weapon. */
  low: [number, number, number];
  /** Direct gun-local contact point for racking the slide/bolt/charging handle. */
  rack: [number, number, number];
  rackGrip: GripPresetName;
  /** Orientation for the support hand when grabbing the racking handle. */
  rackForward: [number, number, number];
  rackBack: [number, number, number];
  /** Orientation for the support hand while holding/inserting the magazine. */
  magForward: [number, number, number];
  magBack: [number, number, number];
  /** Shotgun shell loading port / shell contact in gun-local coordinates. */
  shellPort?: [number, number, number];
  /** Optional model-specific shell approach start / chamber waypoints (defaults tuned for base guns). */
  shellEntry?: [number, number, number];
  shellChamber?: [number, number, number];
  /** Support hand rests on the pump fore-end using the primary left grip. */
  pumpRack?: boolean;
}

export interface WeaponGripSpec {
  right: HandGripSpec;
  left: HandGripSpec;
  handScale?: number;
  reload: ReloadHandSpec;
}

// Canonical hand orientation hints in weapon-local space (X right, Y up, -Z forward).
// Right hand wraps a pistol grip from the right side, fingers curling around the front.
const RIGHT_GRIP = {
  forward: [-0.14, -0.16, -0.98] as [number, number, number],
  back: [0.98, 0.14, 0.08] as [number, number, number],
};
// Support hand cradling a handguard / pump from below (palm up).
const LEFT_UNDER = {
  forward: [0.18, 0.06, -0.98] as [number, number, number],
  back: [0.02, -0.99, 0.08] as [number, number, number],
};
// Left hand wrapping over the right hand on a pistol grip.
const LEFT_PISTOL_WRAP = {
  forward: [0.24, -0.14, -0.96] as [number, number, number],
  back: [-0.94, -0.32, 0.08] as [number, number, number],
};
// Left hand holding a magazine (vertical-ish, fingers forward).
const LEFT_MAG = {
  forward: [0.06, 0.08, -0.99] as [number, number, number],
  back: [-0.96, -0.22, 0.1] as [number, number, number],
};
// Left hand reaching over to rack a bolt / charging handle.
const LEFT_RACK = {
  forward: [0.32, 0.28, -0.9] as [number, number, number],
  back: [-0.15, -0.88, 0.45] as [number, number, number],
};

interface SideSpec {
  contact: [number, number, number];
  forward?: [number, number, number];
  back?: [number, number, number];
  grip: GripPresetName;
  scale?: number;
}

function hand(contact: [number, number, number], grip: GripPresetName, orient: { forward: [number, number, number]; back: [number, number, number] }, scale?: number): HandGripSpec {
  return { contact, grip, forward: orient.forward, back: orient.back, scale };
}

function makeWeapon(
  right: SideSpec,
  left: SideSpec,
  reload: Partial<ReloadHandSpec> & Pick<ReloadHandSpec, 'kind' | 'magGrab'>,
  handScale = 1,
): WeaponGripSpec {
  const rightSpec = hand(right.contact, right.grip, {
    forward: right.forward ?? RIGHT_GRIP.forward,
    back: right.back ?? RIGHT_GRIP.back,
  }, right.scale);
  const leftSpec = hand(left.contact, left.grip, {
    forward: left.forward ?? LEFT_UNDER.forward,
    back: left.back ?? LEFT_UNDER.back,
  }, left.scale);
  return {
    right: rightSpec,
    left: leftSpec,
    handScale,
    reload: {
      kind: reload.kind,
      magGrab: reload.magGrab,
      low: reload.low ?? [-0.2, -0.34, 0.1],
      rack: reload.rack ?? [0.0, 0.12, 0.05],
      rackGrip: reload.rackGrip ?? 'bolt',
      rackForward: reload.rackForward ?? LEFT_RACK.forward,
      rackBack: reload.rackBack ?? LEFT_RACK.back,
      magForward: reload.magForward ?? LEFT_MAG.forward,
      magBack: reload.magBack ?? LEFT_MAG.back,
      shellPort: reload.shellPort,
      shellEntry: reload.shellEntry,
      shellChamber: reload.shellChamber,
      pumpRack: reload.pumpRack,
    },
  };
}

const SPECS: Record<WeaponId, WeaponGripSpec> = {
  // Steampunk castle weapon set (real-metre models, midpoint origin)
  pistol: makeWeapon(
    { contact: [0.026, -0.105, 0.148], grip: 'pistol', forward: [-0.16, -0.22, -0.96], back: [0.97, 0.2, 0.08] },
    { contact: [-0.026, -0.112, 0.146], grip: 'pistol', forward: LEFT_PISTOL_WRAP.forward, back: LEFT_PISTOL_WRAP.back, scale: 0.96 },
    {
      kind: 'mag',
      magGrab: [0.0, -0.045, 0.012],
      low: [-0.2, -0.28, 0.06],
      rack: [-0.015, 0.06, 0.05],
      rackGrip: 'bolt',
      rackForward: [0.22, 0.42, -0.88],
      rackBack: [-0.12, -0.86, 0.5],
    },
    0.98,
  ),
  smg: makeWeapon(
    { contact: [0.035, -0.15, 0.185], grip: 'pistol', forward: [-0.16, -0.2, -0.96], back: [0.97, 0.18, 0.08] },
    { contact: [0.0, -0.08, -0.25], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'mag',
      magGrab: [-0.03, -0.085, -0.015],
      low: [-0.24, -0.34, 0.16],
      rack: [-0.05, 0.04, 0.05],
      rackGrip: 'bolt',
      rackForward: [0.25, 0.3, -0.92],
      rackBack: [-0.25, -0.84, 0.48],
    },
    1.0,
  ),
  sniper: makeWeapon(
    { contact: [0.024, -0.06, 0.285], grip: 'pistol' },
    { contact: [-0.018, -0.055, -0.115], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'sniperBolt',
      magGrab: [0.0, -0.045, 0.0],
      low: [-0.24, -0.34, 0.05],
      rack: [-0.062, 0.0, 0.2],
      rackGrip: 'bolt',
      rackForward: [0.32, 0.25, -0.9],
      rackBack: [0.0, -0.9, 0.4],
    },
    1.0,
  ),
  shotgun: makeWeapon(
    { contact: [0.026, -0.06, 0.228], grip: 'pistol' },
    { contact: [-0.01, -0.05, -0.205], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'shotgun',
      magGrab: [0, 0.0, -0.205],
      low: [-0.22, -0.32, 0.06],
      rack: [-0.01, -0.05, -0.205],
      rackGrip: 'pump',
      rackForward: LEFT_UNDER.forward,
      rackBack: LEFT_UNDER.back,
      shellPort: [-0.03, 0.005, 0.07],
      shellEntry: [-0.072, -0.048, 0.088],
      shellChamber: [-0.026, 0.012, 0.035],
      pumpRack: true,
    },
    0.98,
  ),
  rifle: makeWeapon(
    { contact: [0.026, -0.085, 0.295], grip: 'pistol', forward: [-0.16, -0.2, -0.96], back: [0.97, 0.18, 0.08] },
    { contact: [-0.01, -0.062, -0.20], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'enBloc',
      magGrab: [-.044, .026, .012],
      magForward: [.87, -.38, -.30],
      magBack: [.39, .9, .1],
      low: [-.36, -.148, .21],
      rack: [0.072, -0.02, 0.145],
      rackGrip: 'bolt',
      rackForward: [0.25, 0.3, -0.92],
      rackBack: [-0.25, -0.84, 0.48],
    },
    1.0,
  ),
  lmg: makeWeapon(
    { contact: [0.028, -0.11, 0.207], grip: 'pistol' },
    { contact: [-0.01, -0.09, -0.245], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'mag',
      magGrab: [-0.04, -0.06, 0.0],
      low: [-0.24, -0.36, 0.12],
      rack: [-0.07, 0.01, 0.118],
      rackGrip: 'bolt',
      rackForward: [0.25, 0.3, -0.92],
      rackBack: [-0.25, -0.84, 0.48],
    },
    1.02,
  ),
};

export function getWeaponGripSpec(weaponId: WeaponId): WeaponGripSpec {
  return SPECS[weaponId] ?? SPECS.pistol;
}

export function getReloadMotionHandGrab(weaponType: WeaponType, weaponId?: WeaponId): [number, number, number] {
  const spec = (weaponId ? SPECS[weaponId] : undefined) ?? SPECS[weaponType as WeaponId] ?? SPECS.pistol;
  return spec.reload.magGrab;
}
