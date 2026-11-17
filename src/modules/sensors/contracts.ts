import type { Point } from '../../core/types';

export type Vector3 = { x: number; y: number; z: number };
// All timestamps use performance.now() on the receiving host, in milliseconds.
export type MotionSample = Point & {
  timestamp: number;
  confidence: number;
  draw: number;
  raised: boolean;
  source: 'camera' | 'manual';
};
export type ImuSample = {
  timestamp: number;
  simulated: boolean;
  orientation: { yaw: number; pitch: number; roll: number }; // degrees
  acceleration: Vector3; // m/s², gravity included
  angularVelocity: Vector3; // degrees/s
  /** SynapBand reale: pulsante del braccialetto premuto (assente nel simulatore). */
  button?: boolean;
};
export type BandStatus = 'connected' | 'disconnected';
export type HapticPattern = 'turn' | 'correct' | 'incorrect';
export interface BandTransport {
  readonly simulated: boolean;
  connect(): Promise<void>;
  disconnect(): void;
  subscribe(listener: (sample: ImuSample) => void): () => void;
  subscribeStatus(listener: (status: BandStatus) => void): () => void;
  vibrate(pattern: HapticPattern): Promise<void>;
  dispose(): void;
}
export type FusedFrame = Point & {
  timestamp: number;
  valid: boolean;
  draw: number;
  motion: number;
  reason: string | null;
  cameraReal: boolean;
  imuSimulated: boolean;
};
export interface MotionInput {
  latest(): MotionSample | null;
  stop(): void;
}
