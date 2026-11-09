import { describe, expect, it } from 'vitest';
import { generateTeams, movePlayer } from './teams';
const seeded = () => {
  let seed = 42;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
};

describe('squadre indipendenti dal gioco', () => {
  it('assegna tutti una volta e bilancia gruppi non divisibili', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const teams = generateTeams([...ids, 'a'], 3, [], seeded());
    expect(teams.flatMap((t) => t.playerIds).sort()).toEqual(ids);
    expect(teams.map((t) => t.playerIds.length)).toEqual([3, 2, 2]);
  });
  it('evita gli abbinamenti precedenti quando esiste un’alternativa', () => {
    const teams = generateTeams(
      ['a', 'b', 'c', 'd'],
      2,
      [
        {
          id: 'old',
          playedAt: '',
          teams: [
            ['a', 'b'],
            ['c', 'd'],
          ],
        },
      ],
      seeded(),
    );
    expect(teams.every((t) => !(t.playerIds.includes('a') && t.playerIds.includes('b')))).toBe(
      true,
    );
    expect(teams.every((t) => !(t.playerIds.includes('c') && t.playerIds.includes('d')))).toBe(
      true,
    );
  });
  it('rifiuta conteggi impossibili e supporta lo spostamento manuale senza duplicati', () => {
    expect(() => generateTeams([], 2, [])).toThrow();
    expect(() => generateTeams(['a'], 0, [])).toThrow();
    const teams = generateTeams(['a', 'b', 'c'], 2, [], seeded());
    const moved = movePlayer(teams, 'a', teams[0].id);
    expect(moved.flatMap((t) => t.playerIds).filter((p) => p === 'a')).toHaveLength(1);
    expect(moved[0].playerIds).toContain('a');
    expect(movePlayer(teams, 'a', 'invalid')).toBe(teams);
  });
});
