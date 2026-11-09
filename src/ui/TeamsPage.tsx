import { useMemo, useState } from 'react';
import { ArrowRight, Check, Shuffle, Users } from 'lucide-react';
import type { GameMode, LocalData, Question, Team } from '../core/types';
import { generateTeams, movePlayer } from '../modules/teams/teams';
import { playableQuestions } from '../modules/quiz/quiz';
import { defaultRules } from '../modules/turns/match';
import { Avatar, PageHeading, Tag } from './shared';

export function TeamsPage({
  data,
  onStart,
}: {
  data: LocalData;
  onStart: (teams: Team[], questions: Question[], turns: number, mode: GameMode) => void;
}) {
  const [groupId, setGroupId] = useState(data.groups[0]?.id ?? '');
  const [present, setPresent] = useState(data.groups[0]?.profileIds ?? []);
  const [count, setCount] = useState(Math.min(2, present.length) || 1);
  const [teams, setTeams] = useState<Team[]>(() =>
    present.length ? generateTeams(present, count, data.history) : [],
  );
  const [quizId, setQuizId] = useState(
    data.quizzes.find((q) => playableQuestions(q).length)?.id ?? '',
  );
  const [rounds, setRounds] = useState(2);
  const [mode, setMode] = useState<GameMode>('archery');
  const group = data.groups.find((g) => g.id === groupId);
  const members = data.profiles.filter((p) => group?.profileIds.includes(p.id));
  const questions = useMemo(() => {
    const q = data.quizzes.find((q) => q.id === quizId);
    return q ? playableQuestions(q) : [];
  }, [data.quizzes, quizId]);
  const stale =
    teams
      .flatMap((t) => t.playerIds)
      .sort()
      .join() !== [...present].sort().join() || teams.length !== count;
  const canGenerate = present.length >= count && count >= 1;
  const valid =
    !stale && !!teams.length && teams.every((t) => t.playerIds.length) && !!questions.length;
  return (
    <>
      <PageHeading eyebrow="IL BELLO È FARE SQUADRA" title="Mescoliamo le possibilità.">
        Scegli chi c’è oggi. Al resto pensiamo insieme.
      </PageHeading>
      <div className="setup-layout">
        <section className="card setup-people">
          <div className="card-title">
            <Users size={21} />
            <h2>Chi gioca oggi?</h2>
            <Tag>{present.length} presenti</Tag>
          </div>
          <label>
            Gruppo
            <select
              value={groupId}
              onChange={(e) => {
                const g = data.groups.find((g) => g.id === e.target.value);
                setGroupId(e.target.value);
                setPresent(g?.profileIds ?? []);
                setTeams([]);
                setCount(Math.min(2, g?.profileIds.length ?? 0) || 1);
              }}
            >
              <option value="" disabled>
                Scegli un gruppo
              </option>
              {data.groups.map((g) => (
                <option value={g.id} key={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <div className="presence-list">
            {members.map((p) => (
              <label key={p.id} className={`presence ${present.includes(p.id) ? 'selected' : ''}`}>
                <Avatar profile={p} />
                <strong>{p.name}</strong>
                <input
                  type="checkbox"
                  checked={present.includes(p.id)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...present, p.id]
                      : present.filter((id) => id !== p.id);
                    setPresent(next);
                    setCount((current) => Math.min(current, Math.max(1, next.length)));
                  }}
                />
              </label>
            ))}
          </div>
          {!members.length && (
            <p className="muted">Aggiungi i profili al gruppo nella sezione Gruppi e profili.</p>
          )}
          <label>
            Numero di squadre
            <select value={count} onChange={(e) => setCount(+e.target.value)}>
              {Array.from({ length: Math.min(6, Math.max(1, present.length)) }, (_, i) => (
                <option value={i + 1} key={i}>
                  {i + 1} {i === 0 ? 'squadra' : 'squadre'}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button secondary full"
            disabled={!canGenerate}
            onClick={() => setTeams(generateTeams(present, count, data.history))}
          >
            <Shuffle size={17} />
            {teams.length ? 'Rigenera squadre' : 'Genera squadre'}
          </button>
          <p className="small-note">
            Gruppi equilibrati. Lo storico locale aiuta a variare gli abbinamenti, quando possibile.
          </p>
        </section>
        <div>
          <div className="teams-grid">
            {teams.map((team) => (
              <section
                className="card team-card"
                key={team.id}
                style={{ borderTopColor: team.color }}
              >
                <h3>
                  <span className="team-dot" style={{ background: team.color }} />
                  {team.name}
                  <Tag tone="muted">{team.playerIds.length}</Tag>
                </h3>
                {team.playerIds.map((id) => {
                  const p = data.profiles.find((p) => p.id === id);
                  return (
                    p && (
                      <div className="team-member" key={id}>
                        <Avatar profile={p} />
                        <span>{p.name}</span>
                        <select
                          aria-label={`Squadra di ${p.name}`}
                          value={team.id}
                          onChange={(e) =>
                            setTeams((current) => movePlayer(current, id, e.target.value))
                          }
                        >
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )
                  );
                })}
                {!team.playerIds.length && (
                  <p className="inline-error">Sposta qui almeno un giocatore.</p>
                )}
              </section>
            ))}
          </div>
          {stale && (
            <p className="notice" role="status">
              Le presenze o il numero di squadre sono cambiati: genera di nuovo le squadre.
            </p>
          )}
          <section className="card match-settings">
            <div className="card-title">
              <Check size={21} />
              <h2>Quasi in campo</h2>
            </div>
            <div className="form-grid">
              <label>
                Minigioco
                <select value={mode} onChange={(e) => setMode(e.target.value as GameMode)}>
                  <option value="archery">Tiro con l’arco</option>
                  <option value="runner">Corsa al bivio</option>
                </select>
              </label>
              <label>
                Quiz
                <select value={quizId} onChange={(e) => setQuizId(e.target.value)}>
                  <option value="" disabled>
                    Scegli un quiz
                  </option>
                  {data.quizzes.map((q) => (
                    <option value={q.id} key={q.id}>
                      {q.title} ({playableQuestions(q).length} approvate)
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
            <p className="muted">
              {rounds * count} {mode === 'runner' ? 'corse' : 'turni'} totali · le squadre si
              alternano · {defaultRules.pointsPerCorrect} punti per risposta corretta
              {mode === 'runner' && ' · alla prima porta sbagliata tocca al prossimo'}
            </p>
            {mode === 'archery' && rounds * count > questions.length && !!questions.length && (
              <p className="small-note">Alcune domande saranno ripetute per completare i turni.</p>
            )}
            <div className="setup-start">
              <span>
                <strong>Un solo SynapBand, tante possibilità.</strong>
                <small>Lo passerete al giocatore successivo tra un turno e l’altro.</small>
              </span>
              <button
                className="button primary"
                disabled={!valid}
                onClick={() => onStart(teams, questions, rounds * count, mode)}
              >
                Inizia partita
                <ArrowRight size={17} />
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
