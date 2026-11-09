import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Footprints, Play, Users } from 'lucide-react';
import type { GameMode, LocalData, Question, Team } from '../core/types';
import { generateTeams } from '../modules/teams/teams';
import { playableQuestions } from '../modules/quiz/quiz';

/** Numero di squadre deciso dall'app: una da soli, due fino a otto persone, poi tre. */
export const teamCountFor = (players: number) => (players <= 1 ? 1 : players <= 8 ? 2 : 3);
/** Tempo in cui le squadre restano in vista prima del 3, 2, 1. */
const revealMs = (teams: number) => 2600 + teams * 350;

// Gioca: chi è presente → squadre presentate (partono da sole) → 3, 2, 1.
// Argomento e turni hanno già un valore e si possono cambiare sotto i giocatori.
export function PlayPage({
  data,
  onStart,
  onGuest,
}: {
  data: LocalData;
  onStart: (teams: Team[], questions: Question[], turns: number) => void;
  onGuest: (game: GameMode) => void;
}) {
  const [step, setStep] = useState<'who' | 'teams'>('who');
  const [present, setPresent] = useState<string[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [quizId, setQuizId] = useState(
    data.quizzes.find((q) => playableQuestions(q).length)?.id ?? '',
  );
  const [rounds, setRounds] = useState(2);
  const questions = useMemo(() => {
    const quiz = data.quizzes.find((q) => q.id === quizId);
    return quiz ? playableQuestions(quiz) : [];
  }, [data.quizzes, quizId]);
  const profile = (id: string) => data.profiles.find((p) => p.id === id);
  // Dopo la presentazione delle squadre la partita parte senza altri tocchi. Il timer dipende
  // solo dalle squadre: la pagina si aggiorna di continuo per i sensori e non deve azzerarlo.
  const latest = useRef({ onStart, questions, rounds });
  latest.current = { onStart, questions, rounds };
  useEffect(() => {
    if (step !== 'teams' || !teams.length) return;
    const timer = setTimeout(() => {
      const { onStart: start, questions: qs, rounds: r } = latest.current;
      start(teams, qs, r * teams.length);
    }, revealMs(teams.length));
    return () => clearTimeout(timer);
  }, [step, teams]);

  if (step === 'teams')
    return (
      <div className="play-stage teams-stage">
        <Decorations />
        <h1 className="play-title">Ecco le squadre!</h1>
        <div className="teams-reveal">
          {teams.map((team, i) => (
            <section
              key={team.id}
              className="team-pop"
              style={{ '--team': team.color, animationDelay: `${i * 0.35}s` } as CSSProperties}
            >
              <h2>
                <span className="team-dot" style={{ background: team.color }} />
                {team.name}
              </h2>
              <ul>
                {team.playerIds.map((id) => {
                  const p = profile(id);
                  return (
                    p && (
                      <li key={id}>
                        <span className="member-dot" style={{ background: p.color }} />
                        {p.name}
                      </li>
                    )
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <div className="starting" role="status">
          <span>Si parte tra poco…</span>
          <span
            className="starting-bar"
            style={{ animationDuration: `${revealMs(teams.length)}ms` }}
            aria-hidden="true"
          />
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setTeams([]);
            setStep('who');
          }}
        >
          <ArrowLeft size={16} />
          Indietro
        </button>
      </div>
    );

  return (
    <div className="play-stage who-stage">
      <Decorations />
      <h1 className="play-title">Chi gioca oggi?</h1>
      <p className="play-subtitle">Tocca le persone presenti.</p>
      <div className="player-tiles">
        {data.profiles.map((p) => {
          const selected = present.includes(p.id);
          return (
            <button
              type="button"
              key={p.id}
              className={`player-tile ${selected ? 'selected' : ''}`}
              style={{ '--player': p.color } as CSSProperties}
              aria-pressed={selected}
              onClick={() =>
                setPresent((current) =>
                  current.includes(p.id) ? current.filter((x) => x !== p.id) : [...current, p.id],
                )
              }
            >
              <span className="player-tile-avatar" aria-hidden="true" />
              <strong>{p.name}</strong>
              <span className="player-tile-check" aria-hidden="true">
                ✓
              </span>
            </button>
          );
        })}
      </div>
      {!data.profiles.length && (
        <p className="notice">Nessun profilo. Aggiungili in Impostazioni → Profili.</p>
      )}
      <div className="play-options">
        <span className="play-count" role="status">
          <Users size={17} />
          {present.length} {present.length === 1 ? 'giocatore' : 'giocatori'}
        </span>
        <label>
          Argomento
          <select value={quizId} onChange={(e) => setQuizId(e.target.value)}>
            <option value="" disabled>
              Scegli un argomento
            </option>
            {data.quizzes.map((q) => (
              <option value={q.id} key={q.id} disabled={!playableQuestions(q).length}>
                {q.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Turni per squadra
          <select value={rounds} onChange={(e) => setRounds(+e.target.value)}>
            {[1, 2, 4, 6, 8].map((n) => (
              <option value={n} key={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        className="button primary large play-next"
        disabled={!present.length || !questions.length}
        onClick={() => {
          // Le squadre sono sempre casuali: si generano qui e vengono solo presentate.
          setTeams(generateTeams(present, teamCountFor(present.length), data.history));
          setStep('teams');
        }}
      >
        Avanti
        <ArrowRight size={20} />
      </button>
      <div className="guest-box">
        <span>Una prova veloce, senza profili:</span>
        <button className="text-button" onClick={() => onGuest('archery')}>
          <Play size={15} />
          Prova come ospite
        </button>
        <button className="text-button" onClick={() => onGuest('runner')}>
          <Footprints size={15} />
          Prova la corsa
        </button>
      </div>
    </div>
  );
}

function Decorations() {
  return (
    <div className="play-decor" aria-hidden="true">
      <span className="decor yellow" />
      <span className="decor blue" />
      <span className="decor coral" />
      <span className="decor green" />
      <span className="decor star one">★</span>
      <span className="decor star two">✦</span>
    </div>
  );
}
