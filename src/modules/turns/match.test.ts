import { describe, expect, it } from 'vitest';
import {
  createMatch,
  createTurns,
  currentQuestion,
  defaultRules,
  pickGame,
  turnGame,
  transition,
  winners,
  type MatchAction,
} from './match';
import { demoQuiz } from '../quiz/quiz';
import type { Team } from '../../core/types';
const teams: Team[] = [
  { id: 'a', name: 'Uno', color: '#000000', playerIds: ['p1', 'p2'] },
  { id: 'b', name: 'Due', color: '#000000', playerIds: ['p3'] },
];
describe('turni e punteggi', () => {
  it('alterna squadre e ruota i membri di ogni squadra', () => {
    const turns = createTurns(teams, demoQuiz().questions, 8);
    expect(turns.map((t) => t.teamId)).toEqual(['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b']);
    expect(turns.filter((t) => t.teamId === 'a').map((t) => t.playerId)).toEqual([
      'p1',
      'p2',
      'p1',
      'p2',
    ]);
  });
  it('rifiuta squadre vuote, membri duplicati, turni sbilanciati e domande non approvate', () => {
    expect(() => createTurns([{ ...teams[0], playerIds: [] }], demoQuiz().questions, 4)).toThrow();
    expect(() =>
      createTurns([teams[0], { ...teams[1], playerIds: ['p1'] }], demoQuiz().questions, 4),
    ).toThrow();
    expect(() => createTurns(teams, demoQuiz().questions, 3)).toThrow();
    const questions = demoQuiz().questions;
    questions[0].standard.approved = false;
    expect(() => createTurns(teams, questions, 4)).toThrow('approvate');
  });
  it('blocca tiri in preparazione, pausa, tracking incerto e passaggio', () => {
    let m = createMatch(teams, demoQuiz().questions, 4);
    expect(transition(m, { type: 'answer', answer: true, safe: true })).toBe(m);
    expect(transition(m, { type: 'confirm', safe: false })).toBe(m);
    m = transition(m, { type: 'confirm', safe: true });
    expect(transition(m, { type: 'answer', answer: true, safe: false })).toBe(m);
    m = transition(m, { type: 'pause', reason: 'Disconnesso' });
    expect(transition(m, { type: 'answer', answer: true, safe: true })).toBe(m);
    m = transition(m, { type: 'confirm', safe: true });
    m = transition(m, { type: 'answer', answer: true, safe: true });
    const next = transition(m, { type: 'next' });
    expect(next.phase).toBe('preparation');
    expect(transition(next, { type: 'answer', answer: false, safe: true })).toBe(next);
  });
  it('assegna punti soltanto alla squadra una volta, anche con eventi duplicati', () => {
    let m = transition(createMatch(teams, demoQuiz().questions, 2), {
      type: 'confirm',
      safe: true,
    });
    m = transition(m, { type: 'answer', answer: true, safe: true });
    expect(m.scores).toEqual({ a: 10, b: 0 });
    expect(transition(m, { type: 'answer', answer: true, safe: true })).toBe(m);
    m = transition(transition(m, { type: 'next' }), { type: 'confirm', safe: true });
    m = transition(m, { type: 'answer', answer: false, safe: true });
    m = transition(m, { type: 'next' });
    expect(m.phase).toBe('finished');
    expect(winners(m)).toHaveLength(2);
  });
  it('fotografa i contenuti all’avvio ed espone regole di punteggio sostituibili', () => {
    const questions = demoQuiz().questions;
    const m = createMatch(teams, questions, 2);
    questions[0].correct = false;
    const result = transition(
      transition(m, { type: 'confirm', safe: true }),
      { type: 'answer', answer: true, safe: true },
      { ...defaultRules, pointsPerCorrect: 7 },
    );
    expect(result.scores.a).toBe(7);
  });
});

