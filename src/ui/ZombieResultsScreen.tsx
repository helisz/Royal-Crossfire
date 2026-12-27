import { formatTime } from '../game/config';
import type { ZombieRunResult } from '../game/types';
import { LOGO_MARK_URL } from './brand';

interface ZombieResultsScreenProps {
  result: ZombieRunResult;
  onPlayAgain: () => void;
  onMenu: () => void;
}

export function ZombieResultsScreen({ result, onPlayAgain, onMenu }: ZombieResultsScreenProps) {
  return (
    <div
      className="ui-overlay ui-overlay--results ui-overlay--defeat ui-zombie-results"
      role="dialog"
      aria-modal="true"
      aria-label="Zombie run results"
    >
      <div className="ui-panel ui-results">
        <div className="ui-result-head">
          <img className="ui-result-crest" src={LOGO_MARK_URL} alt="" draggable={false} />
          <h2 className="ui-result-title typo-title-hero">RUN OVER</h2>
          <p className="ui-result-line typo-body">The house keeps its dead.</p>
        </div>
        <div className="ui-hero-stats">
          <span className="ui-hero">
            <span>Wave</span>
            <strong className="typo-hud-number">{result.wave}</strong>
          </span>
          <span className="ui-hero">
            <span>Points</span>
            <strong className="typo-hud-number">{result.points}</strong>
          </span>
        </div>
        <div className="ui-result-stats">
          <span className="ui-stat">
            <b className="typo-hud-number">{result.kills}</b>
            <span>Kills</span>
          </span>
          <span className="ui-stat">
            <b className="typo-hud-number">{result.headshots}</b>
            <span>Headshots</span>
          </span>
          <span className="ui-stat">
            <b className="typo-hud-number">{formatTime(result.durationSeconds)}</b>
            <span>Time</span>
          </span>
        </div>
        <div className="ui-result-actions">
          <button type="button" className="ui-btn" onClick={onMenu}>
            MENU
          </button>
        </div>
      </div>
      <button type="button" className="ui-cta" onClick={onPlayAgain}>
        RETRY
      </button>
    </div>
  );
}
