import { CASTLE_HALF, onCastleGallery } from './world/castleData';
import * as THREE from 'three';
import { AudioManager, audioEngine } from './audio';
import { Bot } from './bot';
import {
  preloadCastleCharacter,
  setCastleHighRes,
  warmupExigentRenderer,
} from './exigentCharacter';
import { castleScale, gateFrame } from './frameLimit';
import {
  applyKillToStreak,
  DEFAULT_KILLSTREAK,
  isKillstreakId,
  killstreakChargeGain,
} from './killStreak';
import { setGeometryDetail } from './geometryKit';
import { createZombieRig } from './zombieModels';
import { preloadCastleWeaponModels, warmupWeaponGlbModels } from './weaponGlbModels';
import {
  fpArmVariantFor,
  preloadCastleFpArms,
  preloadFpArms,
  warmupFpArms,
} from './fpArms';
import {
  BOT_BODY_LOWER,
  BOT_BODY_RADIUS,
  BOT_BODY_UPPER,
  BOT_EYE_HEIGHT,
  BOT_HEAD_CENTER_HEIGHT,
  BOT_HEAD_RADIUS,
  BOT_NAME_POOL,
  DEFAULT_MATCH_CONFIG,
  DIFFICULTIES,
  MATCH_COUNTDOWN,
  PLAYER_EYE_HEIGHT,
  PLAYER_GRAVITY,
  PLAYER_JUMP_VELOCITY,
  PLAYER_RADIUS,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  RESPAWN_TIME,
  SPAWN_PROTECTION_TIME,
  VITALS_CONFIG,
  WEAPONS,
  MAX_PENETRATION_TARGETS,
  MODEL_WEAPON_ORDER,
  damageFalloffAt,
  penetrationDamageMult,
  reserveAmmoFor,
  accuracyPercent,
  clamp,
  resolveGraphicsOptions,
  sanitizeConfig,
  sanitizeSettings,
  tdmTeamBotCounts,
} from './config';
import {
  ADRENALINE_ALLY_HEAL,
  ADRENALINE_SELF_HEAL,
  ALLY_RADIUS,
  AMMO_CACHE_PLAYER_GRENADES,
  DEFAULT_TDM_CLASS,
  FLASH_FACING_DOT,
  GRENADE_KILL_RADIUS,
  GRENADE_MAX_RADIUS,
  MARK_FADE_DURATION,
  MARK_FULL_DURATION,
  TDM_CLASSES,
  TDM_CLASS_ORDER,
  THROWABLE_FUSE,
  flashTimingsAt,
  getClassGuns,
  getClassPrimary,
  pickTdmPrimary,
  grenadeDamageAt,
  withinFacingCone,
} from './classes';
import { ADS_RAISE_SPREAD_WEAPONS, adsRaiseSpread, advanceAdsProgress } from './ads';
import {
  chooseTdmSpawn,
  TDM_COMBAT_MEMORY_WINDOW,
  TDM_SPAWN_RECENT_WINDOW,
  type RecentTdmSpawn,
  type TdmSpawnActor,
  type TdmSpawnCandidate,
} from './tdmSpawn';

/** Hip-fire only: all weapons are less accurate from the hip; ADS values are untouched. */
const HIP_SPREAD_MULTIPLIER = 1.75;
import { Effects } from './effects';
import { HapticsManager } from './haptics';
import { InputManager } from './input';
import {
  AimAssistSystem,
  aimAssistConfigForPreset,
  touchAimAssistConfigForPreset,
  type AimAssistResult,
  type AimAssistTarget,
} from '../systems/AimAssistSystem';
import { VitalsSystem, type VitalsDamageResult } from '../systems/VitalsSystem';
import {
  angleDelta,
  damp,
  rayCharacter,
  spreadDirection,
  type CharacterBox,
} from './physics';
import { applyTierToObject, setRenderFlags } from './meshBatch';
import { setInkOutlinesVisible } from './inkOutline';
import { PostFX } from './postfx';
import {
  FUNNEL_AIM_DUR,
  FUNNEL_AIM_END,
  FUNNEL_BEAM_RANGE,
  FUNNEL_COUNT,
  FUNNEL_DEPART_FLIGHT,
  FUNNEL_DEPART_STAGGER,
  FUNNEL_FIRE_END,
  FUNNEL_FLY_IN_DUR,
  FUNNEL_RING_FORWARD,
  FUNNEL_RING_RADIUS_X,
  FUNNEL_RING_RADIUS_Y,
  FUNNEL_TOTAL_DUR,
  createFinFunnelUnit,
  disposeFinFunnelUnit,
  pointToSegmentDistSq,
  type FinFunnelUnit,
} from './finFunnels';
import { smoothSceneTextures } from './artKit';
import { castleVariantFor, preloadCastleGltf, type CastleVariant } from './world/buildDeCastle';
import { preloadDust2Gltf } from './world/buildDust2';
import { DUST2_HALF_X, DUST2_OVERPASS, onDust2Catwalk } from './world/dust2Data';
import { preloadRoyalArenaGltf } from './world/buildRoyalArena';
import { ROYAL_ARENA_HALF_X } from './world/royalArenaData';
import { preloadRoyalAssaultGltf } from './world/buildRoyalAssault';
import { ROYAL_ASSAULT_HALF_X } from './world/royalAssaultData';
import { findTouchingLadder } from './world/triMeshCollider';
import { createFlashbang, createFragGrenade, type ThrowableModel } from './throwableModels.js';
import { buildWeaponSlots, GameStore } from './store';
import {
  PLAYER_ID,
  PLAYER_NAME,
  type BannerTone,
  type BotLane,
  type Combatant,
  type DamageCause,
  type Difficulty,
  type DifficultyDef,
  type FeedEntry,
  type GamePhase,
  type GameSettings,
  type GameSnapshot,
  type KillCause,
  type MapId,
  type MatchConfig,
  type MatchOutcome,
  type MatchResult,
  type PlayerSummary,
  type ResolvedGraphicsOptions,
  type ScoreRow,
  type SoundSurface,
  type Team,
  type TdmClassId,
  type ThrowableId,
  type WeaponId,
  type PrimaryWeapon,
  type WeaponType,
  type ZombieRunResult,
  type CruiseTargetBox,
  type KillstreakActiveKind,
  type KillstreakId,
} from './types';
import { ViewModel, type ViewState } from './viewmodel';
import { World } from './world/World';
import { ZOMBIE_SHOP, ZOMBIE_START_WEAPON, getZombieReserveAmmo, type ZombieKind } from './zombieData';
import { ZombieMode, type ZombieHost } from './zombieMode';
import { SPOOKY_PLAYER_SPAWN } from './world/spookyHouseData';

type EndReason = 'score' | 'time';

/** One live Gundam Fin Funnel Attacker swarm (player- or bot-owned). */
interface ActiveAttackerSwarm {
  owner: Combatant;
  team: Team;
  isPlayerOwned: boolean;
  startTime: number;
  anchor: THREE.Vector3;
  aimYaw: number;
  aimPitch: number;
  nextBeepAt: number;
  lockReadyPlayed: boolean;
  firePlayed: boolean;
  departPrepared: boolean;
  units: FinFunnelUnit[];
}

// Scratch vectors for per-frame Fin Funnel math (avoids GC churn).
const _ksFwd = new THREE.Vector3();
const _ksRight = new THREE.Vector3();
const _ksUp = new THREE.Vector3();
const _ksConv = new THREE.Vector3();
const _ksRing = new THREE.Vector3();
const _ksRadial = new THREE.Vector3();
const _ksMuzzle = new THREE.Vector3();
const _ksDir = new THREE.Vector3();
const _ksTmp = new THREE.Vector3();
const _ksTmp2 = new THREE.Vector3();

interface WeaponSwitchState {
  target: WeaponId;
  start: number;
  swapped: boolean;
}

interface ShotResult {
  hitCharacter: boolean;
  kill: boolean;
  headshot: boolean;
  endPoint: THREE.Vector3;
  immune?: boolean;
}

const SWITCH_TIME = 0.34;
const SWITCH_HALF = SWITCH_TIME / 2;
const STEP_UP = 0.45;
const DEG2RAD = Math.PI / 180;
const THROW_COOLDOWN = 0.85;
const THROW_SPEED = 17;
const THROW_LIFT = 2.5;
const THROW_GRAVITY = 16;
const PROJECTILE_RADIUS = 0.12;
const BOT_THROW_FLIGHT_MIN = 0.8;
const BOT_THROW_FLIGHT_MAX = 1.9;
/** Right-stick look speed at full deflection and 1.0 sensitivity (rad/s). */
const GAMEPAD_LOOK_RAD_PER_SEC = 2.4;

type PlayerStance = 'stand' | 'crouch' | 'prone';
const STANCE_EYE_HEIGHT: Record<PlayerStance, number> = {
  stand: PLAYER_EYE_HEIGHT,
  crouch: 1.08,
  prone: 0.55,
};
const STANCE_SPEED_MULT: Record<PlayerStance, number> = {
  stand: 1,
  crouch: 0.58,
  prone: 0.32,
};

interface ProjectileState {
  id: number;
  kind: ThrowableId;
  owner: Combatant;
  ownerTeam: Team;
  model: ThrowableModel;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  avX: number;
  avY: number;
  avZ: number;
  settled: boolean;
  lastBounceAt: number;
  explodeAt: number;
}

interface MarkState {
  bot: Bot;
  fullUntil: number;
  fadeEnd: number;
  fadeDuration: number;
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
}