describe('corsa al bivio: chi sbaglia passa il turno', () => {
  const answer = (
    m: ReturnType<typeof createMatch>,
    value: boolean | null,
  ): Extract<MatchAction, { type: 'answer' }> => ({
    type: 'answer',
    answer: value,
    safe: true,
    cursor: m.questionCursor,
  });
  const ready = (m: ReturnType<typeof createMatch>) =>
    transition(m, { type: 'confirm', safe: true });
  it('le porte giuste danno punti alla squadra e la corsa continua', () => {
    let m = ready(createMatch(teams, demoQuiz().questions, 2, 'runner'));
    expect(m.mode).toBe('runner');
    const first = currentQuestion(m);
    m = transition(m, answer(m, first.correct));
    expect(m.phase).toBe('playing');
    expect(m.scores).toEqual({ a: 10, b: 0 });
    expect(m.streak).toBe(1);
    expect(currentQuestion(m).id).not.toBe(first.id);
    m = transition(m, answer(m, currentQuestion(m).correct));
    expect(m.scores.a).toBe(20);
    expect(m.phase).toBe('playing');
  });
  it('una porta sbagliata chiude la corsa, conserva i punti e passa all’altra squadra', () => {
    let m = ready(createMatch(teams, demoQuiz().questions, 2, 'runner'));
    m = transition(m, answer(m, currentQuestion(m).correct));
    const missed = currentQuestion(m);
    m = transition(m, answer(m, !missed.correct));
    expect(m.phase).toBe('feedback');
    expect(m.lastResult?.correct).toBe(false);
    expect(m.scores).toEqual({ a: 10, b: 0 });
    // Il feedback mostra ancora la domanda sbagliata.
    expect(currentQuestion(m).id).toBe(missed.id);
    m = transition(m, { type: 'next' });
    expect(m.phase).toBe('preparation');
    expect(m.turns[m.turnIndex].teamId).toBe('b');
    expect(m.streak).toBe(0);
    // Il prossimo giocatore riceve una domanda nuova.
    expect(currentQuestion(m).id).not.toBe(missed.id);
  });
  it('nessuna scelta al bivio conta come porta mancata solo se inviata esplicitamente', () => {
    let m = ready(createMatch(teams, demoQuiz().questions, 2, 'runner'));
    m = transition(m, answer(m, null));
    expect(m.phase).toBe('feedback');
    expect(m.scores.a).toBe(0);
  });
  it('ignora eventi duplicati o in ritardo della porta precedente', () => {
    let m = ready(createMatch(teams, demoQuiz().questions, 2, 'runner'));
    const stale = answer(m, currentQuestion(m).correct);
    m = transition(m, stale);
    expect(transition(m, stale)).toBe(m);
    expect(transition(m, { type: 'answer', answer: true, safe: true })).toBe(m);
    expect(transition(m, { ...answer(m, true), safe: false })).toBe(m);
  });
  it('il traguardo chiude la corsa anche senza errori', () => {
    const questions = demoQuiz().questions;
    let m = ready(createMatch(teams, questions, 2, 'runner'));
    const rules = { ...defaultRules, runnerMaxGates: 3 };
    for (let i = 0; i < 3; i++) m = transition(m, answer(m, currentQuestion(m).correct), rules);
    expect(m.phase).toBe('feedback');
    expect(m.lastResult?.correct).toBe(true);
    expect(m.scores.a).toBe(30);
  });
  it('blocca le risposte fuori dal turno attivo', () => {
    let m = createMatch(teams, demoQuiz().questions, 2, 'runner');
    expect(transition(m, answer(m, true))).toBe(m);
    m = transition(ready(m), { type: 'pause', reason: 'pausa' });
    expect(transition(m, answer(m, true))).toBe(m);
  });
});

describe('gioco scelto a caso a ogni turno tra quelli del profilo', () => {
  const sequence = (...values: number[]) => {
    let i = 0;
    return () => values[i++ % values.length];
  };
  it('chi può fare un solo gioco riceve sempre quello', () => {
    const turns = createTurns(
      teams,
      demoQuiz().questions,
      8,
      (id) => (id === 'p3' ? ['runner'] : ['archery', 'runner']),
      Math.random,
    );
    expect(turns.filter((t) => t.playerId === 'p3').every((t) => t.game === 'runner')).toBe(true);
  });
  it('tra più giochi permessi la scelta segue il generatore casuale', () => {
    const turns = createTurns(
      teams,
      demoQuiz().questions,
      4,
      () => ['archery', 'runner'],
      sequence(0.1, 0.9),
    );
    expect(turns.map((t) => t.game)).toEqual(['archery', 'runner', 'archery', 'runner']);
  });
  it('un profilo senza giochi validi ripiega sul tiro con l’arco', () => {
    expect(pickGame([], () => 0.5)).toBe('archery');
    expect(pickGame(['runner'], () => 0.99)).toBe('runner');
  });
  it('una partita mista alterna i giochi senza ripetere le domande', () => {
    const questions = demoQuiz().questions;
    let m = createMatch(teams, questions, 2, () => ['archery', 'runner'], sequence(0.1, 0.9));
    expect(m.mode).toBe('random');
    expect(turnGame(m)).toBe('archery');
    m = transition(m, { type: 'confirm', safe: true });
    const first = currentQuestion(m);
    m = transition(m, { type: 'answer', answer: first.correct, safe: true });
    expect(m.phase).toBe('feedback');
    expect(m.scores.a).toBe(10);
    m = transition(m, { type: 'next' });
    expect(turnGame(m)).toBe('runner');
    expect(currentQuestion(m).id).not.toBe(first.id);
    m = transition(m, { type: 'confirm', safe: true });
    m = transition(m, {
      type: 'answer',
      answer: currentQuestion(m).correct,
      safe: true,
      cursor: m.questionCursor,
    });
    // Nella corsa la porta giusta fa continuare il turno.
    expect(m.phase).toBe('playing');
    expect(m.scores.b).toBe(10);
  });
  it('le partite salvate senza gioco per turno usano il gioco della partita', () => {
    const m = createMatch(teams, demoQuiz().questions, 2, 'runner');
    const old = { ...m, turns: m.turns.map(({ game: _game, ...t }) => t) };
    expect(turnGame(old)).toBe('runner');
  });
});
