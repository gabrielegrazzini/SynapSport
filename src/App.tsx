import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CircleHelp,
  House,
  Menu,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Users,
  Video,
  X,
} from 'lucide-react';
import { loadData, initialData, saveData, STORAGE_KEY } from './core/storage';
import type { Preferences, Question, Team } from './core/types';
import { guestProfile } from './modules/profiles/profiles';
import {
  createMatch,
  defaultRules,
  transition,
  type GameChoice,
  type MatchAction,
} from './modules/turns/match';
import { INPUT_LABELS, type InputMode, useSensors } from './modules/sensors/useSensors';
import { MovementCalibration } from './ui/MovementCalibration';
import { MovementDemo } from './ui/MovementDemo';
import { GamePage } from './ui/GamePage';
import { HomePage } from './ui/HomePage';
import { MaterialsPage } from './ui/MaterialsPage';
import { PlayPage } from './ui/PlayPage';
import type { UpdateData } from './ui/ProfilesPage';
import { SettingsPage } from './ui/SettingsPage';
import { SplashScreen } from './ui/SplashScreen';
import { Logo, Modal } from './ui/shared';
import { AstroQuestInArrivo } from './ui/AstroQuestInArrivo';

// Finché AstroQuest è in preparazione, Gioca mostra la schermata «Gioco in arrivo».
// Con false si torna alla preparazione della partita.
const GIOCO_IN_ARRIVO: boolean = true;

type View = 'home' | 'quiz' | 'play' | 'settings' | 'movement';
const MOVEMENT_HASH = '#movimento';
// Menu come nel mockup: Home e Quiz e materiali in alto; Gioca e Impostazioni in basso.
type NavItem = { id: View; label: string; icon: typeof Users };
const topNavigation: NavItem[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'quiz', label: 'Quiz e materiali', icon: BookOpen },
  { id: 'movement', label: 'Mappa dei movimenti', icon: Activity },
];
const bottomNavigation: NavItem[] = [
  { id: 'play', label: 'Gioca', icon: Play },
  { id: 'settings', label: 'Impostazioni', icon: Settings },
];
const navigation = [...topNavigation, ...bottomNavigation];

function enterFullscreen() {
  try {
    void document.documentElement.requestFullscreen?.().catch(() => {});
  } catch {
    /* lo schermo intero è facoltativo */
  }
}
function exitFullscreen() {
  try {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  } catch {
    /* lo schermo intero è facoltativo */
  }
}

