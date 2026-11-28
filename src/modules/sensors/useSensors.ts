import { useCallback, useEffect, useRef, useState } from 'react';
import type { Preferences, Point } from '../../core/types';
import { FusionEngine } from '../gestures/fusion';
import { CameraInput, type CameraState } from './camera';
import { calibratedImu, defaultBandCalibration, wristAim } from './bleBand';
import { SynapBand } from './synapBand';
import type { FusedFrame, HapticPattern, ImuSample, MotionSample } from './contracts';

const emptyFrame: FusedFrame = {
  x: 0.5,
  y: 0.5,
  timestamp: 0,
  valid: false,
  draw: 0,
  motion: 0,
  reason: 'Connessione in corso',
  cameraReal: false,
  imuSimulated: true,
};
export type InputMode = 'manual' | 'camera' | 'band' | 'combined';
export const INPUT_LABELS: Record<InputMode, string> = {
  manual: 'Mouse e tastiera',
  camera: 'Solo webcam',
  band: 'Solo SynapBand',
  combined: 'Webcam + SynapBand',
};
export function useSensors(preferences: Preferences, cameraEnabled = true) {
  const [band] = useState(() => new SynapBand());
  const [camera] = useState(() => new CameraInput());
  const [bandConnected, setBandConnected] = useState(false);
  const [bandReal, setBandReal] = useState(false);
  const [bandError, setBandError] = useState<string | null>(null);
  const [bandConnecting, setBandConnecting] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>('off');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>(() => {
    try {
      const saved = localStorage.getItem('synapsport.inputMode');
      if (saved && Object.hasOwn(INPUT_LABELS, saved)) return saved as InputMode;
      return localStorage.getItem('synapsport.webcam') === '1' ? 'camera' : 'manual';
    } catch {
      return 'manual';
    }
  });
  const usesCamera = inputMode === 'camera' || inputMode === 'combined';
  const usesBand = inputMode === 'band' || inputMode === 'combined';
  const [hapticsEnabled, setHapticsEnabled] = useState(() => {
    try {
      return localStorage.getItem('synapsport.haptics') !== '0';
    } catch {
      return true;
    }
  });
  const source: 'camera' | 'manual' = usesCamera ? 'camera' : 'manual';
  const setSource = (next: 'camera' | 'manual') =>
    setInputMode((mode) =>
      next === 'camera'
        ? mode === 'band' || mode === 'combined'
          ? 'combined'
          : 'camera'
        : mode === 'combined' || mode === 'band'
          ? 'band'
          : 'manual',
    );
  const [frame, setFrame] = useState(emptyFrame);
  const [vibration, setVibration] = useState<{ pattern: HapticPattern; time: number } | null>(null);
  const [imu, setImu] = useState<ImuSample | null>(null);
  const primary = useRef<MotionSample | null>(null);
  const manual = useRef({ x: 0.5, y: 0.5, draw: 0 });
  const imuRef = useRef<ImuSample | null>(null);
  const fusion = useRef(new FusionEngine());
  const config = useRef({ preferences, inputMode });
  config.current = { preferences, inputMode };

  useEffect(() => {
    try {
      localStorage.setItem('synapsport.inputMode', inputMode);
      localStorage.setItem('synapsport.webcam', usesCamera ? '1' : '0');
    } catch {
      /* Memoria locale facoltativa. */
    }
  }, [usesCamera, inputMode]);
  useEffect(() => {
    try {
      localStorage.setItem('synapsport.haptics', hapticsEnabled ? '1' : '0');
    } catch {
      /* Memoria locale facoltativa. */
    }
  }, [hapticsEnabled]);

  useEffect(() => {
    const offImu = band.subscribe((sample) => {
      imuRef.current = sample;
    });
    const offStatus = band.subscribeStatus((status) => {
      setBandConnected(status === 'connected');
      if (status === 'disconnected') imuRef.current = null;
    });
    band.onVibration = (pattern) => setVibration({ pattern, time: performance.now() });
    camera.onState = (state, videoStream, message) => {
      setCameraState(state);
      setStream(videoStream);
      setCameraMessage(message);
    };
    void band.connect();
    let ticks = 0;
    const id = setInterval(() => {
      const now = performance.now();
      const { preferences: prefs, inputMode: mode } = config.current;
      const needsBand = mode === 'band' || mode === 'combined';
      camera.arm = prefs.arm;
      // SynapBand reale: il polso è letto con la calibrazione del profilo di chi gioca
      // (se manca, rispetto alla posizione al momento del collegamento). Senza webcam,
      // la mira manuale segue il polso.
      let imu = needsBand && !band.simulated ? imuRef.current : null;
      const neutral = band.realBand?.neutral;
      if (!band.simulated && imu && neutral) {
        imu = calibratedImu(imu, prefs.bandCalibration ?? defaultBandCalibration(neutral));
      }
      const motion: MotionSample | null =
        mode === 'camera' || mode === 'combined'
          ? camera.latest()
          : mode === 'band'
            ? imu && {
                ...wristAim(imu),
                timestamp: imu.timestamp,
                confidence: 1,
                source: 'manual',
                raised: false,
                draw: 0,
              }
            : { ...manual.current, timestamp: now, confidence: 1, source: 'manual', raised: false };
      primary.current = motion;
      if (motion) band.setReference(motion);
      setFrame(
        fusion.current.update(
          motion,
          imu,
          prefs,
          now,
          mode === 'band' ? 'band' : mode === 'combined' ? 'combined' : 'primary',
        ),
      );
      if (++ticks % 6 === 0) setImu(imuRef.current);
    }, 33);
    return () => {
      clearInterval(id);
      offImu();
      offStatus();
      band.dispose();
      camera.stop();
    };
  }, [band, camera]);
  useEffect(() => {
    if (usesCamera && cameraEnabled) void camera.start();
    else camera.stop();
  }, [camera, usesCamera, cameraEnabled]);
  useEffect(() => {
    fusion.current.reset();
  }, [preferences, inputMode]);

  const setManualAim = (point: Point) => {
    manual.current = { ...manual.current, ...point };
  };
  const setDraw = (draw: number) => {
    manual.current = { ...manual.current, draw };
  };
  /** Va chiamato da un clic: apre la scelta del dispositivo Bluetooth. */
  const connectRealBand = useCallback(async () => {
    if (bandConnecting) return;
    setBandError(null);
    setBandConnecting(true);
    try {
      await band.connectReal();
      setBandReal(true);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return; // scelta annullata
      setBandError(error instanceof Error ? error.message : 'Collegamento non riuscito.');
    } finally {
      setBandConnecting(false);
    }
  }, [band, bandConnecting]);
  const switchToSimulatedBand = useCallback(() => {
    setBandError(null);
    setBandReal(false);
    void band.useSimulator();
  }, [band]);
  const vibrate = async (pattern: HapticPattern) => {
    if (!hapticsEnabled) return false;
    try {
      await band.vibrate(pattern);
      setBandError(null);
      return true;
    } catch (error) {
      setBandError(error instanceof Error ? error.message : 'Comando di vibrazione non riuscito.');
      return false;
    }
  };
  const latestImu = useCallback(() => imuRef.current, []);
  return {
    band,
    bandConnected,
    bandReal,
    bandError,
    bandConnecting,
    connectRealBand,
    /** Ultimo campione IMU grezzo, letto senza attendere un nuovo render (calibrazione). */
    latestImu,
    switchToSimulatedBand,
    camera,
    cameraState,
    cameraMessage,
    stream,
    source,
    setSource,
    inputMode,
    setInputMode,
    usesCamera,
    usesBand,
    inputReady: frame.valid && (!usesBand || (bandReal && bandConnected)),
    hapticsEnabled,
    setHapticsEnabled,
    frame,
    vibration,
    imu,
    primary,
    manual,
    setManualAim,
    setDraw,
    vibrate,
  };
}
export type Sensors = ReturnType<typeof useSensors>;
