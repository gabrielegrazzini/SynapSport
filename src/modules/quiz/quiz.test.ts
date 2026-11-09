import { describe, expect, it } from 'vitest';
import {
  bundledQuizzes,
  createQuizPrompt,
  demoQuiz,
  editQuestion,
  importQuiz,
  playableQuestions,
  questionText,
  quizExample,
} from './quiz';

describe('quiz e approvazioni', () => {
  it('importa un JSON valido senza fidarsi di approvazioni esterne', () => {
    const file = structuredClone(quizExample);
    const q = importQuiz(
      JSON.stringify({
        ...file,
        questions: file.questions.map((q) => ({
          ...q,
          standard: { ...q.standard, approved: true },
          simplified: { ...q.simplified, approved: true },
        })),
      }),
    );
    expect(playableQuestions(q)).toHaveLength(0);
    expect(q.questions[0].simplified?.approved).toBe(false);
  });
  it('segnala errori di sintassi, versione, risposta e ID duplicati', () => {
    expect(() => importQuiz('{')).toThrow('JSON non valido');
    expect(() => importQuiz(JSON.stringify({ ...quizExample, version: 2 }))).toThrow('version');
    expect(() =>
      importQuiz(
        JSON.stringify({
          ...quizExample,
          questions: [{ ...quizExample.questions[0], correct: 'true' }],
        }),
      ),
    ).toThrow('correct');
    expect(() =>
      importQuiz(
        JSON.stringify({
          ...quizExample,
          questions: [...quizExample.questions, ...quizExample.questions],
        }),
      ),
    ).toThrow('ID duplicato');
  });
  it('impedisce uso di versioni non approvate e applica il fallback standard', () => {
    const q = structuredClone(demoQuiz().questions[0]);
    expect(questionText(q, true)).toBe(q.simplified!.text);
    q.simplified!.approved = false;
    expect(questionText(q, true)).toBe(q.standard.text);
    q.standard.approved = false;
    expect(() => questionText(q, false)).toThrow('non approvata');
    expect(() => questionText(q, true)).toThrow('non approvata');
  });
  it('revoca solo la versione modificata, o entrambe per risposta e spiegazione', () => {
    const q = demoQuiz().questions[0];
    expect(
      editQuestion(q, { standard: { text: 'Nuovo testo', approved: true } }).standard.approved,
    ).toBe(false);
    expect(
      editQuestion(q, { simplified: { text: 'Altro testo', approved: true } }).simplified?.approved,
    ).toBe(false);
    for (const patch of [{ correct: !q.correct }, { explanation: 'Una nuova spiegazione.' }]) {
      const edited = editQuestion(q, patch);
      expect(edited.standard.approved).toBe(false);
      expect(edited.simplified?.approved).toBe(false);
    }
    expect(q.standard.approved).toBe(true);
  });
  it('genera solo un prompt testuale con materiale delimitato e due versioni', () => {
    const prompt = createQuizPrompt('Il Sole è una stella.');
    expect(prompt).toContain('<<<MATERIALI>>>\nIl Sole è una stella.');
    expect(prompt).toContain('simplified');
    expect(prompt).toContain('revisione umana');
  });
  it('i materiali già pronti sono validi, approvati e giocabili', () => {
    const quizzes = bundledQuizzes();
    expect(quizzes.map((q) => q.title)).toEqual(['Inglese: la frutta', 'La Prima guerra mondiale']);
    for (const quiz of quizzes) {
      expect(playableQuestions(quiz)).toHaveLength(quiz.questions.length);
      expect(new Set(quiz.questions.map((q) => q.id)).size).toBe(quiz.questions.length);
      const truths = quiz.questions.filter((q) => q.correct).length;
      // Risposte vere e false bilanciate.
      expect(Math.abs(truths * 2 - quiz.questions.length)).toBeLessThanOrEqual(2);
    }
  });
});
