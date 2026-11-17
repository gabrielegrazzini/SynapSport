import { z } from 'zod';
import { OLD_RAINBOW, type LocalData } from './types';
import { defaultPreferences } from '../modules/profiles/profiles';
import { bundledQuizzes, demoQuiz, questionSchema } from '../modules/quiz/quiz';

export const STORAGE_KEY = 'synapsport.local.v1';
const calibration = z
  .object({
    xMin: z.number().min(0).max(1),
    xMax: z.number().min(0).max(1),
    yMin: z.number().min(0).max(1),
    yMax: z.number().min(0).max(1),
    savedAt: z.string(),
  })
  .refine((c) => c.xMax - c.xMin >= 0.025 && c.yMax - c.yMin >= 0.025);
const angle = z.number().min(-180).max(180);
const bandCalibration = z.object({
  neutral: angle,
  left: angle,
  right: angle,
  neutralPitch: angle,
  up: angle.optional(),
  down: angle.optional(),
  savedAt: z.string(),
});
const preferencesSchema = z.object({
  arm: z.enum(['left', 'right']),
  seated: z.boolean(),
  releaseMode: z.enum(['button', 'gesture', 'dwell', 'bow']),
  sensitivity: z.number().min(0.5).max(3),
  drawThreshold: z.number().min(0.4).max(0.95),
  releaseThreshold: z.number().min(0.05).max(0.35),
  holdMs: z.number().min(200).max(2000),
  dwellMs: z.number().min(800).max(6000),
  timer: z.boolean(),
  timerSeconds: z.number().min(15).max(180),
  reducedMotion: z.boolean(),
  sound: z.boolean(),
  speech: z.boolean(),
  simplified: z.boolean(),
  // Profili salvati prima della corsa: valore predefinito, nessuna migrazione distruttiva.
  // Il vecchio valore predefinito (12 s) diventa il nuovo (6 s): la corsa è stata resa più veloce.
  runnerSeconds: z
    .number()
    .min(3)
    .max(30)
    .default(6)
    .transform((s) => (s === 12 ? 6 : s)),
  games: z
    .array(z.enum(['archery', 'runner']))
    .min(1)
    .default(['archery', 'runner']),
  calibration: calibration.nullable(),
  bandCalibration: bandCalibration.nullable().default(null),
});
const profileSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(40),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    // Profili salvati con la vecchia tavolozza: stesso colore, versione più vivida.
    .transform((c) => OLD_RAINBOW[c.toLowerCase()] ?? c),
  preferences: preferencesSchema,
});
const teamSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  playerIds: z.array(z.string()),
});
const storedQuestion = questionSchema.extend({
  standard: z.object({ text: z.string(), approved: z.boolean() }),
  simplified: z.object({ text: z.string(), approved: z.boolean() }).optional(),
});
const matchSchema = z
  .object({
    id: z.string(),
    mode: z.enum(['archery', 'runner', 'random']).default('archery'),
    teams: z.array(teamSchema).min(1),
    turns: z
      .array(
        z.object({
          teamId: z.string(),
          playerId: z.string(),
          questionId: z.string(),
          game: z.enum(['archery', 'runner']).optional(),
        }),
      )
      .min(1),
    questions: z.array(storedQuestion).min(1),
    turnIndex: z.number().int().min(0),
    questionCursor: z.number().int().min(0).default(0),
    streak: z.number().int().min(0).default(0),
    phase: z.enum(['preparation', 'playing', 'paused', 'feedback', 'finished']),
    scores: z.record(z.string(), z.number()),
    lastResult: z
      .object({ answer: z.boolean().nullable(), correct: z.boolean(), points: z.number() })
      .nullable(),
    pauseReason: z.string().nullable(),
  })
  .refine(
    (m) =>
      m.turnIndex < m.turns.length &&
      m.teams.every(
        (t) => t.playerIds.length > 0 && Number.isFinite(m.scores[t.id]) && m.scores[t.id] >= 0,
      ) &&
      new Set(m.teams.map((t) => t.id)).size === m.teams.length &&
      new Set(m.questions.map((q) => q.id)).size === m.questions.length &&
      m.turns.every(
        (t) =>
          m.teams.some((team) => team.id === t.teamId && team.playerIds.includes(t.playerId)) &&
          m.questions.some((q) => q.id === t.questionId && q.standard.approved),
      ),
  );
const schema = z
  .object({
    version: z.literal(1),
    profiles: z.array(profileSchema),
    groups: z.array(
      z.object({ id: z.string(), name: z.string(), profileIds: z.array(z.string()) }),
    ),
    quizzes: z.array(
      z.object({ id: z.string(), title: z.string(), questions: z.array(storedQuestion) }),
    ),
    history: z.array(
      z.object({ id: z.string(), playedAt: z.string(), teams: z.array(z.array(z.string())) }),
    ),
    match: matchSchema.nullable(),
  })
  .refine(
    (d) =>
      new Set(d.profiles.map((p) => p.id)).size === d.profiles.length &&
      d.groups.every((g) => g.profileIds.every((id) => d.profiles.some((p) => p.id === id))) &&
      (!d.match ||
        d.match.turns.every(
          (t) => t.playerId === 'guest' || d.profiles.some((p) => p.id === t.playerId),
        )),
  );

export function initialData(): LocalData {
  return {
    version: 1,
    profiles: ['Sofia', 'Luca', 'Emma', 'Tommaso'].map((name, i) => ({
      id: `player-${i}`,
      name,
      color: ['#ff1744', '#2962ff', '#00c853', '#aa00ff'][i],
      preferences: defaultPreferences(),
    })),
    groups: [
      {
        id: 'demo-group',
        name: 'Il nostro gruppo',
        profileIds: ['player-0', 'player-1', 'player-2', 'player-3'],
      },
    ],
    quizzes: [demoQuiz(), ...bundledQuizzes()],
    history: [],
    match: null,
  };
}
export function loadData(storage: Pick<Storage, 'getItem'>): {
  data: LocalData;
  warning: string | null;
} {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { data: initialData(), warning: null };
    const data: LocalData = schema.parse(JSON.parse(raw));
    // Never restore a live, armed turn after a reload.
    if (data.match?.phase === 'playing')
      data.match = {
        ...data.match,
        phase: 'paused',
        pauseReason: 'Partita recuperata. Conferma quando sei pronto.',
      };
    return { data, warning: null };
  } catch {
    return {
      data: initialData(),
      warning:
        'Dati locali non leggibili o memoria non disponibile. La demo è disponibile; i dati precedenti non sono stati sovrascritti.',
    };
  }
}
export function saveData(storage: Pick<Storage, 'setItem'>, data: LocalData): string | null {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return null;
  } catch {
    return 'Salvataggio locale non riuscito: lo spazio potrebbe essere esaurito. Mantieni aperta questa scheda.';
  }
}
