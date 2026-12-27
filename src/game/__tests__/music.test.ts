import { describe, expect, it } from 'vitest';
import { MUSIC_BASE_GAIN, planMusicState, type MusicSceneState } from '../music';

const scene = (patch: Partial<MusicSceneState>): MusicSceneState => ({
  ready: true,
  inBattle: false,
  inMainMenu: false,
  temporaryBattleUi: false,
  ...patch,
});

describe('background music state planner', () => {
  it('starts intro from the beginning on entering the main menu and never restarts it there', () => {
    const menu = scene({ inMainMenu: true });
    expect(planMusicState(null, menu)).toMatchObject({
      track: 'intro',
      resetIntro: true,
      restartBattle: false,
      volumeScale: 1,
    });
    expect(planMusicState(menu, menu)).toMatchObject({
      track: 'intro',
      resetIntro: false,
      volumeScale: 1,
    });
    // switching between main-menu screens (mode/deploy/settings/class picker) keeps intro playing
    expect(planMusicState(menu, scene({ inMainMenu: true })).resetIntro).toBe(false);
    expect(planMusicState(menu, scene({ inMainMenu: false })).resetIntro).toBe(false);
  });

  it('switches to battle from 0 on entering a match', () => {
    const menu = scene({ inMainMenu: true });
    const battle = scene({ inBattle: true });
    expect(planMusicState(menu, battle)).toMatchObject({
      track: 'battle',
      resetIntro: false,
      restartBattle: true,
      volumeScale: 1,
    });
    expect(planMusicState(battle, battle)).toMatchObject({
      track: 'battle',
      restartBattle: false,
      volumeScale: 1,
    });
  });

  it('keeps battle playing at half volume in pause/live class/shop overlays', () => {
    const battle = scene({ inBattle: true });
    const paused = scene({ inBattle: true, temporaryBattleUi: true });
    expect(planMusicState(battle, paused)).toEqual({
      track: 'battle',
      resetIntro: false,
      restartBattle: false,
      volumeScale: 0.5,
    });
    expect(planMusicState(paused, paused)).toEqual({
      track: 'battle',
      resetIntro: false,
      restartBattle: false,
      volumeScale: 0.5,
    });
    // resuming restores full battle volume without restarting the track
    expect(planMusicState(paused, battle)).toEqual({
      track: 'battle',
      resetIntro: false,
      restartBattle: false,
      volumeScale: 1,
    });
  });

  it('returns to intro after battle end without restarting it, unless back at main menu', () => {
    const battle = scene({ inBattle: true });
    const ended = scene({ inMainMenu: false });
    expect(planMusicState(battle, ended)).toEqual({
      track: 'intro',
      resetIntro: false,
      restartBattle: false,
      volumeScale: 1,
    });
    // play-again class menu while results/ended keeps intro continuing
    expect(planMusicState(ended, scene({ inMainMenu: false })).resetIntro).toBe(false);
    // returning to main menu (results MENU / change map / pause quit) restarts intro from 0
    const menu = scene({ inMainMenu: true });
    expect(planMusicState(ended, menu)).toMatchObject({ track: 'intro', resetIntro: true });
    expect(planMusicState(battle, menu)).toMatchObject({ track: 'intro', resetIntro: true });
    expect(planMusicState(scene({ inBattle: true, temporaryBattleUi: true }), menu)).toMatchObject({
      track: 'intro',
      resetIntro: true,
    });
  });

  it('plays nothing before the app is ready and uses a sane base music gain', () => {
    expect(planMusicState(null, scene({ ready: false, inMainMenu: true }))).toEqual({
      track: null,
      resetIntro: false,
      restartBattle: false,
      volumeScale: 0,
    });
    expect(MUSIC_BASE_GAIN).toBeGreaterThan(0);
    expect(MUSIC_BASE_GAIN).toBeLessThanOrEqual(1);
  });
});
