import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_MATCH_CONFIG,
  DIFFICULTIES,
  GAME_TITLE,
  MAPS,
  SCORE_LIMIT_OPTIONS,
  TEAM_SIZE_MAX,
  TEAM_SIZE_MIN,
  TIME_LIMIT_OPTIONS,
} from '../game/config';
import type { Difficulty, GameSettings, MapId, MatchConfig } from '../game/types';
import { HowToPlay } from './HowToPlay';
import { SettingsFields } from './SettingsFields';
import { useFullscreen } from './fullscreen';
import { CrownIcon, FullscreenIcon, SkullIcon } from './icons';
import { BackIcon, CloseIcon, FlagIcon, QuestionIcon, RefreshIcon, SettingsIcon } from './uiIcons';
import { APP_VERSION } from '../version';
import { LOGO_MARK_URL } from './brand';
import { hardRefreshWithCacheClear } from './hardRefresh';

interface MainMenuProps {
  config: MatchConfig;
  settings: GameSettings;
  onConfigChange: (config: MatchConfig) => void;
  onSettingsChange: (settings: GameSettings) => void;
  onDeploy: () => void;
  touchMode: boolean;
  /** Raw touch mode used for graphics resolution presets (differs from touch UI when a gamepad is active). */
  graphicsTouchMode?: boolean;
  gamepadMode?: boolean;
  /** Opening screen; 'deploy' is used when returning from the TDM results screen. */
  initialView?: 'home' | 'deploy';
}

type MenuView = 'home' | 'mode' | 'deploy';
type MenuModal = 'settings' | 'howto' | null;
type MapTab = 'orchestration' | 'classic';

const PRESETS = [1, 3, 5, 10];
const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'normal', 'hard'];
const TDM_MAPS = MAPS.filter((m) => m.mode === 'tdm');
const TDM_ORCHESTRATION_MAPS = TDM_MAPS.filter((m) => !m.classic);
const TDM_CLASSIC_MAPS = TDM_MAPS.filter((m) => !!m.classic);
const ZOMBIE_MAPS = MAPS.filter((m) => m.mode === 'zombie');
const TITLE_LINE = 'Where crowns are forged in fire.';

