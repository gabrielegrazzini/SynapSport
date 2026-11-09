import { uid, type Match, type Question, type Team, type Turn } from '../../core/types';

export type MatchRules = { pointsPerCorrect: number };
export const defaultRules: MatchRules = { pointsPerCorrect: 10 };

export function createTurns(teams: Team[], questions: Question[], totalTurns: number): Turn[] {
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
    return {
      teamId: team.id,
      playerId: team.playerIds[Math.floor(index / teams.length) % team.playerIds.length],
      questionId: questions[index % questions.length].id,
    };
  });
}
export function createMatch(teams: Team[], questions: Question[], totalTurns: number): Match {
  const turns = createTurns(teams, questions, totalTurns);
  return {
    id: uid(),
    teams: structuredClone(teams),
    questions: structuredClone(questions),
    turns,
    turnIndex: 0,
    phase: 'preparation',
    scores: Object.fromEntries(teams.map((t) => [t.id, 0])),
    lastResult: null,
    pauseReason: null,
  };
}
export type MatchAction =
  | { type: 'confirm'; safe: boolean }
  | { type: 'pause'; reason: string }
  | { type: 'answer'; answer: boolean | null; safe: boolean }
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
      const question = match.questions.find((q) => q.id === turn.questionId)!;
      const correct = action.answer !== null && action.answer === question.correct;
      const points = correct ? rules.pointsPerCorrect : 0;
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
          : { ...match, turnIndex: match.turnIndex + 1, phase: 'preparation', lastResult: null };
  }
}
export const winners = (match: Match) =>
  match.teams.filter((t) => match.scores[t.id] === Math.max(...Object.values(match.scores)));
