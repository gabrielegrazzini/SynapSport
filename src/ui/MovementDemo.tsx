import { memo, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  House,
  Maximize,
  Minimize,
  MoveHorizontal,
  MoveVertical,
  PersonStanding,
  RotateCcw,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import {
  ARMS,
  MovementDetector,
  SIDES,
  visible,
  type MovementId,
  type Side,
} from '../modules/gestures/movement';
import { CameraInput, type CameraState, type PoseFrame } from '../modules/sensors/camera';
import type { Sensors } from '../modules/sensors/useSensors';
import { drawMovementOverlay, TRAIL_MS, type WristTrails } from './movementOverlay';
import { Logo } from './shared';

const MOVEMENTS = [
  { title: 'Solleva la mano', direction: 'up', icon: MoveVertical },
  { title: 'Sposta la mano verso l’esterno', direction: 'out', icon: MoveHorizontal },
] as const;
const HANDS = { left: 'Mano sinistra', right: 'Mano destra' };
const IMU_TIMEOUT = 450;

type Result = { kind: 'skipped' } | { kind: 'detected'; combined: boolean; at: number };
type Results = Partial<Record<MovementId, Result>>;
type BandProps = Pick<
  Sensors,
  | 'band'
  | 'bandReal'
  | 'bandConnected'
  | 'bandConnecting'
  | 'bandError'
  | 'connectRealBand'
  | 'switchToSimulatedBand'
>;

export const MovementDemo = memo(function MovementDemo({
  onExit,
  initialSide,
  reducedMotion,
  band,
  bandReal,
  bandConnected,
  bandConnecting,
  bandError,
  connectRealBand,
  switchToSimulatedBand,
}: BandProps & { onExit: () => void; initialSide: Side; reducedMotion: boolean }) {
  const [camera] = useState(() => new CameraInput(false));
  const [detector] = useState(() => new MovementDetector());
  const [capture, setCapture] = useState<{
    state: CameraState;
    stream: MediaStream | null;
    message: string | null;
  }>({
    state: 'off',
    stream: null,
    message: null,
  });
  const [tracking, setTracking] = useState(0);
  const [results, setResults] = useState<Results>({});
  const [side, setSide] = useState<Side>(initialSide);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenMessage, setFullscreenMessage] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pose = useRef<PoseFrame | null>(null);
  const trails = useRef<WristTrails>({ left: [], right: [] });
  const imu = useRef({ at: -Infinity, motionAt: -Infinity, strength: 0 });
  const bandLive = bandReal && bandConnected;
  const config = useRef({ side, reducedMotion, bandLive });
  config.current = { side, reducedMotion, bandLive };

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const changed = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);

  useEffect(() => {
    if (!bandLive) {
      imu.current = { at: -Infinity, motionAt: -Infinity, strength: 0 };
      return;
    }
    return band.subscribe((sample) => {
      if (sample.simulated) return;
      const gyro = Math.hypot(
        sample.angularVelocity.x,
        sample.angularVelocity.y,
        sample.angularVelocity.z,
      );
      const acceleration = Math.abs(
        Math.hypot(sample.acceleration.x, sample.acceleration.y, sample.acceleration.z) - 9.80665,
      );
      const motion = Math.max(gyro / 18, acceleration / 0.8);
      imu.current.at = sample.timestamp;
      if (motion >= 1) {
        imu.current.motionAt = sample.timestamp;
        imu.current.strength = Math.min(1, motion / 3);
      }
    });
  }, [band, bandLive]);

  useEffect(() => {
    const clearTracking = () => {
      detector.reset();
      pose.current = null;
      trails.current = { left: [], right: [] };
      setTracking(0);
    };
    camera.onState = (state, stream, message) => {
      setCapture({ state, stream, message });
      if (state !== 'ready') clearTracking();
    };
    camera.onPose = (frame) => {
      if (!frame || document.hidden) {
        if (pose.current) clearTracking();
        return;
      }
      pose.current = frame;
      const settings = config.current;
      const { points, timestamp } = frame;
      const { tracked, detected } = detector.observe(frame);
      setTracking((tracked.includes('left') ? 1 : 0) | (tracked.includes('right') ? 2 : 0));
      const reduce =
        settings.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      for (const hand of SIDES) {
        const wrist = points[ARMS[hand].wrist];
        trails.current[hand] =
          !reduce && visible(wrist)
            ? [
                ...trails.current[hand].filter((p) => timestamp - p.timestamp < TRAIL_MS),
                { ...wrist, timestamp },
              ]
            : [];
      }
      if (!detected.length) return;
      const signal =
        settings.bandLive &&
        Math.abs(timestamp - imu.current.at) < IMU_TIMEOUT &&
        Math.abs(timestamp - imu.current.motionAt) < 600;
      setResults((previous) => {
        const next = { ...previous };
        for (const movement of detected) {
          const old = next[movement];
          if (old?.kind === 'skipped') continue;
          const combined =
            (old?.kind === 'detected' && old.combined) ||
            (signal && movement.startsWith(`${settings.side}-`));
          next[movement] = { kind: 'detected', combined, at: timestamp };
        }
        return next;
      });
    };
    const onVisibility = () => {
      if (document.hidden) clearTracking();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      camera.onState = undefined;
      camera.onPose = undefined;
      camera.stop();
    };
  }, [camera, detector]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = capture.stream;
    return () => {
      element.srcObject = null;
    };
  }, [capture.stream]);

  useEffect(() => {
    if (capture.state !== 'ready' || !canvas.current) return;
    const target = canvas.current;
    let frame = 0;
    let lastDraw = -Infinity;
    const render = (now: number) => {
      if (now - lastDraw >= 30) {
        const settings = config.current;
        const sample = imu.current;
        const age = now - sample.motionAt;
        const marker =
          settings.bandLive && now - sample.at < IMU_TIMEOUT
            ? {
                side: settings.side,
                activity:
                  settings.reducedMotion || age >= 500
                    ? 0
                    : sample.strength * (1 - Math.max(0, age) / 500),
              }
            : null;
        drawMovementOverlay(target, pose.current, trails.current, marker, now);
        lastDraw = now;
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame);
      target.getContext('2d')?.clearRect(0, 0, target.width, target.height);
    };
  }, [capture.state]);

  const toggleFullscreen = async () => {
    setFullscreenMessage('');
    try {
      if (document.fullscreenElement === root.current) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch {
      setFullscreenMessage('Schermo intero non disponibile nel browser.');
    }
  };

  const reset = () => {
    detector.reset();
    trails.current = { left: [], right: [] };
    setResults({});
  };
  const markSkipped = (movement: MovementId) => {
    setResults((previous) => {
      if (previous[movement]?.kind === 'detected') return previous;
      const next = { ...previous };
      if (next[movement]?.kind === 'skipped') delete next[movement];
      else next[movement] = { kind: 'skipped' };
      return next;
    });
  };

  const ready = capture.state === 'ready';
  const loading = capture.state === 'loading';
  const count = Object.values(results).filter((r) => r.kind === 'detected').length;
  const trackedBand = Boolean(tracking & (side === 'left' ? 1 : 2));
  const cameraLabel = ready
    ? tracking
      ? 'Tracciamento attivo'
      : 'In cerca del movimento'
    : loading
      ? 'Avvio della webcam'
      : 'Webcam spenta';

  return (
    <div className="movement-demo" ref={root}>
      <header className="movement-header">
        <Logo small />
        <div className="movement-header-actions">
          <button className="movement-control" type="button" onClick={onExit}>
            <House size={18} aria-hidden="true" />
            Home
          </button>
          {document.fullscreenEnabled && (
            <button
              className="movement-control"
              type="button"
              aria-pressed={fullscreen}
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? (
                <Minimize size={18} aria-hidden="true" />
              ) : (
                <Maximize size={18} aria-hidden="true" />
              )}
              <span>{fullscreen ? 'Esci da schermo intero' : 'Schermo intero'}</span>
            </button>
          )}
        </div>
      </header>
      <main className="movement-main" id="main">
        <div className="movement-intro">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              Mappa dei movimenti
            </h1>
            <p>Prova a sollevare una mano o a spostarla di lato, anche da seduto.</p>
          </div>
          {fullscreenMessage && <p role="status">{fullscreenMessage}</p>}
        </div>
        <div className="movement-workspace">
          <section className="movement-stage" aria-label="Webcam e SynapBand">
            <div className="movement-viewport">
              <video
                className="movement-video"
                ref={video}
                autoPlay
                muted
                playsInline
                aria-label="Webcam dal vivo"
                hidden={!ready}
              />
              <canvas
                className="movement-overlay"
                ref={canvas}
                aria-hidden="true"
                hidden={!ready}
              />
              <div className="movement-viewport-head">
                <span
                  className="movement-camera-status"
                  data-active={Boolean(ready && tracking)}
                  role="status"
                >
                  <span aria-hidden="true" />
                  {cameraLabel}
                </span>
                {(ready || loading) && (
                  <button
                    className="movement-video-control"
                    type="button"
                    onClick={() => camera.stop()}
                  >
                    <CameraOff size={17} aria-hidden="true" />
                    {ready ? 'Spegni webcam' : 'Annulla avvio'}
                  </button>
                )}
              </div>
              {!ready ? (
                <div className="movement-camera-placeholder">
                  <div className="movement-camera-symbol" aria-hidden="true">
                    <ScanLine size={100} strokeWidth={1.1} />
                    <PersonStanding size={44} strokeWidth={1.7} />
                  </div>
                  <h2>{loading ? 'Prepariamo il tracciamento' : 'Inquadra spalle e mani'}</h2>
                  {capture.message ? (
                    <p role="alert">{capture.message}</p>
                  ) : (
                    <p>
                      {loading
                        ? 'Consenti l’accesso quando il browser lo chiede.'
                        : 'Fai i movimenti che ti risultano comodi.'}
                    </p>
                  )}
                  {!loading && (
                    <button
                      className="movement-camera-start"
                      type="button"
                      onClick={() => void camera.start()}
                    >
                      <Camera size={21} aria-hidden="true" />
                      {capture.state === 'error' ? 'Riprova con la webcam' : 'Attiva webcam'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="movement-video-hint">
                  {bandLive && !trackedBand
                    ? 'Inquadra il polso con il SynapBand.'
                    : tracking
                      ? 'Muoviti fin dove ti è comodo.'
                      : 'Tieni almeno una spalla e una mano visibili.'}
                </div>
              )}
              <span className="movement-privacy">
                <ShieldCheck size={15} aria-hidden="true" /> Video sul dispositivo
              </span>
            </div>
            <div className="movement-band">
              <span className="movement-band-icon" data-live={bandLive} aria-hidden="true">
                <Bluetooth size={23} />
              </span>
              <div className="movement-band-text">
                <strong>SynapBand</strong>
                <span role="status">
                  {bandConnecting
                    ? 'Collegamento…'
                    : bandLive
                      ? 'Dati Bluetooth in diretta'
                      : bandReal
                        ? 'In attesa di dati Bluetooth'
                        : 'Non collegato'}
                </span>
              </div>
              <label className="movement-band-side" hidden={!bandReal}>
                <span className="movement-visually-hidden">Polso con SynapBand</span>
                <select value={side} onChange={(event) => setSide(event.target.value as Side)}>
                  <option value="left">Polso sinistro</option>
                  <option value="right">Polso destro</option>
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </label>
              {bandLive ? (
                <button
                  className="movement-control"
                  type="button"
                  onClick={() => void switchToSimulatedBand()}
                >
                  Scollega
                </button>
              ) : (
                <button
                  className="movement-control movement-band-connect"
                  type="button"
                  disabled={bandConnecting}
                  onClick={() => void connectRealBand()}
                >
                  {bandReal ? 'Ricollega SynapBand' : 'Collega SynapBand'}
                </button>
              )}
              {(bandError || (bandReal && band.realBand?.error)) && (
                <p className="movement-band-error" role="alert">
                  {bandError ?? band.realBand?.error}
                </p>
              )}
            </div>
          </section>
          <aside className="movement-results" aria-labelledby="movement-results-title">
            <div className="movement-results-header">
              <span className="movement-results-icon" aria-hidden="true">
                <Activity size={24} />
              </span>
              <div>
                <h2 id="movement-results-title">Gesti della prova</h2>
                <p role="status">
                  {count} su 4 {count === 1 ? 'rilevato' : 'rilevati'}
                </p>
              </div>
            </div>
            <div className="movement-progress" aria-hidden="true">
              {[0, 1, 2, 3].map((step) => (
                <span key={step} data-filled={step < count} />
              ))}
            </div>
            <div className="movement-groups">
              {MOVEMENTS.map(({ title, direction, icon: Icon }) => (
                <section
                  className="movement-group"
                  key={direction}
                  aria-labelledby={`movement-${direction}`}
                >
                  <h3 id={`movement-${direction}`}>
                    <Icon size={20} aria-hidden="true" />
                    {title}
                  </h3>
                  <ul>
                    {SIDES.map((hand) => {
                      const id: MovementId = `${hand}-${direction}`;
                      const result = results[id];
                      return (
                        <li
                          className="movement-result"
                          data-result={result?.kind ?? 'pending'}
                          key={hand}
                        >
                          <div>
                            <strong>{HANDS[hand]}</strong>
                            <span key={result?.kind === 'detected' ? result.at : result?.kind}>
                              {result?.kind === 'detected'
                                ? result.combined
                                  ? 'Rilevato · Webcam + SynapBand'
                                  : 'Rilevato · Webcam'
                                : result?.kind === 'skipped'
                                  ? 'Non riesco · indicato da te'
                                  : 'Da provare'}
                            </span>
                          </div>
                          {result?.kind === 'detected' ? (
                            <span className="movement-check" aria-hidden="true">
                              <Check size={19} strokeWidth={2.5} />
                            </span>
                          ) : (
                            <button
                              className="movement-skip"
                              type="button"
                              aria-label={`${result?.kind === 'skipped' ? 'Annulla' : 'Non riesco'} · ${title} · ${HANDS[hand]}`}
                              onClick={() => markSkipped(id)}
                            >
                              {result?.kind === 'skipped' ? 'Annulla' : 'Non riesco'}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            <div className="movement-results-footer">
              <p>
                Un gesto ancora da provare può semplicemente essere rimasto fuori dall’inquadratura.
              </p>
              <button
                className="movement-control"
                type="button"
                onClick={reset}
                disabled={!tracking && !Object.keys(results).length}
              >
                <RotateCcw size={16} aria-hidden="true" /> Nuova prova
              </button>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
});
