import { formatTime } from '../game/config';
import { LOGO_MARK_URL } from './brand';
import type { MatchResult } from '../game/types';
import { ScoreboardTable } from './ScoreboardTable';
import { CrownIcon } from './icons';

interface ResultsScreenProps {
  castle?: boolean;
  result: MatchResult;
  onPlayAgain: () => void;
  onMenu: () => void;
  /** Return to the mode/map/options setup screen with the current config intact. */
  onChangeMap: () => void;
}

const OUTCOME_COPY = {
  victory: { title: 'VICTORY', line: 'The ice is yours.' },
  defeat: { title: 'DEFEAT', line: 'The cold takes the rest.' },
  draw: { title: 'DRAW', line: 'No one leaves clean.' },
} as const;

export function ResultsScreen({ castle, result, onPlayAgain, onMenu, onChangeMap }: ResultsScreenProps) {
  const copy = OUTCOME_COPY[result.outcome];
  const line = castle ? {
    victory: 'Your banner flies over the keep.',
    defeat: 'The keep has fallen.',
    draw: 'The courtyard remains contested.',
  }[result.outcome] : copy.line;
  const p = result.player;

  return (
    <div
      className={'ui-overlay ui-overlay--results ui-results--tdm ui-overlay--' + result.outcome}
      role="dialog"
      aria-modal="true"
      aria-label="Match results"
    >
      <div className="ui-panel ui-results">
        <div className="ui-result-top">
          <div className="ui-result-head">
            <img className="ui-result-crest" src={LOGO_MARK_URL} alt="" draggable={false} />
            <h2 className="ui-result-title typo-title-hero">{copy.title}</h2>
            <p className="ui-result-line typo-body">{line}</p>
          </div>
          <div className="ui-result-score" aria-label={'Blue ' + result.blueScore + ', Red ' + result.redScore}>
            <span className="ui-score-label">BLUE</span>
            <span className="ui-score-blue typo-hud-number">{result.blueScore}</span>
            <span className="ui-score-dash">—</span>
            <span className="ui-score-red typo-hud-number">{result.redScore}</span>
            <span className="ui-score-label">RED</span>
          </div>
        </div>

        <div className="ui-result-stats">
          <span className="ui-stat">
            <b className="typo-hud-number">{p.kills}</b>
            <span>Kills</span>
          </span>
          <span className="ui-stat">
            <b className="typo-hud-number">{p.deaths}</b>
            <span>Deaths</span>
          </span>
          <span className="ui-stat">
            <b className="typo-hud-number">{p.kd.toFixed(2)}</b>
            <span>K/D</span>
          </span>
          <span className="ui-stat">
            <b className="typo-hud-number">{p.accuracy}%</b>
            <span>Acc</span>
          </span>
          <span className="ui-stat">
            <b className="typo-hud-number">{formatTime(result.durationSeconds)}</b>
            <span>Time</span>
          </span>
        </div>

        {result.mvp && (
          <div className={'ui-mvp' + (result.mvp.isPlayer ? ' is-you' : '')}>
            <CrownIcon size={15} />
            <span>MVP</span>
            <strong>{result.mvp.name}</strong>
          </div>
        )}

        <div className="ui-result-actions">
          <button
            type="button"
            className="ui-btn"
            title="Change mode, map and match options"
            onClick={onChangeMap}
          >
            MAP SELECT
          </button>
          <button type="button" className="ui-btn" onClick={onMenu}>
            MENU
          </button>
          <button type="button" className="ui-cta" onClick={onPlayAgain}>
            PLAY AGAIN
          </button>
        </div>
        <div className="ui-result-board">
          <ScoreboardTable rows={result.scoreboard} />
        </div>
      </div>
    </div>
  );
}
