import introUrl from '../assets/audio/intro.mp3?url';
import battleUrl from '../assets/audio/battle.mp3?url';

export type MusicTrack = 'intro' | 'battle';

export interface MusicSceneState {
  /** The game has finished booting and the menu/match is visible. */
  ready: boolean;
  /** Match is in progress (playing countdown/gameplay or paused inside a match). */
  inBattle: boolean;
  /** Back on the main-menu screens (title/mode/deploy). */
  inMainMenu: boolean;
  /** Temporary overlay while in battle (pause, live class picker, zombie shop, wave curtain). */
  temporaryBattleUi: boolean;
}

export interface MusicPlan {
  track: MusicTrack | null;
  /** Restart intro from 0 ONLY when (re)entering the main menu. */
  resetIntro: boolean;
  /** Start battle.mp3 from 0 when a battle begins; false for pause/class overlays. */
  restartBattle: boolean;
  /** 1 normally; 0.5 while a temporary battle overlay is open (pause / class change / shop). */
  volumeScale: number;
}

/** Master music gain relative to the user's Master volume setting. */
export const MUSIC_BASE_GAIN = 0.6;

export function planMusicState(prev: MusicSceneState | null, next: MusicSceneState): MusicPlan {
  if (!next.ready) {
    return { track: null, resetIntro: false, restartBattle: false, volumeScale: 0 };
  }
  if (next.inBattle) {
    const prevInBattle = !!(prev && prev.ready && prev.inBattle);
    return {
      track: 'battle',
      resetIntro: false,
      restartBattle: !prevInBattle,
      volumeScale: next.temporaryBattleUi ? 0.5 : 1,
    };
  }
  const prevInMainMenu = !!(prev && prev.ready && prev.inMainMenu);
  const enteredMainMenu = next.inMainMenu && !prevInMainMenu;
  return {
    track: 'intro',
    resetIntro: enteredMainMenu,
    restartBattle: false,
    volumeScale: 1,
  };
}

interface TrackState {
  paused: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  readyState: number;
  loop: boolean;
}

export interface MusicDebugState {
  unlocked: boolean;
  scene: MusicSceneState | null;
  plan: MusicPlan | null;
  intro: TrackState | null;
  battle: TrackState | null;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

class MusicEngine {
  private intro: HTMLAudioElement | null = null;
  private battle: HTMLAudioElement | null = null;
  private unlocked = false;
  private masterVolume = 0.7;
  private musicVolume = MUSIC_BASE_GAIN;
  private lastScene: MusicSceneState | null = null;
  private lastPlan: MusicPlan | null = null;
  private wantedTrack: MusicTrack | null = null;

  constructor() {
    if (typeof window !== 'undefined') this.ensureAudio();
  }

  /** Create and begin fetching both tracks early so the first play is instant. */
  preload(): void {
    this.ensureAudio();
  }

  private ensureAudio(): void {
    if (this.intro || this.battle) return;
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    this.intro = this.createTrack(introUrl);
    this.battle = this.createTrack(battleUrl);
  }

  private createTrack(url: string): HTMLAudioElement {
    const audio = new Audio();
    audio.src = url;
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.addEventListener('error', () => {});
    try {
      audio.load();
    } catch {
      // ignore
    }
    return audio;
  }

  /**
   * Must be called during a user gesture so media playback is allowed by the browser.
   * Plays the currently wanted track and primes the other one (muted) so later
   * programmatic track switches stay allowed on mobile browsers.
   */
  unlock(): void {
    if (typeof window === 'undefined') return;
    this.ensureAudio();
    if (this.unlocked) return;
    this.unlocked = true;
    if (this.lastPlan) {
      this.applyPlan(this.lastPlan);
      this.primeOtherTrack(this.lastPlan.track);
    }
  }

  /**
   * Update the desired music scene from React state + master & BGM volumes. Keeps the
   * current track position across UI-state updates; only resets intro on main menu
   * re-entry and restarts battle on a new battle.
   */
  sync(scene: MusicSceneState, masterVolume: number, musicVolume = MUSIC_BASE_GAIN): void {
    this.masterVolume = clamp01(masterVolume);
    this.musicVolume = clamp01(musicVolume);
    this.ensureAudio();
    const plan = planMusicState(this.lastScene, scene);
    this.lastScene = scene;
    this.lastPlan = plan;
    this.applyPlan(plan);
  }

