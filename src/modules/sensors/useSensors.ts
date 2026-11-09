import { useEffect, useRef, useState } from 'react';
import type { Preferences, Point } from '../../core/types';
import { FusionEngine } from '../gestures/fusion';
import { CameraInput, type CameraState } from './camera';
import { SynapBandSimulator } from './simulator';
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
export function useSensors(preferences: Preferences) {
  const [band] = useState(() => new SynapBandSimulator());
  const [camera] = useState(() => new CameraInput());
  const [bandConnected, setBandConnected] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>('off');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [source, setSource] = useState<'manual' | 'camera'>('manual');
  const [frame, setFrame] = useState(emptyFrame);
  const [vibration, setVibration] = useState<{ pattern: HapticPattern; time: number } | null>(null);
  const [imu, setImu] = useState<ImuSample | null>(null);
  const primary = useRef<MotionSample | null>(null);
  const manual = useRef({ x: 0.5, y: 0.5, draw: 0 });
  const imuRef = useRef<ImuSample | null>(null);
  const fusion = useRef(new FusionEngine());
  const config = useRef({ preferences, source });
  config.current = { preferences, source };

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
      const { preferences: prefs, source: input } = config.current;
      camera.arm = prefs.arm;
      const motion: MotionSample | null =
        input === 'camera'
          ? camera.latest()
          : { ...manual.current, timestamp: now, confidence: 1, source: 'manual', raised: false };
      primary.current = motion;
      if (motion) band.setReference(motion);
      setFrame(fusion.current.update(motion, imuRef.current, prefs, now));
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
    fusion.current.reset();
  }, [preferences, source]);

  const setManualAim = (point: Point) => {
    manual.current = { ...manual.current, ...point };
  };
  const setDraw = (draw: number) => {
    manual.current = { ...manual.current, draw };
  };
  const vibrate = (pattern: HapticPattern) => {
    void band.vibrate(pattern).catch(() => {
      /* disconnect is already represented by status */
    });
  };
  return {
    band,
    bandConnected,
    camera,
    cameraState,
    cameraMessage,
    stream,
    source,
    setSource,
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
