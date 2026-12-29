import type { AimAssistPreset, TouchAimAssistPreset } from '../systems/AimAssistSystem';

export type Team = 'blue' | 'red';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type WeaponType = 'pistol' | 'smg' | 'sniper' | 'shotgun' | 'lmg' | 'rifle';
export type WeaponId =
  | 'pistol'
  | 'smg'
  | 'sniper'
  | 'shotgun'
  | 'lmg'
  | 'rifle';
export type PrimaryWeapon = Exclude<WeaponId, 'pistol'>;
export type TdmClassId = 'assault' | 'support' | 'recon';
export type ThrowableId = 'grenade' | 'flashbang';
export type SkillId = 'adrenaline' | 'ammoCache' | 'mark';
export type KillstreakId = 'clusterStrike' | 'cruiseMissile' | 'attacker';
export type KillstreakActiveKind = 'laser' | 'cruise' | 'attacker';
/** Weapon kill causes plus the grenade and killstreak rewards. */
export type KillCause = WeaponId | 'grenade' | 'killstreak';
export type WeaponMode = 'semi' | 'auto' | 'bolt';
export type GamePhase = 'menu' | 'playing' | 'paused' | 'ended';
export type BotLane = 'west' | 'mid' | 'east';
export type MatchOutcome = 'victory' | 'defeat' | 'draw';
export type MapId =
  | 'ice-arena'
  | 'shipment'
  | 'italian-town'
  | 'de-castle'
  | 'de-dust2'
  | 'royal-arena'
  | 'royal-assault'
  | 'spooky-house';
export type GraphicsQuality = 'auto' | 'high' | 'balanced' | 'low';
export type ResolvedGraphicsQuality = Exclude<GraphicsQuality, 'auto'>;
export type ShadowQuality = 'auto' | 'off' | 'low' | 'high';
export type ResolvedShadowQuality = Exclude<ShadowQuality, 'auto'>;
export type TriToggle = 'auto' | 'on' | 'off';
export type FpsLimit = 0 | 60 | 90 | 120;
export type AudioSpatialMode = 'hrtf' | 'equalpower';
export type SoundSurface = 'ice' | 'snow' | 'wood' | 'stone';

export interface ResolvedGraphicsOptions {
  tier: ResolvedGraphicsQuality;
  antiAlias: boolean;
  shadows: ResolvedShadowQuality;
  resolutionScale: number;
  postProcessing: boolean;
  showFps: boolean;
}

export interface GameSettings {
  sensitivity: number;
  fov: number;
  /** Global DOM UI scale (menus, HUD, overlays). */
  uiScale: number;
  volume: number;
  gore: boolean;
  graphics: GraphicsQuality;
  autoFire: boolean;
  antiAlias: boolean;
  /** Hand-drawn sepia ink outlines around castle world/characters/weapons. */
  inkOutlines: TriToggle;
  /** Hand-drawn hatching + parchment paper grain in the castle style pass. */
  inkPaper: TriToggle;
  shadows: ShadowQuality;
  /** 0 = auto (preset default), otherwise 0.6..1.5 explicit pixelRatio multiplier. */
  resolutionScale: number;
  postProcessing: TriToggle;
  /** 0 = unlocked, otherwise target frame rate cap (default 60). */
  fpsLimit: FpsLimit;
  showFps: boolean;
  /** Mobile haptic vibration intensity (0 = off, 0..1). */
  vibration: number;
  /** Player invulnerability toggle (TDM and Zombie). */
  godMode: boolean;
  /** Keep killstreak always ready (never consumes charge when activated). */
  unlimitedKillstreak: boolean;
  /** Sound effect bus volume (0..1). */
  sfxVolume: number;
  /** UI interaction sound bus volume (0..1). */
  uiVolume: number;
  /** Ambient (wind) bus volume (0..1). */
  ambientVolume: number;
  /** Background music (BGM) volume (0..1, default 0.6). */
  musicVolume: number;
  /** Web Audio panner algorithm used for positional sounds. */
  audioSpatial: AudioSpatialMode;
  /** Enables browser Gamepad API input and unlocks the Controller options tab. */
  gamepadEnabled: boolean;
  /** Right-stick base look speed multiplier (0.2..3). */
  gamepadSensitivity: number;
  /** Right-stick look speed multiplier while aiming down sights (0.2..2). */
  gamepadAdsSensitivity: number;
  /** Radial deadzone for the movement stick (0..0.35). */
  gamepadMoveDeadzone: number;
  /** Radial deadzone for the look stick (0..0.35). */
  gamepadLookDeadzone: number;
  /** Aim assist strength tier for gamepad mode. */
  aimAssistPreset: AimAssistPreset;
  /** Touch drag-look aim assist strength tier. */
  touchAimAssistPreset: TouchAimAssistPreset;
}

export interface MatchConfig {
  mapId: MapId;
  playerClass: TdmClassId;
  primaryWeapon?: PrimaryWeapon;
  killstreak?: KillstreakId;
  /** TDM: which side the player fights for. Ignored by PvE modes. */
  playerTeam: Team;
  blueSize: number;
  redSize: number;
  difficulty: Difficulty;
  scoreLimit: number;
  timeLimit: number;
}