function shuffle<T>(input: T[]): T[] {
  const arr = input.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Evenly spread TDM classes across a squad, then randomly assign them to bots. */
function pickBotClasses(count: number): TdmClassId[] {
  if (count <= 0) return [];
  const pool: TdmClassId[] = [];
  for (let i = 0; i < count; i++) pool.push(TDM_CLASS_ORDER[i % TDM_CLASS_ORDER.length]);
  return shuffle(pool);
}

function pickLanes(count: number): BotLane[] {
  const lanes: BotLane[] = ['mid', 'west', 'east'];
  const offset = Math.floor(Math.random() * 3);
  return Array.from({ length: count }, (_, i) => lanes[(i + offset) % 3]);
}

const ZOMBIE_WARMUP_KINDS: ZombieKind[] = ['walker', 'runner', 'spitter', 'brute'];

export class Game implements ZombieHost {
  readonly store: GameStore;
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  world: World;
  effects: Effects;
  readonly viewModel: ViewModel;
  readonly input: InputManager;
  readonly audio: AudioManager;
  readonly haptics: HapticsManager;
  private readonly aimAssist = new AimAssistSystem();
  private readonly touchAimAssist = new AimAssistSystem();
  private readonly aimAssistTargetPool = new Map<string, AimAssistTarget>();
  private readonly aimAssistTargets: AimAssistTarget[] = [];
  private readonly aimAssistObstacleTester = (
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null => {
    const hit = this.world.raycast(origin, direction, maxDistance);
    return hit ? hit.distance : null;
  };

  settings: GameSettings;
  matchConfig: MatchConfig = sanitizeConfig(DEFAULT_MATCH_CONFIG);
  difficultyDef: DifficultyDef = DIFFICULTIES.normal;
  phase: GamePhase = 'menu';
  pauseReason = '';
  time = 0;
  countdownRemaining = 0;
  botAggroAt = 0;
  score = { blue: 0, red: 0 };
  bots: Bot[] = [];
  readonly player: Combatant;
  matchResult: MatchResult | null = null;
  zombie: ZombieMode | null = null;
  zombieResult: ZombieRunResult | null = null;

  get difficulty(): Difficulty {
    return this.matchConfig.difficulty;
  }
  private ownedWeapons: WeaponId[] = [...getClassGuns(DEFAULT_TDM_CLASS)];
  private classId: TdmClassId = DEFAULT_TDM_CLASS;
  private pendingClassId: TdmClassId = DEFAULT_TDM_CLASS;
  private pendingPrimary: PrimaryWeapon = 'smg';
  private throwableCount = TDM_CLASSES[DEFAULT_TDM_CLASS].throwableCount;
  private skillReadyAt = 0;
  private nextPlayerThrowAt = 0;
  private flashWhiteUntil = 0;
  private flashFadeEnd = 0;
  private flashFadeDuration = 0;
  private readonly viewState: ViewState = {
    visible: false,
    weaponId: 'pistol',
    scoped: false,
    adsProgress: 0,
    moveAmount: 0,
    sprintAmount: 0,
    grounded: true,
    reloading: false,
    reloadProgress: 0,
    reloadShells: 1,
    switchLower: 0,
    bobPhase: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    elapsed: 0,
  };
  // de-castle sun/glare + exposure adaptation (only used on that map).
  private readonly castleSunDir = new THREE.Vector3(-13, 22, 20).normalize();
  private readonly castleSunForward = new THREE.Vector3();
  private readonly castleSunRayOrigin = new THREE.Vector3();
  private castleSunGlare = 0;
  private castleSunBlocked = false;
  private castleSunCheckAt = 0;
  private castleExposure = 1.1;
  private projectiles: ProjectileState[] = [];
  private projectileSeq = 0;
  private marks = new Map<string, MarkState>();
  private markTexture: THREE.Texture | null = null;

  private raf = 0;
  private resizeRaf = 0;
  private shadowTick = 0;
  private lastFrame = 0;
  private fpsLimit = 60;
  private nextFrameTimestamp = 0;
  private lastPublish = -999;
  private destroyed = false;
  private menuTime = 0;

  // Graphics quality, post-processing and environment lighting.
  private postFX: PostFX | null = null;
  /** Recently built worlds are reused so switching back to a map is instant. */
  private readonly worldCache = new Map<string, World>();
  private currentWorldKey: string | null = null;

  // Pointer lock / pause state.
  touchMode = false;
  private get tdmPlayerTeam(): Team {
    return this.matchConfig.playerTeam === 'red' ? 'red' : 'blue';
  }

  /** PvE modes keep the player on blue internally; TDM uses the selected faction. */
  private get activePlayerTeam(): Team {
    return this.zombie ? 'blue' : this.tdmPlayerTeam;
  }
  private pointerLocked = false;
  private hadPointerLock = false;
  private resumeRequested = false;
  private boundListeners: Array<[EventTarget, string, EventListener]> = [];

  // Match state.
  private matchRunning = false;
  private feed: FeedEntry[] = [];
  private feedId = 0;
  private stats = new Map<string, { kills: number; deaths: number }>();
  private readonly playerVitals: VitalsSystem;
  private firstBlood = false;
  private warned30 = false;
  private warned10 = false;

  // Player simulation.
  private yaw = 0;
  private pitch = 0;
  private velX = 0;
  private velY = 0;
  private velZ = 0;
  private onGround = true;
  private onLadder = false;
  private stance: PlayerStance = 'stand';
  private eyeHeight = PLAYER_EYE_HEIGHT;
  private scoped = false;
  /** 0..1 aim blend; the HMG takes 0.8s to reach full ADS. */
  private adsProgress = 0;
  private wasScoped = false;
  private activeWeapon: WeaponId = getClassPrimary(DEFAULT_TDM_CLASS);
  private mags: Record<WeaponId, number> = Object.fromEntries(
    MODEL_WEAPON_ORDER.map((id) => [id, WEAPONS[id].magSize]),
  ) as Record<WeaponId, number>;
  private reserveAmmo: Record<WeaponId, number> = Object.fromEntries(
    MODEL_WEAPON_ORDER.map((id) => [id, reserveAmmoFor(id)]),
  ) as Record<WeaponId, number>;
  private reloading = false;
  private reloadStart = 0;
  private reloadEnd = 0;
  private weaponSwitch: WeaponSwitchState | null = null;
  private switchLower = 0;
  private nextPlayerFireAt = 0;
  private bloom = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private hitPunchPitch = 0;
  private hitPunchYaw = 0;
  private hitPunchRoll = 0;
  private bobPhase = 0;
  private moveBob = 0;
  private sprintAmount = 0;
  private landKick = 0;
  private footstepDistance = 0;
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private playerRespawnAt = 0;
  private playerProtectionUntil = 0;
  /** Cached COD-style TDM respawn candidates (walkable, open, flat map points). */
  private tdmSpawnCandidates: TdmSpawnCandidate[] | null = null;
  private recentTdmSpawns: RecentTdmSpawn[] = [];
  private recentTdmCombat: RecentTdmSpawn[] = [];
  private readonly spawnLosOrigin = new THREE.Vector3();
  private readonly spawnLosDir = new THREE.Vector3();
  private playerKillerName = '';
  private playerKillerWeapon: KillCause | null = null;
  private playerKillerHeadshot = false;
  /** Bot that killed the player, used for the third-person death camera. */
  private playerKiller: Bot | null = null;
  private deathT = 0;
  /** Battlefield-style respawn drop-in camera progress (0 = 10m overhead, 1 = active first-person). */
  private respawnDropT = 1;
  private static readonly RESPAWN_DROP_DURATION = 1.15;
  private static readonly RESPAWN_DROP_HEIGHT = 10;
  private shotsFired = 0;
  private shotsHit = 0;
  private playerDamage = 0;
  private playerHeadshotKills = 0;
  private playerKillStreak = 0;
  private playerKillStreakPoints = 0;
  private playerLastKillAt = -10;
  private killstreakId: KillstreakId = DEFAULT_KILLSTREAK;
  private killstreakCharge = 0;
  private killstreakLifeStreak = 0;
  private killstreakActive: KillstreakActiveKind | null = null;
  private laserGroup: THREE.Group | null = null;
  private laserBeam: THREE.Mesh | null = null;
  private laserRing: THREE.Mesh | null = null;
  private laserPillar: THREE.Mesh | null = null;
  private laserTarget = new THREE.Vector3();
  private laserLocked = false;
  private airstrikes: Array<{
    owner: Combatant;
    x: number;
    y: number;
    z: number;
    wave: number;
    nextWaveAt: number;
    beam: THREE.Mesh;
    ring: THREE.Mesh;
  }> = [];
  private fallingMissiles: Array<{
    owner: Combatant;
    mesh: THREE.Group;
    x: number;
    y: number;
    z: number;
    targetY: number;
    speed: number;
  }> = [];
  private cruiseMissile: {
    x: number;
    y: number;
    z: number;
    startY: number;
    alt: number;
    speed: number;
    targetX: number;
    targetZ: number;
    startTime: number;
    duration: number;
    yaw: number;
    tiltRight: number;
    tiltFwd: number;
    mesh: THREE.Group;
  } | null = null;
  private botCruiseMissiles: Array<{
    owner: Bot;
    startX: number;
    startZ: number;
    x: number;
    y: number;
    z: number;
    targetX: number;
    targetZ: number;
    startTime: number;
    duration: number;
    mesh: THREE.Group;
    smokeAt: number;
  }> = [];
  private attackerSwarms: ActiveAttackerSwarm[] = [];
  /** 0..1 camera trauma while Fin Funnel lightsabers fire. */
  private attackerShake = 0;
  /** Per-team stagger so bot killstreaks don't stack on top of each other. */
  private botKillstreakNextAt: Record<Team, number> = { blue: 8, red: 8 };
  private debugColliders = false;
  private readonly rendererAntialias: boolean;
  /** True only if WebGL actually granted a multisampled default framebuffer. */
  private readonly nativeMsaaActive: boolean;
  private gfx: ResolvedGraphicsOptions;
  private usePostFX = false;
  private inkOutlinesEnabled = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsValue = 0;
  /** Runtime-only multiplier (0.72..1) applied on top of the configured resolution scale. */
  private dynamicResolutionScale = 1;
  private perfWindowTime = 0;
  private perfWindowFrames = 0;
  private perfAdjustAt = 0;

  constructor(canvas: HTMLCanvasElement, store: GameStore, initialSettings: GameSettings, initialTouchMode = false) {
    this.canvas = canvas;
    this.store = store;
    this.settings = sanitizeSettings(initialSettings);
    this.fpsLimit = this.settings.fpsLimit;
    this.touchMode = initialTouchMode;
    this.gfx = resolveGraphicsOptions(this.settings, this.touchMode);
    setGeometryDetail(this.gfx.tier);
    this.rendererAntialias = this.gfx.antiAlias;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.rendererAntialias,
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    const samples = gl.getParameter(gl.SAMPLES) as number;
    this.nativeMsaaActive =
      this.rendererAntialias && typeof samples === 'number' && samples > 1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    // Three r187 replaced PCFSoftShadowMap with PCFShadowMap (same soft PCF path).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    this.renderer.setClearColor('#586d82', 1);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.05, 500);
    this.camera.rotation.order = 'YXZ';

    // Menu rendering is covered by the Marathon backdrop, so defer building a real
    // 3D map until the player actually starts a match.
    this.world = new World('ice-arena', true);
    this.aimAssist.setDebugScene(this.world.scene);
    this.aimAssist.setConfig(aimAssistConfigForPreset(this.settings.aimAssistPreset));
    this.touchAimAssist.setDebugScene(this.world.scene);
    this.touchAimAssist.setConfig(touchAimAssistConfigForPreset(this.settings.touchAimAssistPreset));
    this.effects = new Effects(this.world.scene);
    this.effects.setGore(this.settings.gore);
    this.viewModel = new ViewModel();
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    smoothSceneTextures(this.world.scene, maxAnisotropy);
    smoothSceneTextures(this.viewModel.scene, maxAnisotropy);
    this.viewModel.setScopeFlashHandler((info) => {
      this.store.emit({ type: 'scope-flash', color: info.color, duration: info.duration });
    });
    this.viewModel.setSniperBoltHandler(() => this.audio.weaponBolt());
    this.input = new InputManager(canvas);
    this.input.setLockChangeHandler(() => this.handlePauseKey());
    this.audio = audioEngine;
    this.audio.attachGame(this.world.scene, this.camera);
    this.audio.applySettings(this.settings);
    this.haptics = new HapticsManager();
    this.haptics.setIntensity(this.settings.vibration);
    this.haptics.setGamepadEnabled(this.settings.gamepadEnabled);

    this.playerVitals = new VitalsSystem(VITALS_CONFIG.tdm, VITALS_CONFIG.regen, {
      onShieldBroken: () => {
        this.audio.shieldBreak();
        this.store.emit({ type: 'shield-break' });
      },
      onDangerChange: (danger) => {
        this.store.emit({ type: 'danger-change', danger });
      },
      onShieldRegenStart: () => {
        this.store.emit({ type: 'shield-regen-start' });
      },
    });
    const playerVitals = this.playerVitals;
    this.player = {
      id: PLAYER_ID,
      name: PLAYER_NAME,
      team: 'blue',
      isPlayer: true,
      alive: true,
      get health() {
        return playerVitals.health;
      },
      get shield() {
        return playerVitals.shield;
      },
      get maxHealth() {
        return playerVitals.maxHealth;
      },
      get maxShield() {
        return playerVitals.maxShield;
      },
      x: 0,
      y: 0,
      z: 18.2,
      weaponId: getClassPrimary(DEFAULT_TDM_CLASS),
    };

    this.bindDom();
    this.refreshGraphics(true);
    this.viewModel.setAssetsRebuiltHandler(() => {
      if (this.phase !== 'playing') this.viewModel.prewarm(this.renderer);
      this.applyInkStyleSettings();
    });
    this.viewModel.prewarm(this.renderer);
    this.syncEnvironment();
    this.enterMenu();
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------------------
  // Lifecycle, pointer lock and app-level state
  // ---------------------------------------------------------------------------

  dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    this.resizeRaf = 0;
    for (const [target, type, listener] of this.boundListeners) {
      target.removeEventListener(type, listener);
    }
    this.boundListeners = [];
    try {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } catch {
      // ignore
    }
    this.clearBots();
    this.zombie?.dispose();
    this.zombie = null;
    this.input.dispose();
    this.audio.detachGame();
    this.haptics.dispose();
    this.aimAssist.dispose();
    this.touchAimAssist.dispose();
    this.postFX?.dispose();
    this.postFX = null;
    this.clearWorldCache();
    this.world.dispose();
    this.viewModel.dispose();
    this.renderer.dispose();
  }

  setSettings(settings: GameSettings): void {
    const prevFpsLimit = this.fpsLimit;
    const nextSettings = sanitizeSettings(settings);
    this.settings = nextSettings;
    if (nextSettings.fpsLimit !== prevFpsLimit) {
      this.fpsLimit = nextSettings.fpsLimit;
      this.nextFrameTimestamp = 0;
    }
    this.audio.applySettings(this.settings);
    this.haptics.setIntensity(this.settings.vibration);
    this.haptics.setGamepadEnabled(this.settings.gamepadEnabled);
    this.aimAssist.setConfig(aimAssistConfigForPreset(this.settings.aimAssistPreset));
    this.aimAssist.reset();
    this.touchAimAssist.setConfig(touchAimAssistConfigForPreset(this.settings.touchAimAssistPreset));
    this.touchAimAssist.reset();
    this.effects.setGore(this.settings.gore);
    this.refreshGraphics();
    this.applyInkStyleSettings();
    if (this.phase !== 'playing') {
      // If paused or in the menu, show the new FOV immediately once simulation resumes.
      if (this.phase === 'menu') {
        this.camera.fov = 62;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  setMap(mapId: MapId): void {
    if (!this.world.isPlaceholder && this.world.mapId === mapId) return;
    this.tdmSpawnCandidates = null;
    this.recentTdmSpawns = [];
    this.recentTdmCombat = [];
    this.zombie?.dispose();
    this.zombie = null;
    this.zombieResult = null;
    this.clearBots();
    this.effects.clear();

    // Keep the outgoing world around for fast map switching (LRU capped).
    if (!this.world.isPlaceholder) {
      const outgoingKey = this.currentWorldKey ?? this.worldCacheKey(this.world.mapId);
      this.storeCachedWorld(outgoingKey, this.world);
    } else {
      this.world.dispose();
    }

    const key = this.worldCacheKey(mapId);
    let next = this.worldCache.get(key);
    if (next) {
      this.worldCache.delete(key);
      this.worldCache.set(key, next);
    } else {
      setGeometryDetail(this.gfx.tier);
      next = new World(mapId, false, this.castleVariant(), this.touchMode || this.gfx.tier === 'low');
      smoothSceneTextures(next.scene, this.renderer.capabilities.getMaxAnisotropy());
    }
    this.world = next;
    this.currentWorldKey = key;
    this.world.resetForMatch();
    this.audio.attachScene(this.world.scene);
    this.aimAssist.setDebugScene(this.world.scene);
    this.aimAssist.reset();
    this.touchAimAssist.setDebugScene(this.world.scene);
    this.touchAimAssist.reset();
    if (this.debugColliders) this.world.setDebugWireframes(true);
    this.effects = new Effects(this.world.scene);
    this.effects.setGore(this.settings.gore);
    this.renderer.setClearColor('#586d82', 1);
    if (!this.postFX) {
      // Every map always runs the light illustrated grade + ink-outline pass, even on Low.
      this.postFX = new PostFX(
        this.renderer,
        this.world.scene,
        this.camera,
        this.viewModel.scene,
        this.viewModel.camera,
      );
    }
    this.postFX?.setWorld(this.world.scene);
    this.applyShadowQuality();
    this.syncEnvironment();
    this.applyInkStyleSettings();
    // PostFX exists from construction now, so always re-size its render targets to the
    // current viewport / pixel ratio after a map switch (composer defaults to 1×1).
    this.resize();
    if (!this.worldCache.has(key)) this.warmSceneForRender(this.world.scene);
  }

  private initSceneTextures(scene: THREE.Scene): void {
    const seen = new Set<THREE.Texture>();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        for (const value of Object.values(mat)) {
          const tex = value as THREE.Texture | null;
          if (!tex || !tex.isTexture || !tex.image || seen.has(tex)) continue;
          seen.add(tex);
          this.renderer.initTexture(tex);
        }
      }
    });
  }

  private async compileSceneForLoading(scene: THREE.Scene): Promise<void> {
    try {
      await this.renderer.compileAsync(scene, this.camera);
    } catch {
      try {
        this.renderer.compile(scene, this.camera);
      } catch {
        // Best-effort; normal rendering compiles lazily on first use.
      }
    }
    try {
      this.initSceneTextures(scene);
    } catch {
      // Best-effort texture upload.
    }
  }

  private async warmModeRigsForLoading(): Promise<void> {
    const scene = new THREE.Scene();
    const rigs: Array<{ dispose(): void }> = [];
    try {
      for (const kind of ZOMBIE_WARMUP_KINDS) {
        const rig = createZombieRig(kind);
        scene.add(rig.root);
        rigs.push(rig);
      }
      await this.compileSceneForLoading(scene);
    } finally {
      for (const rig of rigs) {
        try {
          rig.dispose();
        } catch {
          // Ignore cleanup errors during warm-up.
        }
      }
    }
  }

  /**
   * Compile every shader/material needed by a match while the loading curtain is up:
   * world map, first-person viewmodel, knight FP arms, all castle weapon GLB templates,
   * and Zombie rigs.
   */
  async prewarmMatchForLoading(config: MatchConfig): Promise<void> {
    const cfg = sanitizeConfig(config);
    try {
      if (this.world.isPlaceholder || this.world.mapId !== cfg.mapId) {
        await this.prepareMap(cfg.mapId);
      }
      await this.compileSceneForLoading(this.world.scene);
      const armTeam = cfg.mapId === 'spooky-house' ? 'red' : cfg.playerTeam;
      const armVariant = fpArmVariantFor(armTeam);
      await preloadFpArms(armVariant);
      await this.viewModel.prewarmAsync(this.renderer);
      await warmupWeaponGlbModels(this.renderer, this.camera);
      await warmupFpArms(this.renderer, this.camera, [armVariant]);
      if (cfg.mapId === 'spooky-house') {
        await this.warmModeRigsForLoading();
      } else {
        warmupExigentRenderer(this.renderer, this.camera);
        warmupExigentRenderer(this.renderer, this.camera, 'castle', cfg.mapId === 'de-castle');
      }
      // Compile the active post-processing pass shaders (AA / bloom / N8AO / grading / output).
      if ((this.usePostFX || this.world.mapId === 'de-castle') && this.postFX) {
        try {
          this.viewModel.reset();
          this.postFX.render(true);
        } catch {
          // PostFX shaders compile lazily on first render if this fails.
        }
      }
    } catch {
      // Shader warm-up is best-effort and must never block entering a match.
    }
  }

  /** Builds/caches the world behind the loading curtain without starting a match. */
  async prepareMap(mapId: MapId): Promise<void> {
    // Every mode uses the castle steampunk weapons and knight armor, so preload them
    // before the synchronous World/ViewModel construction.
    const variant = this.castleVariant();
    const highResArmor = variant === 'desktop';
    setCastleHighRes(highResArmor);
    await Promise.all([
      mapId === 'de-castle' ? preloadCastleGltf(variant) : Promise.resolve(),
      mapId === 'de-dust2' ? preloadDust2Gltf() : Promise.resolve(),
      mapId === 'royal-arena' ? preloadRoyalArenaGltf() : Promise.resolve(),
      mapId === 'royal-assault' ? preloadRoyalAssaultGltf() : Promise.resolve(),
      preloadCastleWeaponModels(),
      preloadCastleCharacter(highResArmor),
      preloadCastleFpArms(),
    ]);
    this.setMap(mapId);
  }

  private castleVariant(): CastleVariant {
    return castleVariantFor(this.gfx.tier, this.touchMode, this.highEndTouchDevice());
  }

  /** Rough capability probe for touch devices so big/high-end screens don't get 512px assets. */
  private highEndTouchDevice(): boolean {
    if (!this.touchMode) return false;
    if (typeof navigator === 'undefined') return false;
    const cores = navigator.hardwareConcurrency ?? 4;
    const memory =
      (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    // Native-ish resolution (CSS screen size * DPR) catches 1080p+ / 2K phone screens
    // while leaving 720p budget phones on the mobile GLB.
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const screenPx =
      typeof window !== 'undefined'
        ? Math.max(window.screen?.width ?? 0, window.screen?.height ?? 0) * dpr
        : 0;
    return cores >= 6 && memory >= 4 && screenPx >= 1800;
  }

  /** True when starting a match for `mapId` requires a synchronous full map build. */
  needsMapLoad(mapId: MapId): boolean {
    if (this.world.isPlaceholder) return !this.worldCache.has(this.worldCacheKey(mapId));
    return (
      this.world.mapId !== mapId &&
      !this.worldCache.has(this.worldCacheKey(mapId))
    );
  }

  private worldCacheKey(mapId: MapId): string {
    const variant = mapId === 'de-castle' ? `:${this.castleVariant()}` : '';
    return `${this.gfx.tier}:${mapId}${variant}`;
  }

  private storeCachedWorld(key: string, world: World): void {
    this.worldCache.delete(key);
    this.worldCache.set(key, world);
    while (this.worldCache.size > 3) {
      const oldest = this.worldCache.keys().next().value as string | undefined;
      if (!oldest) break;
      const evicted = this.worldCache.get(oldest);
      this.worldCache.delete(oldest);
      evicted?.dispose();
    }
  }

  private clearWorldCache(): void {
    for (const world of this.worldCache.values()) {
      if (world !== this.world) world.dispose();
    }
    this.worldCache.clear();
  }

  /** Precompiles materials and uploads textures while the loading overlay is visible. */
  private warmSceneForRender(scene: THREE.Scene): void {
    try {
      this.renderer.compile(scene, this.camera);
      this.initSceneTextures(scene);
    } catch {
      // Warm-up is best-effort; normal rendering will compile lazily on first use.
    }
  }

  startMatch(config: MatchConfig, reason: 'new' | 'again' | 'restart' = 'new'): void {
    void reason;
    const cfg = sanitizeConfig(config);
    if (cfg.mapId === 'spooky-house') {
      this.startZombieMatch(cfg);
      return;
    }
    this.zombie?.dispose();
    this.zombie = null;
    this.zombieResult = null;
    this.viewModel.setTeam(cfg.playerTeam);
    this.classId = cfg.playerClass;
    this.pendingClassId = cfg.playerClass;
    this.pendingPrimary = cfg.primaryWeapon ?? 'smg';
    this.ownedWeapons = ['pistol', this.pendingPrimary];
    this.clearTdmTransients();
    this.setMap(cfg.mapId);
    this.world.resetPickups();
    this.clearBots();
    this.resetDynamicResolution();
    this.matchConfig = cfg;
    this.difficultyDef = DIFFICULTIES[cfg.difficulty];
    this.score = { blue: 0, red: 0 };
    this.time = 0;
    this.countdownRemaining = MATCH_COUNTDOWN;
    this.botAggroAt = 1.25;
    this.matchRunning = true;
    this.matchResult = null;
    this.feed = [];
    this.feedId = 0;
    this.playerKillStreak = 0;
    this.playerKillStreakPoints = 0;
    this.playerLastKillAt = -10;
    this.killstreakId = isKillstreakId(cfg.killstreak) ? cfg.killstreak : DEFAULT_KILLSTREAK;
    this.killstreakCharge = 0;
    this.killstreakLifeStreak = 0;
    this.clearKillstreakEffects();
    this.firstBlood = false;
    this.warned30 = false;
    this.warned10 = false;
    this.lastPublish = -999;
    this.effects.clear();
    this.store.clearPendingEvents();
    this.input.clear();

    this.shotsFired = 0;
    this.shotsHit = 0;
    this.playerDamage = 0;
    this.playerHeadshotKills = 0;
    this.deathT = 0;

    this.player.alive = true;
    this.playerVitals.configure(VITALS_CONFIG.tdm, VITALS_CONFIG.regen);
    this.player.team = cfg.playerTeam;
    this.player.isPlayer = true;
    this.stats = new Map();
    this.stats.set(this.player.id, { kills: 0, deaths: 0 });

    // Place the player first, then build squads from the remaining spawn pads.
    const playerSpawn = this.pickFreeSpawn(cfg.playerTeam, this.player.id);
    this.resetPlayerAt(playerSpawn);
    this.playerProtectionUntil = this.time + SPAWN_PROTECTION_TIME;

    const names = shuffle(BOT_NAME_POOL);
    let nameCursor = 0;
    const { blue: blueCount, red: redCount } = tdmTeamBotCounts(
      cfg.blueSize,
      cfg.redSize,
      cfg.playerTeam,
    );
    const blueClasses = pickBotClasses(blueCount);
    const blueLanes = pickLanes(blueCount);
    const redClasses = pickBotClasses(redCount);
    const redLanes = pickLanes(redCount);

    for (const team of ['blue', 'red'] as const) {
      const count = team === 'blue' ? blueCount : redCount;
      const classes = team === 'blue' ? blueClasses : redClasses;
      const lanes = team === 'blue' ? blueLanes : redLanes;
      for (let i = 0; i < count; i++) {
        const id = `${team}-bot-${i}`;
        const spawn = this.pickFreeSpawn(team, id);
        const name = names[nameCursor % names.length] ?? `Snowbot ${nameCursor + 1}`;
        nameCursor++;
        const classId = classes[i];
        const bot = new Bot(
          this,
          id,
          name,
          team,
          pickTdmPrimary(),
          lanes[i],
          spawn,
          this.world.spawnFacingYaw(team, spawn),
          classId,
        );
        this.stats.set(id, { kills: 0, deaths: 0 });
        this.bots.push(bot);
      }
    }

    this.resetWeaponState();
    this.audio.unlock();
    this.audio.applySettings(this.settings);
    this.audio.matchStart();
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();

    this.phase = 'playing';
    this.pauseReason = '';
    this.resumeRequested = false;
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.hadPointerLock = this.pointerLocked;
    this.input.setEnabled(true);
    this.viewModel.reset();
    if (!this.touchMode) this.requestPointerLock();

    this.publishNow();
  }

  // ---------------------------------------------------------------------------
  // Zombie Survival
  // ---------------------------------------------------------------------------

  private startZombieMatch(cfg: MatchConfig): void {
    this.zombie?.dispose();
    this.zombie = null;
    this.zombieResult = null;
    this.viewModel.setTeam('red');
    this.classId = cfg.playerClass;
    this.pendingClassId = cfg.playerClass;
    this.throwableCount = 0;
    this.skillReadyAt = 0;
    this.nextPlayerThrowAt = 0;
    this.clearTdmTransients();
    this.clearBots();
    this.resetDynamicResolution();
    this.setMap('spooky-house');
    this.world.resetPickups();
    this.matchConfig = cfg;
    this.difficultyDef = DIFFICULTIES[cfg.difficulty];
    this.score = { blue: 0, red: 0 };
    this.time = 0;
    this.countdownRemaining = MATCH_COUNTDOWN;
    this.botAggroAt = 0;
    this.matchRunning = true;
    this.matchResult = null;
    this.feed = [];
    this.feedId = 0;
    this.playerKillStreak = 0;
    this.playerKillStreakPoints = 0;
    this.playerLastKillAt = -10;
    this.firstBlood = false;
    this.warned30 = false;
    this.warned10 = false;
    this.lastPublish = -999;
    this.effects.clear();
    this.store.clearPendingEvents();
    this.input.clear();
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.playerDamage = 0;
    this.playerHeadshotKills = 0;
    this.player.team = 'blue';
    this.player.isPlayer = true;
    this.playerVitals.configure(VITALS_CONFIG.zombie, VITALS_CONFIG.regen);
    this.resetPlayerAt(SPOOKY_PLAYER_SPAWN);
    this.resetZombieWeaponState();
    this.playerProtectionUntil = 0;
    this.stats = new Map();
    this.stats.set(this.player.id, { kills: 0, deaths: 0 });
    this.audio.unlock();
    this.audio.applySettings(this.settings);
    this.zombie = new ZombieMode(this, cfg.difficulty);
    this.phase = 'playing';
    this.pauseReason = '';
    this.resumeRequested = false;
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.hadPointerLock = this.pointerLocked;
    this.input.setEnabled(true);
    this.viewModel.reset();
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    if (!this.touchMode) this.requestPointerLock();
    this.publishNow();
  }

  private resetZombieWeaponState(): void {
    const wantedPrimary = this.matchConfig.primaryWeapon ?? 'smg';
    // The M1 rifle is TDM-only: never spawn it in Zombie Survival.
    this.activeWeapon = wantedPrimary !== 'rifle' ? wantedPrimary : 'smg';
    this.ownedWeapons = ['pistol', this.activeWeapon];
    for (const id of MODEL_WEAPON_ORDER) {
      this.mags[id] = WEAPONS[id].magSize;
      this.reserveAmmo[id] = getZombieReserveAmmo(id);
    }
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.weaponSwitch = null;
    this.switchLower = 0;
    this.nextPlayerFireAt = 0;
    this.bloom = 0;
    this.scoped = false;
    this.adsProgress = 0;
    this.wasScoped = false;
    this.viewModel.setActive(this.activeWeapon);
    this.player.weaponId = this.activeWeapon;
  }

  private getWeaponOrder(): WeaponId[] {
    return this.ownedWeapons;
  }

  private get activeWeaponType(): WeaponType {
    return WEAPONS[this.activeWeapon].weaponType;
  }

  /** Starts the next wave after the between-wave shop. */
  public startNextZombieWave(): void {
    const mode = this.zombie;
    if (!mode || mode.stage !== 'intermission' || !this.player.alive) return;
    this.audio.unlock();
    mode.startNextWave();
    this.input.clear();
    this.input.setEnabled(true);
    this.pauseReason = '';
    this.phase = 'playing';
    this.countdownRemaining = 0;
    this.resumeRequested = false;
    this.lastPublish = -999;
    this.hadPointerLock = document.pointerLockElement === this.canvas;
    this.pointerLocked = this.hadPointerLock;
    this.viewModel.reset();
    if (!this.touchMode && !this.pointerLocked) this.requestPointerLock();
    this.publishNow();
  }

  /** Host callback: zombie melee and ranged damage both funnel through here. */
  public zombieDamagePlayer(
    amount: number,
    source: string,
    attacker?: { x: number; z: number; id?: string; cause?: DamageCause },
  ): void {
    if (!this.zombie || this.phase !== 'playing' || !this.player.alive) return;
    if (this.settings.godMode) return;
    const damage = Math.max(0, Math.round(amount));
    if (damage <= 0) return;
    const result = this.playerVitals.applyDamage(damage);
    const lethal = result.lethal;
    this.audio.playerHit(lethal);
    this.haptics.damage(lethal);
    this.store.emit({
      type: 'player-hit',
      damage,
      health: this.playerVitals.health,
      shield: this.playerVitals.shield,
      lethal,
      fromX: attacker?.x,
      fromZ: attacker?.z,
      cause: attacker?.cause ?? 'melee',
      attackerId: attacker?.id,
      attackerName: source,
      shieldOnly: result.healthDamage === 0 && result.shieldDamage > 0,
    });
    const shieldOnly = result.healthDamage === 0 && result.shieldDamage > 0;
    this.applyPlayerHitFlinch(damage, attacker?.x, attacker?.z, shieldOnly);
    if (!lethal) return;
    this.playerKillerName = source;
    this.playerKillerWeapon = null;
    this.playerKillerHeadshot = false;
    this.playerKiller = null;
    this.player.alive = false;
    this.deathT = 0;
    this.reloading = false;
    this.weaponSwitch = null;
    this.switchLower = 0;
    this.setScoped(false);
    this.velX = 0;
    this.velZ = 0;
    this.endZombieRun();
  }

  /** Host callback: a wave was cleared, so hand the mouse to the shop overlay. */
  public zombieReleaseControlForShop(): void {
    if (this.phase !== 'playing') return;
    this.input.clear();
    this.input.setEnabled(false);
    this.setScoped(false);
    this.hadPointerLock = false;
    this.pointerLocked = false;
    this.releasePointerLock();
    this.publishNow();
  }

  /** Host callback: the boss smashes the boarded front entrance. */
  public zombieBreakFrontDoor(): void {
    this.world.breakFrontDoor();
  }

  private endZombieRun(): void {
    if (!this.zombie || this.phase !== 'playing') return;
    this.zombieResult = this.zombie.getRunResult();
    this.phase = 'ended';
    this.matchRunning = false;
    this.pauseReason = '';
    this.resumeRequested = false;
    this.input.setEnabled(false);
    this.hadPointerLock = false;
    this.pointerLocked = false;
    this.releasePointerLock();
    this.reloading = false;
    this.weaponSwitch = null;
    this.switchLower = 0;
    this.setScoped(false);
    this.viewModel.reset();
    this.audio.matchEnd(false);
    this.publishNow();
  }

  private zombieWeaponPrice(id: WeaponId): number | null {
    if (id === 'smg' || id === 'shotgun' || id === 'sniper' || id === 'lmg') return ZOMBIE_SHOP.weaponPrices[id];
    return null;
  }

  private zombieAmmoPrice(id: WeaponId): number | null {
    if (id === 'pistol' || id === 'smg' || id === 'shotgun' || id === 'sniper' || id === 'lmg') return ZOMBIE_SHOP.ammoPrices[id];
    return null;
  }

  public buyZombieWeapon(id: WeaponId): boolean {
    const mode = this.zombie;
    if (!mode || !mode.canShop()) return false;
    if (this.ownedWeapons.includes(id)) return false;
    const price = this.zombieWeaponPrice(id);
    if (price === null || !mode.spendPoints(price)) return false;
    this.ownedWeapons.push(id);
    this.mags[id] = WEAPONS[id].magSize;
    this.reserveAmmo[id] = getZombieReserveAmmo(id);
    this.activeWeapon = id;
    this.player.weaponId = id;
    this.viewModel.setActive(id);
    this.reloading = false;
    this.weaponSwitch = null;
    this.switchLower = 0;
    this.setScoped(false);
    this.audio.weaponReady();
    this.publishNow();
    return true;
  }

  public buyZombieAmmo(id: WeaponId): boolean {
    const mode = this.zombie;
    if (!mode || !mode.canShop()) return false;
    if (!this.ownedWeapons.includes(id)) return false;
    const price = this.zombieAmmoPrice(id);
    if (price === null) return false;
    const def = WEAPONS[id];
    const maxReserve = getZombieReserveAmmo(id);
    if (this.mags[id] >= def.magSize && this.reserveAmmo[id] >= maxReserve) return false;
    if (!mode.spendPoints(price)) return false;
    this.mags[id] = def.magSize;
    this.reserveAmmo[id] = maxReserve;
    this.audio.weaponReady();
    this.publishNow();
    return true;
  }

  requestResume(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    if (this.touchMode) {
      this.resumeRequested = false;
      this.phase = 'playing';
      this.pauseReason = '';
      this.input.setEnabled(true);
      this.publishNow();
      return;
    }
    if (document.pointerLockElement === this.canvas) {
      this.resumeRequested = false;
      this.phase = 'playing';
      this.pointerLocked = true;
      this.hadPointerLock = true;
      this.input.setEnabled(true);
      this.pauseReason = '';
      this.publishNow();
      return;
    }
    this.resumeRequested = true;
    this.requestPointerLock();
  }

  /** Touch mode plays without pointer lock; the overlay controls provide look and movement. */
  setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
    if (enabled) {
      this.hadPointerLock = false;
      this.pointerLocked = false;
      this.resumeRequested = false;
      this.releasePointerLock();
    }
    this.refreshGraphics();
  }

  pause(reason: string): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.pauseReason = reason;
    this.input.setEnabled(false);
    this.resumeRequested = false;
    this.aimAssist.reset();
    this.touchAimAssist.reset();
    this.publishNow();
  }

  quitToMenu(): void {
    this.enterMenu();
  }

  private enterMenu(): void {
    this.clearBots();
    this.zombie?.dispose();
    this.zombie = null;
    this.zombieResult = null;
    this.classId = this.matchConfig.playerClass;
    this.pendingClassId = this.classId;
    this.ownedWeapons = getClassGuns(this.classId);
    this.throwableCount = TDM_CLASSES[this.classId].throwableCount;
    this.skillReadyAt = 0;
    this.nextPlayerThrowAt = 0;
    this.clearTdmTransients();
    this.phase = 'menu';
    this.matchRunning = false;
    this.matchResult = null;
    this.pauseReason = '';
    this.resumeRequested = false;
    this.score = { blue: 0, red: 0 };
    this.feed = [];
    this.stats = new Map();
    this.time = 0;
    this.countdownRemaining = 0;
    this.warned30 = false;
    this.warned10 = false;
    this.input.setEnabled(false);
    this.input.clear();
    this.effects.clear();
    this.aimAssist.reset();
    this.touchAimAssist.reset();
    this.stance = 'stand';
    this.eyeHeight = PLAYER_EYE_HEIGHT;
    this.store.clearPendingEvents();
    this.viewModel.reset();
    this.hadPointerLock = false;
    this.pointerLocked = false;
    this.releasePointerLock();
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.updateMenuCamera(0);
    this.publishNow();
  }

  private bindDom(): void {
    const add = (target: EventTarget, type: string, listener: EventListener) => {
      target.addEventListener(type, listener);
      this.boundListeners.push([target, type, listener]);
    };
    add(window, 'resize', this.handleResize as EventListener);
    add(window, 'orientationchange', this.handleResize as EventListener);
    if (window.visualViewport) {
      add(window.visualViewport, 'resize', this.handleResize as EventListener);
    }
    add(window, 'keydown', this.handleDebugKey as EventListener);
    add(this.canvas, 'pointerdown', this.handleCanvasPointerDown as EventListener);
    add(document, 'pointerlockchange', this.handlePointerLockChange as EventListener);
    add(document, 'pointerlockerror', this.handlePointerLockError as EventListener);
    add(document, 'visibilitychange', this.handleVisibilityChange as EventListener);
  }

  private handleResize = (): void => {
    if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0;
      this.resize();
    });
  };

  private handleDebugKey = (event: KeyboardEvent): void => {
    if (event.code !== 'F1') return;
    event.preventDefault();
    this.debugColliders = !this.debugColliders;
    this.world.setDebugWireframes(this.debugColliders);
    this.publishNow();
  };

  /** Explicit Escape handling makes pausing work even when the browser does not release pointer lock itself. */
  private handlePauseKey(): void {
    if (this.phase !== 'playing') return;
    this.hadPointerLock = false;
    this.pointerLocked = false;
    this.releasePointerLock();
    this.pause('Paused. Click RESUME to jump back in.');
  }

  private handleCanvasPointerDown = (): void => {
    if (this.touchMode || this.phase !== 'playing' || !this.player.alive) return;
    if (document.pointerLockElement !== this.canvas) this.requestPointerLock();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden && this.phase === 'playing' && this.touchMode) {
      this.pause('Game paused — tab hidden.');
      return;
    }
    if (document.hidden && this.phase === 'playing' && this.hadPointerLock) {
      this.hadPointerLock = false;
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
      this.pause('Game paused — tab hidden.');
    }
  };

  private handlePointerLockChange = (): void => {
    if (this.touchMode) return;
    const locked = document.pointerLockElement === this.canvas;
    this.pointerLocked = locked;
    if (locked) {
      this.hadPointerLock = true;
      if (this.phase === 'paused' && this.resumeRequested) {
        this.resumeRequested = false;
        this.phase = 'playing';
        this.pauseReason = '';
        this.input.setEnabled(true);
        this.publishNow();
      }
      return;
    }

    const wasHad = this.hadPointerLock;
    this.hadPointerLock = false;
    if (this.phase === 'playing' && wasHad) {
      this.pause('Mouse released. Click RESUME to jump back in.');
    } else if (this.phase === 'paused') {
      this.resumeRequested = false;
    }
  };

  private handlePointerLockError = (): void => {
    if (this.touchMode) return;
    this.onPointerLockFailed();
  };

  private onPointerLockFailed(): void {
    if (this.phase === 'playing' && !this.pointerLocked && !this.hadPointerLock) {
      this.pause('Click RESUME to capture your mouse and continue.');
    } else if (this.phase === 'paused') {
      this.resumeRequested = false;
      this.pauseReason = 'Pointer lock was blocked. Click RESUME again to continue.';
      this.publishNow();
    }
  }

  private requestPointerLock(): void {
    if (this.touchMode) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => this.onPointerLockFailed());
      }
    } catch {
      this.onPointerLockFailed();
    }
  }

  private releasePointerLock(): void {
    try {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } catch {
      // ignore
    }
  }

  private resetDynamicResolution(): void {
    const changed = this.dynamicResolutionScale !== 1;
    this.dynamicResolutionScale = 1;
    this.perfWindowTime = 0;
    this.perfWindowFrames = 0;
    this.perfAdjustAt = 0;
    if (changed) this.resize();
  }

  /** Scales the 3D buffer down only under sustained low FPS in Auto mode; DOM HUD stays sharp. */
  private updateAdaptiveResolution(rawDt: number): void {
    if (
      this.settings.resolutionScale > 0 ||
      this.phase !== 'playing' ||
      !this.matchRunning ||
      this.countdownRemaining > 0 ||
      rawDt <= 0 ||
      rawDt >= 0.2
    ) {
      this.perfWindowTime = 0;
      this.perfWindowFrames = 0;
      return;
    }
    this.perfWindowTime += rawDt;
    this.perfWindowFrames += 1;
    const now = performance.now();
    if (this.perfWindowTime < 2.0 || now < this.perfAdjustAt) return;
    const fps = this.perfWindowFrames / this.perfWindowTime;
    this.perfWindowTime = 0;
    this.perfWindowFrames = 0;
    let next = this.dynamicResolutionScale;
    if (this.world.mapId === 'de-castle') {
      next = castleScale(next, fps, this.fpsLimit);
    } else if (fps < 42 && this.dynamicResolutionScale > 0.65) {
      next = Math.max(0.65, this.dynamicResolutionScale * 0.85);
    } else if (fps > 57 && this.dynamicResolutionScale < 1) {
      next = Math.min(1, this.dynamicResolutionScale + 0.07);
    }
    if (Math.abs(next - this.dynamicResolutionScale) <= 0.01) return;
    this.dynamicResolutionScale = next;
    // Longer cooldown avoids reallocating WebGL render targets every 1.5s under load.
    this.perfAdjustAt = now + (next < 1 ? 4000 : 5000);
    this.resize();
  }

  resize(): void {
    // Use the visible viewport rather than the layout box: iOS Safari's page/visual
    // zoom can make canvas.clientWidth/Height disagree with the displayed aspect.
    const vv = window.visualViewport;
    const width = Math.max(
      1,
      (vv && vv.width > 0 ? vv.width : 0) || window.innerWidth || this.canvas.clientWidth || 1,
    );
    const height = Math.max(
      1,
      (vv && vv.height > 0 ? vv.height : 0) || window.innerHeight || this.canvas.clientHeight || 1,
    );
    // Pin the canvas CSS box to those exact viewport dimensions so the browser cannot
    // non-uniformly stretch the rendered image on mobile Safari.
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    const scale = Math.max(0.5, this.gfx.resolutionScale * this.dynamicResolutionScale);
    const dpr = window.devicePixelRatio || 1;
    // Touch devices scale from a 2.0x DPR base (floor 0.5x, cap 2.25x) so Retina screens
    // render crisp weapon edges at Auto/100% while 50%/65% presets still give big FPS gains.
    const pixelRatio = this.touchMode
      ? Math.min(2.25, Math.max(0.5, Math.min(dpr, 2) * scale))
      : Math.min(2.5, Math.max(0.5, dpr * scale));
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.viewModel.setAspect(width / height);
    this.viewModel.setViewHeight(height);
    if (this.postFX) {
      this.postFX.setSize(width, height, pixelRatio);
    }
  }

  /** Whether newly created castle knights/weapons should start with ink outlines visible. */
  get inkOutlinesActive(): boolean {
    return this.inkOutlinesEnabled;
  }

  /** Always keep ink outlines on and hatching/paper grain off. */
  public applyInkStyleSettings(): void {
    this.inkOutlinesEnabled = true;
    setInkOutlinesVisible(this.world.scene, true);
    setInkOutlinesVisible(this.viewModel.scene, true);
    this.postFX?.setInkStyle({ hatch: false, paper: false, tier: this.gfx.tier });
  }

  private refreshGraphics(force = false): void {
    const prev = this.gfx;
    const next = resolveGraphicsOptions(this.settings, this.touchMode);
    const changed =
      force ||
      next.tier !== prev.tier ||
      next.antiAlias !== prev.antiAlias ||
      next.shadows !== prev.shadows ||
      next.resolutionScale !== prev.resolutionScale ||
      next.postProcessing !== prev.postProcessing;
    if (!changed) return;

    this.gfx = next;
    this.dynamicResolutionScale = 1;
    this.perfWindowTime = 0;
    this.perfWindowFrames = 0;
    this.perfAdjustAt = 0;
    if (next.tier !== prev.tier) this.clearWorldCache();
    setGeometryDetail(next.tier);
    // Native MSAA is fixed when the WebGL context is created. On desktop / non-Low tiers
    // fall back to SMAA through the post pipeline when native MSAA isn't available.
    // On mobile Low tier, never spin up EffectComposer + 3-pass SMAA with post-processing off.
    const allowFallbackSMAA = !this.touchMode || next.tier !== 'low';
    const needsPostAALayer = next.antiAlias && !this.nativeMsaaActive && allowFallbackSMAA;
    const needsPostNoAALayer = !next.antiAlias && this.nativeMsaaActive && allowFallbackSMAA;
    // Post-processing is an explicit player toggle; keep it active on every tier
    // (auto default remains off on Low via resolveGraphicsOptions).
    const postEnabled = next.postProcessing;
    this.usePostFX = postEnabled || needsPostAALayer || needsPostNoAALayer;
    const styleIllustrated = true;

    if ((this.usePostFX || styleIllustrated) && !this.postFX) {
      this.postFX = new PostFX(
        this.renderer,
        this.world.scene,
        this.camera,
        this.viewModel.scene,
        this.viewModel.camera,
      );
    }
    this.postFX?.setWorld(this.world.scene);
    this.postFX?.setOptions({
      postProcessing: postEnabled,
      antiAlias: next.antiAlias,
      low: next.tier === 'low',
      stylePass: styleIllustrated,
    });
    this.applyShadowQuality();
    if (force || next.tier !== prev.tier) {
      this.syncEnvironment();
    }
    this.resize();
  }

  private applyShadowQuality(): void {
    const isCastle = this.world.mapId === 'de-castle';
    // Castle lighting is built around sculpted daylight; on touch Low default (auto) it keeps
    // a compact 1024 soft-shadow map instead of dropping shadows entirely. Explicit 'off' is respected.
    const castleAutoLowShadow =
      isCastle && this.touchMode && this.gfx.tier === 'low' && this.settings.shadows === 'auto';
    const wantEnabled = this.gfx.shadows !== 'off' || castleAutoLowShadow;
    const wantType = THREE.PCFShadowMap;
    const shadowChanged =
      this.renderer.shadowMap.enabled !== wantEnabled || this.renderer.shadowMap.type !== wantType;

    this.renderer.shadowMap.enabled = wantEnabled;
    this.renderer.shadowMap.type = wantType;
    if (wantEnabled) {
      const size = isCastle
        ? this.gfx.tier === 'high'
          ? 2048
          : 1024
        : this.gfx.shadows === 'high'
          ? 2048
          : 1024;
      this.world.setShadowMapSize(size);
    }
    if (shadowChanged) {
      this.renderer.shadowMap.needsUpdate = true;
      this.world.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) mat.needsUpdate = true;
      });
    }

    const blobShadows = !wantEnabled;
    setRenderFlags({ blobShadows });
    applyTierToObject(this.world.scene, { blobShadows });
  }

  private syncEnvironment(): void {
    const scene = this.world.scene;
    const mapId = this.world.mapId;
    const isCastle = mapId === 'de-castle';
    const isSpooky = mapId === 'spooky-house';
    // All maps use the illustrated toon/parchment pipeline without HDRI IBL.
    this.renderer.toneMappingExposure = isCastle ? 1.1 : isSpooky ? 1.16 : 1.08;
    if (isCastle) {
      this.castleSunGlare = 0;
      this.castleSunBlocked = false;
      this.castleSunCheckAt = 0;
      this.castleExposure = 1.1;
    }
    this.postFX?.setMapStyle(mapId);
    this.postFX?.setOptions({
      postProcessing: this.gfx.postProcessing,
      antiAlias: this.gfx.antiAlias,
      low: this.gfx.tier === 'low',
      stylePass: true,
    });
    this.postFX?.setColorGrading(true);
    this.viewModel.setEnvironmentTone(mapId);
    scene.environment = null;
    scene.environmentIntensity = 1;
    this.viewModel.scene.environment = null;
    this.viewModel.scene.environmentIntensity = 1;
    this.world.setLowTierLighting(false);
  }

  // ---------------------------------------------------------------------------
  // Bots, spawning and stats
  // ---------------------------------------------------------------------------

  getCombatants(): Combatant[] {
    return [this.player, ...this.bots];
  }

  private clearBots(): void {
    for (const bot of this.bots) bot.dispose();
    this.bots = [];
  }

  /**
   * Initial spawn picker: uses the team's fixed red/blue spawn pads (with a collision-free
   * offset fallback if 10v10 fills every pad). Only the opening spawn uses these pads;
   * later TDM respawns use the whole-map COD-style scorer in pickTdmRespawn().
   */
  private pickFreeSpawn(team: Team, excludeId?: string): { x: number; z: number } {
    const spawns = this.world.spawns[team];
    if (!spawns || spawns.length === 0) return { x: 0, z: 0 };
    const occupied = this.getCombatants().filter((c) => c.alive && c.id !== excludeId);
    const forPlayer = excludeId === this.player.id;
    const playerAlive = this.player.alive && this.player.id !== excludeId;
    const HARD_SEP = 1.35;
    const HARD_PLAYER_SEP = forPlayer ? 2.1 : 2.6;
    const PREF_SEP = forPlayer ? 4.0 : 3.2;
    const PREF_PLAYER_SEP = forPlayer ? 4.0 : 6.5;

    interface Candidate {
      x: number;
      z: number;
      min: number;
      playerDist: number;
    }
    const scorePoint = (x: number, z: number): Candidate => {
      let min = Infinity;
      let playerDist = Infinity;
      for (const c of occupied) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < min) min = d;
        if (playerAlive && c.id === this.player.id && d < playerDist) playerDist = d;
      }
      return { x, z, min, playerDist };
    };
    const feasible = (c: Candidate, strict: boolean): boolean => {
      if (occupied.length === 0) return true;
      if (forPlayer) return c.min >= (strict ? PREF_SEP : HARD_PLAYER_SEP);
      if (c.min < (strict ? PREF_SEP : HARD_SEP)) return false;
      if (playerAlive && Number.isFinite(c.playerDist)) {
        return c.playerDist >= (strict ? PREF_PLAYER_SEP : HARD_PLAYER_SEP);
      }
      return true;
    };
    const padCandidates = spawns.map((spawn) => scorePoint(spawn.x, spawn.z));
    const strictPool = padCandidates.filter((c) => feasible(c, true));
    if (strictPool.length > 0) {
      const chosen = strictPool[Math.floor(Math.random() * strictPool.length)];
      return { x: chosen.x, z: chosen.z };
    }
    const safePool = padCandidates.filter((c) => feasible(c, false));
    if (safePool.length > 0) {
      const chosen = safePool[Math.floor(Math.random() * safePool.length)];
      return { x: chosen.x, z: chosen.z };
    }

    // Every standard pad is crowded: search collision-free offsets around the pads.
    const offsets: Candidate[] = [];
    const radii = [1.35, 1.95, 2.6, 3.3];
    for (const spawn of spawns) {
      const padY = this.world.groundHeight(spawn.x, spawn.z);
      for (const radius of radii) {
        for (let i = 0; i < 10; i++) {
          const angle = (i / 10) * Math.PI * 2 + radius * 0.37;
          const x = spawn.x + Math.cos(angle) * radius;
          const z = spawn.z + Math.sin(angle) * radius;
          if (!this.world.isPointClear(x, z, PLAYER_RADIUS + 0.14)) continue;
          if (Math.abs(this.world.groundHeight(x, z) - padY) > 0.4) continue;
          const cand = scorePoint(x, z);
          if (occupied.length === 0 || (cand.min >= HARD_SEP && (!playerAlive || !Number.isFinite(cand.playerDist) || cand.playerDist >= HARD_PLAYER_SEP))) {
            offsets.push(cand);
          }
        }
      }
    }
    if (offsets.length > 0) {
      const strictOffsets = offsets.filter((c) => feasible(c, true));
      const pool = strictOffsets.length > 0 ? strictOffsets : offsets;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      return { x: chosen.x, z: chosen.z };
    }

    // Last resort: take the measurement-farthest pad rather than a random occupied one.
    let best = padCandidates[0];
    let bestScore = -Infinity;
    for (const c of padCandidates) {
      let score = Number.isFinite(c.min) ? c.min : 100;
      if (!forPlayer && playerAlive && Number.isFinite(c.playerDist)) score += Math.min(c.playerDist, 12) * 2;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return { x: best.x, z: best.z };
  }

  /**
   * Build (once per match/map) the whole-map TDM respawn candidate pool from the nav grid.
   * Candidates must be clear, flat, and reasonably open; openness is precomputed from the
   * fraction of walkable ground on 8 compass directions at two radii.
   */
  private getTdmSpawnCandidates(): TdmSpawnCandidate[] {
    if (this.tdmSpawnCandidates) return this.tdmSpawnCandidates;
    const world = this.world;
    const nav = world.nav;
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071],
    ] as const;
    const flatDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    const out: TdmSpawnCandidate[] = [];
    for (const p of nav.getWalkablePoints()) {
      const y = world.groundHeight(p.x, p.z);
      if (!world.isPointClear(p.x, p.z, PLAYER_RADIUS + 0.12)) continue;
      let flat = true;
      for (const [dx, dz] of flatDirs) {
        if (Math.abs(world.groundHeight(p.x + dx * 0.65, p.z + dz * 0.65) - y) > 0.42) {
          flat = false;
          break;
        }
      }
      if (!flat) continue;
      let nearOpen = 0;
      let farOpen = 0;
      for (const [dx, dz] of dirs) {
        const nx = p.x + dx * 1.15;
        const nz = p.z + dz * 1.15;
        if (nav.walkableAt(nx, nz) && Math.abs(world.groundHeight(nx, nz) - y) <= 0.5) nearOpen++;
        const fx = p.x + dx * 2.2;
        const fz = p.z + dz * 2.2;
        if (nav.walkableAt(fx, fz) && Math.abs(world.groundHeight(fx, fz) - y) <= 0.5) farOpen++;
      }
      const nearFrac = nearOpen / dirs.length;
      const farFrac = farOpen / dirs.length;
      if (nearFrac < 0.375) continue;
      let openness = nearFrac * 0.55 + farFrac * 0.45;
      let headroom = Infinity;
      for (const box of world.interiorBoxes) {
        if (
          box.min.y > y + 1.9 &&
          box.min.y < y + 8 &&
          p.x >= box.min.x - 0.2 &&
          p.x <= box.max.x + 0.2 &&
          p.z >= box.min.z - 0.2 &&
          p.z <= box.max.z + 0.2
        ) {
          headroom = Math.min(headroom, box.min.y - y);
        }
      }
      if (headroom < 2.8) openness *= 0.65;
      out.push({ x: p.x, z: p.z, y, openness });
    }
    if (out.length === 0) {
      for (const team of ['blue', 'red'] as const) {
        for (const pad of world.spawns[team] ?? []) {
          const y = world.groundHeight(pad.x, pad.z);
          if (world.isPointClear(pad.x, pad.z, PLAYER_RADIUS + 0.12)) {
            out.push({ x: pad.x, z: pad.z, y, openness: 0.6 });
          }
        }
      }
    }
    this.tdmSpawnCandidates = out;
    return out;
  }

  /** Living combatants (excluding the one being spawned) for TDM spawn scoring. */
  private collectTdmSpawnActors(excludeId: string): TdmSpawnActor[] {
    const actors: TdmSpawnActor[] = [];
    if (this.player.alive && this.player.id !== excludeId) {
      actors.push({
        id: this.player.id,
        team: this.player.team,
        x: this.player.x,
        z: this.player.z,
        y: this.player.y,
        yaw: this.yaw,
      });
    }
    for (const bot of this.bots) {
      if (!bot.alive || bot.id === excludeId) continue;
      actors.push({
        id: bot.id,
        team: bot.team,
        x: bot.x,
        z: bot.z,
        y: bot.y,
        yaw: bot.yaw,
      });
    }
    return actors;
  }

  /** Unobstructed enemy eye -> candidate torso line test for TDM spawn safety. */
  private tdmSpawnVisibleTo(enemy: TdmSpawnActor, candidate: TdmSpawnCandidate): boolean {
    const ox = enemy.x;
    const oy = enemy.y + 1.52;
    const oz = enemy.z;
    const tx = candidate.x;
    const ty = candidate.y + 1.05;
    const tz = candidate.z;
    const dx = tx - ox;
    const dy = ty - oy;
    const dz = tz - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.45) return true;
    this.spawnLosOrigin.set(ox, oy, oz);
    this.spawnLosDir.set(dx / dist, dy / dist, dz / dist);
    const hit = this.world.raycast(this.spawnLosOrigin, this.spawnLosDir, dist - 0.25);
    return !hit;
  }

  /** Face the nearest living enemy (or teammate/map centre) from a dynamic TDM spawn. */
  private tdmRespawnYaw(team: Team, x: number, z: number): number {
    let targetX = 0;
    let targetZ = 0;
    let found = false;
    const enemyTeam: Team = team === 'blue' ? 'red' : 'blue';
    for (const targetTeam of [enemyTeam, team] as const) {
      let bestD = Infinity;
      const consider = (ax: number, az: number, aTeam: Team) => {
        if (aTeam !== targetTeam) return;
        const d = Math.hypot(ax - x, az - z);
        if (d > 0.05 && d < bestD) {
          bestD = d;
          targetX = ax;
          targetZ = az;
          found = true;
        }
      };
      if (this.player.alive) consider(this.player.x, this.player.z, this.player.team);
      for (const bot of this.bots) {
        if (bot.alive) consider(bot.x, bot.z, bot.team);
      }
      if (found) break;
    }
    if (!found) return this.world.spawnYaw(team);
    return Math.atan2(-(targetX - x), -(targetZ - z));
  }

  /** COD-style TDM respawn: near living out-of-combat teammates or open quiet map areas. */
  private pickTdmRespawn(team: Team, excludeId: string): { x: number; z: number; yaw: number } {
    const candidates = this.getTdmSpawnCandidates();
    const actors = this.collectTdmSpawnActors(excludeId);
    this.recentTdmSpawns = this.recentTdmSpawns.filter(
      (s) => this.time - s.at <= TDM_SPAWN_RECENT_WINDOW,
    );
    this.recentTdmCombat = this.recentTdmCombat.filter(
      (c) => this.time - c.at <= TDM_COMBAT_MEMORY_WINDOW,
    );
    const chosen = chooseTdmSpawn({
      candidates,
      team,
      excludeId,
      actors,
      time: this.time,
      recent: this.recentTdmSpawns,
      recentCombat: this.recentTdmCombat,
      hasLineOfSight: (enemy, candidate) => this.tdmSpawnVisibleTo(enemy, candidate),
    });
    if (chosen) {
      this.recentTdmSpawns.push({ x: chosen.x, z: chosen.z, at: this.time });
      return {
        x: chosen.x,
        z: chosen.z,
        yaw: this.tdmRespawnYaw(team, chosen.x, chosen.z),
      };
    }
    const fallback = this.pickFreeSpawn(team, excludeId);
    return { ...fallback, yaw: this.world.spawnFacingYaw(team, fallback) };
  }

  private resetPlayerAt(spawn: { x: number; z: number }, facingYaw?: number): void {
    this.player.x = spawn.x;
    this.player.z = spawn.z;
    this.player.y = this.world.groundHeight(spawn.x, spawn.z);
    this.player.alive = true;
    this.playerVitals.resetFull();
    this.player.weaponId = this.zombie ? ZOMBIE_START_WEAPON : getClassPrimary(this.classId);
    this.yaw = facingYaw ?? this.world.spawnFacingYaw(this.player.team, spawn);
    this.pitch = 0;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.onGround = true;
    this.onLadder = false;
    this.stance = 'stand';
    this.eyeHeight = PLAYER_EYE_HEIGHT;
    this.bobPhase = 0;
    this.moveBob = 0;
    this.sprintAmount = 0;
    this.landKick = 0;
    this.footstepDistance = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.hitPunchPitch = 0;
    this.hitPunchYaw = 0;
    this.hitPunchRoll = 0;
    this.deathT = 0;
    this.respawnDropT = 1;
    this.playerKillerName = '';
    this.playerKillerWeapon = null;
    this.playerKillerHeadshot = false;
    this.playerKiller = null;
    this.playerRespawnAt = 0;
    this.aimAssist.reset();
    this.touchAimAssist.reset();
  }

  /** Direction-aware camera flinch when the player takes damage. */
  private applyPlayerHitFlinch(
    damage: number,
    fromX?: number,
    fromZ?: number,
    shieldOnly = false,
  ): void {
    const scale = shieldOnly ? 0.78 : 1.0;
    const intensity = clamp(0.45 + damage * 0.014, 0.45, 1.35) * scale;
    let side = (Math.random() - 0.5) * 1.6;
    if (typeof fromX === 'number' && typeof fromZ === 'number') {
      const dx = fromX - this.player.x;
      const dz = fromZ - this.player.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        side = clamp((dx / len) * rightX + (dz / len) * rightZ, -1, 1);
        if (Math.abs(side) < 0.22) side = side >= 0 ? 0.45 : -0.45;
      }
    }
    this.hitPunchPitch = clamp(this.hitPunchPitch + 0.052 * intensity, -0.14, 0.16);
    this.hitPunchYaw = clamp(this.hitPunchYaw - side * 0.045 * intensity, -0.12, 0.12);
    this.hitPunchRoll = clamp(this.hitPunchRoll - side * 0.085 * intensity, -0.16, 0.16);
    this.landKick = Math.max(this.landKick, 0.042 * intensity);
  }

  /** TDM only: refill guns and class abilities for a new life. Pending class is applied by the caller. */
  private resetWeaponState(): void {
    const primary = this.pendingPrimary;
    this.ownedWeapons = ['pistol', primary];
    this.activeWeapon = primary;
    this.mags = Object.fromEntries(
      MODEL_WEAPON_ORDER.map((id) => [id, WEAPONS[id].magSize]),
    ) as Record<WeaponId, number>;
    this.reserveAmmo = Object.fromEntries(
      MODEL_WEAPON_ORDER.map((id) => [id, reserveAmmoFor(id)]),
    ) as Record<WeaponId, number>;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.weaponSwitch = null;
    this.switchLower = 0;
    this.nextPlayerFireAt = 0;
    this.bloom = 0;
    this.scoped = false;
    this.adsProgress = 0;
    this.wasScoped = false;
    const classDef = TDM_CLASSES[this.classId];
    this.throwableCount = classDef.throwableCount;
    this.skillReadyAt = this.time;
    this.nextPlayerThrowAt = 0;
    this.viewModel.setActive(primary);
    this.player.weaponId = primary;
  }

  /** TDM only: skip the remaining respawn countdown from the death screen button. */
  respawnNow(): boolean {
    if (
      this.zombie ||
      this.phase !== 'playing' ||
      !this.matchRunning ||
      this.player.alive
    ) {
      return false;
    }
    this.playerRespawnAt = 0;
    this.respawnPlayer();
    if (!this.touchMode) {
      this.hadPointerLock = document.pointerLockElement === this.canvas;
      this.pointerLocked = this.hadPointerLock;
      if (!this.pointerLocked) this.requestPointerLock();
    }
    this.publishNow();
    return true;
  }

  private respawnPlayer(): void {
    if (!this.zombie) this.classId = this.pendingClassId;
    const spawn: { x: number; z: number; yaw?: number } = this.zombie
      ? this.pickFreeSpawn(this.player.team, this.player.id)
      : this.pickTdmRespawn(this.player.team, this.player.id);
    this.resetPlayerAt(spawn, spawn.yaw);
    this.resetWeaponState();
    // Battlefield-style overhead drop-in from ~10m above, pitching up to horizontal first-person.
    this.respawnDropT = 0;
    this.playerProtectionUntil = this.time + SPAWN_PROTECTION_TIME + Game.RESPAWN_DROP_DURATION;
    this.input.clear();
    this.viewModel.reset();
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.separateActors();
  }

  private respawnBot(bot: Bot): void {
    const spawn = this.pickTdmRespawn(bot.team, bot.id);
    const classId = TDM_CLASS_ORDER[Math.floor(Math.random() * TDM_CLASS_ORDER.length)];
    bot.respawn(spawn, spawn.yaw, classId, pickTdmPrimary());
    this.effects.spawnRespawnBeacon(spawn.x, bot.y, spawn.z, bot.team, SPAWN_PROTECTION_TIME);
    this.separateActors();
  }

  private bumpStat(id: string, key: 'kills' | 'deaths'): void {
    const row = this.stats.get(id);
    if (row) row[key]++;
  }

  private buildScoreRows(): ScoreRow[] {
    const rows: ScoreRow[] = [];
    const playerStat = this.stats.get(this.player.id);
    rows.push({
      id: this.player.id,
      name: this.player.name,
      team: this.player.team,
      isPlayer: true,
      kills: playerStat?.kills ?? 0,
      deaths: playerStat?.deaths ?? 0,
      weaponId: this.activeWeapon,
      alive: this.player.alive,
    });
    for (const bot of this.bots) {
      const st = this.stats.get(bot.id);
      rows.push({
        id: bot.id,
        name: bot.name,
        team: bot.team,
        isPlayer: false,
        kills: st?.kills ?? 0,
        deaths: st?.deaths ?? 0,
        weaponId: bot.weaponId,
        alive: bot.alive,
      });
    }
    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name));
    return rows;
  }

  private computeResult(endReason: EndReason): MatchResult {
    const rows = this.buildScoreRows();
    const st = this.stats.get(this.player.id) ?? { kills: 0, deaths: 0 };
    const playerSummary: PlayerSummary = {
      kills: st.kills,
      deaths: st.deaths,
      headshots: this.playerHeadshotKills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracy: accuracyPercent(this.shotsHit, this.shotsFired),
      damage: Math.round(this.playerDamage),
      kd: st.deaths > 0 ? Math.round((st.kills / st.deaths) * 100) / 100 : st.kills,
    };
    let outcome: MatchOutcome = 'draw';
    const playerScore = this.tdmPlayerTeam === 'blue' ? this.score.blue : this.score.red;
    const enemyScore = this.tdmPlayerTeam === 'blue' ? this.score.red : this.score.blue;
    if (playerScore > enemyScore) outcome = 'victory';
    else if (playerScore < enemyScore) outcome = 'defeat';
    const mvp = rows.find((r) => r.kills > 0) ?? null;
    return {
      outcome,
      blueScore: this.score.blue,
      redScore: this.score.red,
      scoreLimit: this.matchConfig.scoreLimit,
      durationSeconds: Math.round(Math.min(this.time, this.matchConfig.timeLimit)),
      scoreboard: rows,
      player: playerSummary,
      mvp,
      endReason,
    };
  }

  private endMatch(reason: EndReason): void {
    if (this.phase !== 'playing' || !this.matchRunning) return;
    this.matchResult = this.computeResult(reason);
    this.matchRunning = false;
    this.phase = 'ended';
    this.clearTdmTransients();
    this.input.setEnabled(false);
    this.input.clear();
    this.weaponSwitch = null;
    this.reloading = false;
    this.scoped = false;
    this.adsProgress = 0;
    this.hadPointerLock = false;
    this.pointerLocked = false;
    this.releasePointerLock();
    this.audio.matchEnd(this.matchResult.outcome === 'victory');
    this.publishNow();
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  private loop = (timestamp: number): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    const gate = gateFrame(timestamp, this.fpsLimit, this.nextFrameTimestamp);
    this.nextFrameTimestamp = gate.nextFrameTimestamp;
    if (!gate.allowed) return;
    const rawDt = Math.max(0, (timestamp - this.lastFrame) / 1000);
    const dt = Math.min(0.05, rawDt);
    this.lastFrame = timestamp;

    this.input.pollGamepad(
      this.settings.gamepadEnabled,
      this.settings.gamepadMoveDeadzone,
      this.settings.gamepadLookDeadzone,
    );
    this.audio.update(dt);

    if (rawDt > 0 && rawDt < 1) {
      this.fpsAccum += rawDt;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 0.35) {
        this.fpsValue = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }
    }

    this.updateAdaptiveResolution(rawDt);

    if (this.phase === 'playing') {
      this.tick(dt);
      this.world.update(dt, this.camera.position.x, this.camera.position.z, this.time);
      this.effects.update(dt);
      if (this.phase === 'playing') this.updateViewModel(dt);
      this.publishIfDue();
    } else if (this.phase === 'menu') {
      this.menuTime += dt;
      this.updateMenuCamera(dt);
    } else if (this.phase === 'paused') {
      this.world.update(dt, this.camera.position.x, this.camera.position.z, this.time);
    } else {
      this.world.update(dt, this.camera.position.x, this.camera.position.z, this.time);
      this.effects.update(dt);
    }

    this.render();
    this.input.endFrame();
  };

  private tick(dt: number): void {
    if (this.input.wasGamepadPressed('pause')) {
      this.handlePauseKey();
      return;
    }
    // Advance simulation time only while the match is actually running.
    if (!this.matchRunning) return;
    if (this.countdownRemaining > 0) {
      this.updateCountdown(dt);
      return;
    }
    if (this.zombie) {
      this.tickZombie(dt);
      return;
    }
    this.time += dt;

    this.updateProjectiles(dt);
    this.updateKillstreaks(dt);
    if (this.phase !== 'playing') return;

    this.checkTimeWarnings();

    if (!this.player.alive && this.time >= this.playerRespawnAt) {
      this.respawnPlayer();
      if (!this.touchMode && document.pointerLockElement !== this.canvas) {
        this.emitBanner('CLICK TO CAPTURE MOUSE', 'RESPAWNED', 'info', 1500);
      }
    }

    if (this.cruiseMissile) {
      this.updateCruiseCamera(dt);
    } else if (this.player.alive) {
      this.playerVitals.update(dt);
      this.updatePlayerMovement(dt);
      if (this.phase === 'playing') {
        // The camera must be current before firing: shots are traced from the camera.
        this.updateActiveCamera(dt);
        if (this.respawnDropT >= 1) {
          this.updatePlayerCombat();
        }
      }
    } else {
      this.updateDeathCamera(dt);
    }

    if (this.phase === 'playing') {
      for (const bot of this.bots) {
        if (this.phase !== 'playing') break;
        if (!bot.alive && this.time >= bot.respawnAt) {
          this.respawnBot(bot);
        }
        bot.update(dt);
      }
      if (this.phase === 'playing') this.separateActors();
    }
    if (this.phase === 'playing') this.updateMarks(this.time);

    if (this.phase === 'playing' && !this.player.alive) {
      // A bot may have ended the player's life this frame; settle the death camera before rendering.
      this.updateDeathCamera(dt);
    }

    if (this.phase === 'playing' && this.time >= this.matchConfig.timeLimit) {
      this.endMatch('time');
    }
  }

  /** Zombie Survival loop: the shop freezes player actions between waves. */
  private tickZombie(dt: number): void {
    const mode = this.zombie;
    if (!mode) return;
    this.time += dt;
    if (this.phase !== 'playing') return;
    if (!this.player.alive) {
      this.updateDeathCamera(dt);
      return;
    }
    this.playerVitals.update(dt);
    if (mode.stage === 'intermission') {
      mode.update(dt);
      return;
    }
    this.updatePlayerMovement(dt);
    if (this.phase !== 'playing') return;
    this.updateActiveCamera(dt);
    this.updatePlayerCombat();
    mode.update(dt);
    if (!this.player.alive) this.updateDeathCamera(dt);
  }

  /**
   * Three-second pre-match countdown: the camera can look around, but movement,
   * weapons, bots and the match clock stay frozen until it reaches zero.
   */
  private updateCountdown(dt: number): void {
    const previous = Math.ceil(this.countdownRemaining);
    this.countdownRemaining = Math.max(0, this.countdownRemaining - dt);
    const current = Math.ceil(this.countdownRemaining);

    // Drain look/wheel input while the countdown camera tours the arena.
    this.input.consumeLook();
    this.input.consumeWheel();

    // Cut to a different open scenic angle on every second of the countdown.
    const shotIdx = Math.max(0, current - 1) % 3;
    const progress = 1 - (this.countdownRemaining - Math.floor(this.countdownRemaining));
    const shots: Array<{ pos: [number, number, number]; look: [number, number, number] }> =
      this.world.mapId === 'spooky-house'
        ? [
            { pos: [18, 6.2, 16], look: [0, 2.5, 0] },
            { pos: [-16, 5.4, 14], look: [0, 2.2, -2] },
            { pos: [0, 11.5, -18], look: [0, 2.0, 2] },
          ]
        : [
            { pos: [-22, 11.5, 18], look: [0, 2.2, 0] },
            { pos: [20, 9.5, -16], look: [0, 2.5, 0] },
            { pos: [0, 14.5, 22], look: [0, 2.0, -4] },
          ];
    const shot = shots[shotIdx];
    const drift = progress * 1.4;
    this.camera.position.set(shot.pos[0] + drift, shot.pos[1], shot.pos[2] - drift * 0.5);
    this.camera.lookAt(shot.look[0], shot.look[1], shot.look[2]);
    this.camera.fov = this.settings.fov + 4;
    this.camera.updateProjectionMatrix();

    if (current > 0 && current !== previous) this.audio.countdownBeep(false);
    if (this.countdownRemaining <= 0) {
      this.audio.countdownBeep(true);
      this.audio.bugleCountdown();
      this.zombie?.startRunClock();
      // Same overhead-to-horizontal drop-in animation as respawn when entering the match.
      this.respawnDropT = 0;
      this.playerProtectionUntil = this.time + SPAWN_PROTECTION_TIME + Game.RESPAWN_DROP_DURATION;
    }
  }

  private checkTimeWarnings(): void {
    const left = this.timeLeft();
    if (!this.warned30 && left <= 30 && left > 10) {
      this.warned30 = true;
      this.emitBanner('30 SECONDS REMAINING', 'The ice is getting thin.', 'warn', 2000);
    }
    if (!this.warned10 && left <= 10 && left > 0) {
      this.warned10 = true;
      this.emitBanner('FINAL SECONDS', 'Leave it all on the ice.', 'warn', 1800);
    }
  }

  private timeLeft(): number {
    return Math.max(0, this.matchConfig.timeLimit - this.time);
  }

  private emitBanner(text: string, sub: string | undefined, tone: BannerTone, duration = 2000): void {
    this.store.emit({ type: 'banner', text, sub, tone, duration });
  }

  private updateMenuCamera(dt: number): void {
    void dt;
    if (this.world.mapId === 'spooky-house') {
      const ang = 0.55 + Math.sin(this.menuTime * 0.05) * 0.2;
      const radius = 19.2;
      this.camera.position.set(
        Math.sin(ang) * radius,
        5.7 + Math.sin(this.menuTime * 0.07) * 0.35,
        Math.cos(ang) * radius + 2.0,
      );
      this.camera.lookAt(0, 1.6, 0);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      return;
    }
    const ang = 0.68 + Math.sin(this.menuTime * 0.045) * 0.24;
    const radius = 25.4;
    this.camera.position.set(
      Math.sin(ang) * radius,
      8.7 + Math.sin(this.menuTime * 0.07) * 0.45,
      Math.cos(ang) * radius + 1.3,
    );
    this.camera.lookAt(0.7, 1.15, -1.2);
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
  }

  /**
   * de-castle only: sun glare strength (facing + occlusion), dynamic exposure adaptation.
   * Smoothly darkens the frame slightly when staring into the sun like eye adaptation.
   */
  private updateCastleSunAtmosphere(dt: number): number {
    if (this.world.mapId !== 'de-castle') {
      this.castleSunGlare = 0;
      return 0;
    }
    this.camera.getWorldDirection(this.castleSunForward);
    const facing = Math.max(0, this.castleSunForward.dot(this.castleSunDir));
    if (this.time >= this.castleSunCheckAt) {
      this.castleSunCheckAt = this.time + 0.12;
      this.castleSunRayOrigin.copy(this.camera.position).addScaledVector(this.castleSunDir, 0.12);
      this.castleSunBlocked = this.world.isSunBlocked(this.castleSunRayOrigin, this.castleSunDir, 80);
    }
    let target = 0;
    if (!this.castleSunBlocked && facing > 0.05) {
      const t = clamp((facing - 0.05) / 0.58, 0, 1);
      target = t * t * (3 - 2 * t);
    }
    this.castleSunGlare += (target - this.castleSunGlare) * (1 - Math.exp(-7 * dt));
    if (target === 0 && this.castleSunGlare < 0.002) this.castleSunGlare = 0;
    const exposureTarget = 1.1 - 0.055 * this.castleSunGlare;
    this.castleExposure += (exposureTarget - this.castleExposure) * (1 - Math.exp(-2.4 * dt));
    this.renderer.toneMappingExposure = this.castleExposure;
    return this.castleSunGlare;
  }

  private updateViewModel(dt: number): void {
    const def = WEAPONS[this.activeWeapon];
    const reloadProgress = this.reloading
      ? clamp((this.time - this.reloadStart) / Math.max(0.001, this.reloadEnd - this.reloadStart), 0, 1)
      : 0;
    const state = this.viewState;
    const dropHideWeapon = this.respawnDropT < 0.82;
    const dropRaiseLower =
      this.respawnDropT < 1
        ? clamp((1 - this.respawnDropT) / 0.18, 0, 1) * 0.85
        : 0;
    state.visible =
      this.player.alive &&
      this.phase === 'playing' &&
      this.countdownRemaining <= 0 &&
      !this.cruiseMissile &&
      !dropHideWeapon &&
      !(this.zombie && this.zombie.stage === 'intermission');
    state.weaponId = this.activeWeapon;
    state.scoped =
      this.scoped &&
      (this.activeWeaponType !== 'sniper' || this.adsProgress >= 0.999);
    state.adsProgress = this.adsProgress;
    state.moveAmount = this.moveBob;
    state.sprintAmount = this.sprintAmount;
    state.grounded = this.onGround;
    state.reloading = this.reloading;
    state.reloadProgress = reloadProgress;
    state.reloadShells = this.reloadShells;
    state.rifleEmpty = this.activeWeapon === 'rifle' && this.mags.rifle === 0;
    state.switchLower = Math.max(this.switchLower, dropRaiseLower);
    state.bobPhase = this.bobPhase;
    state.lookDeltaX = this.lookDeltaX;
    state.lookDeltaY = this.lookDeltaY;
    state.elapsed = this.time;
    state.viewYaw = this.camera.rotation.y;
    state.viewPitch = this.camera.rotation.x;
    state.castleSunGlare = this.updateCastleSunAtmosphere(dt);
    void def;
    this.viewModel.update(dt, state);
  }

  private render(): void {
    // The opaque Marathon backdrop covers the canvas in menus; skip the hidden world.
    if (this.phase === 'menu') return;
    // Mobile castle: refresh the shadow map every 2nd frame (30 Hz) instead of every
    // frame. Static world shadows stay crisp while the shadow pass cost is halved.
    if (this.renderer.shadowMap.enabled) {
      const throttle =
        this.world.mapId === 'de-castle' && (this.touchMode || this.gfx.tier !== 'high');
      this.renderer.shadowMap.autoUpdate = !throttle;
      if (throttle) {
        this.shadowTick++;
        this.renderer.shadowMap.needsUpdate = this.shadowTick % 2 === 0;
      } else {
        this.renderer.shadowMap.needsUpdate = false;
      }
    } else {
      this.renderer.shadowMap.autoUpdate = true;
    }
    const sniperScoped =
      this.scoped && this.activeWeaponType === 'sniper' && this.adsProgress >= 0.999;
    const inZombieShop = !!this.zombie && this.zombie.stage === 'intermission';
    const showViewModel =
      this.phase === 'playing' &&
      this.player.alive &&
      this.countdownRemaining <= 0 &&
      !this.cruiseMissile &&
      this.respawnDropT >= 0.82 &&
      !sniperScoped &&
      !inZombieShop;
    if (this.postFX) {
      this.postFX.render(showViewModel);
    } else {
      this.renderer.clear();
      this.renderer.render(this.world.scene, this.camera);
      if (showViewModel) {
        this.renderer.clearDepth();
        this.renderer.render(this.viewModel.scene, this.viewModel.camera);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Player movement, camera and weapons
  // ---------------------------------------------------------------------------

  private updatePlayerMovement(dt: number): void {
    const look = this.input.consumeLook();
    this.wasScoped = this.scoped;

    // Hold movement/look while the Battlefield-style overhead respawn drop-in plays.
    if (this.respawnDropT < 1) {
      this.lookDeltaX = 0;
      this.lookDeltaY = 0;
      this.velX = 0;
      this.velZ = 0;
      this.moveBob = 0;
      this.sprintAmount = 0;
      this.hitPunchPitch = damp(this.hitPunchPitch, 0, 11, dt);
      this.hitPunchYaw = damp(this.hitPunchYaw, 0, 11, dt);
      this.hitPunchRoll = damp(this.hitPunchRoll, 0, 11, dt);
      return;
    }

    this.updateWeaponState(dt);

    // B cycles stand -> crouch -> prone on the controller (KeyC does the same on keyboard).
    if (this.input.wasPressed('KeyC') || this.input.wasGamepadPressed('crouch')) {
      this.cycleStance();
    }

    const adsActive = this.scoped || this.adsProgress > 0.35;
    if (this.settings.gamepadEnabled && this.input.getInputMode() === 'gamepad') {
      const gp = this.input.getGamepad();
      const gpSens =
        GAMEPAD_LOOK_RAD_PER_SEC *
        this.settings.gamepadSensitivity *
        (adsActive ? this.settings.gamepadAdsSensitivity : 1);
      const assist = this.updateAimAssist(dt, adsActive);
      const scale = assist ? assist.lookSensitivityMultiplier : 1;
      this.lookDeltaX = -gp.lookX * gpSens * dt * scale + (assist?.yawDelta ?? 0);
      this.lookDeltaY = gp.lookY * gpSens * dt * scale + (assist?.pitchDelta ?? 0);
    } else if (this.touchMode && this.settings.touchAimAssistPreset !== 'off') {
      const sens = 0.0021 * this.settings.sensitivity * (this.scoped ? WEAPONS[this.activeWeapon].scopeSens : 1);
      const touchLookActive = Math.hypot(look.dx, look.dy) > 0.35;
      const firing =
        this.input.isMouseDown(0) ||
        this.input.isMouseDown(2) ||
        (this.scoped && this.input.wasMouseReleased(2));
      const assist = this.updateTouchAimAssist(dt, adsActive, touchLookActive, firing);
      const scale = assist ? assist.lookSensitivityMultiplier : 1;
      this.lookDeltaX = -look.dx * sens * scale + (assist?.yawDelta ?? 0);
      this.lookDeltaY = -look.dy * sens * scale + (assist?.pitchDelta ?? 0);
    } else {
      const sens = 0.0021 * this.settings.sensitivity * (this.scoped ? WEAPONS[this.activeWeapon].scopeSens : 1);
      this.lookDeltaX = -look.dx * sens;
      this.lookDeltaY = -look.dy * sens;
    }
    this.yaw += this.lookDeltaX;
    this.pitch += this.lookDeltaY;
    this.pitch = clamp(this.pitch, -1.45, 1.45);

    // Recoil & hit-flinch recovery.
    const def = WEAPONS[this.activeWeapon];
    this.recoilPitch = damp(this.recoilPitch, 0, def.recoilRecovery, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, def.recoilRecovery, dt);
    this.hitPunchPitch = damp(this.hitPunchPitch, 0, 10.5, dt);
    this.hitPunchYaw = damp(this.hitPunchYaw, 0, 10.5, dt);
    this.hitPunchRoll = damp(this.hitPunchRoll, 0, 10.5, dt);
    this.bloom = Math.max(0, this.bloom - def.bloomRecovery * dt);

    const axes = this.input.getMoveAxes();
    const forwardInput = axes.forward;
    const rightInput = axes.right;
    const inputLen = Math.hypot(forwardInput, rightInput);
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let wishX = 0;
    let wishZ = 0;
    if (inputLen > 0) {
      wishX = (forwardX * forwardInput + rightX * rightInput) / inputLen;
      wishZ = (forwardZ * forwardInput + rightZ * rightInput) / inputLen;
    }

    const wantsSprint =
      (this.input.isDown('ShiftLeft') ||
        this.input.isDown('ShiftRight') ||
        this.input.isVirtualSprinting() ||
        this.input.isGamepadSprinting()) &&
      forwardInput > 0.35 &&
      inputLen > 0 &&
      this.onGround &&
      this.stance === 'stand' &&
      !this.scoped &&
      !this.reloading &&
      !this.weaponSwitch;

    let maxSpeed = wantsSprint ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED;
    maxSpeed *= def.moveSpeedMult ?? 1;
    maxSpeed *= STANCE_SPEED_MULT[this.stance];
    if (this.scoped) maxSpeed *= def.scopedMoveMult;
    if (this.reloading) maxSpeed *= 0.92;
    if (this.weaponSwitch) maxSpeed *= 0.95;

    const accel = this.onGround ? 12.5 : 3.6;
    this.velX = damp(this.velX, wishX * maxSpeed, accel, dt);
    this.velZ = damp(this.velZ, wishZ * maxSpeed, accel, dt);
    if (inputLen === 0) {
      // A little extra braking so stopping feels crisp.
      this.velX = damp(this.velX, 0, this.onGround ? 19 : 2, dt);
      this.velZ = damp(this.velZ, 0, this.onGround ? 19 : 2, dt);
    }

    const ladders = this.world.getLadders();
    const ladder =
      ladders.length > 0
        ? findTouchingLadder(ladders, this.player.x, this.player.y, this.player.z)
        : null;
    const jumpPressed = this.input.wasPressed('Space') || this.input.wasGamepadPressed('jump');

    if (ladder) {
      const toLadX = ladder.x - this.player.x;
      const toLadZ = ladder.z - this.player.z;
      const toLadDist = Math.hypot(toLadX, toLadZ) || 1;
      const towardLadder = (wishX * toLadX + wishZ * toLadZ) / toLadDist;
      const wantsClimbUp = forwardInput > 0.15 && this.pitch > -0.55;
      const wantsClimbDown =
        forwardInput < -0.15 || (forwardInput > 0.15 && this.pitch <= -0.55);

      if (
        !this.onLadder &&
        ((wantsClimbUp && (towardLadder > 0.1 || toLadDist < ladder.radius * 0.65)) ||
          (wantsClimbDown && this.player.y > ladder.minY + 0.35) ||
          (!this.onGround && this.player.y > ladder.minY + 0.35 && inputLen > 0.1))
      ) {
        this.onLadder = true;
        this.onGround = false;
        this.velY = 0;
        this.stance = 'stand';
      }
    } else {
      this.onLadder = false;
    }

    if (this.onLadder && ladder) {
      if (jumpPressed) {
        this.onLadder = false;
        this.onGround = false;
        this.velY = PLAYER_JUMP_VELOCITY * 0.72;
        this.velX = -Math.sin(this.yaw) * -2.6;
        this.velZ = -Math.cos(this.yaw) * -2.6;
        this.audio.jump();
      } else {
        const climbDir =
          Math.abs(forwardInput) > 0.1
            ? this.pitch < -0.55
              ? -forwardInput
              : forwardInput
            : 0;
        const climbSpeed = 4.15;
        const climbVel = climbDir * climbSpeed;
        this.player.y = clamp(this.player.y + climbVel * dt, ladder.minY, ladder.maxY + 0.08);
        this.velY = 0;
        this.onGround = false;

        // Keep gently aligned to the ladder rung shaft while allowing strafing to dismount.
        const pullX = (ladder.x - this.player.x) * Math.min(1, 5.5 * dt);
        const pullZ = (ladder.z - this.player.z) * Math.min(1, 5.5 * dt);
        const strafeX = rightX * rightInput * 2.4 * dt;
        const strafeZ = rightZ * rightInput * 2.4 * dt;
        this.movePlayerHorizontal(pullX + strafeX, pullZ + strafeZ);
        this.velX = 0;
        this.velZ = 0;

        if (Math.abs(climbVel) > 0.2) {
          this.footstepDistance += Math.abs(climbVel) * dt;
          if (this.footstepDistance >= 0.65) {
            this.footstepDistance = 0;
            this.audio.footstep(true, 'wood');
          }
        }

        // Smooth step-off onto the upper roof/catwalk when reaching the top rung.
        if (this.player.y >= ladder.maxY - 0.1 && climbVel > 0.1) {
          const exitGround = this.world.groundHeight(ladder.exitX, ladder.exitZ, ladder.maxY + 0.25);
          this.player.x = ladder.exitX;
          this.player.z = ladder.exitZ;
          this.player.y = Math.max(ladder.maxY, exitGround);
          this.onLadder = false;
          this.onGround = true;
          this.velY = 0;
        } else if (this.player.y <= ladder.minY + 0.05 && climbVel < -0.1) {
          this.onLadder = false;
          this.onGround = true;
        }
      }
    } else {
      if (jumpPressed && this.onGround) {
        this.stance = 'stand';
        this.velY = PLAYER_JUMP_VELOCITY;
        this.onGround = false;
        this.footstepDistance = 0;
        this.audio.jump();
      }

      if (!this.onGround) {
        this.velY -= PLAYER_GRAVITY * dt;
      }

      this.movePlayerHorizontal(this.velX * dt, this.velZ * dt);

      const ground = this.world.groundHeight(this.player.x, this.player.z, this.player.y);
      if (this.onGround) {
        if (ground >= this.player.y - 0.36) {
          this.player.y = ground;
          this.velY = 0;
        } else {
          // Walked off a ledge.
          this.onGround = false;
        }
      } else {
        this.player.y += this.velY * dt;
        if (this.player.y <= ground) {
          const impact = this.velY;
          this.player.y = ground;
          this.velY = 0;
          this.onGround = true;
          if (impact < -1.5) {
            this.audio.land(Math.min(1, -impact / 8));
            this.footstepDistance = 0;
          } else if (ground > 0.5) {
            this.audio.land(0.35);
            this.footstepDistance = 0;
          }
          if (impact < -3.5) this.landKick = Math.min(0.16, -impact * 0.018);
        }
      }
    }

    const horizSpeed = Math.hypot(this.velX, this.velZ);
    const moving = horizSpeed > 0.35 && this.onGround;
    this.moveBob = damp(this.moveBob, moving ? 1 : 0, 9, dt);
    this.sprintAmount = damp(this.sprintAmount, wantsSprint ? 1 : 0, 8, dt);
    this.eyeHeight = damp(this.eyeHeight, STANCE_EYE_HEIGHT[this.stance], 12, dt);
    this.landKick *= Math.exp(-12 * dt);
    if (moving) {
      this.bobPhase += dt * (wantsSprint ? 12.4 : 7.9) * (0.55 + 0.45 * Math.min(1, horizSpeed / PLAYER_WALK_SPEED));
      this.footstepDistance += horizSpeed * dt;
      const stride = wantsSprint ? 2.65 : 2.1;
      if (this.footstepDistance >= stride) {
        this.footstepDistance = 0;
        this.audio.footstep(true, this.world.surfaceAt(this.player.x, this.player.z, this.player.y));
      }
    }

    if (this.playerVitals.health < this.playerVitals.maxHealth) {
      const healed = this.world.tryCollectHealth(this.player.x, this.player.z, this.time);
      if (healed > 0) {
        this.playerVitals.healHealth(healed);
        this.audio.heal();
        this.emitBanner(`+${healed} HP`, 'MEDKIT COLLECTED', 'info', 1200);
      }
    }

    this.player.weaponId = this.activeWeapon;
    this.player.team = this.activePlayerTeam;
    this.player.isPlayer = true;
    this.scoped = this.isScopeRequested();
  }

  private cycleStance(): void {
    this.stance = this.stance === 'stand' ? 'crouch' : this.stance === 'crouch' ? 'prone' : 'stand';
  }

  private buildAimAssistTargets(): AimAssistTarget[] {
    if (this.zombie) return this.zombie.getAimAssistTargets();
    const targets = this.aimAssistTargets;
    targets.length = 0;
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === this.player.team) continue;
      let target = this.aimAssistTargetPool.get(bot.id);
      if (!target) {
        target = {
          id: bot.id,
          position: new THREE.Vector3(bot.x, bot.y, bot.z),
          radius: BOT_BODY_RADIUS,
          height: BOT_HEAD_CENTER_HEIGHT + BOT_HEAD_RADIUS,
          weight: 1,
          isAlive: true,
        };
        this.aimAssistTargetPool.set(bot.id, target);
      } else {
        target.position.set(bot.x, bot.y, bot.z);
        target.weight = 1;
        target.isAlive = true;
      }
      targets.push(target);
    }
    return targets;
  }

  private updateAimAssist(dt: number, adsActive: boolean): AimAssistResult | null {
    if (!this.settings.gamepadEnabled || this.input.getInputMode() !== 'gamepad') return null;
    if (this.phase !== 'playing' || !this.player.alive) return null;
    const gp = this.input.getGamepad();
    return this.aimAssist.update(
      dt,
      {
        moveX: gp.moveX,
        moveY: gp.moveY,
        lookX: gp.lookX,
        lookY: gp.lookY,
        ads: adsActive,
        usingGamepad: true,
      },
      this.camera,
      this.buildAimAssistTargets(),
      this.aimAssistObstacleTester,
    );
  }

  private updateTouchAimAssist(
    dt: number,
    adsActive: boolean,
    touchLookActive: boolean,
    firing: boolean,
  ): AimAssistResult | null {
    if (!this.touchMode || this.settings.touchAimAssistPreset === 'off') return null;
    if (this.phase !== 'playing' || !this.player.alive) return null;
    return this.touchAimAssist.update(
      dt,
      {
        moveX: 0,
        moveY: 0,
        lookX: 0,
        lookY: 0,
        ads: adsActive,
        usingGamepad: false,
        usingTouch: true,
        touchLookActive,
        firing,
      },
      this.camera,
      this.buildAimAssistTargets(),
      this.aimAssistObstacleTester,
    );
  }

  private movePlayerHorizontal(dx: number, dz: number): void {
    if (Math.abs(dx) + Math.abs(dz) < 1e-7) return;
    const world = this.world;
    const tryMove = (nx: number, nz: number) => {
      const resolved = world.collideMove(nx, nz, PLAYER_RADIUS, this.player.y);
      const g = world.groundHeight(resolved.x, resolved.z, this.player.y);
      return { x: resolved.x, z: resolved.z, blocked: g - this.player.y > STEP_UP + 0.001 };
    };
    let result = tryMove(this.player.x + dx, this.player.z + dz);
    if (result.blocked) {
      const onlyX = tryMove(this.player.x + dx, this.player.z + 0);
      const onlyZ = tryMove(this.player.x + 0, this.player.z + dz);
      const xMoved = Math.abs(onlyX.x - this.player.x) > 0.0005;
      const zMoved = Math.abs(onlyZ.z - this.player.z) > 0.0005;
      if (!onlyX.blocked && xMoved) result = onlyX;
      else if (!onlyZ.blocked && zMoved) result = onlyZ;
      else result = { x: this.player.x, z: this.player.z, blocked: true };
    }
    if (result.blocked) {
      // Kill the component that tried to walk up a wall/ledge.
      if (Math.abs(result.x - this.player.x) < 0.0005) this.velX = 0;
      if (Math.abs(result.z - this.player.z) < 0.0005) this.velZ = 0;
    }
    this.player.x = result.x;
    this.player.z = result.z;
  }

  private isScopeRequested(): boolean {
    return (
      this.player.alive &&
      (this.input.isMouseDown(2) || this.input.isGamepadDown('ads')) &&
      !this.reloading &&
      !this.weaponSwitch
    );
  }

  // ---------------------------------------------------------------------------
  // TDM classes, throwables, skills and Recon marks
  // ---------------------------------------------------------------------------

  /** Schedule a class change for the player's next respawn. */
  public selectClass(id: TdmClassId, primary?: PrimaryWeapon): void {
    if (this.zombie) return;
    if (!TDM_CLASSES[id]) return;
    this.pendingClassId = id;
    if (primary) this.pendingPrimary = primary;
    this.publishNow();
  }

  private pendingPlayerThrow: { kind: ThrowableId; releaseAt: number } | null = null;

  /** Desktop G / mobile throw button: play pull-pin throw animation and release at 0.19s. */
  public throwThrowable(): boolean {
    if (this.zombie || this.phase !== 'playing' || !this.player.alive || !this.matchRunning) return false;
    if (this.pendingPlayerThrow || this.time < this.nextPlayerThrowAt || this.throwableCount <= 0) return false;
    const classDef = TDM_CLASSES[this.classId];
    this.throwableCount -= 1;
    this.nextPlayerThrowAt = this.time + THROW_COOLDOWN;
    this.scoped = false;
    this.adsProgress = 0;
    this.viewModel.triggerThrow(classDef.throwableId, 0.42);
    this.haptics.throwable();
    this.pendingPlayerThrow = {
      kind: classDef.throwableId,
      releaseAt: this.time + 0.19,
    };
    this.publishNow();
    return true;
  }

  /** Player key 4 / mobile skill button. */
  public useSkill(): boolean {
    if (this.zombie || this.phase !== 'playing' || !this.player.alive || !this.matchRunning) return false;
    if (this.time < this.skillReadyAt) return false;
    const classDef = TDM_CLASSES[this.classId];
    this.applyClassSkill(this.player, this.classId);
    this.skillReadyAt = this.time + classDef.skillCooldown;
    // Top-centre callout: the effect is the big headline, the skill name sits smaller beneath it.
    const callout =
      classDef.skillId === 'adrenaline'
        ? { effect: '+75 HP', name: 'ADRENALINE' }
        : classDef.skillId === 'ammoCache'
          ? { effect: 'AMMO REFILLED', name: 'AMMO CACHE' }
          : { effect: 'ENEMIES MARKED', name: 'MARK' };
    this.store.emit({ type: 'banner', text: callout.effect, sub: callout.name, tone: 'info', duration: 1600 });
    this.publishNow();
    return true;
  }

  public setKillstreak(id: KillstreakId): void {
    this.killstreakId = isKillstreakId(id) ? id : DEFAULT_KILLSTREAK;
    this.matchConfig = { ...this.matchConfig, killstreak: this.killstreakId };
    this.publishNow();
  }

  /** Player key 4 / D-Pad Up / mobile killstreak button. */
  public useKillstreak(): boolean {
    if (this.zombie || this.phase !== 'playing' || !this.player.alive || !this.matchRunning) return false;
    // Pressing 4 again while holding the laser designator cancels it without consuming charge.
    if (this.killstreakActive === 'laser') {
      this.stowLaserDesignator();
      this.publishNow();
      return true;
    }
    if (this.killstreakActive !== null) return false;
    if (!this.settings.unlimitedKillstreak && this.killstreakCharge < 100) return false;

    const id = this.killstreakId;
    if (id === 'clusterStrike') {
      this.equipLaserDesignator();
      this.store.emit({
        type: 'banner',
        text: 'LASER READY',
        sub: 'FIRE TO CALL CLUSTER STRIKE · RMB/4 CANCEL',
        tone: 'info',
        duration: 2000,
      });
      this.publishNow();
      return true;
    }

    if (id === 'cruiseMissile') {
      if (!this.settings.unlimitedKillstreak) {
        this.killstreakCharge = 0;
        this.killstreakLifeStreak = 0;
      }
      this.launchCruiseMissile();
      this.publishNow();
      return true;
    }

    // Attacker: 8 Gundam Fin Funnels -> 3s red laser calibration -> 3s lethal lightsaber beams.
    if (!this.settings.unlimitedKillstreak) {
      this.killstreakCharge = 0;
      this.killstreakLifeStreak = 0;
    }
    this.launchAttackerSwarm(this.player);
    this.publishNow();
    return true;
  }

  private disposeGroup(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
  }

  /** Shared missile model (warhead, fuselage, 4 fins, tail flame) used by Cruise Missile, Cluster Strike, and Attacker. */
  private createMissileMesh(scale = 1): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      metalness: 0.72,
      roughness: 0.34,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xd93829,
      metalness: 0.4,
      roughness: 0.35,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 1.05, 10), bodyMat);
    body.rotation.x = Math.PI / 2;
    g.add(body);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 10), trimMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.7;
    g.add(nose);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.12, 10), trimMat);
    band.rotation.x = Math.PI / 2;
    band.position.z = 0.25;
    g.add(band);

    const finGeo = new THREE.BoxGeometry(0.03, 0.26, 0.28);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(finGeo.clone(), bodyMat);
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      fin.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, -0.42);
      fin.rotation.z = a + Math.PI / 2;
      g.add(fin);
    }

    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.72, 10), flameMat);
    flame.name = 'missileFlame';
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -0.88;
    g.add(flame);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3a8,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 8), coreMat);
    core.name = 'missileFlameCore';
    core.rotation.x = -Math.PI / 2;
    core.position.z = -0.73;
    g.add(core);

    g.scale.setScalar(scale);
    return g;
  }

  private clearKillstreakEffects(): void {
    this.stowLaserDesignator();
    for (const strike of this.airstrikes) {
      this.world.scene.remove(strike.beam);
      this.world.scene.remove(strike.ring);
      strike.beam.geometry.dispose();
      (strike.beam.material as THREE.Material).dispose();
      strike.ring.geometry.dispose();
      (strike.ring.material as THREE.Material).dispose();
    }
    this.airstrikes = [];
    for (const fm of this.fallingMissiles) {
      this.world.scene.remove(fm.mesh);
      this.disposeGroup(fm.mesh);
    }
    this.fallingMissiles = [];
    if (this.cruiseMissile) {
      this.world.scene.remove(this.cruiseMissile.mesh);
      this.disposeGroup(this.cruiseMissile.mesh);
      this.cruiseMissile = null;
    }
    for (const cm of this.botCruiseMissiles) {
      this.world.scene.remove(cm.mesh);
      this.disposeGroup(cm.mesh);
    }
    this.botCruiseMissiles = [];
    for (const swarm of this.attackerSwarms) this.disposeAttackerSwarm(swarm);
    this.attackerSwarms = [];
    this.attackerShake = 0;
    this.botKillstreakNextAt = { blue: 8, red: 8 };
    this.killstreakActive = null;
  }

  private equipLaserDesignator(): void {
    this.stowLaserDesignator();
    this.killstreakActive = 'laser';
    // Flashlight-sized tactical laser pointer mounted in the lower-right camera space.
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.048, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.72, roughness: 0.35 }),
    );
    body.rotation.x = Math.PI / 2;
    group.add(body);
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.05, 12),
      new THREE.MeshStandardMaterial({ color: 0xb89455, metalness: 0.85, roughness: 0.25 }),
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.z = -0.13;
    group.add(collar);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 12),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b }),
    );
    lens.position.z = -0.156;
    lens.rotation.y = Math.PI;
    group.add(lens);
    group.position.set(0.24, -0.22, -0.46);
    this.camera.add(group);
    if (!this.camera.parent) this.world.scene.add(this.camera);
    this.laserGroup = group;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.018, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.75, depthWrite: false }),
    );
    beam.rotation.x = Math.PI / 2;
    this.world.scene.add(beam);
    this.laserBeam = beam;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.45, 28),
      new THREE.MeshBasicMaterial({ color: 0xff2222, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    this.world.scene.add(ring);
    this.laserRing = ring;

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.18, 64, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff2424,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      }),
    );
    this.world.scene.add(pillar);
    this.laserPillar = pillar;
  }

  private stowLaserDesignator(): void {
    if (this.laserGroup) {
      this.camera.remove(this.laserGroup);
      this.laserGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
      this.laserGroup = null;
    }
    if (this.laserBeam) {
      this.world.scene.remove(this.laserBeam);
      this.laserBeam.geometry.dispose();
      (this.laserBeam.material as THREE.Material).dispose();
      this.laserBeam = null;
    }
    if (this.laserRing) {
      this.world.scene.remove(this.laserRing);
      this.laserRing.geometry.dispose();
      (this.laserRing.material as THREE.Material).dispose();
      this.laserRing = null;
    }
    if (this.laserPillar) {
      this.world.scene.remove(this.laserPillar);
      this.laserPillar.geometry.dispose();
      (this.laserPillar.material as THREE.Material).dispose();
      this.laserPillar = null;
    }
    if (this.killstreakActive === 'laser') this.killstreakActive = null;
    this.laserLocked = false;
  }

  private updateLaserDesignator(): void {
    if (this.killstreakActive !== 'laser' || !this.laserBeam || !this.laserRing) return;
    if (!this.player.alive) {
      this.stowLaserDesignator();
      return;
    }
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    const maxDist = 110;
    const hit = this.world.raycast(origin, dir, maxDist);
    if (hit) {
      this.laserTarget.copy(hit.point);
      this.laserLocked = true;
    } else {
      const far = origin.clone().addScaledVector(dir, 45);
      far.x = this.strikeCoordinate(far.x);
      far.z = this.strikeCoordinate(far.z);
      far.y = this.strikeFloor(far.x, far.z);
      this.laserTarget.copy(far);
      this.laserLocked = true;
    }
    const start = origin.clone().addScaledVector(dir, 0.35);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    start.addScaledVector(right, 0.2).addScaledVector(up, -0.18);
    const delta = this.laserTarget.clone().sub(start);
    const dist = Math.max(0.5, delta.length());
    this.laserBeam.position.copy(start).addScaledVector(delta, 0.5);
    this.laserBeam.lookAt(this.laserTarget);
    this.laserBeam.scale.set(1, 1, dist);
    this.laserRing.position.set(this.laserTarget.x, this.laserTarget.y + 0.08, this.laserTarget.z);
    const pulse = 1 + Math.sin(this.time * 12) * 0.14;
    this.laserRing.scale.set(pulse, pulse, 1);
    if (this.laserPillar) {
      this.laserPillar.position.set(this.laserTarget.x, this.laserTarget.y + 32, this.laserTarget.z);
      (this.laserPillar.material as THREE.MeshBasicMaterial).opacity =
        0.38 + Math.sin(this.time * 10) * 0.12;
    }
  }

  private confirmClusterStrike(): void {
    const target = this.laserTarget.clone();
    this.stowLaserDesignator();
    if (!this.settings.unlimitedKillstreak) {
      this.killstreakCharge = 0;
      this.killstreakLifeStreak = 0;
    }
    this.deployClusterStrike(this.player, target);
    this.publishNow();
  }

  private strikeFloor(x: number, z: number): number {
    if (this.world.mapId === 'de-castle' && onCastleGallery(x, z, Infinity)) return 4.6;
    if (this.world.mapId === 'de-dust2' && onDust2Catwalk(x, z, Infinity)) return DUST2_OVERPASS.upperY;
    return this.world.groundHeight(x, z);
  }

  private strikeCoordinate(value: number): number {
    if (this.world.mapId === 'de-castle') return clamp(value, -CASTLE_HALF, CASTLE_HALF);
    if (this.world.mapId === 'de-dust2') return clamp(value, -DUST2_HALF_X, DUST2_HALF_X);
    if (this.world.mapId === 'royal-arena') return clamp(value, -ROYAL_ARENA_HALF_X, ROYAL_ARENA_HALF_X);
    if (this.world.mapId === 'royal-assault') return clamp(value, -ROYAL_ASSAULT_HALF_X, ROYAL_ASSAULT_HALF_X);
    return value;
  }

  private launchCruiseMissile(): void {
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const targetX = this.strikeCoordinate(this.player.x + fwdX * 14);
    const targetZ = this.strikeCoordinate(this.player.z + fwdZ * 14);
    const mesh = this.createMissileMesh(0.85);
    // Nose pointing straight down in world space so camera can orbit from level close-up to chase view.
    mesh.rotation.set(Math.PI / 2, 0, 0);
    mesh.position.set(targetX, 58, targetZ);
    this.world.scene.add(mesh);
    const groundY = this.strikeFloor(targetX, targetZ);
    this.cruiseMissile = {
      x: targetX,
      y: 58,
      z: targetZ,
      startY: 58,
      alt: Math.max(0, 58 - groundY),
      speed: 8,
      targetX,
      targetZ,
      startTime: this.time,
      duration: 5,
      yaw: this.yaw,
      tiltRight: 0,
      tiltFwd: 0,
      mesh,
    };
    this.killstreakActive = 'cruise';
  }

  private updateCruiseCamera(dt: number): void {
    const cm = this.cruiseMissile;
    if (!cm) return;
    const elapsed = this.time - cm.startTime;
    const t = clamp(elapsed / cm.duration, 0, 1);

    let steerRight = 0;
    let steerForward = 0;
    // Second 2 onward (elapsed >= 1s): allow steering impact point with left stick (virtual/gamepad/WASD) or right stick/touch-drag/mouse.
    if (elapsed >= 1) {
      const look = this.input.consumeLook();
      const gp = this.settings.gamepadEnabled ? this.input.getGamepad() : null;
      // getMoveAxes() already merges WASD, touch left joystick, and gamepad left stick.
      const move = this.input.getMoveAxes();
      const rightStickX = gp ? gp.lookX : 0;
      const rightStickY = gp ? gp.lookY : 0;
      const steerSpeed = 24 * dt;
      const rightX = Math.cos(cm.yaw);
      const rightZ = -Math.sin(cm.yaw);
      const fwdX = -Math.sin(cm.yaw);
      const fwdZ = -Math.cos(cm.yaw);
      steerRight = clamp(
        move.right + rightStickX + look.dx * 0.035,
        -1.6,
        1.6,
      );
      steerForward = clamp(
        move.forward + rightStickY - look.dy * 0.035,
        -1.6,
        1.6,
      );
      cm.targetX += (rightX * steerRight + fwdX * steerForward) * steerSpeed;
      cm.targetZ += (rightZ * steerRight + fwdZ * steerForward) * steerSpeed;
    } else {
      // Drain mouse/touch deltas so steering doesn't snap when second 2 begins.
      this.input.consumeLook();
    }

    cm.targetX = this.strikeCoordinate(cm.targetX);
    cm.targetZ = this.strikeCoordinate(cm.targetZ);
    const groundY = this.strikeFloor(cm.targetX, cm.targetZ);
    const prevY = cm.y;
    // Accelerating descent curve: slow initial launch ramping strongly into high-speed terminal dive.
    const ease = 0.14 * t + 0.86 * Math.pow(t, 2.6);
    cm.x = cm.targetX;
    cm.z = cm.targetZ;
    cm.y = Math.max(groundY + 1.5, cm.startY + (groundY - cm.startY) * ease);
    cm.alt = Math.max(0, cm.y - groundY);
    const rawSpeed = Math.max(6, Math.abs(prevY - cm.y) / Math.max(0.001, dt));
    cm.speed = damp(cm.speed, rawSpeed, 10, dt);

    // Dynamic steering bank & subtle non-rotational airflow buffeting; springs smoothly back to center when not steering.
    cm.tiltRight = damp(cm.tiltRight, steerRight * 0.28, 7.5, dt);
    cm.tiltFwd = damp(cm.tiltFwd, steerForward * 0.22, 7.5, dt);
    const airAmp = 0.012 + 0.02 * t;
    const airX = (Math.sin(this.time * 19) * 0.6 + Math.sin(this.time * 31) * 0.4) * airAmp;
    const airZ = (Math.cos(this.time * 23) * 0.6 + Math.cos(this.time * 37) * 0.4) * airAmp;
    const airY = Math.sin(this.time * 27) * airAmp * 0.5;

    cm.mesh.position.set(cm.x + airX, cm.y + airY, cm.z + airZ);
    cm.mesh.rotation.set(Math.PI / 2 - cm.tiltFwd, 0, -cm.tiltRight);

    // Smooth 1.0s camera transition: start close & level beside the missile, then arc up into overhead chase view.
    const pullU = clamp(elapsed / 1.0, 0, 1);
    const pullEase = pullU * pullU * (3 - 2 * pullU);
    const fwdX = -Math.sin(cm.yaw);
    const fwdZ = -Math.cos(cm.yaw);
    const rightX = Math.cos(cm.yaw);
    const rightZ = -Math.sin(cm.yaw);
    const backDist = 1.85 + (0.24 - 1.85) * pullEase;
    const heightOffset = 0.22 + (2.95 - 0.22) * pullEase;
    const lookDrop = 0.15 + (14.0 - 0.15) * pullEase;
    const camSwayRight = cm.tiltRight * 1.4;
    const camSwayFwd = cm.tiltFwd * 1.2;

    this.camera.position.set(
      cm.x - fwdX * (backDist + camSwayFwd) - rightX * camSwayRight + airX * 0.65,
      cm.y + heightOffset + airY * 0.65,
      cm.z - fwdZ * (backDist + camSwayFwd) - rightZ * camSwayRight + airZ * 0.65,
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(cm.x + rightX * cm.tiltRight * 2.2, cm.y - lookDrop, cm.z + rightZ * cm.tiltRight * 2.2);
    // Start tight on the level close-up, widen into chase view, then tighten gently at terminal velocity.
    const fovLaunch = 52 + 22 * pullEase;
    this.camera.fov = fovLaunch - t * 14;
    this.camera.updateProjectionMatrix();
  }

  /** 0..1 progress of the player's active Fin Funnel swarm (null when none). */
  private playerAttackerProgress(): number | null {
    const swarm = this.attackerSwarms.find((s) => s.isPlayerOwned);
    if (!swarm) return null;
    return clamp((this.time - swarm.startTime) / FUNNEL_TOTAL_DUR, 0, 1);
  }

  /** Caster eye position + look angles (player uses camera look; bots look at their live target). */
  private killstreakCasterView(owner: Combatant): { eye: THREE.Vector3; yaw: number; pitch: number } {
    if (owner.isPlayer) {
      return {
        eye: new THREE.Vector3(this.player.x, this.player.y + this.eyeHeight, this.player.z),
        yaw: this.yaw,
        pitch: this.pitch,
      };
    }
    const bot = owner as Bot;
    const eye = bot.eyePosition;
    const target = bot.getCurrentTarget();
    if (target) {
      const dx = target.x - eye.x;
      const dz = target.z - eye.z;
      const dy = target.y + 1.1 - eye.y;
      const horiz = Math.max(0.5, Math.hypot(dx, dz));
      return { eye, yaw: Math.atan2(-dx, -dz), pitch: clamp(Math.atan2(dy, horiz), -0.6, 0.6) };
    }
    return { eye, yaw: bot.yaw, pitch: 0 };
  }

  private killstreakBanner(owner: Combatant, playerText: string, playerSub: string, label: string): void {
    if (owner.isPlayer) {
      this.store.emit({ type: 'banner', text: playerText, sub: playerSub, tone: 'info', duration: 1900 });
      return;
    }
    const ally = owner.team === this.player.team;
    this.store.emit({
      type: 'banner',
      text: `${ally ? 'ALLY' : 'ENEMY'} ${label}`,
      sub: owner.name,
      tone: ally ? 'info' : 'danger',
      duration: 1800,
    });
  }

  /** Gundam Fin Funnel Attacker: 8 funnels fly in, 3s red laser calibration, 3s lightsaber beams, staggered departure. */
  private launchAttackerSwarm(owner: Combatant): void {
    const view = this.killstreakCasterView(owner);
    const units: FinFunnelUnit[] = [];
    for (let i = 0; i < FUNNEL_COUNT; i++) {
      const unit = createFinFunnelUnit(i, owner.team);
      this.world.scene.add(unit.root);
      this.world.scene.add(unit.impactOrb);
      units.push(unit);
    }
    const swarm: ActiveAttackerSwarm = {
      owner,
      team: owner.team,
      isPlayerOwned: owner.isPlayer,
      startTime: this.time,
      anchor: view.eye.clone(),
      aimYaw: view.yaw,
      aimPitch: view.pitch,
      nextBeepAt: this.time + FUNNEL_FLY_IN_DUR,
      lockReadyPlayed: false,
      firePlayed: false,
      departPrepared: false,
      units,
    };
    this.attackerSwarms.push(swarm);
    // Place funnels at their entry points immediately so frame 1 doesn't flash at the origin.
    this.updateAttackerSwarm(swarm, 0);
    this.audio.funnelWhoosh(owner.isPlayer ? undefined : view.eye);
    if (owner.isPlayer) {
      this.killstreakActive = 'attacker';
      this.haptics.explosion(0.35);
    }
    this.killstreakBanner(owner, 'FIN FUNNELS DEPLOYED', '8 FUNNELS · LOCKING ON', 'ATTACKER DEPLOYED');
  }

  private disposeAttackerSwarm(swarm: ActiveAttackerSwarm): void {
    for (const unit of swarm.units) disposeFinFunnelUnit(unit, this.world.scene);
    swarm.units = [];
  }

  /** Shared killstreak damage path (blasts + lightsaber beams) for player- and bot-owned killstreaks. */
  private applyKillstreakDamage(owner: Combatant, target: Combatant, damage: number, from: THREE.Vector3): boolean {
    if (!target.alive || target.team === owner.team || this.isProtected(target)) return false;
    const result = this.applyDamageTo(target, damage);
    const point = new THREE.Vector3(target.x, target.y + 1.12, target.z);
    const dir = point.clone().sub(from);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    if (target.isPlayer) {
      const shieldOnly = result.healthDamage === 0 && result.shieldDamage > 0;
      this.audio.playerHit(result.lethal);
      this.haptics.damage(result.lethal);
      this.store.emit({
        type: 'player-hit',
        damage,
        health: this.playerVitals.health,
        shield: this.playerVitals.shield,
        lethal: result.lethal,
        fromX: from.x,
        fromZ: from.z,
        cause: 'explosion',
        attackerId: owner.id,
        attackerName: owner.name,
        shieldOnly,
      });
      if (!result.lethal) this.applyPlayerHitFlinch(Math.min(160, damage * 1.4), from.x, from.z, shieldOnly);
    } else if (!result.lethal && target instanceof Bot) {
      target.flinch(false, { x: dir.x, z: dir.z }, 1.7);
      if (owner.isPlayer) {
        this.audio.hitmarker('hit');
        this.store.emit({ type: 'hitmarker', kill: false, headshot: false });
      }
    }
    if (owner.isPlayer && !target.isPlayer) this.playerDamage += Math.min(damage, 200);
    if (result.lethal) this.registerKill(owner, target, 'killstreak', false, dir, point);
    return result.lethal;
  }

  private detonateKillstreakBlast(
    owner: Combatant,
    x: number,
    y: number,
    z: number,
    killRadius: number,
    maxRadius: number,
  ): void {
    const center = new THREE.Vector3(x, y, z);
    this.effects.spawnGrenadeExplosion(center, killRadius, maxRadius);
    this.audio.explosion(center);
    const playerDist = Math.hypot(
      this.player.x - x,
      this.player.y + this.eyeHeight - y,
      this.player.z - z,
    );
    const proximity = clamp(1 - playerDist / 36, 0, 1);
    if (proximity > 0.05) {
      this.haptics.explosion(proximity);
      this.hitPunchPitch += (Math.random() - 0.5) * 0.06 * proximity;
      this.hitPunchRoll += (Math.random() - 0.5) * 0.08 * proximity;
    }
    for (const target of this.getCombatants()) {
      if (this.phase !== 'playing') break;
      if (!target.alive || target.team === owner.team) continue;
      const point = new THREE.Vector3(target.x, target.y + 1.12, target.z);
      const d = center.distanceTo(point);
      if (d > maxRadius) continue;
      // Instant kill inside killRadius, high falloff damage to maxRadius.
      const damage = d <= killRadius ? 9999 : Math.round(140 * (maxRadius - d) / Math.max(0.1, maxRadius - killRadius));
      this.applyKillstreakDamage(owner, target, damage, center);
    }
  }

  /** Bot-launched cruise missile: fully visible 3D missile diving from 58m with flame + smoke trail. */
  private launchBotCruiseMissile(bot: Bot, targetX: number, targetZ: number): void {
    const tx = this.strikeCoordinate(targetX);
    const tz = this.strikeCoordinate(targetZ);
    // Starts offset so the dive reads as an angled streak across the sky.
    const sx = this.strikeCoordinate(tx + (Math.random() - 0.5) * 18);
    const sz = this.strikeCoordinate(tz + (Math.random() - 0.5) * 18);
    const mesh = this.createMissileMesh(0.95);
    mesh.position.set(sx, 58, sz);
    this.world.scene.add(mesh);
    this.botCruiseMissiles.push({
      owner: bot,
      startX: sx,
      startZ: sz,
      x: sx,
      y: 58,
      z: sz,
      targetX: tx,
      targetZ: tz,
      startTime: this.time,
      duration: 4.5,
      mesh,
      smokeAt: 0,
    });
    this.killstreakBanner(bot, '', '', 'CRUISE MISSILE');
  }

  /** Generalized cluster strike (player designator or bot call-in). 3s red laser warning, then 3 waves. */
  private deployClusterStrike(owner: Combatant, target: THREE.Vector3): void {
    const groundY = this.strikeFloor(target.x, target.z);
    const enemyOfPlayer = owner.team !== this.player.team;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 70, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff2222,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.set(target.x, groundY + 35, target.z);
    this.world.scene.add(beam);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.9, 36),
      new THREE.MeshBasicMaterial({
        color: enemyOfPlayer ? 0xff2222 : owner.isPlayer ? 0xff2222 : 0x4aa8ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(target.x, groundY + 0.12, target.z);
    this.world.scene.add(ring);
    this.airstrikes.push({
      owner,
      x: target.x,
      y: groundY,
      z: target.z,
      wave: 0,
      nextWaveAt: this.time + 3.0,
      beam,
      ring,
    });
    if (owner.isPlayer) {
      this.store.emit({
        type: 'banner',
        text: 'CLUSTER STRIKE INBOUND',
        sub: 'IMPACT IN 3s · CANNOT CANCEL',
        tone: 'warn',
        duration: 2400,
      });
    } else {
      this.killstreakBanner(owner, '', '', 'CLUSTER STRIKE');
    }
  }

  /** Updates one Fin Funnel swarm through its 4 phases. Continues even if the caster has died. */
  private updateAttackerSwarm(swarm: ActiveAttackerSwarm, dt: number): void {
    const elapsed = this.time - swarm.startTime;
    const owner = swarm.owner;
    const spatial = swarm.isPlayerOwned ? undefined : swarm.anchor;
    const firing = elapsed >= FUNNEL_AIM_END && elapsed < FUNNEL_FIRE_END;

    // Follow the caster (walk + look). Heavy, weighty steering while the beams fire.
    if (owner.alive && elapsed < FUNNEL_FIRE_END) {
      const view = this.killstreakCasterView(owner);
      const followRate = firing ? 4.0 : 7.5;
      const aimRate = firing ? (swarm.isPlayerOwned ? 2.8 : 1.5) : 5.5;
      const fk = 1 - Math.exp(-followRate * dt);
      swarm.anchor.lerp(view.eye, dt <= 0 ? 0 : fk);
      const ak = dt <= 0 ? 0 : 1 - Math.exp(-aimRate * dt);
      swarm.aimYaw += angleDelta(swarm.aimYaw, view.yaw) * ak;
      swarm.aimPitch += (view.pitch - swarm.aimPitch) * ak;
    }

    const cp = Math.cos(swarm.aimPitch);
    const fwd = _ksFwd.set(-Math.sin(swarm.aimYaw) * cp, Math.sin(swarm.aimPitch), -Math.cos(swarm.aimYaw) * cp).normalize();
    const right = _ksRight.set(Math.cos(swarm.aimYaw), 0, -Math.sin(swarm.aimYaw));
    const up = _ksUp.crossVectors(right, fwd).normalize();

    // ---- Phase 4: staggered departure ----
    if (elapsed >= FUNNEL_FIRE_END) {
      if (!swarm.departPrepared) {
        swarm.departPrepared = true;
        for (const unit of swarm.units) {
          const a = unit.angle;
          unit.saberGroup.visible = false;
          unit.aimLaser.visible = false;
          unit.impactOrb.visible = false;
          unit.departOrigin.copy(unit.root.position);
          unit.departDir
            .copy(right)
            .multiplyScalar(Math.cos(a))
            .addScaledVector(up, Math.sin(a) + 0.7)
            .addScaledVector(fwd, -0.35 + (unit.index % 3) * 0.45)
            .normalize()
            .multiplyScalar(15 + unit.index * 1.6);
          unit.departCurve
            .copy(right)
            .multiplyScalar(Math.sin(unit.index * 1.7) * 7)
            .addScaledVector(up, 5 + (unit.index % 4) * 2.2)
            .addScaledVector(fwd, Math.cos(unit.index * 2.3) * 5);
        }
      }
      for (const unit of swarm.units) {
        const t = elapsed - FUNNEL_FIRE_END - unit.index * FUNNEL_DEPART_STAGGER;
        if (t < 0) {
          // Hover in place, waiting for its turn to peel away.
          unit.root.position.copy(unit.departOrigin);
          unit.root.position.y += Math.sin(this.time * 4 + unit.index) * 0.02;
          continue;
        }
        if (!unit.departStarted) {
          unit.departStarted = true;
          if (unit.index % 2 === 0) this.audio.funnelWhoosh(swarm.isPlayerOwned ? undefined : unit.departOrigin);
        }
        const tt = Math.min(t, FUNNEL_DEPART_FLIGHT);
        const accel = tt * tt;
        unit.root.position
          .copy(unit.departOrigin)
          .addScaledVector(unit.departDir, tt + accel * 0.8)
          .addScaledVector(unit.departCurve, accel);
        const vel = _ksTmp.copy(unit.departDir).multiplyScalar(1 + tt * 1.6).addScaledVector(unit.departCurve, 2 * tt);
        if (vel.lengthSq() > 1e-6) unit.root.lookAt(_ksTmp2.copy(unit.root.position).sub(vel));
        unit.thruster.scale.set(1.3, 2.4 + Math.sin(this.time * 60 + unit.index) * 0.4, 1.3);
        unit.root.visible = t < FUNNEL_DEPART_FLIGHT;
      }
      return;
    }

    // Converged aim focal point straight ahead (clamped to 7..24m so dead-center crosshair targets are always sliced).
    const centerHit = this.world.raycast(swarm.anchor, fwd, 28);
    const convDist = centerHit ? clamp(centerHit.distance, 7, 24) : 22;
    const conv = _ksConv.copy(swarm.anchor).addScaledVector(fwd, convDist);
    const aimU = clamp((elapsed - FUNNEL_FLY_IN_DUR) / FUNNEL_AIM_DUR, 0, 1);
    const aimE = aimU * aimU * (3 - 2 * aimU);
    const splay = (62 * Math.PI) / 180;

    if (elapsed >= FUNNEL_FLY_IN_DUR && elapsed < FUNNEL_AIM_END) {
      // Accelerating "di-di-di" calibration beeps.
      if (this.time >= swarm.nextBeepAt) {
        this.audio.funnelLockBeep(aimU, spatial);
        swarm.nextBeepAt = this.time + (0.36 - 0.265 * aimU);
      }
      if (!swarm.lockReadyPlayed && aimU >= 0.96) {
        swarm.lockReadyPlayed = true;
        this.audio.funnelLockReady(spatial);
      }
    }

    if (firing && !swarm.firePlayed) {
      swarm.firePlayed = true;
      this.audio.funnelSaberFire(spatial);
      if (swarm.isPlayerOwned) this.haptics.explosion(0.8);
    }

    const flick = 1 + Math.sin(this.time * 68) * 0.11;
    const enemies = firing
      ? this.getCombatants().filter((c) => c.alive && c.team !== swarm.team && !this.isProtected(c))
      : [];

    for (const unit of swarm.units) {
      const a = unit.angle;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ringPos = _ksRing
        .copy(swarm.anchor)
        .addScaledVector(fwd, FUNNEL_RING_FORWARD)
        .addScaledVector(right, ca * FUNNEL_RING_RADIUS_X)
        .addScaledVector(up, sa * FUNNEL_RING_RADIUS_Y);
      const radial = _ksRadial
        .copy(fwd)
        .multiplyScalar(Math.cos(splay))
        .addScaledVector(right, ca * Math.sin(splay))
        .addScaledVector(up, sa * Math.sin(splay))
        .normalize();

      // ---- Phase 1: curved fly-in ----
      if (elapsed < FUNNEL_FLY_IN_DUR) {
        const u = clamp(elapsed / FUNNEL_FLY_IN_DUR, 0, 1);
        const e = 1 - Math.pow(1 - u, 3);
        const start = _ksTmp
          .copy(swarm.anchor)
          .addScaledVector(right, unit.entryOffset.x)
          .addScaledVector(up, unit.entryOffset.y)
          .addScaledVector(fwd, unit.entryOffset.z);
        const ctrl = _ksTmp2.copy(start).add(ringPos).multiplyScalar(0.5).addScaledVector(up, 2.2);
        // Quadratic bezier start -> ctrl -> ring.
        const p0 = (1 - e) * (1 - e);
        const p1 = 2 * (1 - e) * e;
        const p2 = e * e;
        unit.root.position.set(
          start.x * p0 + ctrl.x * p1 + ringPos.x * p2,
          start.y * p0 + ctrl.y * p1 + ringPos.y * p2,
          start.z * p0 + ctrl.z * p1 + ringPos.z * p2,
        );
        unit.root.lookAt(_ksTmp.copy(unit.root.position).sub(radial));
        unit.thruster.scale.set(1.2, 1.6 + Math.sin(this.time * 50 + unit.index) * 0.3, 1.2);
        unit.aimLaser.visible = false;
        unit.saberGroup.visible = false;
        unit.impactOrb.visible = false;
        continue;
      }

      // Gentle hover bob on the ring.
      unit.root.position.copy(ringPos).addScaledVector(up, Math.sin(this.time * 3.2 + unit.index * 0.8) * 0.025);
      unit.thruster.scale.set(1, 0.75 + Math.sin(this.time * 40 + unit.index) * 0.12, 1);
      const muzzle = _ksMuzzle.copy(unit.root.position);
      const toConv = _ksTmp.copy(conv).sub(muzzle).normalize();

      if (!firing) {
        // ---- Phase 2: 8 outward red lasers sweep inward to converge straight ahead ----
        const dir = _ksDir.copy(radial).lerp(toConv, aimE).normalize();
        unit.root.lookAt(_ksTmp2.copy(muzzle).sub(dir));
        muzzle.addScaledVector(dir, 0.38);
        const hit = this.world.raycast(muzzle, dir, 60);
        const len = hit ? Math.max(0.2, hit.distance) : 60;
        unit.aimLaser.visible = true;
        unit.aimLaser.scale.set(1, 1, len);
        unit.saberGroup.visible = false;
        unit.impactOrb.visible = false;
        continue;
      }

      // ---- Phase 3: Star Wars lightsaber beams firing seamlessly through focal aim point ----
      const dir = _ksDir.copy(toConv);
      unit.root.lookAt(_ksTmp2.copy(muzzle).sub(dir));
      muzzle.addScaledVector(dir, 0.38);
      const hit = this.world.raycast(muzzle, dir, FUNNEL_BEAM_RANGE);
      const len = hit ? Math.max(0.2, hit.distance) : FUNNEL_BEAM_RANGE;
      unit.aimLaser.visible = false;
      unit.saberGroup.visible = true;
      const thick = flick * (1 + Math.sin(this.time * 91 + unit.index * 1.3) * 0.05);
      unit.saberGroup.scale.set(thick, thick, len);
      const flare = unit.saberGroup.getObjectByName('muzzleFlare');
      if (flare) flare.scale.set(1, 1, 1 / len);
      if (hit) {
        unit.impactOrb.visible = true;
        unit.impactOrb.position.copy(hit.point);
        const s = 0.9 + Math.sin(this.time * 47 + unit.index) * 0.25;
        unit.impactOrb.scale.setScalar(s);
      } else {
        unit.impactOrb.visible = false;
      }
      const end = _ksTmp.copy(muzzle).addScaledVector(dir, len);
      for (const target of enemies) {
        if (!target.alive) continue;
        for (const hy of [0.5, 1.1, 1.6]) {
          const d2 = pointToSegmentDistSq(
            target.x, target.y + hy, target.z,
            muzzle.x, muzzle.y, muzzle.z,
            end.x, end.y, end.z,
          );
          if (d2 <= 0.72 * 0.72) {
            this.applyKillstreakDamage(owner, target, 9999, muzzle);
            break;
          }
        }
      }
    }
  }

  /** Bot killstreak deployment AI: bots with a full charge call in their equipped killstreak mid-fight. */
  private updateBotKillstreaks(): void {
    if (this.zombie || this.phase !== 'playing' || !this.matchRunning) return;
    for (const bot of this.bots) {
      if (!bot.alive || bot.killstreakCharge < 100) continue;
      if (this.time < this.botKillstreakNextAt[bot.team]) continue;
      const id = bot.killstreakId;
      let target = bot.getCurrentTarget();
      if (id === 'attacker') {
        if (!bot.hasFreshTarget()) continue;
        if (this.attackerSwarms.some((s) => s.owner === bot)) continue;
        if (!target || Math.hypot(target.x - bot.x, target.z - bot.z) > 70) continue;
        this.launchAttackerSwarm(bot);
      } else {
        if (!target) {
          // Call it in on the nearest known enemy.
          let best = 70;
          for (const c of this.getCombatants()) {
            if (!c.alive || c.team === bot.team) continue;
            const d = Math.hypot(c.x - bot.x, c.z - bot.z);
            if (d < best) {
              best = d;
              target = c;
            }
          }
        }
        if (!target) continue;
        // Never call ordnance right on top of itself.
        if (Math.hypot(target.x - bot.x, target.z - bot.z) < 9) continue;
        const tx = target.x + (Math.random() - 0.5) * 3;
        const tz = target.z + (Math.random() - 0.5) * 3;
        if (id === 'clusterStrike') {
          this.deployClusterStrike(bot, new THREE.Vector3(this.strikeCoordinate(tx), 0, this.strikeCoordinate(tz)));
        } else {
          this.launchBotCruiseMissile(bot, tx, tz);
        }
      }
      bot.killstreakCharge = 0;
      bot.killstreakLifeStreak = 0;
      this.botKillstreakNextAt[bot.team] = this.time + 6.5;
    }
  }

  private updateKillstreaks(dt: number): void {
    if (this.killstreakActive === 'laser') {
      this.updateLaserDesignator();
    }

    this.updateBotKillstreaks();

    // Active cluster strike: 3s vertical red laser warning, then 3 waves of vertically falling missiles (cannot cancel).
    if (this.airstrikes.length > 0) {
      const remaining: typeof this.airstrikes = [];
      for (const strike of this.airstrikes) {
        const pulse = 1 + Math.sin(this.time * 10) * 0.1;
        strike.ring.scale.set(pulse, pulse, 1);
        (strike.beam.material as THREE.MeshBasicMaterial).opacity = 0.42 + Math.sin(this.time * 12) * 0.16;
        if (this.time >= strike.nextWaveAt) {
          const offsets = [
            [0, 0],
            [3.8, 2.2],
            [-3.5, 2.8],
            [2.4, -3.6],
            [-2.9, -2.5],
          ];
          for (const [ox, oz] of offsets) {
            const bx = strike.x + ox + (Math.random() - 0.5) * 1.4;
            const bz = strike.z + oz + (Math.random() - 0.5) * 1.4;
            const by = this.strikeFloor(bx, bz) + 0.25;
            const mesh = this.createMissileMesh(1.05);
            const startY = by + 36 + Math.random() * 6;
            mesh.position.set(bx, startY, bz);
            // Point nose straight down vertically.
            mesh.rotation.set(Math.PI / 2, 0, 0);
            this.world.scene.add(mesh);
            this.fallingMissiles.push({
              owner: strike.owner,
              mesh,
              x: bx,
              y: startY,
              z: bz,
              targetY: by,
              speed: 58,
            });
          }
          strike.wave += 1;
          strike.nextWaveAt = this.time + 1.0;
        }
        if (strike.wave < 3) {
          remaining.push(strike);
        } else {
          this.world.scene.remove(strike.beam);
          this.world.scene.remove(strike.ring);
          strike.beam.geometry.dispose();
          (strike.beam.material as THREE.Material).dispose();
          strike.ring.geometry.dispose();
          (strike.ring.material as THREE.Material).dispose();
        }
      }
      this.airstrikes = remaining;
    }

    // Falling vertical missiles for Cluster Strike.
    if (this.fallingMissiles.length > 0) {
      const nextFalling: typeof this.fallingMissiles = [];
      for (const fm of this.fallingMissiles) {
        fm.y -= fm.speed * dt;
        fm.mesh.position.set(fm.x, fm.y, fm.z);
        if (fm.y <= fm.targetY) {
          this.detonateKillstreakBlast(fm.owner, fm.x, fm.targetY, fm.z, 6.2, 9.5);
          this.world.scene.remove(fm.mesh);
          this.disposeGroup(fm.mesh);
          continue;
        }
        nextFalling.push(fm);
      }
      this.fallingMissiles = nextFalling;
    }

    // Active player cruise missile (continues to impact even if player died!).
    if (this.cruiseMissile) {
      const flame = this.cruiseMissile.mesh.getObjectByName('missileFlame');
      const core = this.cruiseMissile.mesh.getObjectByName('missileFlameCore');
      const flicker = 0.85 + Math.sin(this.time * 48) * 0.22;
      if (flame) flame.scale.set(1, flicker, 1);
      if (core) core.scale.set(1, 0.9 + Math.cos(this.time * 55) * 0.2, 1);

      const elapsed = this.time - this.cruiseMissile.startTime;
      const groundY = this.strikeFloor(this.cruiseMissile.x, this.cruiseMissile.z);
      if (elapsed >= this.cruiseMissile.duration || this.cruiseMissile.y <= groundY + 1.6) {
        const { x, z, mesh } = this.cruiseMissile;
        this.world.scene.remove(mesh);
        this.disposeGroup(mesh);
        this.cruiseMissile = null;
        if (this.killstreakActive === 'cruise') this.killstreakActive = null;
        this.detonateKillstreakBlast(this.player, x, groundY + 0.35, z, 11.5, 16.5);
        this.camera.fov = this.settings.fov;
        this.camera.updateProjectionMatrix();
        this.publishNow();
      }
    }

    // Bot-launched cruise missiles: visible accelerating dive with flame + smoke trail.
    if (this.botCruiseMissiles.length > 0) {
      const next: typeof this.botCruiseMissiles = [];
      for (const cm of this.botCruiseMissiles) {
        const t = clamp((this.time - cm.startTime) / cm.duration, 0, 1);
        const ease = 0.14 * t + 0.86 * Math.pow(t, 2.6);
        const groundY = this.strikeFloor(cm.targetX, cm.targetZ);
        const px = cm.x;
        const py = cm.y;
        const pz = cm.z;
        cm.x = cm.startX + (cm.targetX - cm.startX) * ease;
        cm.z = cm.startZ + (cm.targetZ - cm.startZ) * ease;
        cm.y = 58 + (groundY - 58) * ease;
        cm.mesh.position.set(cm.x, cm.y, cm.z);
        // Nose (+Z) along travel direction.
        if (Math.hypot(cm.x - px, cm.y - py, cm.z - pz) > 1e-4) {
          cm.mesh.lookAt(cm.x + (cm.x - px), cm.y + (cm.y - py), cm.z + (cm.z - pz));
        } else {
          cm.mesh.lookAt(cm.targetX, groundY, cm.targetZ);
        }
        const flame = cm.mesh.getObjectByName('missileFlame');
        if (flame) flame.scale.set(1, 0.85 + Math.sin(this.time * 48) * 0.22, 1);
        if (this.time >= cm.smokeAt) {
          cm.smokeAt = this.time + 0.05;
          this.effects.spawnDust(new THREE.Vector3(px, py, pz), 2, '#d8d2c8');
        }
        if (t >= 1 || cm.y <= groundY + 0.6) {
          this.world.scene.remove(cm.mesh);
          this.disposeGroup(cm.mesh);
          this.detonateKillstreakBlast(cm.owner, cm.targetX, groundY + 0.35, cm.targetZ, 11.5, 16.5);
          continue;
        }
        next.push(cm);
      }
      this.botCruiseMissiles = next;
    }

    // Gundam Fin Funnel Attacker swarms (player + bots, all mutually visible).
    let desiredShake = 0;
    if (this.attackerSwarms.length > 0) {
      const alive: ActiveAttackerSwarm[] = [];
      for (const swarm of this.attackerSwarms) {
        this.updateAttackerSwarm(swarm, dt);
        const elapsed = this.time - swarm.startTime;
        if (elapsed >= FUNNEL_AIM_END && elapsed < FUNNEL_FIRE_END) {
          if (swarm.isPlayerOwned) {
            desiredShake = 1;
          } else {
            const d = Math.hypot(
              this.player.x - swarm.anchor.x,
              this.player.y + this.eyeHeight - swarm.anchor.y,
              this.player.z - swarm.anchor.z,
            );
            desiredShake = Math.max(desiredShake, clamp(1 - d / 30, 0, 1) * 0.55);
          }
        }
        if (elapsed >= FUNNEL_TOTAL_DUR) {
          this.disposeAttackerSwarm(swarm);
          if (swarm.isPlayerOwned && this.killstreakActive === 'attacker') {
            this.killstreakActive = null;
            this.publishNow();
          }
          continue;
        }
        alive.push(swarm);
      }
      this.attackerSwarms = alive;
    }
    this.attackerShake = desiredShake >= this.attackerShake ? desiredShake : damp(this.attackerShake, 0, 6, dt);
  }

  /** Called by Bot after its random post-respawn action delay. */
  public botThrowThrowable(bot: Bot): boolean {
    if (this.zombie || this.phase !== 'playing' || !bot.alive || bot.throwableCount <= 0) return false;
    let target: Combatant | null = null;
    let best = 90;
    for (const c of this.getCombatants()) {
      if (!c.alive || c.team === bot.team || c.id === bot.id) continue;
      const d = Math.hypot(c.x - bot.x, c.z - bot.z);
      if (d < best) {
        best = d;
        target = c;
      }
    }
    if (!target) return false;
    const fx = -Math.sin(bot.yaw);
    const fz = -Math.cos(bot.yaw);
    const origin = new THREE.Vector3(bot.x + fx * 0.45, bot.y + BOT_EYE_HEIGHT - 0.15, bot.z + fz * 0.45);
    const tx = target.x + (Math.random() - 0.5) * 1.4;
    const tz = target.z + (Math.random() - 0.5) * 1.4;
    const ty = this.world.groundHeight(tx, tz) + 0.18;
    const dx = tx - origin.x;
    const dz = tz - origin.z;
    const flight = clamp(Math.hypot(dx, dz) / 14, BOT_THROW_FLIGHT_MIN, BOT_THROW_FLIGHT_MAX);
    const velocity = new THREE.Vector3(
      dx / flight,
      (ty - origin.y + 0.5 * THROW_GRAVITY * flight * flight) / flight,
      dz / flight,
    );
    this.spawnProjectile(bot, bot.throwableId, origin, velocity);
    bot.throwableCount -= 1;
    this.audio.zombieThrow();
    return true;
  }

  /** Called by Bot when its random class action is a skill. */
  public botUseSkill(bot: Bot): boolean {
    if (this.zombie || this.phase !== 'playing' || !bot.alive) return false;
    this.applyClassSkill(bot, bot.classId);
    bot.skillReadyAt = this.time + TDM_CLASSES[bot.classId].skillCooldown;
    return true;
  }

  private applyClassSkill(caster: Combatant, classId: TdmClassId): void {
    const skillId = TDM_CLASSES[classId].skillId;
    this.audio.skill(
      skillId,
      caster.isPlayer ? undefined : { x: caster.x, y: caster.y + 1.1, z: caster.z },
    );
    if (classId === 'assault') {
      this.healCombatant(caster, ADRENALINE_SELF_HEAL);
      for (const ally of this.alliesNear(caster)) this.healCombatant(ally, ADRENALINE_ALLY_HEAL);
      return;
    }
    if (classId === 'support') {
      this.refillSelf(caster, classId);
      for (const ally of this.alliesNear(caster)) {
        if (ally.isPlayer) {
          this.refillPlayerCurrentMagazine();
          this.throwableCount = Math.min(
            TDM_CLASSES[this.classId].throwableCount,
            this.throwableCount + AMMO_CACHE_PLAYER_GRENADES,
          );
        } else {
          this.refillBotMagazine(ally as Bot);
        }
      }
      return;
    }
    this.castMark(caster);
  }

  private healCombatant(target: Combatant, amount: number): void {
    if (!target.alive || amount <= 0) return;
    const vitals = this.getVitals(target);
    vitals.healHealth(amount);
    vitals.refillShield();
  }

  /** Alive same-team combatants in a 10m 3D radius around the caster, excluding the caster. */
  private alliesNear(caster: Combatant): Combatant[] {
    return this.getCombatants().filter(
      (c) =>
        c.alive &&
        c.id !== caster.id &&
        c.team === caster.team &&
        Math.hypot(c.x - caster.x, c.y - caster.y, c.z - caster.z) <= ALLY_RADIUS,
    );
  }

  private refillSelf(caster: Combatant, classId: TdmClassId): void {
    const classDef = TDM_CLASSES[classId];
    if (caster.isPlayer) {
      for (const id of this.ownedWeapons) {
        this.mags[id] = WEAPONS[id].magSize;
        this.reserveAmmo[id] = reserveAmmoFor(id);
      }
      this.reloading = false;
      this.reloadStart = 0;
      this.reloadEnd = 0;
      this.throwableCount = classDef.throwableCount;
      this.nextPlayerThrowAt = 0;
      return;
    }
    const bot = caster as Bot;
    bot.mag = bot.def.magSize;
    bot.reloading = false;
    bot.reloadUntil = 0;
    bot.throwableCount = classDef.throwableCount;
  }

  private refillPlayerCurrentMagazine(): void {
    const id = this.activeWeapon;
    this.mags[id] = WEAPONS[id].magSize;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
  }

  private refillBotMagazine(bot: Bot): void {
    if (!bot.alive) return;
    bot.mag = bot.def.magSize;
    bot.reloading = false;
    bot.reloadUntil = 0;
  }

  /** Only the player's team keeps Recon marks: they reveal the opposing bots. */
  private castMark(caster: Combatant): void {
    if (caster.team !== this.player.team) return;
    for (const c of this.getCombatants()) {
      if (!c.alive || c.team === caster.team || c.isPlayer) continue;
      this.addMark(c as Bot);
    }
  }

  private getMarkTexture(): THREE.Texture {
    if (this.markTexture) return this.markTexture;
    // Flat solid red dot: no glow, no gradient, and no white core.
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath();
      ctx.arc(32, 32, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.markTexture = texture;
    return texture;
  }

  private addMark(bot: Bot): void {
    const now = this.time;
    let mark = this.marks.get(bot.id);
    if (!mark) {
      const material = new THREE.SpriteMaterial({
        map: this.getMarkTexture(),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(0.36, 0.36, 1);
      sprite.renderOrder = 999;
      sprite.position.set(bot.x, bot.y + 2.12, bot.z);
      this.world.scene.add(sprite);
      mark = { bot, fullUntil: 0, fadeEnd: 0, fadeDuration: MARK_FADE_DURATION, sprite, material };
      this.marks.set(bot.id, mark);
    }
    mark.fullUntil = now + MARK_FULL_DURATION;
    mark.fadeEnd = mark.fullUntil + MARK_FADE_DURATION;
    mark.fadeDuration = MARK_FADE_DURATION;
    mark.material.opacity = 1;
    mark.sprite.visible = true;
  }

  private updateMarks(now: number): void {
    if (this.marks.size === 0) return;
    for (const [id, mark] of [...this.marks]) {
      if (!mark.bot.alive || now >= mark.fadeEnd) {
        this.world.scene.remove(mark.sprite);
        mark.material.dispose();
        this.marks.delete(id);
        continue;
      }
      mark.sprite.position.set(mark.bot.x, mark.bot.y + 2.12, mark.bot.z);
      mark.material.opacity =
        now <= mark.fullUntil ? 1 : Math.max(0, (mark.fadeEnd - now) / Math.max(0.001, mark.fadeDuration));
    }
  }

  private clearMarks(): void {
    for (const mark of this.marks.values()) {
      this.world.scene.remove(mark.sprite);
      mark.material.dispose();
    }
    this.marks.clear();
  }

  private spawnProjectile(
    owner: Combatant,
    kind: ThrowableId,
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
  ): void {
    const model = kind === 'grenade' ? createFragGrenade() : createFlashbang();
    // Pin was pulled and spoon lever popped off at release
    model.pin.visible = false;
    model.lever.visible = false;
    model.group.scale.setScalar(1.28);
    model.group.position.set(origin.x, origin.y, origin.z);
    model.group.rotation.set(Math.random() * 0.5, Math.random() * Math.PI * 2, Math.random() * 0.5);
    applyTierToObject(model.group);
    this.world.scene.add(model.group);

    // Give crisp forward pitch tumble + lateral spin based on throw direction
    const horizSpeed = Math.hypot(velocity.x, velocity.z);
    const spinBase = clamp(horizSpeed * 0.85, 6.5, 13.5);
    this.projectiles.push({
      id: ++this.projectileSeq,
      kind,
      owner,
      ownerTeam: owner.team,
      model,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx: velocity.x,
      vy: velocity.y,
      vz: velocity.z,
      avX: (velocity.z >= 0 ? 1 : -1) * spinBase * (0.85 + Math.random() * 0.3),
      avY: (Math.random() - 0.5) * 7.5,
      avZ: -(velocity.x >= 0 ? 1 : -1) * spinBase * 0.65,
      settled: false,
      lastBounceAt: -1,
      explodeAt: this.time + THROWABLE_FUSE,
    });
  }

  private removeProjectileMesh(p: ProjectileState): void {
    this.world.scene.remove(p.model.group);
    p.model.dispose();
  }

  private clearTdmTransients(): void {
    this.tdmSpawnCandidates = null;
    this.recentTdmSpawns = [];
    this.recentTdmCombat = [];
    this.clearMarks();
    for (const p of this.projectiles) this.removeProjectileMesh(p);
    this.projectiles = [];
    this.pendingPlayerThrow = null;
    this.flashWhiteUntil = 0;
    this.flashFadeEnd = 0;
    this.flashFadeDuration = 0;
  }

  private updateProjectiles(dt: number): void {
    if (this.pendingPlayerThrow && this.time >= this.pendingPlayerThrow.releaseAt) {
      const { kind } = this.pendingPlayerThrow;
      this.pendingPlayerThrow = null;
      if (this.player.alive && this.phase === 'playing') {
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        const origin = this.camera.position.clone().addScaledVector(dir, 0.52);
        origin.y -= 0.1;
        const velocity = dir.clone().multiplyScalar(THROW_SPEED);
        velocity.y += THROW_LIFT;
        this.spawnProjectile(this.player, kind, origin, velocity);
        this.audio.zombieThrow();
      }
    }

    if (this.projectiles.length === 0) return;
    const prev = new THREE.Vector3();
    const step = new THREE.Vector3();
    const dir = new THREE.Vector3();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (this.time >= p.explodeAt) {
        this.projectiles.splice(i, 1);
        this.detonateProjectile(p);
        if (this.phase !== 'playing') return;
        continue;
      }

      if (!p.settled) {
        p.vy -= THROW_GRAVITY * dt;
        prev.set(p.x, p.y, p.z);
        step.set(p.vx * dt, p.vy * dt, p.vz * dt);
        const dist = step.length();
        if (dist > 1e-5) {
          dir.copy(step).multiplyScalar(1 / dist);
          const hit = this.world.raycast(prev, dir, dist + PROJECTILE_RADIUS);
          if (hit) {
            const n = hit.normal;
            const vn = p.vx * n.x + p.vy * n.y + p.vz * n.z;
            if (vn < 0) {
              // Decompose velocity into normal bounce (restitution 0.45) + tangential friction (0.72)
              const vnx = vn * n.x;
              const vny = vn * n.y;
              const vnz = vn * n.z;
              const vtx = p.vx - vnx;
              const vty = p.vy - vny;
              const vtz = p.vz - vnz;
              const restitution = Math.abs(n.y) > 0.6 ? 0.42 : 0.46;
              const friction = Math.abs(n.y) > 0.6 ? 0.74 : 0.72;
              p.vx = vtx * friction - vnx * restitution;
              p.vy = vty * friction - vny * restitution;
              p.vz = vtz * friction - vnz * restitution;

              // Update tumble spin from bounce impulse
              p.avX = p.avX * 0.65 + (p.vz / PROJECTILE_RADIUS) * 0.35;
              p.avY = p.avY * 0.6 + (Math.random() - 0.5) * 4.0;
              p.avZ = p.avZ * 0.65 - (p.vx / PROJECTILE_RADIUS) * 0.35;

              if (-vn > 1.2 && this.time - p.lastBounceAt > 0.08) {
                p.lastBounceAt = this.time;
                this.audio.grenadeBounce({ x: p.x, y: p.y, z: p.z });
              }
            }
            p.x = hit.point.x + n.x * (PROJECTILE_RADIUS + 0.004);
            p.y = hit.point.y + n.y * (PROJECTILE_RADIUS + 0.004);
            p.z = hit.point.z + n.z * (PROJECTILE_RADIUS + 0.004);
          } else {
            p.x += step.x;
            p.y += step.y;
            p.z += step.z;
          }
        }

        const floor = this.world.groundHeight(p.x, p.z) + PROJECTILE_RADIUS;
        if (p.y <= floor) {
          p.y = floor;
          if (p.vy < -0.75) {
            const impactSpeed = -p.vy;
            p.vy = impactSpeed * 0.42;
            p.vx *= 0.74;
            p.vz *= 0.74;
            p.avX = (p.vz / PROJECTILE_RADIUS) * 0.55;
            p.avZ = -(p.vx / PROJECTILE_RADIUS) * 0.55;
            p.avY *= 0.6;
            if (impactSpeed > 1.2 && this.time - p.lastBounceAt > 0.08) {
              p.lastBounceAt = this.time;
              this.audio.grenadeBounce({ x: p.x, y: p.y, z: p.z });
            }
          } else {
            // Smooth rolling deceleration on the ground without micro-bouncing
            p.vy = 0;
            const drag = Math.exp(-5.5 * dt);
            p.vx *= drag;
            p.vz *= drag;
            p.avX = p.vz / PROJECTILE_RADIUS;
            p.avZ = -p.vx / PROJECTILE_RADIUS;
            p.avY *= drag;
            if (Math.hypot(p.vx, p.vz) < 0.1) {
              p.vx = 0;
              p.vz = 0;
              p.avX = 0;
              p.avY = 0;
              p.avZ = 0;
              p.settled = true;
            }
          }
        }

        // Apply 3-axis flight/rolling rotation
        p.model.group.rotation.x += p.avX * dt;
        p.model.group.rotation.y += p.avY * dt;
        p.model.group.rotation.z += p.avZ * dt;
      }

      p.model.group.position.set(p.x, p.y, p.z);
    }
  }

  private detonateProjectile(p: ProjectileState): void {
    this.removeProjectileMesh(p);
    const center = new THREE.Vector3(p.x, p.y, p.z);
    const owner = p.owner;
    if (p.kind === 'grenade') {
      this.effects.spawnGrenadeExplosion(center, GRENADE_KILL_RADIUS, GRENADE_MAX_RADIUS);
      this.audio.explosion(center);
      const playerDist = Math.hypot(
        this.player.x - p.x,
        this.player.y + this.eyeHeight - p.y,
        this.player.z - p.z,
      );
      const proximity = clamp(1 - playerDist / 26, 0, 1);
      if (this.player.alive && proximity > 0.05) this.haptics.explosion(proximity);
      for (const target of this.getCombatants()) {
        if (this.phase !== 'playing') break;
        if (!target.alive) continue;
        // Only the player gets the self-half rule; a bot's own blast never hurts it.
        const self = target.id === owner.id && owner.isPlayer;
        if (!self && target.team === owner.team) continue;
        if (this.isProtected(target)) continue;
        const point = new THREE.Vector3(
          target.x,
          target.y + (target.isPlayer ? 1.05 : 1.12),
          target.z,
        );
        const d = center.distanceTo(point);
        const damage = grenadeDamageAt(d, self);
        if (damage <= 0) continue;
        if (!self && this.world.lineBlocked(center, point)) continue;
        this.applyGrenadeDamage(target, damage, p);
      }
      return;
    }

    // Flashbang: 3D cyan-white flash burst + facing/LOS/distance blind check.
    this.effects.spawnFlashbangBurst(center);
    this.audio.flashbang(center);
    let flashedEnemy = false;
    for (const target of this.getCombatants()) {
      if (this.phase !== 'playing') break;
      if (!target.alive) continue;
      // A bot's own flashbang does not blind it; same-team targets are skipped below.
      const self = target.id === owner.id && owner.isPlayer;
      if (!self && target.team === owner.team) continue;
      if (this.isProtected(target)) continue;
      const eye = new THREE.Vector3(
        target.x,
        target.y + (target.isPlayer ? PLAYER_EYE_HEIGHT : BOT_EYE_HEIGHT),
        target.z,
      );
      const d = center.distanceTo(eye);
      const timings = flashTimingsAt(d, self);
      if (!timings) continue;
      if (!self && this.world.lineBlocked(center, eye)) continue;
      if (target.isPlayer) {
        const toBlast = center.clone().sub(eye).normalize();
        const forward = new THREE.Vector3();
        this.camera.getWorldDirection(forward);
        if (forward.dot(toBlast) < FLASH_FACING_DOT) continue;
        this.applyPlayerFlash(timings.white, timings.fade);
      } else {
        const bot = target as Bot;
        const fx = -Math.sin(bot.yaw);
        const fz = -Math.cos(bot.yaw);
        if (!withinFacingCone(fx, fz, center.x - bot.x, center.z - bot.z)) continue;
        bot.blindUntil = Math.max(bot.blindUntil, this.time + timings.white);
        if (owner.isPlayer) flashedEnemy = true;
      }
    }
    if (flashedEnemy) {
      this.audio.hitmarker('hit');
      this.haptics.hit(false, false);
      this.store.emit({ type: 'hitmarker', kill: false, headshot: false, flash: true });
    }
  }

  private applyGrenadeDamage(target: Combatant, damage: number, p: ProjectileState): void {
    const owner = p.owner;
    const self = target.id === owner.id && owner.isPlayer;
    if (!target.alive) return;
    const result = this.applyDamageTo(target, damage);
    if (target.isPlayer) {
      const lethal = result.lethal;
      this.audio.playerHit(lethal);
      this.haptics.damage(lethal);
      this.store.emit({
        type: 'player-hit',
        damage,
        health: this.playerVitals.health,
        shield: this.playerVitals.shield,
        lethal,
        fromX: p.x,
        fromZ: p.z,
        cause: 'explosion',
        attackerId: owner.isPlayer ? 'self' : owner.id,
        attackerName: owner.isPlayer ? 'Your grenade' : owner.name,
        shieldOnly: result.healthDamage === 0 && result.shieldDamage > 0,
      });
      this.applyPlayerHitFlinch(damage * 1.4, p.x, p.z, result.healthDamage === 0 && result.shieldDamage > 0);
      if (lethal) {
        const dir = new THREE.Vector3(target.x - p.x, 0, target.z - p.z);
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
        dir.normalize();
        this.registerKill(owner, target, 'grenade', false, dir, new THREE.Vector3(p.x, p.y, p.z));
      }
      return;
    }
    if (owner.isPlayer && !self) this.playerDamage += damage;
    if (!result.lethal && target instanceof Bot) {
      const dir = new THREE.Vector3(target.x - p.x, 0, target.z - p.z);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      target.flinch(false, { x: dir.x, z: dir.z }, 1.7);
    }
    if (result.lethal) {
      const dir = new THREE.Vector3(target.x - p.x, 0, target.z - p.z);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
      this.registerKill(owner, target, 'grenade', false, dir, new THREE.Vector3(p.x, p.y, p.z));
    }
  }

  private applyPlayerFlash(white: number, fade: number): void {
    if (white <= 0 && fade <= 0) return;
    this.audio.flashTinnitus(Math.max(0.4, white + fade));
    const now = this.time;
    const newWhiteEnd = now + white;
    const newFadeEnd = newWhiteEnd + fade;
    if (newWhiteEnd >= this.flashWhiteUntil) {
      this.flashWhiteUntil = newWhiteEnd;
      this.flashFadeEnd = newFadeEnd;
      this.flashFadeDuration = fade;
    } else if (newFadeEnd > this.flashFadeEnd) {
      this.flashFadeEnd = newFadeEnd;
      this.flashFadeDuration = fade;
    }
  }

  private updateWeaponState(dt: number): void {
    const now = this.time;
    const inp = this.input;
    const wheel = inp.consumeWheel();
    let requested: WeaponId | null = null;
    const order = this.getWeaponOrder();
    if (!this.weaponSwitch) {
      if (inp.wasPressed('Digit1')) requested = order[0] ?? null;
      else if (inp.wasPressed('Digit2')) requested = order[1] ?? null;
      else if (inp.wasGamepadPressed('swap') && order.length > 0) {
        // Y cycles through the equipped weapons.
        const idx = Math.max(0, order.indexOf(this.activeWeapon));
        requested = order[(idx + 1) % order.length];
      }
      if (this.zombie) {
        if (inp.wasPressed('Digit3')) requested = order[2] ?? null;
        else if (inp.wasPressed('Digit4')) requested = order[3] ?? null;
        else if (inp.wasPressed('Digit5')) requested = order[4] ?? null;
      } else {
        if (inp.wasPressed('KeyG') || inp.wasGamepadPressed('throwable')) this.throwThrowable();
        if (inp.wasPressed('Digit3') || inp.wasGamepadPressed('skill')) this.useSkill();
        if (inp.wasPressed('Digit4') || inp.wasGamepadPressed('killstreak')) this.useKillstreak();
      }
      if (!requested && wheel !== 0 && order.length > 0) {
        const idx = Math.max(0, order.indexOf(this.activeWeapon));
        const next = (idx + (wheel > 0 ? 1 : order.length - 1)) % order.length;
        requested = order[next];
      }
      if (requested && requested !== this.activeWeapon) {
        if (this.killstreakActive === 'laser') this.stowLaserDesignator();
        this.startWeaponSwitch(requested);
      }
    }

    if (this.weaponSwitch) {
      const elapsed = now - this.weaponSwitch.start;
      if (!this.weaponSwitch.swapped && elapsed >= SWITCH_HALF) {
        this.activeWeapon = this.weaponSwitch.target;
        this.weaponSwitch.swapped = true;
        this.player.weaponId = this.activeWeapon;
        this.viewModel.setActive(this.activeWeapon);
        this.audio.weaponReady();
      }
      if (elapsed >= SWITCH_TIME) {
        this.weaponSwitch = null;
      }
      this.switchLower = elapsed < SWITCH_HALF ? clamp(elapsed / SWITCH_HALF, 0, 1) : clamp(1 - (elapsed - SWITCH_HALF) / SWITCH_HALF, 0, 1);
    } else {
      this.switchLower = 0;
    }

    if ((inp.wasPressed('KeyR') || inp.wasGamepadPressed('reload')) && !this.weaponSwitch) {
      this.startReload();
    }

    if (this.reloading && now >= this.reloadEnd) {
      const capacity = WEAPONS[this.activeWeapon].magSize;
      const need = Math.max(0, capacity - this.mags[this.activeWeapon]);
      const loaded = Math.min(need, this.reserveAmmo[this.activeWeapon]);
      if (loaded > 0) {
        this.mags[this.activeWeapon] += loaded;
        this.reserveAmmo[this.activeWeapon] -= loaded;
        this.audio.reloadDone();
      }
      this.reloading = false;
    }

    this.scoped = this.isScopeRequested();
    this.adsProgress = advanceAdsProgress(this.adsProgress, this.scoped, dt, this.activeWeapon);
  }

  private startWeaponSwitch(target: WeaponId): void {
    if (this.weaponSwitch) return;
    if (this.zombie && !this.ownedWeapons.includes(target)) return;
    this.reloading = false;
    this.scoped = false;
    this.adsProgress = 0;
    this.bloom = 0;
    this.weaponSwitch = { target, start: this.time, swapped: false };
    this.switchLower = 0;
    this.audio.switchWeapon();
  }

  private reloadShells = 1;

  private startReload(): void {
    if (this.reloading || this.weaponSwitch || !this.player.alive) return;
    const def = WEAPONS[this.activeWeapon];
    const capacity = def.magSize;
    const need = Math.max(0, capacity - this.mags[this.activeWeapon]);
    if (need <= 0) return;
    if (this.reserveAmmo[this.activeWeapon] <= 0) return;
    const shellsToLoad = Math.min(need, this.reserveAmmo[this.activeWeapon]);
    this.reloadShells = Math.max(1, shellsToLoad);
    this.reloading = true;
    this.reloadStart = this.time;
    const baseDuration =
      this.activeWeaponType === 'shotgun'
        ? 0.48 + this.reloadShells * 0.25
        : def.reloadTime;
    const duration = baseDuration;
    this.reloadEnd = this.time + duration;
    this.scoped = false;
    this.adsProgress = 0;
    this.audio.reload(def.id, this.reloadShells);
    this.haptics.reload();
  }

  private autoFireCheckAt = -1;
  private autoFireCached = false;
  private readonly autoFireDir = new THREE.Vector3();

  /**
   * Returns true when the exact crosshair center ray hits an unobstructed enemy
   * (Red bots in TDM; any living zombie including Boss in PvE). Never touches aim.
   */
  private hasAutoFireTarget(maxDistance: number): boolean {
    if (this.time - this.autoFireCheckAt < 0.033) {
      return this.autoFireCached;
    }
    this.autoFireCheckAt = this.time;
    const origin = this.camera.position;
    this.camera.getWorldDirection(this.autoFireDir);

    if (this.zombie) {
      this.autoFireCached = this.zombie.hasEnemyOnRay(origin, this.autoFireDir, maxDistance);
      return this.autoFireCached;
    }

    let nearestDist = Infinity;
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === this.player.team) continue;
      const hit = rayCharacter(origin, this.autoFireDir, this.buildCharacterBox(bot), maxDistance);
      if (hit && hit.distance < nearestDist) {
        nearestDist = hit.distance;
      }
    }
    if (!Number.isFinite(nearestDist)) {
      this.autoFireCached = false;
      return false;
    }
    const worldHit = this.world.raycast(origin, this.autoFireDir, maxDistance);
    this.autoFireCached = worldHit === null || nearestDist < worldHit.distance - 0.01;
    return this.autoFireCached;
  }

  private updatePlayerCombat(): void {
    if (this.killstreakActive === 'laser') {
      if (this.input.wasMousePressed(2) || (this.settings.gamepadEnabled && this.input.wasGamepadPressed('ads'))) {
        this.stowLaserDesignator();
        this.publishNow();
        return;
      }
      if (
        this.input.wasMousePressed(0) ||
        (this.settings.gamepadEnabled && this.input.wasGamepadPressed('fire'))
      ) {
        this.confirmClusterStrike();
      }
      return;
    }
    const def = WEAPONS[this.activeWeapon];
    let wantsFire = false;
    let forceScopedAccuracy = false;

    if (this.touchMode) {
      if (this.activeWeaponType === 'sniper') {
        if (this.wasScoped && this.input.wasMouseReleased(2)) {
          wantsFire = true;
          forceScopedAccuracy = true;
        } else if (!this.scoped && this.input.wasMousePressed(0)) {
          wantsFire = true;
        }
      } else if (this.scoped && this.input.isMouseDown(2)) {
        // Touch AIM auto-fires while held; gamepad LT only aims and must not fire.
        wantsFire = true;
      } else {
        // Touch FIRE is hold-to-repeat for full-auto weapons AND the semi-auto M1 rifle;
        // mouse/keyboard and gamepad stay single-shot per click/pull.
        const touchHoldToFire = def.mode === 'auto' || def.id === 'rifle';
        wantsFire = touchHoldToFire ? this.input.isMouseDown(0) : this.input.wasMousePressed(0);
      }
    } else {
      wantsFire = def.mode === 'auto' ? this.input.isMouseDown(0) : this.input.wasMousePressed(0);
    }

    if (!wantsFire && this.settings.gamepadEnabled) {
      // RT is analog; semi/bolt weapons fire once per trigger pull, automatic weapons hold.
      wantsFire =
        def.mode === 'auto'
          ? this.input.isGamepadDown('fire')
          : this.input.wasGamepadPressed('fire');
    }

    if (
      !wantsFire &&
      this.settings.autoFire &&
      !this.weaponSwitch &&
      !this.reloading &&
      this.mags[this.activeWeapon] > 0 &&
      this.time >= this.nextPlayerFireAt &&
      this.hasAutoFireTarget(def.range)
    ) {
      wantsFire = true;
    }

    if (!wantsFire) return;
    if (this.weaponSwitch || this.reloading) return;
    if (this.time < this.nextPlayerFireAt) return;
    if (this.mags[this.activeWeapon] <= 0) {
      this.audio.empty();
      this.handleEmptyMagazine();
      return;
    }
    this.firePlayerWeapon(forceScopedAccuracy);
  }

  /**
   * When a magazine runs dry, reload immediately if reserve ammunition remains.
   * Only switch to another weapon once the current weapon is completely out of reserve ammo.
   */
  private handleEmptyMagazine(): void {
    if (!this.player.alive || this.phase !== 'playing') return;
    if (this.reloading || this.weaponSwitch) return;
    if (this.reserveAmmo[this.activeWeapon] > 0) {
      this.startReload();
      return;
    }
    const order = this.getWeaponOrder();
    const currentIndex = Math.max(0, order.indexOf(this.activeWeapon));
    for (let offset = 1; offset < order.length; offset++) {
      const id = order[(currentIndex + offset) % order.length];
      if (this.mags[id] > 0) {
        this.startWeaponSwitch(id);
        return;
      }
    }
    for (let offset = 1; offset < order.length; offset++) {
      const id = order[(currentIndex + offset) % order.length];
      if (this.reserveAmmo[id] > 0) {
        this.startWeaponSwitch(id);
        return;
      }
    }
  }

  private currentSpreadRadians(forceScoped = false): number {
    const def = WEAPONS[this.activeWeapon];
    const speed = Math.hypot(this.velX, this.velZ);
    let hip: number;
    if (!this.onGround) hip = def.spreadJumping;
    else if (speed > 0.5) hip = def.spreadMoving * (this.sprintAmount > 0.5 ? 1.18 : 1);
    else hip = def.spreadStanding;
    hip += this.bloom;
    if (this.scoped || forceScoped) {
      const ads = !this.onGround
        ? def.scopedMovingSpread * 2.2 + this.bloom
        : (speed > 0.35 ? def.scopedMovingSpread : def.scopedSpread) + this.bloom;
      // The HMG is wildly inaccurate until it has finished raising; other guns keep instant ADS accuracy.
      if (!forceScoped && ADS_RAISE_SPREAD_WEAPONS.includes(this.activeWeaponType)) {
        return adsRaiseSpread(hip, ads, this.adsProgress);
      }
      return ads;
    }
    return hip * HIP_SPREAD_MULTIPLIER;
  }

  private spreadPx(): number {
    const spread = this.currentSpreadRadians();
    const def = WEAPONS[this.activeWeapon];
    const halfFov = (this.camera.fov * Math.PI) / 360;
    const height = this.renderer.domElement.clientHeight || 900;
    const px = (Math.tan(spread) / Math.tan(halfFov)) * (height / 2) + def.crosshairMinPx;
    return Math.max(def.crosshairMinPx, Math.min(80, px));
  }

  private firePlayerWeapon(forceScoped = false): void {
    const def = WEAPONS[this.activeWeapon];
    const baseDamage = def.damage;
    const headMult = def.headMult;
    const now = this.time;
    const origin = this.camera.position.clone();
    const baseDir = new THREE.Vector3();
    this.camera.getWorldDirection(baseDir);
    const spread = this.currentSpreadRadians(forceScoped);
    const dir = spreadDirection(baseDir, spread);

    this.mags[this.activeWeapon] -= 1;
    const lastRifleRound = def.weaponType === 'rifle' && this.mags[this.activeWeapon] === 0;
    this.shotsFired++;
    this.nextPlayerFireAt = now + def.fireInterval;
    this.bloom = Math.min(def.maxBloom, this.bloom + def.bloomPerShot);

    const scopedRecoil = this.scoped || forceScoped ? 0.82 : 1;
    this.recoilPitch += def.recoilPitch * scopedRecoil;
    this.recoilYaw += (Math.random() * 2 - 1) * def.recoilYaw;
    if (this.activeWeaponType === 'sniper') {
      // A bolt-action sniper gives a bigger visual shove.
      this.recoilPitch += 0.016;
    }

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const muzzle = origin
      .clone()
      .addScaledVector(baseDir, 1.05)
      .addScaledVector(right, this.scoped ? 0.04 : 0.16)
      .addScaledVector(up, this.scoped ? -0.05 : -0.12);

    let result: ShotResult;
    if (this.zombie) {
      const pellets = Math.max(1, def.pellets ?? 1);
      let hitCharacter = false;
      let kill = false;
      let headshot = false;
      let endPoint = origin.clone().addScaledVector(baseDir, def.range);
      const pelletSpread = spread * (def.pelletSpreadMult ?? 1);
      for (let i = 0; i < pellets; i++) {
        const shotDir = i === 0 ? dir : spreadDirection(baseDir, pelletSpread);
        const shot = this.zombie.resolvePlayerShot(origin, shotDir, def.range, baseDamage, headMult, this.activeWeapon);
        if (shot.hit) hitCharacter = true;
        if (shot.kill) kill = true;
        headshot = headshot || shot.headshot;
        if (i === 0 || shot.hit) endPoint = shot.endPoint;
      }
      result = { hitCharacter, kill, headshot, endPoint };
    } else {
      const pellets = Math.max(1, def.pellets ?? 1);
      if (pellets <= 1) {
        result = this.resolveBallistic(
          this.player,
          origin,
          dir,
          def.range,
          baseDamage,
          headMult,
          this.activeWeapon,
        );
      } else {
        let hitCharacter = false;
        let damagedHit = false;
        let kill = false;
        let headshot = false;
        let endPoint = origin.clone().addScaledVector(baseDir, def.range);
        const pelletSpread = spread * (def.pelletSpreadMult ?? 1);
        for (let i = 0; i < pellets; i++) {
          if (!this.matchRunning || this.phase !== 'playing') break;
          const shotDir = i === 0 ? dir : spreadDirection(baseDir, pelletSpread);
          const shot = this.resolveBallistic(
            this.player,
            origin,
            shotDir,
            def.range,
            baseDamage,
            headMult,
            this.activeWeapon,
            false,
          );
          if (shot.hitCharacter) {
            hitCharacter = true;
            if (!shot.immune) damagedHit = true;
          }
          if (shot.kill) kill = true;
          headshot = headshot || shot.headshot;
          if (i === 0 || shot.hitCharacter) endPoint = shot.endPoint;
        }
        if (damagedHit) this.shotsHit += 1;
        result = { hitCharacter, kill, headshot, endPoint };
      }
    }

    const isSniper = this.activeWeaponType === 'sniper';
    this.effects.spawnBulletStreak(
      muzzle,
      result.endPoint,
      isSniper ? '#ffffff' : '#fff0b3',
      isSniper ? 0.024 : 0.016,
      isSniper ? 230 : 175,
      isSniper ? 9.5 : 4.6,
    );
    if (isSniper) {
      this.effects.spawnTracer(muzzle, result.endPoint, '#d8f4ff', 0.012, 0.22);
    }
    this.effects.spawnMuzzleSparks(muzzle, dir, right, up, isSniper);
    const isADS = isSniper ? this.scoped : this.scoped || this.adsProgress > 0.35;
    this.viewModel.fire(this.activeWeapon, 1, isADS);
    this.audio.shot(this.activeWeapon);
    if (lastRifleRound) this.audio.clipPing();
    this.haptics.shot(this.activeWeapon);
    if (this.mags[this.activeWeapon] <= 0) {
      this.handleEmptyMagazine();
    }
  }

  private updateActiveCamera(dt: number): void {
    const baseFov = this.settings.fov + this.sprintAmount * 4.5;
    if (this.respawnDropT < 1) {
      this.respawnDropT = Math.min(1, this.respawnDropT + dt / Game.RESPAWN_DROP_DURATION);
      const t = this.respawnDropT;
      // Phase 1 (0..0.72): descend from 10m overhead to eye height with an ease-out drop.
      const dropU = clamp(t / 0.72, 0, 1);
      const dropEase = 1 - Math.pow(1 - dropU, 3);
      const heightOffset = Game.RESPAWN_DROP_HEIGHT * (1 - dropEase);
      // Slight backward sweep so the player sees the spawn zone rush beneath them.
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const backOffset = 2.2 * (1 - dropEase);
      // Phase 2 (0.48..1.0): pitch up smoothly from looking down (-75 deg) to horizontal first-person.
      const tiltU = clamp((t - 0.48) / 0.52, 0, 1);
      const tiltEase = tiltU * tiltU * (3 - 2 * tiltU);
      const dropPitch = THREE.MathUtils.lerp(-1.32, this.pitch, tiltEase);
      this.camera.position.set(
        this.player.x - fwdX * backOffset,
        this.player.y + this.eyeHeight + heightOffset,
        this.player.z - fwdZ * backOffset,
      );
      this.camera.rotation.set(dropPitch, this.yaw, 0, 'YXZ');
      this.camera.fov = baseFov + 14 * (1 - dropEase);
      this.camera.updateProjectionMatrix();
      return;
    }

    const sprintBoost = this.sprintAmount * (1 - this.adsProgress);
    const bobY = Math.sin(this.bobPhase * 2) * (0.027 + 0.031 * sprintBoost) * this.moveBob;
    const bobX = Math.cos(this.bobPhase) * (0.009 + 0.022 * sprintBoost) * this.moveBob;
    const bobRoll = Math.sin(this.bobPhase) * (0.008 + 0.016 * sprintBoost) * this.moveBob;
    const bobPitch = Math.cos(this.bobPhase * 2) * (0.006 + 0.0085 * sprintBoost) * this.moveBob;
    const speed = Math.hypot(this.velX, this.velZ);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const strafe = this.velX * rightX + this.velZ * rightZ;
    const strafeRoll = clamp(-strafe * 0.0028, -0.02, 0.02);
    // ADS magnification boosted +20% (FOV / 1.2) across iron sights, optics, and sniper scope.
    const rawAdsFov = this.activeWeaponType === 'sniper'
      ? WEAPONS[this.activeWeapon].scopeFov
      : baseFov * (WEAPONS[this.activeWeapon].scopeFov / 90);
    const adsFov = rawAdsFov / 1.2;
    const targetFov = this.scoped ? adsFov : baseFov;
    // Fin Funnel lightsaber firing: intense high-frequency multi-axis trauma shake (decays when beams stop).
    const sk = this.attackerShake * this.attackerShake;
    const shakePitch = sk * (Math.sin(this.time * 71) * 0.6 + Math.sin(this.time * 113) * 0.4) * 0.028;
    const shakeYaw = sk * (Math.cos(this.time * 83) * 0.6 + Math.sin(this.time * 127) * 0.4) * 0.024;
    const shakeRoll = sk * Math.sin(this.time * 97) * 0.032;
    this.camera.position.set(
      this.player.x + rightX * bobX,
      this.player.y + this.eyeHeight + bobY - this.landKick + sk * Math.sin(this.time * 89) * 0.035,
      this.player.z + rightZ * bobX,
    );
    this.camera.rotation.set(
      this.pitch + this.recoilPitch + this.hitPunchPitch + bobPitch + shakePitch,
      this.yaw + this.recoilYaw + this.hitPunchYaw + shakeYaw,
      bobRoll + strafeRoll + this.landKick * 0.3 + this.hitPunchRoll + shakeRoll,
      'YXZ',
    );
    if (this.activeWeaponType === 'lmg' || this.activeWeaponType === 'sniper') {
      // HMG and sniper zoom follow the aim blend; the sniper scope overlay waits for full ADS.
      const aim = clamp(this.adsProgress, 0, 1);
      this.camera.fov = baseFov + (adsFov - baseFov) * aim;
    } else {
      this.camera.fov = damp(this.camera.fov, targetFov, 14, dt);
    }
    this.camera.updateProjectionMatrix();
    void speed;
  }

  private updateDeathCamera(dt: number): void {
    this.deathT = Math.min(1, this.deathT + dt * 2.4);
    const killer = !this.zombie ? this.playerKiller : null;
    if (killer) {
      const fwdX = -Math.sin(killer.yaw);
      const fwdZ = -Math.cos(killer.yaw);
      const rightX = Math.cos(killer.yaw);
      const rightZ = -Math.sin(killer.yaw);
      // Death camera now faces the killer from the front instead of trailing behind them.
      const desired = new THREE.Vector3(
        killer.x + fwdX * 3.7 + rightX * 0.65,
        killer.y + 2.0,
        killer.z + fwdZ * 3.7 + rightZ * 0.65,
      );

      // Keep the front-facing camera out of walls in front of the killer.
      const rayOrigin = new THREE.Vector3(killer.x, killer.y + 1.45, killer.z);
      const toCamera = desired.clone().sub(rayOrigin);
      const distance = toCamera.length();
      if (distance > 0.001) {
        toCamera.multiplyScalar(1 / distance);
        const hit = this.world.raycast(rayOrigin, toCamera, distance);
        if (hit) {
          // Never place the camera beyond a wall even when the killer is backed right against it.
          const safe = Math.min(distance, Math.max(0.12, hit.distance - 0.2));
          desired.copy(rayOrigin).addScaledVector(toCamera, safe);
        }
      }
      desired.y = Math.max(desired.y, this.world.groundHeight(desired.x, desired.z) + 0.4);

      // Ease toward the killer, but cut straight there if a wall blocks the path.
      const gap = desired.clone().sub(this.camera.position);
      const gapDistance = gap.length();
      if (gapDistance > 0.25) {
        gap.multiplyScalar(1 / gapDistance);
        const blocked = this.world.raycast(this.camera.position, gap, gapDistance - 0.2);
        if (blocked) this.camera.position.copy(desired);
        else this.camera.position.lerp(desired, 1 - Math.exp(-9 * dt));
      } else {
        this.camera.position.copy(desired);
      }

      // Frame the killer's front/upper body face-on.
      const lookTarget = new THREE.Vector3(
        killer.x + rightX * 0.1,
        killer.y + 1.3,
        killer.z + rightZ * 0.1,
      );
      const targetQuat = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(this.camera.position, lookTarget, new THREE.Vector3(0, 1, 0)),
      );
      this.camera.quaternion.slerp(targetQuat, 1 - Math.exp(-12 * dt));
      this.camera.fov = damp(this.camera.fov, this.settings.fov, 8, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Self-kill, Zombie, or an unresolved killer: fall back to the body camera.
    const e = 1 - Math.pow(1 - this.deathT, 3);
    this.camera.position.set(this.player.x, this.player.y + this.eyeHeight - 0.85 * e, this.player.z);
    this.camera.rotation.set(this.pitch * (1 - 0.4 * e) + 0.06 * e, this.yaw, 0.3 * e, 'YXZ');
    this.camera.fov = damp(this.camera.fov, this.settings.fov, 8, dt);
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------------------
  // Shooting resolution, damage, kills
  // ---------------------------------------------------------------------------

  fireBotShot(bot: Bot, target: Combatant): void {
    if (this.phase !== 'playing' || !this.matchRunning) return;
    if (!target.alive) return;
    const eye = new THREE.Vector3(bot.x, bot.y + 1.56, bot.z);
    const targetPoint = new THREE.Vector3(
      target.x,
      target.y + 1.1 + (Math.random() - 0.5) * 0.16,
      target.z,
    );
    const baseDir = targetPoint.sub(eye).normalize();
    // Bots are most dangerous inside their weapon's intended range. Outside it, their cone opens up.
    const targetDistance = Math.hypot(target.x - bot.x, target.z - bot.z);
    const distanceError =
      bot.weaponId === 'sniper'
        ? clamp(targetDistance / 40, 0.45, 0.95)
        : clamp(targetDistance / bot.def.botRangeMax, 0.62, 1.9);
    const spread =
      bot.def.botAimErrorDeg *
      DEG2RAD *
      this.difficultyDef.aimErrorMult *
      distanceError *
      bot.getSuppressionPenalty();
    const dir = spreadDirection(baseDir, Math.max(0.002, spread));
    const muzzle = bot.getMuzzlePosition();
    const botBaseDamage = bot.def.damage;
    const result = this.resolveBallistic(
      bot,
      eye,
      dir,
      bot.def.range,
      botBaseDamage,
      bot.def.headMult,
      bot.weaponId,
    );
    const hitPlayer =
      result.hitCharacter &&
      Math.hypot(
        result.endPoint.x - this.player.x,
        result.endPoint.y - (this.player.y + 1.1),
        result.endPoint.z - this.player.z,
      ) < 1.0;
    if (this.player.alive && !hitPlayer) {
      const px = this.player.x - eye.x;
      const py = this.player.y + this.eyeHeight - eye.y;
      const pz = this.player.z - eye.z;
      const along = px * dir.x + py * dir.y + pz * dir.z;
      const endDist = Math.hypot(
        result.endPoint.x - eye.x,
        result.endPoint.y - eye.y,
        result.endPoint.z - eye.z,
      );
      if (along > 1 && along < endDist) {
        const cx = eye.x + dir.x * along;
        const cy = eye.y + dir.y * along;
        const cz = eye.z + dir.z * along;
        const miss = Math.hypot(
          this.player.x - cx,
          this.player.y + this.eyeHeight - cy,
          this.player.z - cz,
        );
        if (miss > 0.35 && miss < 2.8) this.audio.whiz({ x: cx, y: cy, z: cz });
      }
    }
    this.effects.spawnTracer(
      muzzle,
      result.endPoint,
      bot.team === 'blue' ? '#bfe8ff' : '#ffbe7a',
      bot.weaponId === 'sniper' ? 0.014 : 0.011,
      0.075,
    );
    this.effects.spawnMuzzleFlash(muzzle, bot.weaponId === 'sniper' ? 0.58 : bot.weaponId === 'smg' ? 0.33 : 0.28);
    this.audio.shot(bot.weaponId, { x: bot.x, y: bot.y + 1.1, z: bot.z });
  }

  private buildCharacterBox(actor: Combatant): CharacterBox {
    return {
      id: actor.id,
      feetX: actor.x,
      feetY: actor.y,
      feetZ: actor.z,
      headshotHeight: 0,
      bodyHalfWidth: BOT_BODY_RADIUS,
      bodyTop: BOT_BODY_UPPER,
      bodyBottom: BOT_BODY_LOWER,
      headRadius: BOT_HEAD_RADIUS,
      headOffsetY: BOT_HEAD_CENTER_HEIGHT,
    };
  }

  /** TDM spawn protection (player + bots): hits are absorbed but deal no damage. */
  private isProtected(actor: Combatant): boolean {
    if (actor.isPlayer) return this.settings.godMode || this.time < this.playerProtectionUntil;
    if (actor instanceof Bot) return this.time < actor.protectedUntil;
    return false;
  }

  private impactSurface(kind: string, x: number, z: number): SoundSurface {
    if (kind === 'ice' || kind === 'pillar') return 'ice';
    if (kind === 'crate') return 'wood';
    if (kind === 'snow') return 'snow';
    return this.world.surfaceAt(x, z);
  }

  private getVitals(actor: Combatant): VitalsSystem {
    return actor.isPlayer ? this.playerVitals : (actor as Bot).vitals;
  }

  /** Applies damage through the actor's shield-first vitals pool. */
  private applyDamageTo(actor: Combatant, amount: number): VitalsDamageResult {
    return this.getVitals(actor).applyDamage(amount);
  }

  private resolveBallistic(
    shooter: Combatant,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDistance: number,
    baseDamage: number,
    headMult: number,
    weaponId: WeaponId,
    countHitStat = true,
  ): ShotResult {
    type ActorHit = { hit: ReturnType<typeof rayCharacter> & object; actor: Combatant };
    const candidates: ActorHit[] = [];
    const combatants = this.getCombatants();
    for (const actor of combatants) {
      // Friendly combatants never take damage and never block the shot.
      if (!actor.alive || actor.id === shooter.id || actor.team === shooter.team) continue;
      const hit = rayCharacter(origin, dir, this.buildCharacterBox(actor), maxDistance);
      if (!hit) continue;
      candidates.push({ hit, actor });
    }
    candidates.sort((a, b) => a.hit.distance - b.hit.distance);

    const worldHit = this.world.raycast(origin, dir, maxDistance);
    const worldDist = worldHit ? worldHit.distance : Infinity;
    const valid = candidates
      .filter(({ hit }) => hit.distance < worldDist - 0.01)
      .slice(0, WEAPONS[weaponId].weaponType === 'sniper' ? MAX_PENETRATION_TARGETS : 1);

    if (valid.length > 0) {
      const def = WEAPONS[weaponId];
      let anyKill = false;
      let anyHeadshot = false;
      let anyDamaged = false;
      let anyImmune = false;
      let lastPoint = valid[valid.length - 1].hit.point;
      for (let i = 0; i < valid.length; i++) {
        const { actor, hit } = valid[i];
        const headshot = hit.headshot;
        const zoneMult = headshot ? headMult : hit.limb ? (def.limbMult ?? 1) : 1;
        anyHeadshot = anyHeadshot || headshot;
        lastPoint = hit.point;
        const damage =
          baseDamage *
          zoneMult *
          damageFalloffAt(hit.distance, def) *
          penetrationDamageMult(i);
        const applied = this.applyCharacterHit(shooter, actor, hit, damage, headshot, weaponId, dir);
        anyKill = anyKill || applied.kill;
        anyDamaged = anyDamaged || applied.damaged;
        anyImmune = anyImmune || applied.immune;
      }
      if (shooter.isPlayer && countHitStat && anyDamaged) this.shotsHit++;
      if (WEAPONS[weaponId].weaponType === 'sniper' && worldHit) {
        this.effects.spawnWorldImpact(worldHit.kind, worldHit.point, worldHit.normal, this.effects.gore);
        this.audio.worldImpact(
          this.impactSurface(worldHit.kind, worldHit.point.x, worldHit.point.z),
          worldHit.point,
        );
      }
      const endPoint = WEAPONS[weaponId].weaponType === 'sniper' && worldHit ? worldHit.point : lastPoint;
      return {
        hitCharacter: true,
        kill: anyKill,
        headshot: anyHeadshot,
        endPoint,
        immune: !anyDamaged && anyImmune,
      };
    }

    if (worldHit) {
      this.effects.spawnWorldImpact(worldHit.kind, worldHit.point, worldHit.normal, this.effects.gore);
      this.audio.worldImpact(
        this.impactSurface(worldHit.kind, worldHit.point.x, worldHit.point.z),
        worldHit.point,
      );
      return { hitCharacter: false, kill: false, headshot: false, endPoint: worldHit.point };
    }

    return {
      hitCharacter: false,
      kill: false,
      headshot: false,
      endPoint: origin.clone().addScaledVector(dir, maxDistance),
    };
  }

  /** Applies one resolved character hit (shared by hitscan bullets and sniper penetration). */
  private applyCharacterHit(
    shooter: Combatant,
    actor: Combatant,
    hit: { headshot: boolean; point: THREE.Vector3; distance: number },
    damage: number,
    headshot: boolean,
    weaponId: WeaponId,
    dir: THREE.Vector3,
  ): { kill: boolean; immune: boolean; damaged: boolean } {
    if (this.isProtected(actor)) {
      // Spawn protection absorbs the shot without damage or blood effects.
      if (actor instanceof Bot) actor.flashProtected();
      if (shooter.isPlayer) {
        this.audio.immune();
        this.store.emit({ type: 'immune' });
      }
      return { kill: false, immune: true, damaged: false };
    }
    const finalDamage = damage;
    const result = this.applyDamageTo(actor, finalDamage);
    const lethal = result.lethal;
    const gore = this.effects.gore;
    if (result.healthDamage > 0) {
      this.effects.spawnBloodBurst(hit.point, dir, lethal, headshot, gore);
      if (gore && !lethal && Math.random() < (headshot ? 0.45 : 0.18)) {
        const sx = actor.x + (Math.random() - 0.5) * 0.9;
        const sz = actor.z + (Math.random() - 0.5) * 0.9;
        this.effects.spawnBloodPool(sx, this.world.groundHeight(sx, sz), sz, 0.45 + Math.random() * 0.45, true);
      }
    }
    if (shooter.isPlayer) this.playerDamage += finalDamage;
    if (lethal) {
      if (actor.isPlayer) {
        this.audio.playerHit(true);
        this.haptics.damage(true);
        this.store.emit({
          type: 'player-hit',
          damage: finalDamage,
          health: 0,
          shield: 0,
          lethal: true,
          fromX: shooter.x,
          fromZ: shooter.z,
          cause: 'bullet',
          attackerId: shooter.id,
          attackerName: shooter.name,
          shieldOnly: false,
        });
      }
      this.registerKill(shooter, actor, weaponId, headshot, dir, hit.point);
      return { kill: true, immune: false, damaged: true };
    }
    if (actor.isPlayer) {
      this.audio.playerHit(false);
      this.haptics.damage(false);
      this.store.emit({
        type: 'player-hit',
        damage: finalDamage,
        health: this.playerVitals.health,
        shield: this.playerVitals.shield,
        lethal: false,
        fromX: shooter.x,
        fromZ: shooter.z,
        cause: 'bullet',
        attackerId: shooter.id,
        attackerName: shooter.name,
        shieldOnly: result.healthDamage === 0 && result.shieldDamage > 0,
      });
      const shieldOnly = result.healthDamage === 0 && result.shieldDamage > 0;
      this.applyPlayerHitFlinch(finalDamage, shooter.x, shooter.z, shieldOnly);
    } else {
      const botActor = actor as Bot;
      if (result.healthDamage === 0 && result.shieldDamage > 0) {
        botActor.shieldHit(dir);
      } else {
        botActor.flinch(headshot, dir);
      }
    }
    if (shooter.isPlayer) {
      const shieldOnlyHit = result.healthDamage === 0 && result.shieldDamage > 0;
      if (shieldOnlyHit) this.audio.shieldHit();
      this.audio.hitmarker(headshot ? 'headshot' : 'hit');
      this.haptics.hit(headshot, false);
      this.store.emit({ type: 'hitmarker', kill: false, headshot, shield: shieldOnlyHit });
    }
    return { kill: false, immune: false, damaged: true };
  }

  private registerKill(
    killer: Combatant,
    victim: Combatant,
    weaponId: KillCause,
    headshot: boolean,
    dir: THREE.Vector3,
    hitPoint: THREE.Vector3,
  ): void {
    if (!this.matchRunning) return;
    if (!killer) return;
    const selfKill = killer.id === victim.id;
    if (!selfKill && killer.team === victim.team) return;
    void hitPoint;

    this.bumpStat(victim.id, 'deaths');
    if (!selfKill) {
      this.score[killer.team] += 1;
      this.bumpStat(killer.id, 'kills');
      if (killer.isPlayer && headshot) this.playerHeadshotKills++;
    }

    this.feedId++;
    const entry: FeedEntry = {
      id: this.feedId,
      killer: selfKill && victim.isPlayer ? 'YOURSELF' : killer.name,
      killerTeam: killer.team,
      victim: victim.name,
      victimTeam: victim.team,
      weaponId,
      headshot,
      playerKill: killer.isPlayer && !selfKill,
      playerDeath: victim.isPlayer,
    };
    this.feed.push(entry);
    if (this.feed.length > 6) this.feed.shift();

    if (!selfKill && !this.firstBlood) {
      this.firstBlood = true;
      this.store.emit({
        type: 'banner',
        text: 'FIRST BLOOD',
        sub: `${killer.name} draws first blood`,
        tone: killer.isPlayer ? 'info' : 'danger',
        duration: 1700,
      });
    }

    if (!selfKill && killer.isPlayer) {
      // Battlefield-style multi-kill score: every kill in the streak adds to the cumulative total.
      const nextStreak = applyKillToStreak(
        {
          streak: this.playerKillStreak,
          points: this.playerKillStreakPoints,
          lastKillAt: this.playerLastKillAt,
        },
        this.time,
        headshot,
      );
      this.playerKillStreak = nextStreak.streak;
      this.playerKillStreakPoints = nextStreak.points;
      this.playerLastKillAt = nextStreak.lastKillAt;
      if (!this.zombie && weaponId !== 'killstreak') {
        this.killstreakLifeStreak += 1;
        if (this.killstreakCharge < 100) {
          this.killstreakCharge = Math.min(
            100,
            this.killstreakCharge + killstreakChargeGain(this.killstreakLifeStreak),
          );
          if (this.killstreakCharge >= 100) {
            this.store.emit({
              type: 'banner',
              text: 'KILLSTREAK READY',
              sub: 'PRESS 4 TO DEPLOY',
              tone: 'info',
              duration: 1900,
            });
          }
        }
      }
      const points = nextStreak.points;
      const streakLabel =
        this.playerKillStreak === 2
          ? 'DOUBLE KILL'
          : this.playerKillStreak === 3
            ? 'TRIPLE KILL'
            : this.playerKillStreak === 4
              ? 'QUAD KILL'
              : this.playerKillStreak >= 5
                ? 'UNSTOPPABLE'
                : headshot
                  ? 'HEADSHOT'
                  : 'KILL';
      this.audio.hitmarker('kill');
      this.haptics.hit(headshot, true);
      this.store.emit({ type: 'hitmarker', kill: true, headshot });
      this.store.emit({
        type: 'kill-popup',
        text: `${streakLabel} +${points}`,
        headshot,
        kill: true,
        streak: this.playerKillStreak,
      });
    }

    // Record active firefight hotspot so TDM respawns avoid spawning into ongoing combat.
    this.recentTdmCombat.push({ x: victim.x, z: victim.z, at: this.time });
    if (this.recentTdmCombat.length > 32) this.recentTdmCombat.shift();

    if (victim.isPlayer) {
      this.playerKillStreak = 0;
      this.playerKillStreakPoints = 0;
      this.playerLastKillAt = -10;
      // Preserve a full (100%) ready charge across death; reset partial charge & life streak.
      this.killstreakLifeStreak = 0;
      if (this.killstreakCharge < 100) this.killstreakCharge = 0;
      // Never cancel already-deployed airstrikes, cruise missile, or fired rockets on death.
      if (this.killstreakActive === 'laser') this.stowLaserDesignator();
      this.player.alive = false;
      this.playerRespawnAt = this.time + RESPAWN_TIME;
      this.playerKillerName = selfKill ? 'YOURSELF' : killer.name;
      this.playerKillerWeapon = weaponId;
      this.playerKillerHeadshot = headshot;
      this.playerKiller = selfKill || !(killer instanceof Bot) ? null : killer;
      this.flashWhiteUntil = 0;
      this.flashFadeEnd = 0;
      this.flashFadeDuration = 0;
      this.reloading = false;
      this.weaponSwitch = null;
      this.switchLower = 0;
      this.scoped = false;
      this.adsProgress = 0;
      this.deathT = 0;
      this.velX = 0;
      this.velZ = 0;
      this.landKick = 0;
      this.setScoped(false);
      // Free the cursor on the death screen so CHANGE CLASS / RESPAWN NOW are clickable.
      if (!this.touchMode) {
        this.hadPointerLock = false;
        this.pointerLocked = false;
        this.releasePointerLock();
      }
      if (this.effects.gore) {
        this.effects.spawnBloodPool(
          this.player.x,
          this.world.groundHeight(this.player.x, this.player.z),
          this.player.z,
          headshot ? 2.1 : 1.7,
          true,
        );
      }
    } else {
      const bot = victim as Bot;
      bot.die({ x: dir.x, z: dir.z });
      if (this.effects.gore) {
        this.effects.spawnBloodPool(
          victim.x,
          this.world.groundHeight(victim.x, victim.z),
          victim.z,
          (headshot ? 2.0 : 1.55) + Math.random() * 0.35,
          true,
        );
      }
    }

    if (this.score.blue >= this.matchConfig.scoreLimit || this.score.red >= this.matchConfig.scoreLimit) {
      this.endMatch('score');
    }
  }

  private setScoped(value: boolean): void {
    this.scoped = value;
    if (!value) this.adsProgress = 0;
  }

  private separateActors(): void {
    const aliveBots = this.bots.filter((b) => b.alive);
    const world = this.world;
    // Bot-to-bot personal space.
    for (let i = 0; i < aliveBots.length; i++) {
      for (let j = i + 1; j < aliveBots.length; j++) {
        const a = aliveBots[i];
        const b = aliveBots[j];
        if (Math.abs(a.y - b.y) >= 1.0) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let dist = Math.hypot(dx, dz);
        if (dist >= 0.95) continue;
        if (dist < 1e-4) {
          dx = 1;
          dz = 0;
          dist = 1;
        }
        const push = (0.95 - dist) * 0.5;
        const nx = (dx / dist) * push;
        const nz = (dz / dist) * push;
        const ra = world.collideMove(a.x - nx, a.z - nz, 0.38, a.y);
        const rb = world.collideMove(b.x + nx, b.z + nz, 0.38, b.y);
        if (Math.abs(world.groundHeight(ra.x, ra.z, a.y) - a.y) < 0.34) {
          a.x = ra.x;
          a.z = ra.z;
          a.rig.root.position.set(a.x, a.y, a.z);
        }
        if (Math.abs(world.groundHeight(rb.x, rb.z, b.y) - b.y) < 0.34) {
          b.x = rb.x;
          b.z = rb.z;
          b.rig.root.position.set(b.x, b.y, b.z);
        }
      }
    }
    // Don't let bodies stand inside the player.
    if (this.player.alive) {
      for (const bot of aliveBots) {
        if (Math.abs(bot.y - this.player.y) >= 1.0) continue;
        let dx = bot.x - this.player.x;
        let dz = bot.z - this.player.z;
        let dist = Math.hypot(dx, dz);
        if (dist >= 1.05) continue;
        if (dist < 1e-4) {
          dx = 1;
          dz = 0;
          dist = 1;
        }
        const push = 1.08 - dist;
        const nx = bot.x + (dx / dist) * push;
        const nz = bot.z + (dz / dist) * push;
        const r = world.collideMove(nx, nz, 0.38, bot.y);
        if (Math.abs(world.groundHeight(r.x, r.z, bot.y) - bot.y) < 0.34) {
          bot.x = r.x;
          bot.z = r.z;
          bot.rig.root.position.set(bot.x, bot.y, bot.z);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // UI snapshots
  // ---------------------------------------------------------------------------

  private publishIfDue(): void {
    const now = performance.now();
    if (now - this.lastPublish >= 48) {
      this.publishNow();
    }
  }

  private publishNow(): void {
    this.lastPublish = performance.now();
    const def = WEAPONS[this.activeWeapon];
    const reloadProgress = this.reloading
      ? clamp((this.time - this.reloadStart) / Math.max(0.001, this.reloadEnd - this.reloadStart), 0, 1)
      : 0;
    const radar = [];
    if (this.player.alive) {
      radar.push({
        id: this.player.id,
        team: this.player.team,
        isPlayer: true,
        x: this.player.x,
        z: this.player.z,
        yaw: this.yaw,
      });
    }
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      // Enemy radar blips appear only while a Recon mark is active; teammates always show.
      if (bot.team !== this.player.team && !this.marks.has(bot.id)) continue;
      radar.push({
        id: bot.id,
        team: bot.team,
        isPlayer: false,
        x: bot.x,
        z: bot.z,
        yaw: bot.yaw,
      });
    }
    const classDef = TDM_CLASSES[this.classId];
    const pveMode = !!this.zombie;
    const whiteRemaining = pveMode ? 0 : Math.max(0, this.flashWhiteUntil - this.time);
    const fadeRemaining = pveMode ? 0 : Math.max(0, this.flashFadeEnd - this.time);
    const flash =
      whiteRemaining > 0 || fadeRemaining > 0
        ? { whiteRemaining, fadeRemaining, fadeDuration: this.flashFadeDuration }
        : null;
    const snapshot: GameSnapshot = {
      phase: this.phase,
      mapId: this.world.mapId,
      viewYaw: this.yaw,
      pauseReason: this.pauseReason,
      blueScore: this.score.blue,
      redScore: this.score.red,
      scoreLimit: pveMode ? 0 : this.matchConfig.scoreLimit,
      timeLeft: pveMode ? 0 : this.timeLeft(),
      countdown: this.countdownRemaining,
      teamBlueSize: pveMode ? 1 : this.matchConfig.blueSize,
      teamRedSize: this.zombie ? this.zombie.aliveCount : this.matchConfig.redSize,
      player: {
        health: Math.max(0, Math.ceil(this.playerVitals.health)),
        maxHealth: this.playerVitals.maxHealth,
        shield: Math.max(0, Math.ceil(this.playerVitals.shield)),
        maxShield: this.playerVitals.maxShield,
        danger: this.playerVitals.danger,
        alive: this.player.alive,
        respawnIn: this.player.alive ? 0 : Math.max(0, this.playerRespawnAt - this.time),
        killerName: this.playerKillerName,
        killerWeapon: this.playerKillerWeapon,
        killerHeadshot: this.playerKillerHeadshot,
        weaponId: this.activeWeapon,
        ammo: this.mags[this.activeWeapon],
        magSize: def.magSize,
        reserveAmmo: this.reserveAmmo[this.activeWeapon],
        reloading: this.reloading,
        reloadProgress,
        adsProgress: this.adsProgress,
        scoped: this.scoped,
        spreadPx: this.spreadPx(),
        switching: this.weaponSwitch !== null,
        classId: this.classId,
        pendingClassId: this.pendingClassId,
        throwableId: pveMode ? null : classDef.throwableId,
        throwableCount: pveMode ? 0 : this.throwableCount,
        throwableMax: pveMode ? 0 : classDef.throwableCount,
        skillId: pveMode ? null : classDef.skillId,
        skillCooldown: pveMode ? 0 : Math.max(0, this.skillReadyAt - this.time),
        skillCooldownTotal: pveMode ? 0 : classDef.skillCooldown,
        killstreakId: pveMode ? null : this.killstreakId,
        killstreakCharge: pveMode
          ? 0
          : this.settings.unlimitedKillstreak
            ? 100
            : Math.round(this.killstreakCharge),
        killstreakReady:
          !pveMode && (this.settings.unlimitedKillstreak || this.killstreakCharge >= 100),
        killstreakStreak: pveMode ? 0 : this.killstreakLifeStreak,
        killstreakActive: pveMode ? null : this.killstreakActive,
        killstreakCountdown:
          this.cruiseMissile ? Math.max(0, this.cruiseMissile.duration - (this.time - this.cruiseMissile.startTime)) : undefined,
        killstreakSteerable:
          this.cruiseMissile ? this.time - this.cruiseMissile.startTime >= 1 : undefined,
        killstreakLaserLocked:
          this.killstreakActive === 'laser' ? this.laserLocked : undefined,
      },
      weapons: buildWeaponSlots(this.mags, this.reserveAmmo, this.activeWeapon, this.getWeaponOrder()),
      flash,
      radar,
      feed: this.feed.slice(),
      scoreRows: pveMode ? [] : this.buildScoreRows(),
      result: this.matchResult,
      debugColliders: this.debugColliders,
      fps: this.fpsValue,
      cruiseTargets: this.cruiseMissile
        ? this.bots
            .filter((b) => b.alive && b.team !== this.player.team)
            .map((b) => {
              const p = new THREE.Vector3(b.x, b.y + 1.1, b.z).project(this.camera);
              if (p.z < -1 || p.z > 1) return null;
              const x = (p.x + 1) * 0.5;
              const y = (1 - p.y) * 0.5;
              if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) return null;
              return { id: b.id, x, y } as CruiseTargetBox;
            })
            .filter((item): item is CruiseTargetBox => item !== null)
        : undefined,
      cruiseAlt: this.cruiseMissile ? Math.round(this.cruiseMissile.alt) : undefined,
      cruiseSpeed: this.cruiseMissile ? Math.round(this.cruiseMissile.speed) : undefined,
      cruiseElapsed: this.cruiseMissile ? Math.max(0, this.time - this.cruiseMissile.startTime) : undefined,
      attackerFx: this.playerAttackerProgress(),
      zombie: this.zombie
        ? {
            stage: this.zombie.stage,
            wave: this.zombie.wave,
            remaining: this.zombie.remaining,
            alive: this.zombie.aliveCount,
            kills: this.zombie.kills,
            points: this.zombie.points,
            ownedWeapons: this.ownedWeapons.slice(),
            boss: this.zombie.bossHud,
            lastWaveBonus: this.zombie.lastWaveBonus,
          }
        : undefined,
      zombieResult: this.zombieResult ?? undefined,
    };
    this.store.setSnapshot(snapshot);
  }

  /** Optional hook for tests and debugging; returns a screenshot-safe state summary. */
  getDebugState(): {
    phase: GamePhase;
    time: number;
    blue: number;
    red: number;
    player: {
      x: number;
      y: number;
      z: number;
      health: number;
      alive: boolean;
      weapon: WeaponId;
      classId: TdmClassId;
      pendingClassId: TdmClassId;
      throwableCount: number;
      skillCooldown: number;
      flashWhite: number;
      flashFade: number;
    };
    bots: Array<{
      id: string;
      name: string;
      team: Team;
      weapon: WeaponId;
      classId: TdmClassId;
      throwableCount: number;
      blindUntil: number;
      alive: boolean;
      x: number;
      z: number;
      health: number;
    }>;
    marks: number;
    projectiles: number;
  } {
    return {
      phase: this.phase,
      time: this.time,
      blue: this.score.blue,
      red: this.score.red,
      player: {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        health: this.player.health,
        alive: this.player.alive,
        weapon: this.activeWeapon,
        classId: this.classId,
        pendingClassId: this.pendingClassId,
        throwableCount: this.throwableCount,
        skillCooldown: Math.max(0, this.skillReadyAt - this.time),
        flashWhite: Math.max(0, this.flashWhiteUntil - this.time),
        flashFade: Math.max(0, this.flashFadeEnd - this.time),
      },
      bots: this.bots.map((b) => ({
        id: b.id,
        name: b.name,
        team: b.team,
        weapon: b.weaponId,
        classId: b.classId,
        throwableCount: b.throwableCount,
        blindUntil: b.blindUntil,
        alive: b.alive,
        x: b.x,
        z: b.z,
        health: b.health,
      })),
      marks: this.marks.size,
      projectiles: this.projectiles.length,
    };
  }
}