  setMasterVolume(masterVolume: number): void {
    this.masterVolume = clamp01(masterVolume);
    this.applyVolumes();
  }

  setMusicVolume(musicVolume: number): void {
    this.musicVolume = clamp01(musicVolume);
    this.applyVolumes();
  }

  private targetVolume(track: MusicTrack): number {
    const base = clamp01(this.masterVolume * this.musicVolume);
    if (track === 'battle' && this.lastPlan?.track === 'battle') {
      return clamp01(base * this.lastPlan.volumeScale);
    }
    return base;
  }

  private seek(audio: HTMLAudioElement, time: number): void {
    try {
      audio.currentTime = time;
    } catch {
      // metadata may not be ready yet
    }
  }

  private play(audio: HTMLAudioElement): void {
    if (!audio.paused) return;
    try {
      const result = audio.play();
      if (result && typeof result.then === 'function') result.catch(() => {});
    } catch {
      // blocked until the next user gesture
    }
  }

  private applyVolumes(): void {
    this.ensureAudio();
    if (this.intro) this.intro.volume = this.targetVolume('intro');
    if (this.battle) this.battle.volume = this.targetVolume('battle');
  }

  private applyPlan(plan: MusicPlan): void {
    this.ensureAudio();
    this.wantedTrack = plan.track;
    this.applyVolumes();
    if (!plan.track) {
      if (this.intro && !this.intro.paused) this.intro.pause();
      if (this.battle && !this.battle.paused) this.battle.pause();
      return;
    }
    if (plan.track === 'intro') {
      if (this.battle) {
        if (!this.battle.paused) this.battle.pause();
        // A finished battle restarts from the top next time; do not keep its position.
        this.seek(this.battle, 0);
      }
      if (plan.resetIntro && this.intro) this.seek(this.intro, 0);
      if (this.unlocked && this.intro) this.play(this.intro);
      return;
    }
    // battle
    if (this.intro && !this.intro.paused) this.intro.pause();
    if (plan.restartBattle && this.battle) this.seek(this.battle, 0);
    if (!plan.restartBattle && this.battle && this.battle.ended) this.seek(this.battle, 0);
    if (this.unlocked && this.battle) this.play(this.battle);
  }

  /** Silently start+pause the inactive track inside the unlock gesture to satisfy mobile autoplay rules. */
  private primeOtherTrack(active: MusicTrack | null): void {
    const other: MusicTrack | null = active === 'intro' ? 'battle' : active === 'battle' ? 'intro' : null;
    if (!other) return;
    const audio = other === 'intro' ? this.intro : this.battle;
    if (!audio || !audio.paused) return;
    const target = this.targetVolume(other);
    try {
      audio.volume = 0;
      const result = audio.play();
      const finish = () => {
        if (this.wantedTrack !== other) {
          audio.pause();
          this.seek(audio, 0);
        }
        this.applyVolumes();
      };
      if (result && typeof result.then === 'function') {
        result.then(finish).catch(() => this.applyVolumes());
      } else {
        finish();
      }
    } catch {
      this.applyVolumes();
    }
    if (target <= 0) audio.volume = 0;
  }

  getDebugState(): MusicDebugState {
    const track = (audio: HTMLAudioElement | null): TrackState | null =>
      audio
        ? {
            paused: audio.paused,
            currentTime: audio.currentTime,
            duration: Number.isFinite(audio.duration) ? audio.duration : 0,
            volume: audio.volume,
            readyState: audio.readyState,
            loop: audio.loop,
          }
        : null;
    return {
      unlocked: this.unlocked,
      scene: this.lastScene,
      plan: this.lastPlan,
      intro: track(this.intro),
      battle: track(this.battle),
    };
  }
}

export const musicEngine = new MusicEngine();
if (typeof window !== 'undefined') musicEngine.preload();