export default function App() {
  // La schermata del logo aspetta un clic; nei test automatici (navigator.webdriver) si salta.
  const [showSplash, setShowSplash] = useState(
    () => !navigator.webdriver && window.location.hash !== MOVEMENT_HASH,
  );
  // Funzione stabile: se cambiasse a ogni aggiornamento (i sensori aggiornano la pagina di
  // continuo) i timer della schermata del logo ripartirebbero sempre e non si chiuderebbe da sola.
  const hideSplash = useCallback(() => setShowSplash(false), []);
  const [loaded] = useState(() => {
    try {
      return loadData(window.localStorage);
    } catch {
      return {
        data: initialData(),
        warning: 'Memoria locale non disponibile. I dati non verranno conservati.',
      };
    }
  });
  const [data, setData] = useState(loaded.data);
  const [warning, setWarning] = useState(loaded.warning);
  const [view, setView] = useState<View>('home');
  const [movementOpen, setMovementOpen] = useState(() => window.location.hash === MOVEMENT_HASH);
  const openMovement = () => {
    window.location.hash = MOVEMENT_HASH;
    setMovementOpen(true);
    setMobileNav(false);
  };
  const closeMovement = useCallback(() => {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    );
    setMovementOpen(false);
    setView('home');
  }, []);
  useEffect(() => {
    const updateMovement = () => setMovementOpen(window.location.hash === MOVEMENT_HASH);
    window.addEventListener('hashchange', updateMovement);
    return () => window.removeEventListener('hashchange', updateMovement);
  }, []);
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  // Gioca si separa dal resto: Home riporta dove si era prima.
  const homeView = useRef<View>('home');
  const [restart, setRestart] = useState(false);
  const [setupKey, setSetupKey] = useState(0);
  // Una partita salvata si riprende con un clic, non si riapre da sola a schermo intero.
  const [inGame, setInGame] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [guest, setGuest] = useState(guestProfile);
  const [calibrationId, setCalibrationId] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [reset, setReset] = useState(false);
  // Gioca e «Avvia una partita» aprono la schermata di AstroQuest in arrivo.
  const [astroquest, setAstroquest] = useState(false);
  const [pendingStart, setPendingStart] = useState<{
    teams: Team[];
    questions: Question[];
    turns: number;
    games: GameChoice;
  } | null>(null);
  const dirty = useRef(false);
  const savingAllowed = useRef(!loaded.warning);
  const turn = data.match?.turns[data.match.turnIndex];
  const activeProfile = useMemo(
    () => data.profiles.find((p) => p.id === turn?.playerId) ?? guest,
    [data.profiles, turn?.playerId, guest],
  );
  const calibrationProfile =
    calibrationId === 'guest' ? guest : data.profiles.find((p) => p.id === calibrationId);
  const sensors = useSensors((calibrationProfile ?? activeProfile).preferences, !movementOpen);
  // Etichetta del SynapBand in alto: il simulatore si nomina solo in sviluppo (npm run dev).
  const bandShownConnected = sensors.bandConnected && (sensors.bandReal || import.meta.env.DEV);
  const bandLabel = sensors.bandReal
    ? 'SynapBand'
    : import.meta.env.DEV
      ? 'SynapBand simulato'
      : 'SynapBand non collegato';
  const webcamSwitch = (
    <div className="input-controls">
      <select
        aria-label="Modalità di controllo"
        value={sensors.inputMode}
        onChange={(e) => sensors.setInputMode(e.target.value as InputMode)}
      >
        {Object.entries(INPUT_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <label className="webcam-switch">
        <Video size={18} />
        <span>Webcam</span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Webcam"
          checked={sensors.usesCamera}
          onChange={(e) => sensors.setSource(e.target.checked ? 'camera' : 'manual')}
        />
      </label>
    </div>
  );
  const modalOpen = Boolean(
    calibrationId || help || reset || pendingStart || mobileNav || restart || countdown !== null,
  );
  const safeRef = useRef({ sensors, blocked: modalOpen });
  safeRef.current = { sensors, blocked: modalOpen };
  const update: UpdateData = useCallback((updater) => {
    dirty.current = true;
    setData(updater);
  }, []);
  useEffect(() => {
    if (!dirty.current || !savingAllowed.current) return;
    try {
      const error = saveData(localStorage, data);
      if (error) setWarning(error);
    } catch {
      setWarning('Impossibile salvare i dati locali.');
    }
  }, [data]);
  const dispatch = useCallback(
    (action: MatchAction) => {
      const { sensors: s, blocked } = safeRef.current;
      const safe = !blocked && s.inputReady && document.visibilityState === 'visible';
      update((d) => {
        if (!d.match) return d;
        const guarded =
          action.type === 'answer' || action.type === 'confirm'
            ? { ...action, safe: action.safe && safe }
            : action;
        const match = transition(d.match, guarded);
        if (match === d.match) return d;
        return {
          ...d,
          match,
          history:
            match.phase === 'finished' && !d.history.some((h) => h.id === match.id)
              ? [
                  ...d.history,
                  {
                    id: match.id,
                    playedAt: new Date().toISOString(),
                    teams: match.teams.map((t) => [...t.playerIds]),
                  },
                ].slice(-100)
              : d.history,
        };
      });
    },
    [update],
  );
  useEffect(() => {
    if (modalOpen)
      dispatch({
        type: 'pause',
        reason: 'Una finestra è stata aperta. Conferma quando vuoi riprendere.',
      });
  }, [modalOpen, dispatch]);
  // Side effects follow committed state, never a state-updater invocation.
  const previousPhase = useRef<string>('');
  useEffect(() => {
    const key = `${data.match?.id}-${data.match?.turnIndex}-${data.match?.phase}`;
    if (key === previousPhase.current) return;
    previousPhase.current = key;
    if (data.match?.phase === 'playing' || data.match?.phase === 'preparation')
      sensors.vibrate('turn');
    if (data.match?.phase === 'feedback')
      sensors.vibrate(data.match.lastResult?.correct ? 'correct' : 'incorrect');
  }, [data.match, sensors]);
  useEffect(() => {
    const pause = () => {
      if (document.visibilityState !== 'visible')
        dispatch({
          type: 'pause',
          reason: 'La scheda è rimasta in secondo piano. Conferma per riprendere.',
        });
    };
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', pause);
    return () => {
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', pause);
    };
  }, [dispatch]);
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(
      activeProfile.preferences.reducedMotion,
    );
  }, [activeProfile.preferences.reducedMotion]);
  const navigate = (next: View) => {
    if (GIOCO_IN_ARRIVO && next === 'play') {
      setMobileNav(false);
      setAstroquest(true);
      return;
    }
    if (next === 'movement') {
      openMovement();
      return;
    }
    if (next === 'play') {
      if (view !== 'play') homeView.current = view;
      enterFullscreen();
    }
    if (next !== 'play')
      dispatch({
        type: 'pause',
        reason: 'Sei uscito dal campo. Conferma per riprendere il turno.',
      });
    setView(next);
    setMobileNav(false);
  };
  useEffect(() => {
    if (movementOpen && view === 'play') {
      dispatch({
        type: 'pause',
        reason: 'Hai aperto la prova movimento. Conferma per riprendere.',
      });
    }
  }, [movementOpen, view, dispatch]);
  const calibrate = (id: string) => {
    dispatch({ type: 'pause', reason: 'Calibrazione completata? Conferma quando sei pronto.' });
    setCalibrationId(id);
  };
  // «Calibra movimento»: la procedura guidata salva insieme spazio di movimento, sensibilità,
  // soglie e tempi del gesto del profilo.
  const saveMovement = (patch: Partial<Preferences>) => {
    if (calibrationId === 'guest')
      setGuest((g) => ({ ...g, preferences: { ...g.preferences, ...patch } }));
    else
      update((d) => ({
        ...d,
        profiles: d.profiles.map((p) =>
          p.id === calibrationId ? { ...p, preferences: { ...p.preferences, ...patch } } : p,
        ),
      }));
    setCalibrationId(null);
  };
  // Il gioco di ogni turno è scelto a caso tra quelli permessi dal profilo del giocatore.
  const gamesFor: GameChoice = (playerId) =>
    data.profiles.find((p) => p.id === playerId)?.preferences.games ?? guest.preferences.games;
  const start = (teams: Team[], questions: Question[], turns: number, games: GameChoice) => {
    update((d) => ({ ...d, match: createMatch(teams, questions, turns, games) }));
    setView('play');
    setPendingStart(null);
    setInGame(true);
    setCountdown(3);
    enterFullscreen();
  };
  const requestStart = (
    teams: Team[],
    questions: Question[],
    turns: number,
    games: GameChoice = gamesFor,
  ) => {
    // Da Gioca si parte sempre: "Riprendi la partita" è in evidenza per chi vuole continuare
    // quella sospesa, quindi Avanti significa una partita nuova.
    start(teams, questions, turns, games);
  };
  const goHome = () => {
    dispatch({ type: 'pause', reason: 'Partita sospesa. Conferma quando vuoi riprendere.' });
    setInGame(false);
    setCountdown(null);
    exitFullscreen();
    setView(homeView.current);
  };
  const restartMatch = () => {
    const m = data.match;
    setRestart(false);
    if (!m) return;
    // Stesse squadre, stesse domande, punti a zero e giochi estratti di nuovo.
    update((d) => ({ ...d, match: createMatch(m.teams, m.questions, m.turns.length, gamesFor) }));
    setInGame(true);
    setCountdown(3);
  };
  // Conto alla rovescia 3, 2, 1: poi il gioco presenta il giocatore e il minigioco estratto.
  useEffect(() => {
    if (countdown === null) return;
    const timer = setTimeout(() => setCountdown((c) => (c === null || c <= 1 ? null : c - 1)), 900);
    return () => clearTimeout(timer);
  }, [countdown]);
  const finished = data.match?.phase === 'finished';
  const playMode = view === 'play';
  const immersive = playMode && inGame && !!data.match && !finished;
  const playing = immersive && data.match?.phase === 'playing';
  const paused = immersive && data.match?.phase === 'paused';
  // A fine partita il conto alla rovescia si chiude e restano i risultati.
  useEffect(() => {
    if (!finished) return;
    setInGame(false);
    setCountdown(null);
  }, [finished]);
  const startGuest = (mode: 'archery' | 'runner' = 'archery') => {
    const quiz = data.quizzes.find((q) => q.id === 'demo');
    const questions = quiz?.questions.filter((q) => q.standard.approved) ?? [];
    if (questions.length)
      requestStart(
        [{ id: 'guest-team', name: 'Squadra ospite', color: '#7654a0', playerIds: ['guest'] }],
        questions,
        // Nella corsa l'ospite ha due corse; nel tiro con l'arco quattro domande.
        mode === 'runner' ? 2 : 4,
        mode,
      );
    else navigate('quiz');
  };

  if (movementOpen) {
    return (
      <MovementDemo
        onExit={closeMovement}
        initialSide={activeProfile.preferences.arm}
        reducedMotion={activeProfile.preferences.reducedMotion}
        band={sensors.band}
        bandReal={sensors.bandReal}
        bandConnected={sensors.bandConnected}
        bandConnecting={sensors.bandConnecting}
        bandError={sensors.bandError}
        connectRealBand={sensors.connectRealBand}
        switchToSimulatedBand={sensors.switchToSimulatedBand}
      />
    );
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Vai al contenuto
      </a>
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`} hidden={playMode}>
        <div className="sidebar-logo">
          <Logo />
          <button
            className="icon-button mobile-close"
            aria-label="Chiudi menu"
            onClick={() => setMobileNav(false)}
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Navigazione principale" className="sidebar-nav">
          {[topNavigation, bottomNavigation].map((items, group) => (
            <div key={group} className={group ? 'nav-bottom' : 'nav-top'}>
              {items.map(({ id, label, icon: Icon }) => {
                const active = view === id;
                return (
                  <button
                    key={id}
                    className={`${active ? 'active' : ''} ${id === 'play' ? 'nav-play' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigate(id)}
                  >
                    <Icon size={20} />
                    <span>{label}</span>
                    {active && id !== 'play' && <span className="nav-dot" />}
                  </button>
                );
              })}
            </div>
          ))}
          <button type="button" className="help-button" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            Come si gioca?
          </button>
        </nav>
      </aside>
      <div className={`content-shell ${playMode ? 'immersive' : ''}`}>
        {playMode && (
          <div className="immersive-bar" role="toolbar" aria-label="Comandi della partita">
            <button className="button small bar-button bar-home" onClick={goHome}>
              <House size={16} />
              Home
            </button>
            <button
              className="button small bar-button bar-pause"
              disabled={!playing && !paused}
              onClick={() =>
                paused
                  ? dispatch({ type: 'confirm', safe: true })
                  : dispatch({ type: 'pause', reason: 'Pausa. Riprendi quando volete.' })
              }
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
              {paused ? 'Riprendi' : 'Pausa'}
            </button>
            <button
              className="button small bar-button bar-restart"
              onClick={() => (immersive ? setRestart(true) : setSetupKey((k) => k + 1))}
            >
              <RotateCcw size={16} />
              Riavvia
            </button>
            {webcamSwitch}
            <span className="device-badge">
              <span className={`status-dot ${!bandShownConnected ? 'off' : ''}`} />
              {bandLabel}
            </span>
          </div>
        )}
        <header className="topbar" hidden={playMode}>
          <button
            className="icon-button mobile-menu"
            aria-label="Apri menu"
            onClick={() => setMobileNav(true)}
          >
            <Menu size={22} />
          </button>
          <div className="breadcrumb">
            <strong>{navigation.find((n) => n.id === view)?.label}</strong>
          </div>
          <div className="topbar-right">
            {webcamSwitch}
            <span className="device-badge">
              <span className={`status-dot ${!bandShownConnected ? 'off' : ''}`} />
              {bandLabel}
            </span>
          </div>
        </header>
        <main id="main" className="main-content">
          {warning && (
            <div className="warning-banner" role="alert">
              {warning}
            </div>
          )}
          {view === 'play' &&
            ((immersive || finished) && data.match ? (
              <GamePage
                match={data.match}
                profile={activeProfile}
                sensors={sensors}
                readyAllowed={countdown === null}
                onPrepare={() => {
                  // Dai risultati si torna alla preparazione di una nuova partita.
                  setInGame(false);
                  update((d) => ({ ...d, match: null }));
                }}
                onGuest={startGuest}
                onAction={dispatch}
              />
            ) : (
              <>
                {data.match && data.match.phase !== 'finished' && (
                  <section className="card resume-card">
                    <div>
                      <strong>C’è una partita in corso.</strong>
                      <span>
                        Turno {data.match.turnIndex + 1} di {data.match.turns.length}. Punteggi e
                        domande sono conservati.
                      </span>
                    </div>
                    <button className="button primary" onClick={() => setInGame(true)}>
                      <Play size={17} />
                      Riprendi la partita
                    </button>
                  </section>
                )}
                <PlayPage key={setupKey} data={data} onStart={requestStart} onGuest={startGuest} />
              </>
            ))}
          {view === 'home' && (
            <HomePage
              data={data}
              bandConnected={bandShownConnected}
              onPlay={() => navigate('play')}
              onMovement={openMovement}
              onResume={() => {
                navigate('play');
                setInGame(true);
              }}
              onMaterials={() => navigate('quiz')}
              onOpenTopic={(id) => {
                setOpenTopic(id);
                navigate('quiz');
              }}
              onSettings={() => navigate('settings')}
            />
          )}
          {view === 'quiz' && (
            <MaterialsPage
              data={data}
              update={update}
              openId={openTopic}
              onOpened={() => setOpenTopic(null)}
            />
          )}
          {view === 'settings' && (
            <SettingsPage
              data={data}
              update={update}
              sensors={sensors}
              onCalibrate={calibrate}
              onReset={() => setReset(true)}
            />
          )}
        </main>
      </div>
      {immersive && countdown !== null && data.match && (
        <div className="countdown-overlay" role="status" aria-live="assertive">
          <span key={countdown} className="countdown-number">
            {countdown}
          </span>
        </div>
      )}
      {restart && (
        <Modal title="Ricominciare la partita?" onClose={() => setRestart(false)}>
          <p>
            Stesse squadre e stesse domande. I punti tornano a zero e i giochi vengono riestratti.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setRestart(false)}>
              Annulla
            </button>
            <button className="button primary" onClick={restartMatch}>
              <RotateCcw size={16} />
              Ricomincia
            </button>
          </div>
        </Modal>
      )}
      {calibrationId && calibrationProfile && (
        <MovementCalibration
          profile={calibrationProfile}
          sensors={sensors}
          onClose={() => setCalibrationId(null)}
          onSave={saveMovement}
        />
      )}
      {help && (
        <Modal title="Un movimento alla volta." onClose={() => setHelp(false)}>
          <ol className="steps-list">
            <li>
              In Impostazioni prepara gruppi e profili (con i giochi adatti a ogni persona). In
              Gioca scegli chi gioca oggi, genera le squadre, scegli quiz e turni e premi “Inizia
              partita”. A ogni turno il gioco è scelto a caso tra quelli del profilo.
            </li>
            <li>
              Passa il SynapBand al giocatore indicato: alza la mano per iniziare il turno (o premi
              “Sono pronto”).
            </li>
            <li>
              Leggi o ascolta la domanda. Mira a VERO o FALSO e scocca con il pulsante o la barra
              spaziatrice.
            </li>
            <li>
              Puoi attivare la webcam: scegli il braccio nelle preferenze e calibra un movimento
              comodo. Se perdi il tracciamento, il turno si ferma.
            </li>
            <li>
              Nella corsa al bivio sposta il polso a sinistra per VERO o a destra per FALSO: vale la
              corsia in cui ti trovi al bivio. Con la risposta giusta continui a correre; alla prima
              porta sbagliata tocca al prossimo giocatore. I punti restano alla squadra.
            </li>
            <li>
              Le squadre si alternano. Ogni risposta corretta vale {defaultRules.pointsPerCorrect}{' '}
              punti, senza premi per la velocità.
            </li>
          </ol>
          <p className="soft-note">
            Puoi sempre giocare con i pulsanti. Il tracciamento del gesto è sperimentale. Il
            SynapBand e tutte le vibrazioni sono simulati; video e documenti non vengono inviati a
            servizi esterni.
          </p>
        </Modal>
      )}
      {reset && (
        <Modal title="Cancella i dati su questo browser?" onClose={() => setReset(false)}>
          <p>
            Elimina profili, gruppi, quiz importati, calibrazioni, storico e partita. Verranno
            ripristinati soltanto i dati dimostrativi.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setReset(false)}>
              Annulla
            </button>
            <button
              className="button danger-solid"
              onClick={() => {
                try {
                  localStorage.removeItem(STORAGE_KEY);
                  savingAllowed.current = true;
                  setWarning(null);
                  update(() => initialData());
                  setGuest(guestProfile());
                  setReset(false);
                } catch {
                  setWarning('Il browser non consente di eliminare i dati locali.');
                }
              }}
            >
              Cancella e ripristina demo
            </button>
          </div>
        </Modal>
      )}
      {pendingStart && (
        <Modal title="Iniziare una nuova partita?" onClose={() => setPendingStart(null)}>
          <p>
            La partita in corso verrà sostituita. Profili, quiz e storico delle partite completate
            rimarranno disponibili.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setPendingStart(null)}>
              Annulla
            </button>
            <button
              className="button primary"
              onClick={() =>
                start(
                  pendingStart.teams,
                  pendingStart.questions,
                  pendingStart.turns,
                  pendingStart.games,
                )
              }
            >
              Inizia nuova partita
            </button>
          </div>
        </Modal>
      )}
      {astroquest && <AstroQuestInArrivo onClose={() => setAstroquest(false)} />}
      {showSplash && (
        <SplashScreen
          reducedMotion={activeProfile.preferences.reducedMotion}
          onFinish={hideSplash}
        />
      )}
    </div>
  );
}
