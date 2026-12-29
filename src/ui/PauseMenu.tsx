import { CLASS_BACKGROUNDS } from './classBackgrounds';
import { TDM_CLASSES } from '../game/classes';
import type { GameSettings, GameSnapshot } from '../game/types';
import { SettingsFields } from './SettingsFields';
import { SkullIcon } from './icons';
import { CoinIcon } from './uiIcons';

interface PauseMenuProps {
  snapshot: GameSnapshot;
  settings: GameSettings;
  onSettingsChange: (settings: GameSettings) => void;
  touchMode?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onOpenClass: () => void;
  touchLayoutEnabled?: boolean;
  onTouchLayoutChange?: (enabled: boolean) => void;
  onEditTouchLayout?: () => void;
}

export function PauseMenu({
  snapshot,
  settings,
  onSettingsChange,
  touchMode,
  onResume,
  onRestart,
  onQuit,
  onOpenClass,
  touchLayoutEnabled = false,
  onTouchLayoutChange,
  onEditTouchLayout,
}: PauseMenuProps) {
  const zombie = snapshot.zombie;
  const pve = !!zombie;
  const player = snapshot.player;
  const tdmClass = pve ? null : TDM_CLASSES[player.classId];
  const tdmPending =
    !pve && player.pendingClassId !== player.classId ? TDM_CLASSES[player.pendingClassId] : null;

  return (
    <div className="ui-overlay ui-overlay--pause" role="dialog" aria-modal="true" aria-label="Game paused">
      <div className="ui-panel ui-pause-panel">
        <div className="ui-pause-main">
          <small className="pause-kicker">{pve ? 'Zombie survival' : 'Team deathmatch'}</small>
          <h2 className="ui-panel-title">PAUSED</h2>
          <div className="ui-pause-stats">
            {zombie ? (
              <>
                <span className="ui-stat-pill typo-hud-number">W{zombie.wave}</span>
                <span className="ui-stat-pill">
                  <SkullIcon size={14} />
                  {zombie.remaining}
                </span>
                <span className="ui-stat-pill">
                  <CoinIcon size={14} />
                  {zombie.points}
                </span>
              </>
            ) : (
              <>
                <span className="ui-score-blue typo-hud-number">{snapshot.blueScore}</span>
                <span className="ui-score-dash">—</span>
                <span className="ui-score-red typo-hud-number">{snapshot.redScore}</span>
              </>
            )}
          </div>
          {tdmClass && (
            <div className="ui-pause-class">
              <div className="ui-pause-class-info">
                <span className="ui-pause-class-label">CLASS</span>
                <strong className="ui-pause-class-name">{tdmClass.name}</strong>
                {tdmPending && (
                  <span className="ui-pause-class-pending">NEXT LIFE: {tdmPending.shortName}</span>
                )}
              </div>
              <button type="button" className="ui-btn ui-pause-class-btn" onClick={onOpenClass}>
                CHANGE CLASS
              </button>
            </div>
          )}
          {tdmClass && (
            <img className="pause-portrait" src={CLASS_BACKGROUNDS[player.classId]} alt="" draggable={false} />
          )}
          <div className="ui-pause-actions">
            <button type="button" className="ui-btn" onClick={onRestart}>
              RESTART
            </button>
            <button type="button" className="ui-btn" onClick={onQuit}>
              QUIT
            </button>
            <button type="button" className="ui-btn ui-btn--primary ui-pause-resume" onClick={onResume}>
              RESUME
            </button>
          </div>
        </div>
        <div className="ui-pause-options">
          <span className="ui-column-title">OPTIONS</span>
          <div className="ui-pause-settings" role="group" aria-label="Settings">
            <SettingsFields
              settings={settings}
              onChange={onSettingsChange}
              touchMode={touchMode}
              touchLayoutEnabled={touchLayoutEnabled}
              onTouchLayoutChange={onTouchLayoutChange}
              onEditTouchLayout={onEditTouchLayout}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
