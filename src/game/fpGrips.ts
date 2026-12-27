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
  kind: 'mag' | 'shotgun' | 'sniperBolt';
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
// Support hand wrapping a vertical foregrip from the left/front.
const LEFT_FOREGRIP = {
  forward: [0.12, -0.08, -0.99] as [number, number, number],
  back: [-0.98, -0.18, 0.08] as [number, number, number],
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

const SPECS: Record<string, WeaponGripSpec> = {
  pistol: makeWeapon(
    { contact: [0.024, -0.085, 0.19], grip: 'pistol', forward: [-0.16, -0.22, -0.96], back: [0.97, 0.2, 0.08] },
    { contact: [-0.024, -0.105, 0.18], grip: 'pistol', forward: LEFT_PISTOL_WRAP.forward, back: LEFT_PISTOL_WRAP.back, scale: 0.96 },
    {
      kind: 'mag',
      magGrab: [0.0, 0.01, 0.0],
      low: [-0.22, -0.32, 0.08],
      rack: [0.0, 0.1, 0.21],
      rackGrip: 'bolt',
      rackForward: [0.2, 0.42, -0.88],
      rackBack: [-0.1, -0.86, 0.5],
    },
    0.95,
  ),
  smg: makeWeapon(
    { contact: [0.026, -0.105, 0.185], grip: 'pistol' },
    { contact: [-0.026, -0.105, -0.35], grip: 'foregrip', forward: LEFT_FOREGRIP.forward, back: LEFT_FOREGRIP.back },
    {
      kind: 'mag',
      magGrab: [-0.02, -0.16, -0.105],
      low: [-0.22, -0.36, 0.16],
      rack: [-0.06, 0.1, -0.08],
      rackGrip: 'bolt',
      rackForward: [0.25, 0.3, -0.92],
      rackBack: [-0.25, -0.84, 0.48],
    },
    0.96,
  ),
  sniper: makeWeapon(
    { contact: [0.022, -0.12, 0.14], grip: 'pistol' },
    { contact: [0.0, -0.055, -0.24], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'sniperBolt',
      magGrab: [-0.02, -0.14, -0.2],
      low: [-0.22, -0.36, 0.0],
      rack: [0.065, 0.05, 0.14],
      rackGrip: 'bolt',
      rackForward: [0.32, 0.25, -0.9],
      rackBack: [0.0, -0.9, 0.4],
    },
    1.02,
  ),
  shotgun: makeWeapon(
    { contact: [0.023, -0.095, 0.23], grip: 'pistol' },
    { contact: [0.0, -0.026, -0.53], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    {
      kind: 'shotgun',
      magGrab: [0, 0.015, -0.48],
      low: [-0.22, -0.35, 0.06],
      rack: [0.0, 0.03, -0.36],
      rackGrip: 'pump',
      rackForward: LEFT_UNDER.forward,
      rackBack: LEFT_UNDER.back,
      shellPort: [-0.01, -0.065, -0.11],
      pumpRack: true,
    },
    0.98,
  ),
  lmg: makeWeapon(
    { contact: [0.025, -0.12, 0.36], grip: 'pistol' },
    { contact: [-0.05, -0.085, -0.33], grip: 'foregrip', forward: LEFT_FOREGRIP.forward, back: LEFT_FOREGRIP.back },
    {
      kind: 'mag',
      magGrab: [-0.06, -0.02, 0.01],
      low: [-0.24, -0.38, 0.18],
      rack: [-0.055, 0.06, 0.07],
      rackGrip: 'bolt',
      rackForward: [0.25, 0.3, -0.92],
      rackBack: [-0.25, -0.84, 0.48],
    },
    1.04,
  ),
  // de-castle steampunk SMG (real-metre model, drum magazine)
  'smg_castle': makeWeapon(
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
  // de-castle bespoke steampunk weapons (real-metre models, midpoint origin)
  'pistol_castle': makeWeapon(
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
  'sniper_castle': makeWeapon(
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
  'shotgun_castle': makeWeapon(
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
  'lmg_castle': makeWeapon(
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
  // Destiny procedural weapons
  theLastWord: makeWeapon(
    { contact: [0.01, -0.095, 0.13], grip: 'pistol' },
    { contact: [-0.05, -0.085, 0.09], grip: 'pistol', forward: LEFT_PISTOL_WRAP.forward, back: LEFT_PISTOL_WRAP.back, scale: 0.96 },
    { kind: 'mag', magGrab: [0.0, 0.01, 0.0] },
    0.9,
  ),
  hawkmoon: makeWeapon(
    { contact: [0.018, -0.032, 0.145], grip: 'pistol' },
    { contact: [-0.048, -0.078, 0.112], grip: 'pistol', forward: LEFT_PISTOL_WRAP.forward, back: LEFT_PISTOL_WRAP.back, scale: 0.96 },
    { kind: 'mag', magGrab: [0.0, 0.01, 0.0] },
    0.9,
  ),
  surosRegime: makeWeapon(
    { contact: [0.01, -0.1, 0.11], grip: 'pistol' },
    { contact: [-0.015, -0.105, -0.385], grip: 'foregrip', forward: LEFT_FOREGRIP.forward, back: LEFT_FOREGRIP.back },
    { kind: 'mag', magGrab: [0.0, -0.02, 0.0] },
    0.98,
  ),
  necrochasm: makeWeapon(
    { contact: [0.01, -0.1, 0.11], grip: 'pistol' },
    { contact: [-0.015, -0.105, -0.385], grip: 'foregrip', forward: LEFT_FOREGRIP.forward, back: LEFT_FOREGRIP.back },
    { kind: 'mag', magGrab: [0.0, -0.02, 0.0] },
    0.98,
  ),
  zhaloSupercell: makeWeapon(
    { contact: [0.01, -0.1, 0.11], grip: 'pistol' },
    { contact: [-0.015, -0.105, -0.385], grip: 'foregrip', forward: LEFT_FOREGRIP.forward, back: LEFT_FOREGRIP.back },
    { kind: 'mag', magGrab: [0.0, -0.02, 0.0] },
    0.98,
  ),
  iceBreaker: makeWeapon(
    { contact: [0.01, -0.1, 0.17], grip: 'pistol' },
    { contact: [-0.015, 0.02, -0.34], grip: 'foregrip', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    { kind: 'sniperBolt', magGrab: [-0.02, -0.14, -0.2] },
    1.02,
  ),
  blackSpindle: makeWeapon(
    { contact: [0.01, -0.1, 0.17], grip: 'pistol' },
    { contact: [-0.015, 0.02, -0.34], grip: 'foregrip', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    { kind: 'sniperBolt', magGrab: [-0.02, -0.14, -0.2] },
    1.02,
  ),
  fourthHorseman: makeWeapon(
    { contact: [0.01, -0.1, 0.13], grip: 'pistol' },
    { contact: [-0.005, 0.03, -0.48], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    { kind: 'shotgun', magGrab: [0, 0.015, -0.48], rack: [0.0, 0.03, -0.48], shellPort: [-0.01, -0.065, -0.15], pumpRack: true },
    0.98,
  ),
  universalRemote: makeWeapon(
    { contact: [0.01, -0.1, 0.13], grip: 'pistol' },
    { contact: [-0.005, 0.03, -0.48], grip: 'pump', forward: LEFT_UNDER.forward, back: LEFT_UNDER.back },
    { kind: 'shotgun', magGrab: [0, 0.015, -0.48], rack: [0.0, 0.03, -0.48], shellPort: [-0.01, -0.065, -0.15], pumpRack: true },
    0.98,
  ),
  thunderlord: makeWeapon(
    { contact: [0.02, -0.11, 0.2], grip: 'pistol' },
    { contact: [-0.005, -0.02, -0.32], grip: 'foregrip', forward: LEFT_FOREGRIP.forward, back: LEFT_FOREGRIP.back },
    { kind: 'mag', magGrab: [0.0, -0.02, 0.0] },
    1.02,
  ),
};

// De-castle uses the dedicated castle SMG variant whenever it is active.
const FALLBACK_BY_TYPE: Record<WeaponType, WeaponGripSpec> = {
  pistol: SPECS.pistol,
  smg: SPECS.smg,
  autoRifle: SPECS.surosRegime,
  sniper: SPECS.sniper,
  shotgun: SPECS.shotgun,
  lmg: SPECS.lmg,
};

export function getWeaponGripSpec(weaponId: WeaponId, castleVariant: boolean, type?: WeaponType): WeaponGripSpec {
  if (castleVariant) {
    const castleSpec = SPECS[`${weaponId}_castle`];
    if (castleSpec) return castleSpec;
  }
  return SPECS[weaponId] ?? (type ? FALLBACK_BY_TYPE[type] : SPECS.pistol);
}

export function getReloadMotionHandGrab(weaponType: WeaponType, castleVariant: boolean, weaponId?: WeaponId): [number, number, number] {
  if (castleVariant && weaponId) {
    const castleSpec = SPECS[`${weaponId}_castle`];
    if (castleSpec) return castleSpec.reload.magGrab;
  }
  return (SPECS[weaponId ?? weaponType] ?? SPECS[weaponType] ?? SPECS.pistol).reload.magGrab;
}
