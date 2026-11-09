import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Crosshair,
  Flag,
  Hand,
  MoveUpRight,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Volume2,
  Waves,
} from 'lucide-react';
import { clamp, type Match, type Point, type Profile, type Team } from '../core/types';
import { hitTest, TARGETS } from '../modules/games/archery';
import { ReleaseGesture } from '../modules/gestures/fusion';
import { questionText } from '../modules/quiz/quiz';
import type { Sensors } from '../modules/sensors/useSensors';
import { defaultRules, type MatchAction } from '../modules/turns/match';
import { ArcheryField } from './ArcheryField';
import { CameraPanel } from './CameraPanel';
import { Results } from './Results';
import { PageHeading, Tag } from './shared';

type Props = {
  match: Match | null;
  profile: Profile;
  sensors: Sensors;
  onPrepare: () => void;
  onGuest: () => void;
  onAction: (action: MatchAction) => void;
  onCalibrate: () => void;
};
function speak(text: string): string | null {
  if (!('speechSynthesis' in window))
    return 'La lettura vocale non è supportata da questo browser.';
  const voices = speechSynthesis
    .getVoices()
    .filter((v) => v.localService && v.lang.startsWith('it'));
  if (!voices.length)
    return 'Nessuna voce italiana locale disponibile. Installa una voce italiana nel sistema e riprova.';
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voices[0];
  utterance.lang = 'it-IT';
  utterance.rate = 0.88;
  speechSynthesis.speak(utterance);
  return null;
}
function playTone(correct: boolean) {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.connect(gain);
  gain.connect(context.destination);
  gain.gain.value = 0.06;
  oscillator.frequency.value = correct ? 660 : 300;
  oscillator.start();
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.25);
  oscillator.stop(context.currentTime + 0.3);
  oscillator.onended = () => {
    void context.close();
  };
}