export interface AppPreferences {
  settings: GameSettings;
  config: MatchConfig;
}

export interface WeaponDef {
  id: WeaponId;
  weaponType: WeaponType;
  name: string;
  shortName: string;
  blurb: string;
  mode: WeaponMode;
  damage: number;
  headMult: number;
  /** Damage multiplier applied to limb hits. Defaults to 1. */
  limbMult?: number;
  magSize: number;
  reserveMags: number;
  fireInterval: number;
  reloadTime: number;
  range: number;
  spreadStanding: number;
  spreadMoving: number;
  spreadJumping: number;
  bloomPerShot: number;
  maxBloom: number;
  bloomRecovery: number;
  scopedSpread: number;
  scopedMovingSpread: number;
  scopeFov: number;
  scopeSens: number;
  scopedMoveMult: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilRecovery: number;
  /** Crosshair gap is derived from the current cone. */
  crosshairMinPx: number;
  /** Pellets fired per trigger pull (shotguns). Defaults to 1. */
  pellets?: number;
  /** Extra spread multiplier applied to each pellet. Defaults to 1. */
  pelletSpreadMult?: number;
  /** Optional shotgun-style damage falloff bands. Omit for full damage across range. */
  damageFalloff?: {
    fullRange: number;
    falloffEnd: number;
    midMult: number;
    minMult: number;
  };
  /** Movement speed multiplier while the weapon is held. Defaults to 1. */
  moveSpeedMult?: number;
  botAimErrorDeg: number;
  botRangeMin: number;
  botRangeMax: number;
  botBurstMin: number;
  botBurstMax: number;
  botPauseMin: number;
  botPauseMax: number;
  botFireIntervalMult: number;
}

export interface DifficultyDef {
  id: Difficulty;
  label: string;
  blurb: string;
  reactionMin: number;
  reactionMax: number;
  aimErrorMult: number;
  sightRange: number;
  sniperSightRange: number;
  burstLenMult: number;
  burstPauseMult: number;
  moveSpeedMult: number;
  thinkMin: number;
  thinkMax: number;
  turnRate: number;
  strafeSwitchMin: number;
  strafeSwitchMax: number;
  strafeSpeedMult: number;
  erraticStrength: number;
}

export interface NavPoint {
  x: number;
  z: number;
  y: number;
}

/** Runtime view of anything that can be shot and can be a bot's target. */
export interface Combatant {
  id: string;
  name: string;
  team: Team;
  isPlayer: boolean;
  alive: boolean;
  readonly health: number;
  readonly shield: number;
  readonly maxHealth: number;
  readonly maxShield: number;
  x: number;
  y: number;
  z: number;
  weaponId: WeaponId | null;
}

