import { ArrowRight, Trophy, Sparkles } from 'lucide-react';
import type { Match } from '../core/types';
import { winners } from '../modules/turns/match';

export function Results({ match, onNew }: { match: Match; onNew: () => void }) {
  const winning = winners(match);
  return (
    <div className="results card">
      <div className="result-trophy">
        <Trophy size={44} />
      </div>
      <p className="eyebrow">UN TRAGUARDO CONDIVISO</p>
      <h1>Ben giocato, insieme!</h1>
      <p>
        {winning.length > 1
          ? 'È un pareggio! Una bella sfida per tutti.'
          : `${winning[0].name} vince questa partita.`}
      </p>
      <div className="result-scores">
        {match.teams.map((team) => (
          <div key={team.id} className="result-team" style={{ borderColor: team.color }}>
            <span className="team-dot" style={{ background: team.color }} />
            <h3>{team.name}</h3>
            <strong>
              {match.scores[team.id]}
              <small> punti</small>
            </strong>
            {winning.some((t) => t.id === team.id) && <Sparkles size={20} />}
          </div>
        ))}
      </div>
      <p className="muted">Conta quello che abbiamo imparato, un movimento alla volta.</p>
      <button className="button primary" onClick={onNew}>
        Prepara un’altra partita
        <ArrowRight size={18} />
      </button>
    </div>
  );
}