export function MainMenu({
  config,
  settings,
  onConfigChange,
  onSettingsChange,
  onDeploy,
  touchMode,
  graphicsTouchMode,
  gamepadMode = false,
  initialView = 'home',
}: MainMenuProps) {
  const [view, setView] = useState<MenuView>(initialView);
  const [modal, setModal] = useState<MenuModal>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const [advanced, setAdvanced] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const fullscreen = useFullscreen();
  const activeMap = MAPS.find((m) => m.id === config.mapId) ?? MAPS[0];
  const activeMode = activeMap.mode;
  const [mapTab, setMapTab] = useState<MapTab>(activeMap.classic ? 'classic' : 'orchestration');
  const lastTdmMapRef = useRef<MapId>(activeMap.mode === 'tdm' ? activeMap.id : TDM_MAPS[0].id);
  const lastTabMapRef = useRef<Record<MapTab, MapId>>({
    orchestration: !activeMap.classic && activeMap.mode === 'tdm' ? activeMap.id : TDM_ORCHESTRATION_MAPS[0].id,
    classic: activeMap.classic ? activeMap.id : TDM_CLASSIC_MAPS[0].id,
  });

  useEffect(() => {
    if (activeMap.mode === 'tdm') {
      lastTdmMapRef.current = activeMap.id;
      const tab: MapTab = activeMap.classic ? 'classic' : 'orchestration';
      lastTabMapRef.current[tab] = activeMap.id;
      setMapTab(tab);
    }
  }, [activeMap.id, activeMap.mode, activeMap.classic]);

  useEffect(() => {
    if (!modal) return;
    const opener = document.activeElement;
    const panel = dialog.current;
    panel?.querySelector<HTMLButtonElement>('.ui-modal-close')?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && panel) {
        const targets = Array.from(panel.querySelectorAll<HTMLElement>(
          'button:enabled,input:enabled,select:enabled,[tabindex="0"]',
        )).filter((el) => el.getClientRects().length);
        const edge = event.shiftKey ? targets[0] : targets.at(-1);
        if (document.activeElement === edge || !panel.contains(document.activeElement)) {
          event.preventDefault();
          (event.shiftKey ? targets.at(-1) : targets[0])?.focus();
        }
      }
      if (event.code === 'Escape') setModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [modal]);

  const handleCacheRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await hardRefreshWithCacheClear();
    } catch {
      setRefreshing(false);
    }
  };

  const setConfig = (patch: Partial<MatchConfig>) => onConfigChange({ ...config, ...patch });
  const selectMapTab = (tab: MapTab) => {
    setMapTab(tab);
    const list = tab === 'classic' ? TDM_CLASSIC_MAPS : TDM_ORCHESTRATION_MAPS;
    if (!list.some((m) => m.id === activeMap.id)) {
      const remembered = lastTabMapRef.current[tab];
      const nextId = list.some((m) => m.id === remembered) ? remembered : list[0].id;
      setConfig({ mapId: nextId });
    }
  };
  const setTeam = (team: 'blue' | 'red', value: number) => {
    const clamped = Math.max(TEAM_SIZE_MIN, Math.min(TEAM_SIZE_MAX, value));
    if (team === 'blue') setConfig({ blueSize: clamped });
    else setConfig({ redSize: clamped });
  };
  const resetTdmOptions = () => {
    setConfig({
      difficulty: DEFAULT_MATCH_CONFIG.difficulty,
      playerTeam: DEFAULT_MATCH_CONFIG.playerTeam,
      blueSize: DEFAULT_MATCH_CONFIG.blueSize,
      redSize: DEFAULT_MATCH_CONFIG.redSize,
      scoreLimit: DEFAULT_MATCH_CONFIG.scoreLimit,
      timeLimit: DEFAULT_MATCH_CONFIG.timeLimit,
    });
  };
  const chooseMode = (mode: 'tdm' | 'zombie') => {
    setConfig({
      mapId:
        mode === 'zombie' ? ZOMBIE_MAPS[0].id : lastTdmMapRef.current,
    });
    setModal(null);
    setView('deploy');
  };

  const isZombie = activeMode === 'zombie';
  const visibleMaps = isZombie
    ? ZOMBIE_MAPS
    : mapTab === 'classic'
      ? TDM_CLASSIC_MAPS
      : TDM_ORCHESTRATION_MAPS;

  const fullscreenButton =
    fullscreen.supported && !fullscreen.isFullscreen ? (
      <button
        type="button"
        className="ui-icon-btn ui-fullscreen-btn"
        aria-label="Enter fullscreen"
        title="Fullscreen"
        onClick={() => void fullscreen.toggle()}
      >
        <FullscreenIcon size={18} />
        <span>FULLSCREEN</span>
      </button>
    ) : null;

  const settingsButton = (
    <button
      type="button"
      className="ui-icon-btn"
      aria-label="Settings"
      title="Settings"
      onClick={() => setModal('settings')}
    >
      <SettingsIcon size={18} />
    </button>
  );

  const helpButton = (
    <button
      type="button"
      className="ui-icon-btn"
      aria-label="How to play"
      title="How to play"
      onClick={() => setModal('howto')}
    >
      <QuestionIcon size={18} />
    </button>
  );

  const modalOverlay = modal ? (
    <div
      ref={dialog}
      className="ui-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={modal === 'settings' ? 'Settings' : 'How to play'}
      onClick={() => setModal(null)}
    >
      <section className="ui-modal" onClick={(event) => event.stopPropagation()}>
        <header className="ui-modal-head">
          <span className="ledger-seal" aria-hidden="true">
            {modal === 'settings' ? <SettingsIcon size={23} /> : <QuestionIcon size={23} />}
          </span>
          <h2>{modal === 'settings' ? 'Settings' : 'How to play'}</h2>
          <button type="button" className="ui-icon-btn ui-modal-close" aria-label="Close" onClick={() => setModal(null)}>
            <CloseIcon size={16} />
          </button>
        </header>
        <div className="ui-modal-body">
          {modal === 'settings' ? (
            <SettingsFields
              settings={settings}
              onChange={onSettingsChange}
              touchMode={graphicsTouchMode ?? touchMode}
            />
          ) : (
            <HowToPlay touchMode={touchMode} gamepadMode={gamepadMode} />
          )}
        </div>
      </section>
    </div>
  ) : null;

  if (view === 'mode') {
    return (
      <div className="ui-menu ui-menu--mode">
        <div className="ui-topbar">
          <button
            type="button"
            className="ui-icon-btn ui-back"
            aria-label="Back"
            title="Back"
            onClick={() => setView('home')}
          >
            <BackIcon size={20} />
          </button>
          <h1 className="ui-page-title">MODE SELECTION</h1>
          {helpButton}
        </div>

        <div className="ui-mode-grid" role="group" aria-label="Mode selection">
          <button
            type="button"
            className={'ui-mode-card ui-mode-card--tdm' + (activeMode === 'tdm' ? ' is-current' : '')}
            aria-label="TDM, Team Death Match"
            onClick={() => chooseMode('tdm')}
          >
            <img className="mode-art" src={import.meta.env.BASE_URL + 'arenas/de-castle.webp'} alt="" />
            <span className="mode-index">01　/　Teams</span>
            <span className="ui-mode-icon">
              <CrownIcon size={72} />
            </span>
            <strong className="ui-mode-title">Team Deathmatch</strong>
            <span className="ui-mode-sub">Reach the kill limit or lead when time runs out.</span>
            <span className="mode-go">Choose map　→</span>
          </button>
          <button
            type="button"
            className={'ui-mode-card ui-mode-card--zombie' + (activeMode === 'zombie' ? ' is-current' : '')}
            aria-label="Zombie, Zombie Survival Night"
            onClick={() => chooseMode('zombie')}
          >
            <img className="mode-art" src={import.meta.env.BASE_URL + 'arenas/spooky-house.webp'} alt="" />
            <span className="mode-index">02　/　Solo</span>
            <span className="ui-mode-icon">
              <SkullIcon size={72} />
            </span>
            <strong className="ui-mode-title">Zombie Survival</strong>
            <span className="ui-mode-sub">Hold the house against waves of the undead.</span>
            <span className="mode-go">Prepare defense　→</span>
          </button>
        </div>
        {modalOverlay}
      </div>
    );
  }

  if (view === 'deploy') {
    const castle = activeMap.id === 'de-castle';
    return (
      <div className="ui-menu ui-menu--deploy">
        <div className="ui-topbar">
          <button
            type="button"
            className="ui-icon-btn ui-back"
            aria-label="Back"
            title="Back"
            onClick={() => setView('mode')}
          >
            <BackIcon size={20} />
          </button>
          <div className={'ui-mode-chip' + (isZombie ? ' ui-mode-chip--zombie' : '')}>
            {isZombie ? (
              <SkullIcon size={14} />
            ) : (
              <CrownIcon size={14} />
            )}
            <span>{isZombie ? 'ZOMBIE' : 'TEAM DEATH MATCH'}</span>
          </div>
          {helpButton}
        </div>

        <div className="briefing">
          <section
            className={
              'atlas' +
              (castle ||
              activeMap.id === 'shipment' ||
              activeMap.id === 'italian-town' ||
              activeMap.id === 'de-dust2' ||
              activeMap.id === 'royal-arena' ||
              activeMap.id === 'royal-assault'
                ? ''
                : ' atlas--compact')
            }
          >
            {castle && <img src={import.meta.env.BASE_URL + 'arenas/de-castle.webp'} alt="" />}
            {activeMap.id === 'shipment' && <img src={import.meta.env.BASE_URL + 'arenas/shipment.webp'} alt="" />}
            {activeMap.id === 'italian-town' && <img src={import.meta.env.BASE_URL + 'arenas/italian-town.webp'} alt="" />}
            {activeMap.id === 'de-dust2' && <img src={import.meta.env.BASE_URL + 'arenas/de-dust2.webp'} alt="" />}
            {activeMap.id === 'royal-arena' && <img src={import.meta.env.BASE_URL + 'arenas/royal-arena.webp'} alt="" />}
            {activeMap.id === 'royal-assault' && <img src={import.meta.env.BASE_URL + 'arenas/royal-assault.webp'} alt="" />}
            <div className="atlas-caption">
              <small>
                {activeMap.size}　 /　 {activeMap.tag}
                {activeMap.classic && (
                  <span
                    style={{
                      marginLeft: 8,
                      padding: '1px 6px',
                      background: '#a8332c',
                      color: '#f8efe0',
                      borderRadius: 3,
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      fontSize: '0.78em',
                    }}
                  >
                    CLASSIC
                  </span>
                )}
              </small>
              <h2>{activeMap.name}</h2><p>{activeMap.blurb}</p>
            </div>
            <div className="atlas-nav">
              {!isZombie && (
                <div className="atlas-tabs" role="tablist" aria-label="Map collection">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mapTab === 'orchestration'}
                    onClick={() => selectMapTab('orchestration')}
                  >
                    Orchestration
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mapTab === 'classic'}
                    onClick={() => selectMapTab('classic')}
                  >
                    Classic
                  </button>
                </div>
              )}
              <div className="atlas-list" role="group" aria-label="Map">
                {visibleMaps.map((map, index) => <button key={map.id} type="button" aria-pressed={map.id === activeMap.id}
                  onClick={() => setConfig({ mapId: map.id })}>
                  <span>0{index + 1}</span>{map.name}
                  {map.classic && (
                    <em
                      style={{
                        marginLeft: 6,
                        padding: '1px 5px',
                        background: '#a8332c',
                        color: '#f8efe0',
                        borderRadius: 2,
                        fontStyle: 'normal',
                        fontSize: '0.68em',
                        fontWeight: 800,
                        letterSpacing: '0.06em',
                      }}
                    >
                      CLASSIC
                    </em>
                  )}
                </button>)}
              </div>
            </div>
          </section>
          <div className="orders">
            <button
              type="button"
              className="ui-cta ui-deploy-cta"
              aria-label="Choose class"
              onClick={onDeploy}
            >
              CHOOSE CLASS　→
            </button>
            <div className="orders-scroll">
            <h2>Battle orders</h2>
            {!isZombie && (
              <div className="ui-form-row ui-form-row--team" role="group" aria-label="Player team">
                <span className="ui-form-label">TEAM</span>
                <div className="ui-team-select">
                  {(['blue', 'red'] as const).map((team) => (
                    <button
                      key={team}
                      type="button"
                      aria-pressed={config.playerTeam === team}
                      className={`ui-team-btn ui-team-btn--${team}${config.playerTeam === team ? ' is-active' : ''}`}
                      onClick={() => setConfig({ playerTeam: team })}
                    >
                      <FlagIcon size={17} className="ui-team-flag" />
                      <span>{team === 'blue' ? 'BLUE' : 'RED'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="ui-form-row ui-form-row--difficulty" role="group" aria-label="Difficulty">
              <span className="ui-form-label">DIFFICULTY</span>
              <div className="ui-seg">
                {DIFFICULTY_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={config.difficulty === id}
                    className={config.difficulty === id ? 'is-active' : ''}
                    onClick={() => setConfig({ difficulty: id })}
                  >
                    {DIFFICULTIES[id].label}
                  </button>
                ))}
              </div>
            </div>

            {!isZombie && (
              <div className={'orders-config' + (advanced ? ' expanded' : '')} role="group" aria-label="Match configuration">
                {<button className="rules-toggle" type="button" aria-expanded={advanced}
                  onClick={() => setAdvanced(!advanced)}>
                  Match rules <span>{config.blueSize}v{config.redSize} · {config.scoreLimit} kills · {config.timeLimit / 60}m　{advanced ? '−' : '+'}</span>
                </button>}
                <div className={'ui-form-row' + (config.playerTeam === 'blue' ? ' is-player-team' : '')}>
                  <span className="ui-form-label ui-form-label--blue">
                    BLUE TEAM
                    {config.playerTeam === 'blue' && <span className="ui-team-you">YOU</span>}
                  </span>
                  <div className="ui-step">
                    <button
                      type="button"
                      aria-label="Remove one from blue team"
                      disabled={config.blueSize <= TEAM_SIZE_MIN}
                      onClick={() => setTeam('blue', config.blueSize - 1)}
                    >
                      −
                    </button>
                    <output aria-label="Blue team size">{config.blueSize}</output>
                    <button
                      type="button"
                      aria-label="Add one to blue team"
                      disabled={config.blueSize >= TEAM_SIZE_MAX}
                      onClick={() => setTeam('blue', config.blueSize + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className={'ui-form-row' + (config.playerTeam === 'red' ? ' is-player-team' : '')}>
                  <span className="ui-form-label ui-form-label--red">
                    RED TEAM
                    {config.playerTeam === 'red' && <span className="ui-team-you">YOU</span>}
                  </span>
                  <div className="ui-step">
                    <button
                      type="button"
                      aria-label="Remove one from red team"
                      disabled={config.redSize <= TEAM_SIZE_MIN}
                      onClick={() => setTeam('red', config.redSize - 1)}
                    >
                      −
                    </button>
                    <output aria-label="Red team size">{config.redSize}</output>
                    <button
                      type="button"
                      aria-label="Add one to red team"
                      disabled={config.redSize >= TEAM_SIZE_MAX}
                      onClick={() => setTeam('red', config.redSize + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="ui-form-row squad-row">
                  <span className="ui-form-label">SQUAD</span>
                  <div className="ui-presets" role="group" aria-label="Squad preset">
                    {PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={config.blueSize === n && config.redSize === n}
                        className={config.blueSize === n && config.redSize === n ? 'is-active' : ''}
                        onClick={() => setConfig({ blueSize: n, redSize: n })}
                      >
                        {n}v{n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ui-form-row">
                  <span className="ui-form-label">KILLS</span>
                  <div className="ui-seg">
                    {SCORE_LIMIT_OPTIONS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={config.scoreLimit === n}
                        className={config.scoreLimit === n ? 'is-active' : ''}
                        onClick={() => setConfig({ scoreLimit: n })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ui-form-row">
                  <span className="ui-form-label">TIME</span>
                  <div className="ui-seg">
                    {TIME_LIMIT_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        aria-pressed={config.timeLimit === sec}
                        className={config.timeLimit === sec ? 'is-active' : ''}
                        onClick={() => setConfig({ timeLimit: sec })}
                      >
                        {sec / 60}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {!isZombie && advanced && (
              <div className="ui-options-reset">
                <button
                  type="button"
                  className="ui-btn ui-options-reset-btn"
                  onClick={resetTdmOptions}
                  title="Normal · 5v5 · 60 kills · 5 min"
                >
                  RESET DEFAULTS
                </button>
              </div>
            )}
          </div>
          </div>
        </div>

        {modalOverlay}
      </div>
    );
  }

  return (
    <div className="ui-menu ui-menu--title">
      <button
        type="button"
        className={'ui-icon-btn ui-refresh-btn' + (refreshing ? ' is-busy' : '')}
        aria-label={refreshing ? 'Refreshing and clearing cache' : 'Refresh and clear cache'}
        title="REFRESH / CLEAR CACHE"
        disabled={refreshing}
        onClick={() => void handleCacheRefresh()}
      >
        <RefreshIcon size={18} />
      </button>
      <div className="ui-toolbar">
        {fullscreenButton}
        {settingsButton}
        {helpButton}
      </div>
      {activeMap.id === 'de-castle' && <div aria-hidden="true" className="title-sparks">
        {Array.from({length: 12}, (_, i) => <i key={i} style={{left: (30 + i * 13 % 42) + '%', animationDelay: -i * 0.53 + 's'}} />)}
      </div>}
      <div className="ui-brand">
        <img className="ui-brand-logo" src={LOGO_MARK_URL} alt="" draggable={false} />
        <h1 className="ui-logo" aria-label={GAME_TITLE}>
          {GAME_TITLE.split(/\s+/).map((word) => (
            <span key={word}>{word}</span>
          ))}
        </h1>
        <p className="ui-tagline">{TITLE_LINE}</p>
        <button type="button" className="ui-play" onClick={() => setView('mode')}>
          START GAME
        </button>

      </div>
      <div className="ui-version" aria-label={`Version ${APP_VERSION}`}>
        v{APP_VERSION}
      </div>
      {modalOverlay}
    </div>
  );
}