export interface BoxDef {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface FeedEntry {
  id: number;
  killer: string;
  killerTeam: Team;
  victim: string;
  victimTeam: Team;
  weaponId: KillCause;
  headshot: boolean;
  playerKill: boolean;
  playerDeath: boolean;
}

export interface ScoreRow {
  id: string;
  name: string;
  team: Team;
  isPlayer: boolean;
  kills: number;
  deaths: number;
  weaponId: WeaponId | null;
  alive: boolean;
}

export interface PlayerSummary {
  kills: number;
  deaths: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  damage: number;
  kd: number;
}

export interface MatchResult {
  outcome: MatchOutcome;
  blueScore: number;
  redScore: number;
  scoreLimit: number;
  durationSeconds: number;
  scoreboard: ScoreRow[];
  player: PlayerSummary;
  mvp: ScoreRow | null;
  endReason: 'score' | 'time';
}

export interface PlayerHud {
  health: number;
  maxHealth: number;
  shield: number;
  maxShield: number;
  danger: boolean;
  alive: boolean;
  respawnIn: number;
  killerName: string;
  killerWeapon: KillCause | null;
  killerHeadshot: boolean;
  weaponId: WeaponId;
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  /** 0..1 aim-down-sights blend (HMG raises slowly). */
  adsProgress: number;
  scoped: boolean;
  spreadPx: number;
  switching: boolean;
  classId: TdmClassId;
  pendingClassId: TdmClassId;
  throwableId: ThrowableId | null;
  throwableCount: number;
  throwableMax: number;
  skillId: SkillId | null;
  /** Seconds until the class skill is ready; 0 when ready or unavailable. */
  skillCooldown: number;
  skillCooldownTotal: number;
  killstreakId: KillstreakId | null;
  /** 0..100 charge progress toward the equipped killstreak. */
  killstreakCharge: number;
  /** True when killstreakCharge >= 100 and ready to activate. */
  killstreakReady: boolean;
  /** Single-life kills feeding the current charge ramp. */
  killstreakStreak: number;
  /** Currently held/controlled killstreak phase, if any. */
  killstreakActive: KillstreakActiveKind | null;
  /** Seconds remaining until cruise missile impact. */
  killstreakCountdown?: number;
  /** True while cruise missile steering is unlocked (after second 1). */
  killstreakSteerable?: boolean;
  /** True when the cluster strike laser designator is pointed at a valid target. */
  killstreakLaserLocked?: boolean;
}

export interface FlashHud {
  /** Full-white phase remaining, in game seconds. */
  whiteRemaining: number;
  /** Fade-out phase remaining, in game seconds. */
  fadeRemaining: number;
  /** Total fade duration for this flash, used for opacity. */
  fadeDuration: number;
}

export interface WeaponSlotHud {
  id: WeaponId;
  name: string;
  shortName: string;
  mag: number;
  reserveAmmo: number;
  active: boolean;
}

export interface RadarBlip {
  id: string;
  team: Team;
  isPlayer: boolean;
  x: number;
  z: number;
  yaw: number;
}

export interface CruiseTargetBox {
  id: string;
  /** Normalized screen coordinate 0..1 (left to right). */
  x: number;
  /** Normalized screen coordinate 0..1 (top to bottom). */
  y: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  mapId: MapId;
  /** Current first-person camera yaw in radians (used by world-anchored HUD indicators). */
  viewYaw: number;
  pauseReason: string;
  blueScore: number;
  redScore: number;
  scoreLimit: number;
  timeLeft: number;
  /** Seconds remaining in the pre-match countdown (0 during play). */
  countdown: number;
  teamBlueSize: number;
  teamRedSize: number;
  player: PlayerHud;
  weapons: WeaponSlotHud[];
  /** Player flashbang whiteout state; null when not blinded. */
  flash: FlashHud | null;
  radar: RadarBlip[];
  feed: FeedEntry[];
  scoreRows: ScoreRow[];
  result: MatchResult | null;
  debugColliders: boolean;
  /** Smoothed frames-per-second counter for the optional FPS HUD badge. */
  fps: number;
  /** Projected red target boxes for live enemies during the cruise missile overhead view. */
  cruiseTargets?: CruiseTargetBox[];
  /** Cruise missile altitude above ground (meters). */
  cruiseAlt?: number;
  /** Cruise missile instantaneous speed (m/s). */
  cruiseSpeed?: number;
  /** Elapsed seconds since cruise missile launch (drives 0.5s black intro and title). */
  cruiseElapsed?: number;
  /** Progress (0..1) of the 8-launcher Attacker salvo overlay when active. */
  attackerFx?: number | null;
  /** Present only while a Zombie Survival run is active. */
  zombie?: ZombieStateHud;
  /** Present after a Zombie Survival run ends. */
  zombieResult?: ZombieRunResult;
}

export type ZombieStage = 'combat' | 'intermission';

export interface ZombieBossHud {
  name: string;
  health: number;
  maxHealth: number;
}

export interface ZombieStateHud {
  stage: ZombieStage;
  wave: number;
  /** Zombies still alive or waiting to spawn in this wave. */
  remaining: number;
  alive: number;
  kills: number;
  points: number;
  ownedWeapons: WeaponId[];
  boss: ZombieBossHud | null;
  /** Points awarded for clearing the last wave. */
  lastWaveBonus: number;
}

export interface ZombieRunResult {
  wave: number;
  kills: number;
  headshots: number;
  points: number;
  durationSeconds: number;
}

export type BannerTone = 'info' | 'danger' | 'win' | 'lose' | 'warn';
export type DamageCause = 'bullet' | 'projectile' | 'melee' | 'explosion' | 'goo';

export type GameEvent =
  | { type: 'hitmarker'; kill: boolean; headshot: boolean; shield?: boolean; flash?: boolean }
  | { type: 'immune' }
  | {
      type: 'player-hit';
      damage: number;
      health: number;
      shield: number;
      lethal: boolean;
      /** World position of the attacker / projectile origin / explosion center. */
      fromX?: number;
      fromZ?: number;
      cause?: DamageCause;
      attackerId?: string;
      attackerName?: string;
      /** True when the hit was fully absorbed by shield (health unchanged). */
      shieldOnly?: boolean;
    }
  | { type: 'shield-break' }
  | { type: 'danger-change'; danger: boolean }
  | { type: 'shield-regen-start' }
  | { type: 'banner'; text: string; sub?: string; tone: BannerTone; duration?: number }
  | { type: 'kill-popup'; text: string; headshot: boolean; kill: boolean; streak: number }
  | { type: 'scope-flash'; color: string; duration: number }
  | { type: 'pointer-error'; message: string };

export const PLAYER_ID = 'player';
export const PLAYER_NAME = 'YOU';

export function isWeaponId(value: unknown): value is WeaponId {
  return (value === 'pistol' || value === 'smg' || value === 'sniper' || value === 'shotgun' || value === 'lmg' || value === 'rifle');
}

export function isDifficulty(value: unknown): value is Difficulty {
  return value === 'easy' || value === 'normal' || value === 'hard';
}
