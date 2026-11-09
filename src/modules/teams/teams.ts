import { TEAM_COLORS, type PairHistory, type Team } from '../../core/types';

function cost(teams: Team[], history: PairHistory[]): number {
  return teams.reduce(
    (total, t) =>
      total +
      t.playerIds.reduce(
        (sum, p, i) =>
          sum +
          t.playerIds
            .slice(i + 1)
            .reduce(
              (s, q) =>
                s +
                history.reduce(
                  (h, match, age) =>
                    h +
                    (match.teams.some((team) => team.includes(p) && team.includes(q))
                      ? (age + 1) / Math.max(1, history.length)
                      : 0),
                  0,
                ),
              0,
            ),
        0,
      ),
    0,
  );
}
export function generateTeams(
  playerIds: string[],
  count: number,
  history: PairHistory[],
  random = Math.random,
): Team[] {
  const unique = [...new Set(playerIds)];
  if (!Number.isInteger(count) || count < 1 || count > Math.min(6, unique.length))
    throw new Error('Scegli da 1 a 6 squadre, senza superare i presenti.');
  let best: Team[] = [];
  let bestCost = Infinity;
  for (let attempt = 0; attempt < 80; attempt++) {
    const shuffled = [...unique];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const teams = Array.from({ length: count }, (_, i) => ({
      id: `team-${i}`,
      name: `Squadra ${i + 1}`,
      color: TEAM_COLORS[i],
      playerIds: shuffled.filter((_, n) => n % count === i),
    }));
    const score = cost(teams, history);
    if (score < bestCost) {
      best = teams;
      bestCost = score;
    }
  }
  return best;
}
export function movePlayer(teams: Team[], playerId: string, targetId: string): Team[] {
  if (!teams.some((t) => t.id === targetId)) return teams;
  return teams.map((t) => ({
    ...t,
    playerIds: [
      ...t.playerIds.filter((p) => p !== playerId),
      ...(t.id === targetId ? [playerId] : []),
    ],
  }));
}
