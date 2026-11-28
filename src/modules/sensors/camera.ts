import type { PoseLandmarker, HandLandmarker } from '@mediapipe/tasks-vision';
import { bowFrame, type BowFrame } from '../gestures/bow';
import { clamp, type Point } from '../../core/types';
import type { MotionInput, MotionSample } from './contracts';

export type CameraState = 'off' | 'loading' | 'ready' | 'error';
/** Punto del corpo trovato da MediaPipe: coordinate normalizzate dell'immagine e visibilità. */
export type BodyPoint = { x: number; y: number; visibility: number };
export type CameraHand = {
  points: Point[];
  worldPoints?: (Point & { z: number })[];
  side?: 'left' | 'right';
};
export type PoseFrame = {
  points: BodyPoint[];
  timestamp: number;
  aspect: number;
  hands?: CameraHand[];
};

export const POSE_CONNECTIONS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 7],
  [0, 4],
  [4, 5],
  [5, 6],
  [6, 8],
  [9, 10],
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [15, 17],
  [15, 19],
  [15, 21],
  [17, 19],
  [12, 14],
  [14, 16],
  [16, 18],
  [16, 20],
  [16, 22],
  [18, 20],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [27, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
  [28, 32],
];

export class CameraInput implements MotionInput {
  private landmarker: PoseLandmarker | null = null;
  private hands: HandLandmarker | null = null;
  private bow: BowFrame | null = null;
  private bowEnabled = false;
  private handsLoading = false;
  private handsError: string | null = null;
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
  onPose?: (frame: PoseFrame | null) => void;
  onHandsError?: (message: string) => void;

  constructor(private readonly options: { manualFallback?: boolean; trackHands?: boolean } = {}) {}

  private get manualFallback() {
    return this.options.manualFallback !== false;
  }

  enableBow(enabled: boolean) {
    this.bowEnabled = enabled;
    if (!enabled) this.bow = null;
    if (
      (enabled || this.options.trackHands) &&
      this.stream &&
      !this.hands &&
      !this.handsLoading &&
      !this.handsError
    )
      void this.loadHands();
  }
  private async loadHands() {
    const generation = this.generation;
    this.handsLoading = true;
    try {
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks('/vendor/vision');
      const model = await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.65,
        minTrackingConfidence: 0.65,
      });
      if (generation !== this.generation) {
        model.close();
        return;
      }
      this.hands = model;
    } catch (error) {
      if (generation === this.generation) {
        this.handsError = `Riconoscimento mani non disponibile. Usa il pulsante o la mira stabile. ${error instanceof Error ? error.message : ''}`;
        this.onHandsError?.(
          'Tracciamento delle dita non disponibile. Riattiva la webcam per riprovare.',
        );
      }
    } finally {
      if (generation === this.generation) this.handsLoading = false;
    }
  }
  latestBow() {
    return this.bow;
  }
  bowMessage() {
    return this.handsError ?? (this.handsLoading ? 'Avvio del riconoscimento mani…' : null);
  }

  async start(preview?: HTMLVideoElement) {
    this.stop();
    const generation = ++this.generation;
    this.onState?.('loading', null, null);
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error('La webcam richiede un browser compatibile e HTTPS o localhost.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: this.options.trackHands ? 960 : 640 },
          height: { ideal: this.options.trackHands ? 540 : 480 },
          facingMode: 'user',
        },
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
            `La telecamera è stata scollegata. Puoi riprovare${this.manualFallback ? ' o usare i controlli manuali' : ''}.`,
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
      const video = preview ?? document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      this.video = video;
      await video.play();
      if (generation !== this.generation) return;
      this.enableBow(this.bowEnabled);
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
          ? `Permesso negato. Consenti la webcam nel browser${this.manualFallback ? ' oppure continua con i controlli manuali' : ' e riprova'}.`
          : name === 'NotFoundError'
            ? `Nessuna telecamera trovata. Collega una webcam${this.manualFallback ? ' o usa i controlli manuali' : ' e riprova'}.`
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
      const aspect = video.videoWidth / video.videoHeight || 1;
      let hands: CameraHand[] | undefined;
      this.bow = null;
      if ((this.bowEnabled || this.options.trackHands) && this.hands) {
        try {
          const result = this.hands.detectForVideo(video, now);
          if (this.bowEnabled && points)
            this.bow = bowFrame(points, result.landmarks, this.arm, now);
          if (this.options.trackHands) {
            hands = result.landmarks.map((points, index) => {
              const category = result.handedness[index]?.[0];
              // Il video del modello è originale, lo specchio si applica soltanto all’anteprima.
              const side =
                category && category.score >= 0.7
                  ? category.categoryName === 'Left'
                    ? 'left'
                    : category.categoryName === 'Right'
                      ? 'right'
                      : undefined
                  : undefined;
              return { points, worldPoints: result.worldLandmarks[index], side };
            });
          }
        } catch {
          this.handsError =
            'Tracciamento delle mani interrotto. Usa il pulsante o la mira stabile.';
          this.hands.close();
          this.hands = null;
          this.onHandsError?.(
            'Tracciamento delle dita interrotto. Riattiva la webcam per riprovare.',
          );
        }
      }
      if (!points) {
        this.sample = null;
        this.landmarks = null;
        this.onPose?.(hands?.length ? { points: [], timestamp: now, aspect, hands } : null);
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
      this.onPose?.({
        points: this.landmarks,
        timestamp: now,
        aspect,
        hands,
      });
    } catch {
      this.stop();
      this.onState?.(
        'error',
        null,
        `Tracciamento interrotto. Riattiva la webcam${this.manualFallback ? ' o usa i controlli manuali' : ''}.`,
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
    this.hands?.close();
    this.hands = null;
    this.bow = null;
    this.handsLoading = false;
    this.handsError = null;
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
