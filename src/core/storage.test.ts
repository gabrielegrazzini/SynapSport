import { describe, expect, it } from 'vitest';
import { initialData, loadData, saveData } from './storage';
import { deleteProfile } from '../modules/profiles/profiles';
import { createMatch, transition } from '../modules/turns/match';
import { generateTeams } from '../modules/teams/teams';

describe('profili e persistenza locale', () => {
  it('elimina completamente un profilo e i riferimenti anche nella partita', () => {
    const data = initialData();
    const id = data.profiles[0].id;
    data.match = createMatch(
      generateTeams(
        data.profiles.map((p) => p.id),
        2,
        [],
      ),
      data.quizzes[0].questions,
      8,
    );
    data.history = [{ id: 'h', playedAt: '', teams: [[id, 'player-1']] }];
    const deleted = deleteProfile(data, id);
    expect(JSON.stringify(deleted)).not.toContain(`"${id}"`);
    expect(deleted.match).toBe(null);
    expect(data.profiles).toHaveLength(4);
  });
  it('ricarica la partita in pausa e conserva punteggi e preferenze personali', () => {
    const data = initialData();
    data.profiles[0].preferences.arm = 'left';
    data.match = transition(
      createMatch(
        generateTeams(
          data.profiles.map((p) => p.id),
          2,
          [],
        ),
        data.quizzes[0].questions,
        8,
      ),
      { type: 'confirm', safe: true },
    );
    const restored = loadData({ getItem: () => JSON.stringify(data) });
    expect(restored.warning).toBe(null);
    expect(restored.data.match?.phase).toBe('paused');
    expect(restored.data.profiles[0].preferences.arm).toBe('left');
    expect(restored.data.match?.scores).toEqual(data.match.scores);
  });
  it('segnala corruzione e quota esaurita senza chiamate remote', () => {
    expect(loadData({ getItem: () => '{bad' }).warning).toBeTruthy();
    expect(
      saveData(
        {
          setItem: () => {
            throw new Error('quota');
          },
        },
        initialData(),
      ),
    ).toContain('Salvataggio locale non riuscito');
  });
  it('rifiuta una partita incoerente invece di ripristinare risultati non leggibili', () => {
    const data = initialData();
    data.match = createMatch(
      generateTeams(
        data.profiles.map((p) => p.id),
        2,
        [],
      ),
      data.quizzes[0].questions,
      8,
    );
    data.match.scores = {};
    expect(loadData({ getItem: () => JSON.stringify(data) }).warning).toBeTruthy();
  });
  it('carica i dati salvati prima della corsa al bivio con valori predefiniti', () => {
    const data = initialData();
    data.match = createMatch(
      generateTeams(
        data.profiles.map((p) => p.id),
        2,
        [],
      ),
      data.quizzes[0].questions,
      8,
    );
    const old = JSON.parse(JSON.stringify(data));
    delete old.match.mode;
    delete old.match.questionCursor;
    delete old.match.streak;
    for (const p of old.profiles) delete p.preferences.runnerSeconds;
    const restored = loadData({ getItem: () => JSON.stringify(old) });
    expect(restored.warning).toBe(null);
    expect(restored.data.match?.mode).toBe('archery');
    expect(restored.data.match?.questionCursor).toBe(0);
    expect(restored.data.profiles[0].preferences.runnerSeconds).toBe(6);
  });
});
