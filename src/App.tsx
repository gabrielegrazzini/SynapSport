import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CircleHelp,
  Flag,
  Home,
  Menu,
  ShieldCheck,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { loadData, initialData, saveData, STORAGE_KEY } from './core/storage';
import type { Calibration, Question, Team } from './core/types';
import { guestProfile } from './modules/profiles/profiles';
import { createMatch, defaultRules, transition, type MatchAction } from './modules/turns/match';
import { useSensors } from './modules/sensors/useSensors';
import { CalibrationModal } from './ui/CalibrationModal';
import { GamePage } from './ui/GamePage';
import { ProfilesPage, type UpdateData } from './ui/ProfilesPage';
import { TeamsPage } from './ui/TeamsPage';
import { QuizPage } from './ui/QuizPage';
import { SensorsPage } from './ui/SensorsPage';
import { Logo, Modal } from './ui/shared';

type View = 'game' | 'profiles' | 'teams' | 'quiz' | 'sensors';
const navigation = [
  { id: 'game', label: 'Campo di gioco', icon: Home },
  { id: 'profiles', label: 'Gruppi e profili', icon: Users },
  { id: 'teams', label: 'Squadre e turni', icon: Flag },
  { id: 'quiz', label: 'Quiz e materiali', icon: BookOpen },
  { id: 'sensors', label: 'Sensori e dispositivi', icon: Waves },
] as const;

export default function App() {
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
  const [view, setView] = useState<View>('game');
  const [mobileNav, setMobileNav] = useState(false);
  const [guest, setGuest] = useState(guestProfile);
  const [calibrationId, setCalibrationId] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [reset, setReset] = useState(false);
  const [pendingStart, setPendingStart] = useState<{
    teams: Team[];
    questions: Question[];
    turns: number;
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
  const sensors = useSensors((calibrationProfile ?? activeProfile).preferences);
  const modalOpen = Boolean(calibrationId || help || reset || pendingStart || mobileNav);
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
      const safe =
        !blocked && s.bandConnected && s.frame.valid && document.visibilityState === 'visible';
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
    if (data.match?.phase === 'playing') sensors.vibrate('turn');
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
    if (next !== 'game')
      dispatch({
        type: 'pause',
        reason: 'Sei uscito dal campo. Conferma per riprendere il turno.',
      });
    setView(next);
    setMobileNav(false);
  };
  const calibrate = (id: string) => {
    dispatch({ type: 'pause', reason: 'Calibrazione completata? Conferma quando sei pronto.' });
    setCalibrationId(id);
  };
  const saveCalibration = (calibration: Calibration) => {
    if (calibrationId === 'guest')
      setGuest((g) => ({ ...g, preferences: { ...g.preferences, calibration } }));
    else
      update((d) => ({
        ...d,
        profiles: d.profiles.map((p) =>
          p.id === calibrationId ? { ...p, preferences: { ...p.preferences, calibration } } : p,
        ),
      }));
    setCalibrationId(null);
  };
  const start = (teams: Team[], questions: Question[], turns: number) => {
    update((d) => ({ ...d, match: createMatch(teams, questions, turns) }));
    setView('game');
    setPendingStart(null);
  };
  const requestStart = (teams: Team[], questions: Question[], turns: number) => {
    if (data.match && data.match.phase !== 'finished') setPendingStart({ teams, questions, turns });
    else start(teams, questions, turns);
  };
  const startGuest = () => {
    const quiz = data.quizzes.find((q) => q.id === 'demo');
    const questions = quiz?.questions.filter((q) => q.standard.approved) ?? [];
    if (questions.length)
      requestStart(
        [{ id: 'guest-team', name: 'Squadra ospite', color: '#7654a0', playerIds: ['guest'] }],
        questions,
        4,
      );
    else navigate('quiz');
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Vai al contenuto
      </a>
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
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
        <p className="sidebar-label">IL TUO SPAZIO</p>
        <nav aria-label="Navigazione principale">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={view === id ? 'active' : ''}
              aria-current={view === id ? 'page' : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {view === id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="together-card">
            <img
              className="together-mark"
              src="/brand/synapsport-mark.svg"
              width="48"
              height="50"
              alt=""
              aria-hidden="true"
            />
            <h3>
              Il tuo ritmo.
              <br />
              La nostra squadra.
            </h3>
            <p>
              Piccoli movimenti.
              <br />
              Grandi scoperte.
            </p>
            <span className="tiny-arrow">
              <ArrowUpRight size={19} />
            </span>
          </div>
          <button className="help-button" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            Come si gioca?
          </button>
          <div className="sidebar-foot">
            <span className="status-dot" />
            Versione dimostrativa <span>0.1</span>
          </div>
        </div>
      </aside>
      <div className="content-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Apri menu"
            onClick={() => setMobileNav(true)}
          >
            <Menu size={22} />
          </button>
          <div className="breadcrumb">
            Il tuo spazio<span>/</span>
            <strong>{navigation.find((n) => n.id === view)?.label}</strong>
          </div>
          <div className="topbar-right">
            <span className="local-badge">
              <ShieldCheck size={15} />
              Dati solo in locale
            </span>
            <span className="device-badge">
              <span className={`status-dot ${!sensors.bandConnected ? 'off' : ''}`} />
              SynapBand simulato
            </span>
            <button
              className="admin-avatar"
              aria-label="Apri gruppi e profili"
              onClick={() => navigate('profiles')}
            >
              A
            </button>
          </div>
        </header>
        <main id="main" className="main-content">
          {warning && (
            <div className="warning-banner" role="alert">
              {warning}
            </div>
          )}
          {view === 'game' && (
            <GamePage
              match={data.match}
              profile={activeProfile}
              sensors={sensors}
              onPrepare={() => navigate('teams')}
              onGuest={startGuest}
              onAction={dispatch}
              onCalibrate={() => calibrate(activeProfile.id)}
            />
          )}
          {view === 'profiles' && (
            <ProfilesPage
              data={data}
              update={update}
              onCalibrate={calibrate}
              onReset={() => setReset(true)}
            />
          )}
          {view === 'teams' && <TeamsPage data={data} onStart={requestStart} />}
          {view === 'quiz' && <QuizPage data={data} update={update} />}
          {view === 'sensors' && <SensorsPage sensors={sensors} profile={activeProfile} />}
        </main>
        <footer className="main-footer">
          <span>SynapSport · Imparare in movimento. Insieme.</span>
          <span>Progettato per partecipare.</span>
        </footer>
      </div>
      {calibrationId && calibrationProfile && (
        <CalibrationModal
          profile={calibrationProfile}
          sensors={sensors}
          onClose={() => setCalibrationId(null)}
          onSave={saveCalibration}
        />
      )}
      {help && (
        <Modal title="Un movimento alla volta." onClose={() => setHelp(false)}>
          <ol className="steps-list">
            <li>Prova subito come ospite, oppure crea un gruppo e prepara le squadre.</li>
            <li>Passa il SynapBand simulato al giocatore indicato e premi “Sono pronto”.</li>
            <li>
              Leggi o ascolta la domanda. Mira a VERO o FALSO e scocca con il pulsante o la barra
              spaziatrice.
            </li>
            <li>
              Puoi attivare la webcam: scegli il braccio nelle preferenze e calibra un movimento
              comodo. Se perdi il tracciamento, il turno si ferma.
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
              onClick={() => start(pendingStart.teams, pendingStart.questions, pendingStart.turns)}
            >
              Inizia nuova partita
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
