import type { Question } from '../../core/types';

// "✨ Genera" senza servizi esterni: un generatore semplice e prevedibile per il prototipo.
// Prende le frasi del materiale e ne fa domande Vero/Falso: alcune restano vere, altre vengono
// negate per diventare false. Le domande vanno sempre riviste una per una prima di salvarle.
// Per collegare un'IA vera basta sostituire questa funzione mantenendo la stessa firma.

const MIN = 15;
const MAX = 220;
// Verbi che si possono negare in modo sicuro inserendo "non" davanti.
const VERBS = [
  'è',
  'sono',
  'ha',
  'hanno',
  'può',
  'possono',
  'si trova',
  'si trovano',
  'vive',
  'vivono',
  'produce',
  'producono',
  'contiene',
  'contengono',
  'serve',
  'servono',
];

export function splitSentences(text: string): string[] {
  const seen = new Set<string>();
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim().replace(/[.!?…:;,\s]+$/, ''))
    .filter((s) => s.length >= MIN && s.length <= MAX && /[a-zà-ù]/i.test(s))
    .filter((s) => {
      const key = s.toLocaleLowerCase('it');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((s) => `${s.charAt(0).toLocaleUpperCase('it')}${s.slice(1)}.`);
}

/** Versione falsa della frase, oppure null se non si sa negarla in modo affidabile. */
export function negate(sentence: string): string | null {
  // Una frase già negativa diventa falsa togliendo il "non".
  const negative = sentence.replace(/(^|\s)non\s+/i, '$1');
  if (negative !== sentence) return negative.charAt(0).toLocaleUpperCase('it') + negative.slice(1);
  for (const verb of VERBS) {
    const pattern = new RegExp(`(^|\\s)(${verb})(?=\\s)`, 'i');
    if (pattern.test(sentence)) return sentence.replace(pattern, '$1non $2');
  }
  return null;
}

export function generateQuestions(text: string, max = 10): Question[] {
  return splitSentences(text)
    .slice(0, max)
    .map((sentence, i) => {
      // Una domanda su due prova a essere falsa, così le risposte sono equilibrate.
      const falseVersion = i % 2 === 1 ? negate(sentence) : null;
      return {
        id: `q${i + 1}`,
        type: 'true_false' as const,
        standard: { text: falseVersion ?? sentence, approved: false },
        correct: falseVersion === null,
        explanation:
          falseVersion === null
            ? `Lo dice il materiale: «${sentence}»`
            : `Nel materiale si legge invece: «${sentence}»`,
      };
    });
}
