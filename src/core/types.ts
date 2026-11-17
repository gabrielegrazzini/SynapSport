export type Point = { x: number; y: number };
export type Calibration = {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  savedAt: string;
};
/**
 * Calibrazione del SynapBand reale per un giocatore: angoli assoluti del polso, in gradi,
 * misurati in posizione comoda (neutro) e inclinando verso sinistra e verso destra.
 */
export type BandCalibration = {
  neutral: number;
  left: number;
  right: number;
  neutralPitch: number;
  /** Inclinazione in avanti/indietro misurata verso l'alto e verso il basso (gradi). */
  up?: number;
  down?: number;
  savedAt: string;
};
export type Preferences = {
  arm: 'left' | 'right';
  /** Gioca con la webcam: il turno di questa persona accende la webcam, altrimenti controlli manuali. */
  seated: boolean;
  releaseMode: 'button' | 'gesture' | 'dwell' | 'bow';
  sensitivity: number;
  drawThreshold: number;
  releaseThreshold: number;
  holdMs: number;
  dwellMs: number;
  timer: boolean;
  timerSeconds: number;
  reducedMotion: boolean;
  sound: boolean;
  speech: boolean;
  simplified: boolean;
  /** Corsa al bivio: secondi per arrivare alla porta. Lunghi per default, nessuna gara di velocità. */
  runnerSeconds: number;
  /** Minigiochi a cui la persona può giocare: il gioco di ogni turno è scelto tra questi. */
  games: GameMode[];
  calibration: Calibration | null;
  /** Calibrazione del SynapBand reale; assente nei profili salvati prima del braccialetto. */
  bandCalibration?: BandCalibration | null;
};
export type Profile = { id: string; name: string; color: string; preferences: Preferences };
export type Group = { id: string; name: string; profileIds: string[] };
export type QuestionVersion = { text: string; approved: boolean };
export type Question = {
  id: string;
  type: 'true_false';
  standard: QuestionVersion;
  simplified?: QuestionVersion;
  correct: boolean;
  explanation: string;
};
export type Quiz = { id: string; title: string; questions: Question[] };
export type Team = { id: string; name: string; color: string; playerIds: string[] };
export type PairHistory = { id: string; playedAt: string; teams: string[][] };
/** `game` manca solo nelle partite salvate prima della scelta casuale del gioco. */
export type Turn = { teamId: string; playerId: string; questionId: string; game?: GameMode };
export type GameMode = 'archery' | 'runner';
export const GAME_MODES: GameMode[] = ['archery', 'runner'];
export const GAME_NAMES: Record<GameMode, string> = {
  archery: 'Tiro con l’arco',
  runner: 'Corsa al bivio',
};
/** Gioco della partita: uno fisso, oppure `random` = scelto a ogni turno. */
export type MatchMode = GameMode | 'random';
export type MatchPhase = 'preparation' | 'playing' | 'paused' | 'feedback' | 'finished';
export type ShotResult = { answer: boolean | null; correct: boolean; points: number };
export type Match = {
  id: string;
  /** Minigioco della partita. Le partite salvate prima della corsa sono 'archery'. */
  mode: MatchMode;
  teams: Team[];
  turns: Turn[];
  questions: Question[];
  turnIndex: number;
  /** Corsa: indice globale della prossima domanda, avanza a ogni porta. */
  questionCursor: number;
  /** Corsa: porte superate dal giocatore di turno. */
  streak: number;
  phase: MatchPhase;
  scores: Record<string, number>;
  lastResult: ShotResult | null;
  pauseReason: string | null;
};
export type LocalData = {
  version: 1;
  profiles: Profile[];
  groups: Group[];
  quizzes: Quiz[];
  history: PairHistory[];
  match: Match | null;
};
export const uid = () => crypto.randomUUID();
export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
/** Colori dei profili: l'arcobaleno, in tinte abbastanza piene da distinguersi bene. */
export const RAINBOW: { name: string; color: string }[] = [
  { name: 'Rosso', color: '#ff1744' },
  { name: 'Arancione', color: '#ff7a00' },
  { name: 'Giallo', color: '#ffd600' },
  { name: 'Verde', color: '#00c853' },
  { name: 'Azzurro', color: '#00b0ff' },
  { name: 'Blu', color: '#2962ff' },
  { name: 'Viola', color: '#aa00ff' },
];
/** Colori dei profili prima della tavolozza più vivida: vengono aggiornati al caricamento. */
export const OLD_RAINBOW: Record<string, string> = {
  '#e53935': '#ff1744',
  '#fb8c00': '#ff7a00',
  '#fdd835': '#ffd600',
  '#43a047': '#00c853',
  '#039be5': '#00b0ff',
  '#3949ab': '#2962ff',
  '#8e24aa': '#aa00ff',
};
export const TEAM_COLORS = ['#285c49', '#346ca2', '#a44e26', '#7654a0', '#a62f60', '#64712b'];
