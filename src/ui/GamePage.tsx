import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Crosshair,
  Footprints,
  MoveUpRight,
  Pause,
  Play,
  Sparkles,
  Timer,
  Volume2,
} from 'lucide-react';
import {
  clamp,
  GAME_NAMES,
  type GameMode,
  type Match,
  type Point,
  type Profile,
} from '../core/types';
import { hitTest, TARGETS } from '../modules/games/archery';
import { gateProgress, laneAtGate, laneFromAim, LANES, type Lane } from '../modules/games/runner';
import { ReleaseGesture } from '../modules/gestures/fusion';
import { questionText } from '../modules/quiz/quiz';
import type { Sensors } from '../modules/sensors/useSensors';
import {
  currentQuestion,
  defaultRules,
  runnerGateLimit,
  turnGame,
  type MatchAction,
} from '../modules/turns/match';
import { ArcheryField } from './ArcheryField';
import { RunnerField } from './RunnerField';
import { CameraPip } from './CameraPip';
import { BowRelease } from '../modules/gestures/bow';
import { Results } from './Results';
import { PageHeading, Tag } from './shared';
import { CameraPanel } from './CameraPanel';

type Props = {
  match: Match | null;
  profile: Profile;
  sensors: Sensors;
  readyAllowed: boolean;
  onPrepare: () => void;
  onGuest: (mode: GameMode) => void;
  onAction: (action: MatchAction) => void;
};
/** Tempo per leggere l'esito prima che compaia il prossimo giocatore. */
const FEEDBACK_MS = 5000;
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
  readyAllowed,
  onPrepare,
  onGuest,
  onAction,
}: Props) {
  const prefs = profile.preferences;
  const playing = match?.phase === 'playing';
  const question = match ? currentQuestion(match) : undefined;
  const runner = !!match && turnGame(match) === 'runner';
  const [shot, setShot] = useState<{ point: Point; id: number } | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(prefs.timerSeconds);
  const [dwellProgress, setDwellProgress] = useState(0);
  const readySince = useRef<number | null>(null);
  const gesture = useRef(new ReleaseGesture());
  const bowGesture = useRef(new BowRelease());
  const [shotMode, setShotMode] = useState(prefs.releaseMode);
  useEffect(() => {
    setShotMode(prefs.releaseMode);
  }, [profile.id, prefs.releaseMode]);
  useEffect(() => {
    sensors.camera.enableBow(sensors.source === 'camera' && !runner);
    return () => sensors.camera.enableBow(false);
  }, [sensors.camera, sensors.source, runner]);
  useEffect(() => {
    bowGesture.current.reset();
    gesture.current.reset();
    dwell.current = null;
  }, [shotMode, profile.id, match?.turnIndex]);
  const dwell = useRef<{ answer: boolean; since: number; point: Point } | null>(null);
  const ref = useRef({ sensors, match, onAction, prefs });
  ref.current = { sensors, match, onAction, prefs };
  const previousSource = useRef(sensors.source);
  const previousPrefs = useRef(prefs);

  const [lane, setLane] = useState<Lane>(null);
  const [progress, setProgress] = useState(0);
  const elapsed = useRef(0);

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
    // Nella corsa la risposta è la corsia al bivio: rilascio a gesto e mira stabile non servono.
    if (
      bowGesture.current.update(
        sensors.camera.latestBow(),
        performance.now(),
        !!playing && !runner && frame.valid && sensors.source === 'camera' && shotMode === 'bow',
        prefs.holdMs,
        prefs.drawThreshold,
      )
    )
      release();
    if (gesture.current.update(frame, prefs, !!playing && !runner) && shotMode === 'gesture')
      release();
    if (runner || !playing || !frame.valid || shotMode !== 'dwell') {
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
  }, [sensors.frame, sensors.camera, sensors.source, shotMode, prefs, playing, runner, release]);
  useEffect(() => {
    const sample = sensors.primary.current;
    const cameraRaised = sample?.source === 'camera' && sample.raised;
    // Solo il simulatore usa "polso alzato = pronto": con il SynapBand reale scattava per
    // sbaglio a ogni movimento. Con il braccialetto vero si conferma con «Sono pronto».
    const bandRaised =
      sensors.bandConnected && !sensors.bandReal && (sensors.imu?.orientation.pitch ?? 0) >= 18;
    if (
      !readyAllowed ||
      (match?.phase !== 'preparation' && match?.phase !== 'paused') ||
      !sensors.frame.valid ||
      (!cameraRaised && !bandRaised)
    ) {
      readySince.current = null;
      return;
    }
    readySince.current ??= performance.now();
    if (performance.now() - readySince.current > 900) {
      onAction({ type: 'confirm', safe: true });
    }
  }, [
    readyAllowed,
    sensors.frame,
    sensors.imu,
    sensors.bandConnected,
    sensors.bandReal,
    match?.phase,
    sensors.primary,
    onAction,
  ]);
  // Corsa al bivio: ogni porta riparte dall'orizzonte. Il tempo scorre solo a turno attivo e
  // con tracciamento valido; in pausa la porta resta ferma dov'era.
  useEffect(() => {
    elapsed.current = 0;
    setProgress(0);
  }, [match?.id, match?.turnIndex, match?.questionCursor]);
  useEffect(() => {
    if (!runner || !playing) return;
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const { sensors: s, prefs: p } = ref.current;
      if (s.frame.valid && s.bandConnected) elapsed.current += Math.min(100, now - last);
      last = now;
      setProgress(gateProgress(elapsed.current, p.runnerSeconds));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [runner, playing]);
  useEffect(() => {
    if (!runner) return;
    if (!sensors.frame.valid) return;
    setLane((current) => laneFromAim(sensors.frame.x, current));
  }, [runner, sensors.frame]);
  useEffect(() => {
    if (!runner || !playing || !match) return;
    const choice = laneAtGate(progress, lane);
    if (choice === undefined) return;
    onAction({ type: 'answer', answer: choice, safe: true, cursor: match.questionCursor });
  }, [runner, playing, progress, lane, match, onAction]);
  const passKey =
    runner && playing && match.lastResult?.correct && match.streak > 0
      ? match.questionCursor
      : null;
  const announcedPass = useRef<string | null>(null);
  useEffect(() => {
    // Una sola volta per porta, anche se la partita va in pausa e riprende.
    const key = passKey === null ? null : `${match?.id}-${passKey}`;
    if (key === null || key === announcedPass.current) return;
    announcedPass.current = key;
    ref.current.sensors.vibrate('correct');
    if (ref.current.prefs.sound) {
      try {
        playTone(true);
      } catch {
        /* audio is optional */
      }
    }
  }, [passKey, match?.id]);
  useEffect(() => {
    if (!playing || !prefs.timer || runner) return;
    const timer = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(timer);
  }, [playing, prefs.timer, runner]);
  useEffect(() => {
    if (playing && prefs.timer && !runner && remaining === 0)
      onAction({ type: 'answer', answer: null, safe: true });
  }, [remaining, playing, prefs.timer, runner, onAction]);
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
  useEffect(() => {
    if (match?.phase !== 'feedback') return;
    const timer = window.setTimeout(() => onAction({ type: 'next' }), FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [match?.phase, match?.id, match?.turnIndex, match?.questionCursor, onAction]);

  if (match?.phase === 'finished') return <Results match={match} onNew={onPrepare} />;
  const text = question
    ? questionText(question, prefs.simplified)
    : 'Le piante usano la luce del Sole per nutrirsi.';
  return (
    <>
      {!match && (
        <PageHeading
          eyebrow="IMPARARE IN MOVIMENTO. INSIEME."
          title={
            runner
              ? 'Una corsia, una scoperta.'
              : match
                ? 'Un bersaglio, una scoperta.'
                : 'Il movimento incontra la scoperta.'
          }
          action={
            !match && (
              <button className="button secondary" onClick={onPrepare}>
                Prepara partita
                <ArrowUpRight size={17} />
              </button>
            )
          }
        >
          {match
            ? 'Prenditi il tuo tempo. Qui conta partecipare.'
            : 'Un gioco di squadra, al ritmo di ognuno. Pronti a fare centro?'}
        </PageHeading>
      )}
      {sensors.source === 'camera' && (
        <div className="camera-monitor">
          <CameraPanel sensors={sensors} profile={profile} showMessage={false} />
        </div>
      )}
      <div className="game-layout">
        <div className="game-main">
          <section className="card game-card">
            <div className="game-topline">
              <span className="game-icon">
                {runner ? <Footprints size={20} /> : <MoveUpRight size={20} />}
              </span>
              <div>
                <h2>{runner ? 'Corsa al bivio' : 'Tiro con l’arco'}</h2>
                <span>
                  {runner
                    ? 'Scegli la corsia giusta e continua a correre.'
                    : 'Muoviti, scegli, fai centro.'}
                </span>
              </div>
              <Tag tone="muted">
                {match
                  ? `${runner ? 'Corsa' : 'Turno'} ${match.turnIndex + 1} di ${match.turns.length}`
                  : 'Minigioco 01'}
              </Tag>
            </div>
            {!runner && (
              <div className="question-box">
                <div className="question-label">
                  <span>LA DOMANDA</span>
                  {prefs.timer && playing && !runner ? (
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
            )}
            {!runner && (
              <div className="archery-inputs">
                <label>
                  Modalità di tiro
                  <select
                    value={shotMode}
                    onChange={(e) => setShotMode(e.target.value as typeof shotMode)}
                  >
                    <option value="bow">Arco: apri la mano dietro</option>
                    <option value="dwell">Mira stabile: tiro automatico</option>
                    <option value="button">Pulsante del mouse</option>
                    <option value="gesture">Flessione del braccio</option>
                  </select>
                </label>
                <p>
                  {shotMode === 'bow'
                    ? 'Inquadra entrambe le mani. Il braccio scelto nel profilo regge l’arco; l’altra mano tira la corda chiusa. Mantieni la tensione, poi aprila. Il pulsante resta disponibile.'
                    : shotMode === 'dwell'
                      ? `Mantieni il mirino fermo su VERO o FALSO per ${prefs.dwellMs / 1000} secondi: la freccia parte da sola. Con la webcam non servono mouse o tastiera.`
                      : 'Mira e usa il pulsante Scocca la freccia, sempre disponibile.'}
                </p>
                {shotMode === 'bow' && sensors.source !== 'camera' && (
                  <p>Attiva la levetta Webcam per il tiro con le mani.</p>
                )}
              </div>
            )}
            <div className="game-stage">
              <CameraPip sensors={sensors} showBow={!runner} shotAt={shot?.id} />
              {runner && match ? (
                <>
                  <RunnerField
                    lane={lane}
                    progress={progress}
                    enabled={!!playing && sensors.frame.valid}
                    running={!!playing && sensors.frame.valid && progress < 1}
                    manual={sensors.source === 'manual'}
                    reducedMotion={prefs.reducedMotion}
                    color={profile.color}
                    streak={match.streak}
                    gateLimit={runnerGateLimit(match)}
                    outcome={
                      match.phase === 'feedback'
                        ? match.lastResult?.correct
                          ? 'finish'
                          : 'fail'
                        : null
                    }
                    passKey={passKey}
                    points={defaultRules.pointsPerCorrect}
                    question={text}
                    questionKey={match.questionCursor}
                    onSpeak={() => setSpeechError(speak(`${text}. Risposte: vero, falso.`))}
                    onAim={aim}
                  />
                  {speechError && (
                    <p className="inline-error runner-speech-error" role="status">
                      {speechError}
                    </p>
                  )}
                </>
              ) : (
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
              )}
              {match && (match.phase === 'preparation' || match.phase === 'paused') && (
                <div className="turn-overlay" key={`${match.id}-${match.turnIndex}-${match.phase}`}>
                  <div className="turn-card" role="status">
                    <span
                      className="turn-color"
                      style={{ background: profile.color }}
                      aria-hidden="true"
                    />
                    <h2>{match.phase === 'paused' ? 'Pausa' : `Tocca a ${profile.name}!`}</h2>
                    {match.phase === 'paused' ? (
                      <p className="turn-reason">{match.pauseReason}</p>
                    ) : (
                      <span className="turn-game-reveal">
                        <small>Gioco estratto</small>
                        <strong>
                          {runner ? <Footprints size={22} /> : <MoveUpRight size={22} />}
                          {GAME_NAMES[turnGame(match)]}
                        </strong>
                      </span>
                    )}
                    <p className="raise-hand">
                      <span aria-hidden="true">✋</span>
                      {sensors.bandReal && sensors.source !== 'camera'
                        ? 'Premi «Sono pronto» quando vuoi partire.'
                        : match.phase === 'paused'
                          ? 'Alza la mano per riprendere.'
                          : 'Alza la mano se sei pronto!'}
                    </p>
                    <small className="turn-hint">
                      {match.phase === 'paused'
                        ? 'La fotocamera e il SynapBand riconoscono la mano alzata.'
                        : `Passa il SynapBand a ${profile.name}. La fotocamera e il SynapBand riconoscono la mano alzata.`}
                    </small>
                    {sensors.source === 'camera' && (
                      <p
                        className={`camera-status ${sensors.frame.valid ? 'ok' : 'warn'}`}
                        role={sensors.cameraMessage ? 'alert' : 'status'}
                      >
                        {sensors.cameraMessage ??
                          (sensors.cameraState === 'loading'
                            ? 'Avvio della webcam…'
                            : sensors.frame.valid
                              ? 'Webcam: ti vedo.'
                              : 'Cerca il braccio nell’inquadratura')}
                      </p>
                    )}
                    {sensors.source === 'camera' && !sensors.frame.valid && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          sensors.camera.stop();
                          sensors.setSource('manual');
                        }}
                      >
                        Usa controlli manuali
                      </button>
                    )}
                    <button
                      className="button secondary small"
                      disabled={!readyAllowed || !sensors.bandConnected || !sensors.frame.valid}
                      onClick={() => onAction({ type: 'confirm', safe: true })}
                    >
                      <Play size={15} />
                      {match.phase === 'paused' ? 'Riprendi il turno' : 'Sono pronto'}
                    </button>
                  </div>
                </div>
              )}
              {match?.phase === 'feedback' && (
                <div className="turn-overlay" key={`${match.id}-${match.turnIndex}-feedback`}>
                  <div
                    className={`turn-card result ${match.lastResult?.correct ? 'correct' : 'incorrect'}`}
                    role="status"
                  >
                    <span className="result-icon" aria-hidden="true">
                      {match.lastResult?.correct ? <Check size={34} /> : <Sparkles size={34} />}
                    </span>
                    <h2>
                      {runner
                        ? match.lastResult?.correct
                          ? 'Traguardo! Tutte le porte superate.'
                          : 'Ops! Porta sbagliata.'
                        : match.lastResult?.correct
                          ? 'Centro! Risposta corretta.'
                          : match.lastResult?.answer === null
                            ? 'Il tiro non ha raggiunto un bersaglio.'
                            : 'Ci siamo quasi!'}
                    </h2>
                    <p>{question?.explanation}</p>
                    <span className="result-detail">
                      {runner
                        ? `${!match.lastResult?.correct ? `La risposta corretta è ${question?.correct ? 'VERO' : 'FALSO'}. ` : ''}${
                            match.streak
                              ? `${profile.name} ha superato ${match.streak} ${match.streak === 1 ? 'porta' : 'porte'}: +${match.streak * defaultRules.pointsPerCorrect} punti alla squadra.`
                              : 'Nessuna porta questa volta.'
                          }`
                        : match.lastResult?.correct
                          ? `+${match.lastResult.points} punti alla squadra`
                          : `La risposta corretta è ${question?.correct ? 'VERO' : 'FALSO'}.`}
                    </span>
                    <span
                      className="auto-next"
                      style={{ animationDuration: `${FEEDBACK_MS}ms` }}
                      aria-hidden="true"
                    />
                    <button className="button primary" onClick={() => onAction({ type: 'next' })}>
                      {match.turnIndex + 1 === match.turns.length
                        ? 'Vedi risultati'
                        : runner
                          ? 'Tocca al prossimo'
                          : 'Prossimo turno'}
                      <ArrowRight size={17} />
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="game-controls">
              {!match ? (
                <>
                  <div>
                    <strong>Il primo passo? Provare.</strong>
                    <span>Nessun dispositivo necessario.</span>
                  </div>
                  <div className="control-buttons guest-buttons">
                    <button className="button secondary" onClick={() => onGuest('runner')}>
                      Prova la corsa
                      <Footprints size={17} />
                    </button>
                    <button className="button primary" onClick={() => onGuest('archery')}>
                      Prova come ospite
                      <Play size={17} />
                    </button>
                  </div>
                </>
              ) : playing && runner ? (
                <>
                  <div className="runner-shortcuts">
                    {sensors.source === 'manual' &&
                      LANES.map((l) => (
                        <button
                          key={String(l.answer)}
                          className={`button small ${lane === l.answer ? 'primary' : 'secondary'}`}
                          aria-pressed={lane === l.answer}
                          onClick={() => aim({ x: l.answer ? 0.25 : 0.75, y: 0.5 })}
                        >
                          {l.answer ? '← Corsia VERO' : 'Corsia FALSO →'}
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
                  </div>
                </>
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
              ) : null}
            </div>
          </section>
          {sensors.source === 'manual' && prefs.releaseMode === 'gesture' && playing && !runner && (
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
      </div>
    </>
  );
}
