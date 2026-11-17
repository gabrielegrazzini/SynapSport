import { GAME_MODES, type LocalData, type Preferences, type Profile } from '../../core/types';

export const defaultPreferences = (): Preferences => ({
  arm: 'right',
  seated: true,
  releaseMode: 'button',
  sensitivity: 1,
  drawThreshold: 0.65,
  releaseThreshold: 0.3,
  holdMs: 400,
  dwellMs: 1800,
  timer: false,
  timerSeconds: 45,
  reducedMotion: false,
  sound: false,
  speech: false,
  simplified: false,
  runnerSeconds: 6,
  games: [...GAME_MODES],
  calibration: null,
  bandCalibration: null,
});
export const guestProfile = (): Profile => ({
  id: 'guest',
  name: 'Ospite',
  color: '#7654a0',
  preferences: defaultPreferences(),
});

// Remove all references, including a suspended match, rather than leaving a name in a snapshot.
export function deleteProfile(data: LocalData, id: string): LocalData {
  return {
    ...data,
    profiles: data.profiles.filter((p) => p.id !== id),
    groups: data.groups.map((g) => ({ ...g, profileIds: g.profileIds.filter((p) => p !== id) })),
    history: data.history.map((h) => ({
      ...h,
      teams: h.teams.map((t) => t.filter((p) => p !== id)),
    })),
    match: data.match?.turns.some((t) => t.playerId === id) ? null : data.match,
  };
}
