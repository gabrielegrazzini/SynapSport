import { memo, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bluetooth,
  Camera,
  CameraOff,
  ChevronDown,
  createLucideIcon,
  House,
  Link2,
  Maximize,
  Minimize,
  PersonStanding,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import {
  ARMS,
  MovementDetector,
  SIDES,
  visible,
  type MovementId,
  type Side,
} from '../modules/gestures/movement';
import {
  CameraInput,
  type CameraHand,
  type CameraState,
  type PoseFrame,
} from '../modules/sensors/camera';
import type { Sensors } from '../modules/sensors/useSensors';
import { drawMovementOverlay, TRAIL_MS, type WristTrails } from './movementOverlay';
import { Logo } from './shared';
import { useMovementFeedback } from './useMovementFeedback';

const Fist = createLucideIcon('Fist', [
  [
    'path',
    {
      d: 'M8 20v-2l-3-2.5a2 2 0 0 1 0-3l1-1V9a2 2 0 0 1 4 0V8a2 2 0 0 1 4 0v.5a2 2 0 0 1 4 0V10a1.5 1.5 0 0 1 3 0v3a6 6 0 0 1-4 5v2z',
      key: 'outline',
    },
  ],
  ['path', { d: 'M6 11.5h5a2 2 0 0 1 0 4H9M10 9v2.5M14 8.5v3M18 10v2', key: 'fingers' }],
]);
const MOVEMENTS = [
  { title: 'Solleva la mano', direction: 'up', icons: { left: ArrowUp, right: ArrowUp } },
  { title: 'Sposta di lato', direction: 'out', icons: { left: ArrowLeft, right: ArrowRight } },
  { title: 'Chiudi la mano', direction: 'close', icons: { left: Fist, right: Fist } },
] as const;
const HANDS = { left: 'Sinistra', right: 'Destra' };
const IMU_TIMEOUT = 450;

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
  const [camera] = useState(() => new CameraInput({ manualFallback: false, trackHands: true }));
  const [detector] = useState(() => new MovementDetector());
  const [capture, setCapture] = useState<{ state: CameraState; message: string | null }>({
    state: 'off',
    message: null,
  });
  const [tracking, setTracking] = useState(0);
  const [handsError, setHandsError] = useState('');
  const [side, setSide] = useState<Side>(initialSide);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenMessage, setFullscreenMessage] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const {
    results,
    layer,
    targets,
    followWrists,
    showGesture,
    stop: stopFeedback,
    reset: resetFeedback,
  } = useMovementFeedback(canvas);
  const pose = useRef<PoseFrame | null>(null);
  const hands = useRef<Partial<Record<Side, CameraHand>>>({});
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
      hands.current = {};
      trails.current = { left: [], right: [] };
      setTracking(0);
    };
    camera.onState = (state, _stream, message) => {
      setCapture({ state, message });
      if (state !== 'ready') {
        setHandsError('');
        clearTracking();
        stopFeedback(true);
      }
    };
    camera.onHandsError = setHandsError;
    camera.onPose = (frame) => {
      if (!frame || document.hidden) {
        if (pose.current) clearTracking();
        return;
      }
      if (pose.current && pose.current.aspect !== frame.aspect) {
        clearTracking();
        stopFeedback(true);
      }
      pose.current = frame;
      followWrists(frame);
      const settings = config.current;
      const { points, timestamp } = frame;
      const { tracked, detected, hands: matched, hasHands } = detector.observe(frame);
      hands.current = matched;
      setTracking(
        (tracked.includes('left') ? 1 : 0) |
          (tracked.includes('right') ? 2 : 0) |
          (hasHands ? 4 : 0),
      );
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
      for (const movement of detected) {
        const combined =
          signal && movement.startsWith(`${settings.side}-`) && !movement.endsWith('-close');
        showGesture(movement, frame, matched, combined, reduce);
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        clearTracking();
        stopFeedback(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      camera.onState = undefined;
      camera.onPose = undefined;
      camera.onHandsError = undefined;
      camera.stop();
    };
  }, [camera, detector, followWrists, showGesture, stopFeedback]);

  useEffect(() => {
    const player = video.current;
    const container = viewport.current;
    const image = feed.current;
    if (!player || !container || !image) return;

    let width = container.clientWidth;
    let height = container.clientHeight;
    // Un solo riquadro per i pixel della webcam e le coordinate normalizzate dello scheletro.
    const fitImage = () => {
      if (!player.videoWidth || !player.videoHeight) return;
      const aspect = player.videoWidth / player.videoHeight;
      const fittedWidth = Math.min(width, height * aspect);
      image.style.width = `${fittedWidth}px`;
      image.style.height = `${fittedWidth / aspect}px`;
    };
    const observer = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      fitImage();
    });
    observer.observe(container);
    player.addEventListener('loadedmetadata', fitImage);
    player.addEventListener('resize', fitImage);
    fitImage();
    return () => {
      observer.disconnect();
      player.removeEventListener('loadedmetadata', fitImage);
      player.removeEventListener('resize', fitImage);
    };
  }, []);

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
                wrist: hands.current[settings.side]?.points[0],
                activity:
                  settings.reducedMotion || age >= 500
                    ? 0
                    : sample.strength * (1 - Math.max(0, age) / 500),
              }
            : null;
        const reading = pose.current;
        const aspect = video.current && video.current.videoWidth / video.current.videoHeight;
        const frameToDraw = reading?.aspect === aspect ? reading : null;
        drawMovementOverlay(target, frameToDraw, trails.current, marker, now);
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
    resetFeedback();
  };
  const ready = capture.state === 'ready';
  const loading = capture.state === 'loading';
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
          </div>
          {fullscreenMessage && <p role="status">{fullscreenMessage}</p>}
        </div>
        <div className="movement-workspace">
          <section className="movement-stage" aria-label="Webcam e SynapBand">
            <div className="movement-viewport" ref={viewport}>
              <div className="movement-camera-feed" ref={feed} data-ready={ready}>
                <video
                  className="movement-video"
                  ref={video}
                  autoPlay
                  muted
                  playsInline
                  aria-label="Webcam dal vivo"
                  aria-hidden={!ready}
                />
                <canvas className="movement-overlay" ref={canvas} aria-hidden="true" />
              </div>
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
                      onClick={() => void camera.start(video.current ?? undefined)}
                    >
                      <Camera size={21} aria-hidden="true" />
                      {capture.state === 'error' ? 'Riprova con la webcam' : 'Attiva webcam'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="movement-video-hint" role={handsError ? 'alert' : undefined}>
                  {handsError ||
                    (bandLive && !trackedBand
                      ? 'Inquadra il polso con il SynapBand.'
                      : tracking
                        ? 'Muoviti fin dove ti è comodo.'
                        : 'Inquadra il braccio o avvicina la mano alla webcam.')}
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
                  <Unplug size={17} aria-hidden="true" />
                  Scollega
                </button>
              ) : (
                <button
                  className="movement-control movement-band-connect"
                  type="button"
                  disabled={bandConnecting}
                  onClick={() => void connectRealBand()}
                >
                  <Link2 size={17} aria-hidden="true" />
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
          <section className="movement-gestures" aria-labelledby="movement-gestures-title">
            <div className="movement-gestures-head">
              <h2 id="movement-gestures-title">
                <Activity size={19} aria-hidden="true" /> Gesti in diretta
              </h2>
              <button
                className="movement-control"
                type="button"
                onClick={reset}
                disabled={!tracking && !Object.keys(results).length}
              >
                <RotateCcw size={16} aria-hidden="true" /> Azzera
              </button>
            </div>
            <div className="movement-gesture-grid">
              {MOVEMENTS.map(({ title, direction, icons }) => (
                <section
                  className="movement-gesture"
                  data-gesture={direction}
                  key={direction}
                  aria-labelledby={`movement-${direction}`}
                >
                  <h3 id={`movement-${direction}`}>{title}</h3>
                  <ul>
                    {SIDES.map((hand) => {
                      const id: MovementId = `${hand}-${direction}`;
                      const result = results[id];
                      const Icon = icons[hand];
                      return (
                        <li
                          className="movement-gesture-icon"
                          key={hand}
                          data-detected={Boolean(result)}
                        >
                          <span
                            className="movement-gesture-symbol"
                            key={result?.at}
                            ref={(element) => {
                              if (element) targets.current[id] = element;
                              else delete targets.current[id];
                            }}
                          >
                            <Icon size={23} strokeWidth={2.2} aria-hidden="true" />
                            {result && (
                              <span className="movement-gesture-source" aria-hidden="true">
                                {result.combined ? <Bluetooth size={12} /> : <Camera size={12} />}
                              </span>
                            )}
                          </span>
                          <span>{HANDS[hand]}</span>
                          <span className="movement-visually-hidden" aria-live="polite">
                            {result &&
                              (result.combined
                                ? 'Rilevato da webcam e SynapBand'
                                : 'Rilevato dalla webcam')}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </section>
        </div>
      </main>
      <div className="movement-flight-layer" ref={layer} aria-hidden="true" />
    </div>
  );
});
