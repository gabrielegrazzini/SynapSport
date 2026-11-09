import { describe, expect, it } from 'vitest';
import { createMatch, createTurns, transition, winners } from './match';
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
      { pointsPerCorrect: 7 },
    );
    expect(result.scores.a).toBe(7);
  });
});
