import {
  GAME_MODES,
  uid,
  type GameMode,
  type Match,
  type MatchMode,
  type Question,
  type Team,
  type Turn,
} from '../../core/types';

/**
 * `runnerMaxGates` limita una singola corsa: raggiunto il traguardo tocca comunque al prossimo,
 * così nessuno resta in campo all'infinito. Il limite è anche il numero di domande, per non
 * ripetere una domanda nella stessa corsa.
 */
export type MatchRules = { pointsPerCorrect: number; runnerMaxGates: number };
export const defaultRules: MatchRules = { pointsPerCorrect: 10, runnerMaxGates: 10 };

/** Giochi permessi a ogni giocatore, dal suo profilo. */
export type GamesFor = (playerId: string) => GameMode[];
/** Un gioco fisso per tutta la partita, oppure scelto a caso a ogni turno tra quelli permessi. */
export type GameChoice = GameMode | GamesFor;

export function pickGame(allowed: GameMode[], random: () => number = Math.random): GameMode {
  const list = allowed.filter((g) => GAME_MODES.includes(g));
  if (!list.length) return 'archery';
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

export function createTurns(
  teams: Team[],
  questions: Question[],
  totalTurns: number,
  games: GameChoice = 'archery',
  random: () => number = Math.random,
): Turn[] {
  if (!teams.length || teams.some((t) => !t.playerIds.length))
    throw new Error('Ogni squadra deve avere almeno un giocatore.');
  const allPlayers = teams.flatMap((t) => t.playerIds);
  if (new Set(allPlayers).size !== allPlayers.length)
    throw new Error('Un giocatore può appartenere a una sola squadra.');
  if (!questions.length || questions.some((q) => !q.standard.approved))
    throw new Error('Servono domande approvate.');
  if (new Set(teams.map((t) => t.id)).size !== teams.length)
    throw new Error('ID di squadra duplicato.');
  if (
    !Number.isInteger(totalTurns) ||
    totalTurns < teams.length ||
    totalTurns > 200 ||
    totalTurns % teams.length !== 0
  )
    throw new Error('Il numero di turni deve dare le stesse opportunità a ogni squadra.');
  return Array.from({ length: totalTurns }, (_, index) => {
    const team = teams[index % teams.length];
    const playerId = team.playerIds[Math.floor(index / teams.length) % team.playerIds.length];
    return {
      teamId: team.id,
      playerId,
      questionId: questions[index % questions.length].id,
      game: typeof games === 'string' ? games : pickGame(games(playerId), random),
    };
  });
}
export function createMatch(
  teams: Team[],
  questions: Question[],
  totalTurns: number,
  games: GameChoice = 'archery',
  random: () => number = Math.random,
): Match {
  const turns = createTurns(teams, questions, totalTurns, games, random);
  const mode: MatchMode = typeof games === 'string' ? games : 'random';
  return {
    id: uid(),
    mode,
    teams: structuredClone(teams),
    questions: structuredClone(questions),
    turns,
    turnIndex: 0,
    questionCursor: 0,
    streak: 0,
    phase: 'preparation',
    scores: Object.fromEntries(teams.map((t) => [t.id, 0])),
    lastResult: null,
    pauseReason: null,
  };
}
/** Gioco del turno attuale. Le partite salvate prima della scelta casuale usano `mode`. */
export function turnGame(match: Match): GameMode {
  return match.turns[match.turnIndex]?.game ?? (match.mode === 'random' ? 'archery' : match.mode);
}

/**
 * Domanda in campo. Nelle partite di solo tiro con l'arco è fissata dal turno; quando c'è la
 * corsa (sola o mista) un cursore unico avanza a ogni domanda, così non si ripetono finché ce
 * ne sono di nuove.
 */
export function currentQuestion(match: Match): Question {
  if (match.mode !== 'archery')
    return match.questions[match.questionCursor % match.questions.length];
  const turn = match.turns[match.turnIndex];
  return match.questions.find((q) => q.id === turn.questionId)!;
}
export const runnerGateLimit = (match: Match, rules = defaultRules) =>
  Math.max(1, Math.min(rules.runnerMaxGates, match.questions.length));

export type MatchAction =
  | { type: 'confirm'; safe: boolean }
  | { type: 'pause'; reason: string }
  // `cursor` identifica la porta nella corsa: un evento ripetuto o in ritardo non risponde
  // alla domanda successiva.
  | { type: 'answer'; answer: boolean | null; safe: boolean; cursor?: number }
  | { type: 'next' };

export function transition(match: Match, action: MatchAction, rules = defaultRules): Match {
  switch (action.type) {
    case 'confirm':
      return action.safe && (match.phase === 'preparation' || match.phase === 'paused')
        ? { ...match, phase: 'playing', pauseReason: null }
        : match;
    case 'pause':
      return match.phase === 'playing'
        ? { ...match, phase: 'paused', pauseReason: action.reason }
        : match;
    case 'answer': {
      if (match.phase !== 'playing' || !action.safe) return match;
      const turn = match.turns[match.turnIndex];
      const game = turnGame(match);
      if (game === 'runner' && action.cursor !== match.questionCursor) return match;
      const question = currentQuestion(match);
      const correct = action.answer !== null && action.answer === question.correct;
      const points = correct ? rules.pointsPerCorrect : 0;
      if (game === 'runner') {
        const streak = match.streak + (correct ? 1 : 0);
        // Porta giusta: si continua a correre. Porta sbagliata o traguardo: tocca al prossimo.
        // Il feedback mostra ancora la domanda appena giocata; il cursore avanza con `next`.
        const runOver = !correct || streak >= runnerGateLimit(match, rules);
        return {
          ...match,
          phase: runOver ? 'feedback' : 'playing',
          questionCursor: match.questionCursor + (runOver ? 0 : 1),
          streak,
          lastResult: { answer: action.answer, correct, points },
          scores: { ...match.scores, [turn.teamId]: match.scores[turn.teamId] + points },
        };
      }
      return {
        ...match,
        phase: 'feedback',
        lastResult: { answer: action.answer, correct, points },
        scores: { ...match.scores, [turn.teamId]: match.scores[turn.teamId] + points },
      };
    }
    case 'next':
      return match.phase !== 'feedback'
        ? match
        : match.turnIndex + 1 >= match.turns.length
          ? { ...match, phase: 'finished' }
          : {
              ...match,
              turnIndex: match.turnIndex + 1,
              phase: 'preparation',
              lastResult: null,
              streak: 0,
              questionCursor: match.questionCursor + (match.mode !== 'archery' ? 1 : 0),
            };
  }
}
export const winners = (match: Match) =>
  match.teams.filter((t) => match.scores[t.id] === Math.max(...Object.values(match.scores)));