export function GamePage({
  match,
  profile,
  sensors,
  onPrepare,
  onGuest,
  onAction,
  onCalibrate,
}: Props) {
  const prefs = profile.preferences;
  const playing = match?.phase === 'playing';
  const turn = match?.turns[match.turnIndex];
  const team = match?.teams.find((t) => t.id === turn?.teamId);
  const question = match?.questions.find((q) => q.id === turn?.questionId);
  const [shot, setShot] = useState<{ point: Point; id: number } | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(prefs.timerSeconds);
  const [dwellProgress, setDwellProgress] = useState(0);
  const [readyGesture, setReadyGesture] = useState(false);
  const readySince = useRef<number | null>(null);
  const gesture = useRef(new ReleaseGesture());
  const dwell = useRef<{ answer: boolean; since: number; point: Point } | null>(null);
  const ref = useRef({ sensors, match, onAction, prefs });
  ref.current = { sensors, match, onAction, prefs };
  const previousSource = useRef(sensors.source);
  const previousPrefs = useRef(prefs);

  const aim = useCallback((point: Point) => {
    const { sensors: s, prefs: p } = ref.current;
    const c = p.calibration ?? { xMin: 0.12, xMax: 0.88, yMin: 0.12, yMax: 0.88 };
    s.setManualAim({
      x: clamp(c.xMin + (0.5 + (point.x - 0.5) / p.sensitivity) * (c.xMax - c.xMin)),
      y: clamp(c.yMin + (0.5 + (point.y - 0.5) / p.sensitivity) * (c.yMax - c.yMin)),
    });
  }, []);
  const release = useCallback(() => {
    const { match: m, sensors: s, onAction: dispatch } = ref.current;
    if (m?.phase !== 'playing' || !s.frame.valid || !s.bandConnected) return;
    setShot({ point: { x: s.frame.x, y: s.frame.y }, id: performance.now() });
    dispatch({ type: 'answer', answer: hitTest(s.frame), safe: true });
  }, []);
  useEffect(() => {
    setShot(null);
    setRemaining(prefs.timerSeconds);
    setSpeechError(null);
    setReadyGesture(false);
    return () => {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    };
  }, [match?.id, match?.turnIndex, prefs.timerSeconds]);
  useEffect(() => {
    if (playing && (!sensors.frame.valid || !sensors.bandConnected))
      onAction({
        type: 'pause',
        reason: !sensors.bandConnected
          ? 'SynapBand disconnesso. Ricollegalo e conferma per riprendere.'
          : (sensors.frame.reason ?? 'Tracciamento incerto.'),
      });
  }, [playing, sensors.frame.valid, sensors.frame.reason, sensors.bandConnected, onAction]);
  useEffect(() => {
    if (previousSource.current !== sensors.source || previousPrefs.current !== prefs) {
      if (playing)
        onAction({
          type: 'pause',
          reason: 'Controlli aggiornati. Verifica il mirino e conferma per riprendere.',
        });
      gesture.current.reset();
      dwell.current = null;
      readySince.current = null;
    }
    previousSource.current = sensors.source;
    previousPrefs.current = prefs;
  }, [sensors.source, prefs, playing, onAction]);
  useEffect(() => {
    const frame = sensors.frame;
    if (gesture.current.update(frame, prefs, !!playing) && prefs.releaseMode === 'gesture')
      release();
    if (!playing || !frame.valid || prefs.releaseMode !== 'dwell') {
      dwell.current = null;
      setDwellProgress(0);
      return;
    }
    const target = hitTest(frame);
    if (target === null) {
      dwell.current = null;
      setDwellProgress(0);
      return;
    }
    if (
      !dwell.current ||
      dwell.current.answer !== target ||
      Math.hypot(frame.x - dwell.current.point.x, frame.y - dwell.current.point.y) > 0.055
    )
      dwell.current = { answer: target, since: frame.timestamp, point: frame };
    const progress = (frame.timestamp - dwell.current.since) / prefs.dwellMs;
    setDwellProgress(Math.min(1, progress));
    if (progress >= 1) {
      dwell.current = null;
      release();
    }
  }, [sensors.frame, prefs, playing, release]);
  useEffect(() => {
    const sample = sensors.primary.current;
    if (
      !readyGesture ||
      (match?.phase !== 'preparation' && match?.phase !== 'paused') ||
      !sensors.frame.valid ||
      !sample?.raised ||
      sample.source !== 'camera'
    ) {
      readySince.current = null;
      return;
    }
    readySince.current ??= performance.now();
    if (performance.now() - readySince.current > 1200) {
      setReadyGesture(false);
      onAction({ type: 'confirm', safe: true });
    }
  }, [sensors.frame, match?.phase, readyGesture, sensors.primary, onAction]);
  useEffect(() => {
    if (!playing || !prefs.timer) return;
    const timer = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(timer);
  }, [playing, prefs.timer]);
  useEffect(() => {
    if (playing && prefs.timer && remaining === 0)
      onAction({ type: 'answer', answer: null, safe: true });
  }, [remaining, playing, prefs.timer, onAction]);
  useEffect(() => {
    if (playing && prefs.speech && question)
      setSpeechError(speak(`${questionText(question, prefs.simplified)}. Vero o falso?`));
    return () => {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    };
  }, [playing, prefs.speech, prefs.simplified, question]);
  useEffect(() => {
    if (match?.phase === 'feedback' && prefs.sound) {
      try {
        playTone(!!match.lastResult?.correct);
      } catch {
        /* audio is optional */
      }
    }
  }, [match?.phase, match?.lastResult, prefs.sound]);

  if (match?.phase === 'finished') return <Results match={match} onNew={onPrepare} />;
  const text = question
    ? questionText(question, prefs.simplified)
    : 'Le piante usano la luce del Sole per nutrirsi.';
  const recentVibration =
    sensors.vibration && sensors.frame.timestamp - sensors.vibration.time < 2500;
  return (
    <>
      <PageHeading
        eyebrow="IMPARARE IN MOVIMENTO. INSIEME."
        title={match ? 'Un bersaglio, una scoperta.' : 'Il movimento incontra la scoperta.'}
        action={
          <button className="button secondary" onClick={onPrepare}>
            Prepara partita
            <ArrowUpRight size={17} />
          </button>
        }
      >
        {match
          ? 'Prenditi il tuo tempo. Qui conta partecipare.'
          : 'Un gioco di squadra, al ritmo di ognuno. Pronti a fare centro?'}
      </PageHeading>
      <div className="game-layout">
        <div className="game-main">
          <section className="card game-card">
            <div className="game-topline">
              <span className="game-icon">
                <MoveUpRight size={20} />
              </span>
              <div>
                <h2>Tiro con l’arco</h2>
                <span>Muoviti, scegli, fai centro.</span>
              </div>
              <Tag tone="muted">
                {match ? `Turno ${match.turnIndex + 1} di ${match.turns.length}` : 'Minigioco 01'}
              </Tag>
            </div>
            <div className="question-box">
              <div className="question-label">
                <span>LA DOMANDA</span>
                {prefs.timer && playing ? (
                  <span className="timer">
                    <Timer size={14} />
                    {remaining} s
                  </span>
                ) : (
                  <span>Senza fretta</span>
                )}
              </div>
              <div className="question-line">
                <h2>{text}</h2>
                <button
                  className="icon-button"
                  aria-label="Leggi domanda e risposte"
                  onClick={() => setSpeechError(speak(`${text}. Risposte: vero, falso.`))}
                >
                  <Volume2 size={21} />
                </button>
              </div>
              {speechError && (
                <p className="inline-error" role="status">
                  {speechError}
                </p>
              )}
            </div>
            <ArcheryField
              aim={sensors.frame}
              enabled={!!playing && sensors.frame.valid}
              manual={sensors.source === 'manual'}
              reducedMotion={prefs.reducedMotion}
              shot={shot}
              onAim={aim}
              onTarget={(answer) => aim(TARGETS.find((t) => t.answer === answer)!)}
              onRelease={release}
              dwellProgress={dwellProgress}
            />
            <div className="game-controls">
              {!match ? (
                <>
                  <div>
                    <strong>Il primo passo? Provare.</strong>
                    <span>Nessun dispositivo necessario.</span>
                  </div>
                  <button className="button primary" onClick={onGuest}>
                    Prova come ospite
                    <Play size={17} />
                  </button>
                </>
              ) : match.phase === 'feedback' ? (
                <div
                  className={`feedback ${match.lastResult?.correct ? 'correct' : 'incorrect'}`}
                  role="status"
                >
                  <span className="feedback-icon">
                    {match.lastResult?.correct ? <Check /> : <Sparkles />}
                  </span>
                  <div>
                    <strong>
                      {match.lastResult?.correct
                        ? 'Centro! Risposta corretta.'
                        : match.lastResult?.answer === null
                          ? 'Il tiro non ha raggiunto un bersaglio.'
                          : 'Ci siamo quasi. Scopriamo insieme!'}
                    </strong>
                    <p>{question?.explanation}</p>
                    <span>
                      {match.lastResult?.correct
                        ? `+${match.lastResult.points} punti alla squadra`
                        : 'La risposta corretta è ' + (question?.correct ? 'VERO' : 'FALSO') + '.'}
                    </span>
                  </div>
                  <button className="button primary" onClick={() => onAction({ type: 'next' })}>
                    {match.turnIndex + 1 === match.turns.length
                      ? 'Vedi risultati'
                      : 'Prossimo turno'}
                    <ArrowRight size={17} />
                  </button>
                </div>
              ) : playing ? (
                <>
                  <div className="aim-shortcuts">
                    {sensors.source === 'manual' &&
                      TARGETS.map((t) => (
                        <button
                          key={String(t.answer)}
                          className="button small secondary"
                          onClick={() => aim(t)}
                        >
                          <Crosshair size={14} />
                          {t.answer ? 'Mira VERO' : 'Mira FALSO'}
                        </button>
                      ))}
                  </div>
                  <div className="control-buttons">
                    <button
                      className="icon-button"
                      aria-label="Metti in pausa"
                      onClick={() =>
                        onAction({
                          type: 'pause',
                          reason: 'Prenditi una pausa. Riprendi quando vuoi.',
                        })
                      }
                    >
                      <Pause size={18} />
                    </button>
                    <button className="button primary" onClick={release}>
                      <MoveUpRight size={18} />
                      Scocca la freccia
                    </button>
                  </div>
                </>
              ) : (
                <div className="preparation">
                  <span className="prep-icon">
                    <Hand size={23} />
                  </span>
                  <div>
                    <strong>
                      {match.phase === 'paused'
                        ? 'Un momento di pausa.'
                        : `Tocca a ${profile.name}!`}
                    </strong>
                    <p>
                      {match.phase === 'paused'
                        ? match.pauseReason
                        : 'Passa il SynapBand, sistemalo comodamente e conferma. I tiri sono bloccati.'}
                    </p>
                  </div>
                  <button
                    className="button primary"
                    disabled={!sensors.bandConnected || !sensors.frame.valid}
                    onClick={() => onAction({ type: 'confirm', safe: true })}
                  >
                    <Play size={17} />
                    {match.phase === 'paused' ? 'Riprendi il turno' : 'Sono pronto'}
                  </button>
                </div>
              )}
            </div>
            {match && match.phase !== 'feedback' && (
              <div className="game-help">
                <ShieldCheck size={14} />
                <span>
                  {playing
                    ? prefs.releaseMode === 'dwell'
                      ? `Mantieni il mirino sul bersaglio per ${prefs.dwellMs / 1000} s. Puoi anche usare il pulsante.`
                      : prefs.releaseMode === 'gesture'
                        ? 'Piega il braccio, mantieni e poi distendi per rilasciare. Puoi usare il pulsante.'
                        : 'Usa il pulsante per scoccare. Con il mirino attivo puoi usare frecce e barra spaziatrice.'
                    : 'Movimenti ignorati fino alla conferma.'}
                </span>
              </div>
            )}
          </section>
          <div className="under-game">
            <div>
              <span className="circle-icon">
                <Hand size={20} />
              </span>
              <span>
                <strong>Il gioco si adatta a te</strong>
                <small>Movimenti piccoli, possibilità grandi.</small>
              </span>
            </div>
            <button className="text-button" onClick={onCalibrate}>
              Calibra il movimento
              <ChevronRight size={16} />
            </button>
          </div>
          {sensors.source === 'manual' && prefs.releaseMode === 'gesture' && playing && (
            <div className="card sim-draw">
              <label>
                Tensione dell’arco simulata
                <input
                  aria-label="Tensione simulata"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  defaultValue="0"
                  onChange={(e) => sensors.setDraw(Number(e.target.value))}
                />
              </label>
              <span>Porta sopra la soglia, mantieni, poi rilascia.</span>
            </div>
          )}
        </div>
        <aside className="game-aside">
          <CameraPanel
            sensors={sensors}
            profile={profile}
            team={team}
            turnKey={match ? `${match.id}-${match.turnIndex}` : undefined}
          />
          <section className="card band-card">
            <div className="card-title">
              <Waves size={19} />
              <h3>SynapBand</h3>
              <Tag tone="amber">Simulatore</Tag>
            </div>
            <div className="band-status">
              <span className={`status-dot ${!sensors.bandConnected ? 'off' : ''}`} />
              <strong>
                {sensors.bandConnected
                  ? 'Collegato, pronto a seguirti'
                  : 'Disconnesso · turno sospeso'}
              </strong>
            </div>
            <div className={`vibration-strip ${recentVibration ? 'vibrating' : ''}`} role="status">
              <RadioWaves active={!!recentVibration} />
              <span>
                {recentVibration
                  ? `Vibrazione simulata · ${sensors.vibration?.pattern === 'turn' ? 'tocca a te' : sensors.vibration?.pattern === 'correct' ? 'risposta corretta' : 'riprova'}`
                  : 'Le vibrazioni compariranno qui'}
              </span>
            </div>
            <button
              className="text-button"
              onClick={() =>
                sensors.bandConnected ? sensors.band.disconnect() : void sensors.band.connect()
              }
            >
              {sensors.bandConnected ? 'Simula disconnessione' : 'Ricollega simulatore'}
              <RotateCcw size={13} />
            </button>
          </section>
          <Scoreboard match={match} activeTeam={team} />
          {match &&
            (match.phase === 'preparation' || match.phase === 'paused') &&
            sensors.source === 'camera' && (
              <button
                className="button secondary"
                onClick={() => setReadyGesture((v) => !v)}
                disabled={!sensors.frame.valid}
              >
                {readyGesture ? 'Alza la mano per 1,2 secondi' : 'Conferma con un gesto'}
              </button>
            )}
        </aside>
      </div>
      {!match && (
        <div className="welcome-note">
          <span className="welcome-star">✳</span>
          <p>
            <strong>Ognuno ha il suo modo di fare centro.</strong> Una domanda alla volta, una
            squadra al tuo fianco.
          </p>
          <span>FATTO PER STARE INSIEME</span>
        </div>
      )}
    </>
  );
}
function RadioWaves({ active }: { active: boolean }) {
  return <Waves size={22} className={active ? 'haptic-icon' : ''} />;
}
function Scoreboard({ match, activeTeam }: { match: Match | null; activeTeam?: Team }) {
  return (
    <section className="card scoreboard">
      <div className="card-title">
        <Flag size={18} />
        <h3>Le squadre</h3>
        <span className="subtle">PUNTI</span>
      </div>
      {match ? (
        match.teams.map((team) => (
          <div className={`score-row ${team.id === activeTeam?.id ? 'current' : ''}`} key={team.id}>
            <span className="team-dot" style={{ background: team.color }} />
            <span>
              {team.name}
              {team.id === activeTeam?.id && <small>In campo</small>}
            </span>
            <strong>{match.scores[team.id]}</strong>
          </div>
        ))
      ) : (
        <div className="score-empty">
          <span className="team-dot" />
          <span className="team-dot blue" />
          <p>
            Insieme si impara meglio.
            <br />
            Prepara le tue squadre!
          </p>
        </div>
      )}
      <p className="score-rule">
        <ShieldCheck size={13} />
        {defaultRules.pointsPerCorrect} punti per ogni risposta corretta.
        <br />
        Nessuna gara di velocità.
      </p>
    </section>
  );
}
