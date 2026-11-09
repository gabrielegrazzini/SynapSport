import { describe, expect, it } from 'vitest';
import { generateQuestions, negate, splitSentences } from './generate';

describe('generatore locale di domande Vero/Falso', () => {
  const text =
    'Le piante usano la luce del Sole. La Luna è un satellite della Terra! I pesci vivono in acqua. Ok. I pinguini non sanno volare.';
  it('divide il testo in frasi utili e scarta quelle troppo corte', () => {
    expect(splitSentences(text)).toEqual([
      'Le piante usano la luce del Sole.',
      'La Luna è un satellite della Terra.',
      'I pesci vivono in acqua.',
      'I pinguini non sanno volare.',
    ]);
  });
  it('nega le frasi in modo affidabile o rinuncia', () => {
    expect(negate('La Luna è un satellite della Terra.')).toBe(
      'La Luna non è un satellite della Terra.',
    );
    expect(negate('I pinguini non sanno volare.')).toBe('I pinguini sanno volare.');
    expect(negate('Le piante usano la luce del Sole.')).toBe(null);
  });
  it('alterna domande vere e false, sempre da approvare', () => {
    const questions = generateQuestions(text);
    expect(questions.map((q) => q.correct)).toEqual([true, false, true, false]);
    expect(questions[1].standard.text).toBe('La Luna non è un satellite della Terra.');
    expect(questions.every((q) => !q.standard.approved)).toBe(true);
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
  });
  it('senza frasi adatte non genera nulla', () => {
    expect(generateQuestions('Ciao. Ok.')).toEqual([]);
  });
});
