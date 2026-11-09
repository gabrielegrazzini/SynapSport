import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { clamp } from '../../core/types';
import type { MotionInput, MotionSample } from './contracts';

export type CameraState = 'off' | 'loading' | 'ready' | 'error';
/** Punto del corpo trovato da MediaPipe: coordinate normalizzate dell'immagine e visibilità. */
export type BodyPoint = { x: number; y: number; visibility: number };
export class CameraInput implements MotionInput {
  private landmarker: PoseLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sample: MotionSample | null = null;
  private generation = 0;
  private previousTime = -1;
  // Tutti i 33 punti dell'ultimo fotogramma, per disegnare lo scheletro nel riquadro webcam.
  private landmarks: BodyPoint[] | null = null;
  arm: 'left' | 'right' = 'right';
  onState?: (state: CameraState, stream: MediaStream | null, message: string | null) => void;

  async start() {
    this.stop();
    const generation = ++this.generation;
    this.onState?.('loading', null, null);
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error('La webcam richiede un browser compatibile e HTTPS o localhost.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      stream.getVideoTracks().forEach((t) => {
        t.onended = () => {
          this.stop();
          this.onState?.(
            'error',
            null,
            'La telecamera è stata scollegata. Puoi riprovare o usare i controlli manuali.',
          );
        };
      });
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks('/vendor/vision');
      const model = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6,
      });
      if (generation !== this.generation) {
        model.close();
        return;
      }
      this.landmarker = model;
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      if (generation !== this.generation) {
        video.pause();
        video.srcObject = null;
        return;
      }
      this.video = video;
      this.onState?.('ready', stream, null);
      this.timer = setInterval(() => this.detect(), 65);
    } catch (error) {
      if (generation !== this.generation) return;
      const name = error instanceof Error ? error.name : '';
      this.stop();
      this.onState?.(
        'error',
        null,
        name === 'NotAllowedError'
          ? 'Permesso negato. Consenti la webcam nel browser oppure continua con i controlli manuali.'
          : name === 'NotFoundError'
            ? 'Nessuna telecamera trovata. Collega una webcam o usa i controlli manuali.'
            : error instanceof Error
              ? error.message
              : 'Impossibile avviare la telecamera.',
      );
    }
  }
  private detect() {
    const video = this.video;
    if (
      !video ||
      !this.landmarker ||
      video.readyState < 2 ||
      this.previousTime === video.currentTime
    )
      return;
    this.previousTime = video.currentTime;
    try {
      const now = performance.now();
      const result = this.landmarker.detectForVideo(video, now);
      const points = result.landmarks[0];
      if (!points) {
        this.sample = null;
        this.landmarks = null;
        return;
      }
      this.landmarks = points.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 0 }));
      const left = this.arm === 'left';
      const shoulder = points[left ? 11 : 12];
      const elbow = points[left ? 13 : 14];
      const wrist = points[left ? 15 : 16];
      const confidence = Math.min(
        shoulder.visibility ?? 0,
        elbow.visibility ?? 0,
        wrist.visibility ?? 0,
      );
      const upper = Math.hypot(shoulder.x - elbow.x, shoulder.y - elbow.y);
      const lower = Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y);
      const extension =
        Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y) / Math.max(0.03, upper + lower);
      this.sample = {
        x: clamp(1 - wrist.x),
        y: clamp(wrist.y),
        draw: clamp((1 - extension) / 0.65),
        raised: wrist.y < shoulder.y - 0.12,
        confidence,
        timestamp: now,
        source: 'camera',
      };
    } catch {
      this.stop();
      this.onState?.(
        'error',
        null,
        'Tracciamento interrotto. Riattiva la webcam o usa i controlli manuali.',
      );
    }
  }
  latest() {
    return this.sample;
  }
  /** Ultimi punti del corpo (null se nessuna persona è visibile o la webcam è spenta). */
  latestLandmarks() {
    return this.landmarks;
  }
  stop() {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.landmarker?.close();
    this.landmarker = null;
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = null;
    this.video?.pause();
    if (this.video) this.video.srcObject = null;
    this.video = null;
    this.sample = null;
    this.landmarks = null;
    this.previousTime = -1;
    this.onState?.('off', null, null);
  }
}
