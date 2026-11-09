import type {
  BandStatus,
  BandTransport,
  HapticPattern,
  ImuSample,
  MotionSample,
} from './contracts';

export class SynapBandSimulator implements BandTransport {
  readonly simulated = true;
  private listeners = new Set<(sample: ImuSample) => void>();
  private statusListeners = new Set<(status: BandStatus) => void>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private reference = { x: 0.5, y: 0.5, draw: 0 };
  private previous = { x: 0.5, y: 0.5, draw: 0 };
  offsets = { yaw: 0, pitch: 0 };
  onVibration?: (pattern: HapticPattern) => void;
  setReference(sample: Pick<MotionSample, 'x' | 'y' | 'draw'>) {
    this.reference = sample;
  }
  async connect() {
    if (this.interval) return;
    this.interval = setInterval(() => this.tick(), 33);
    this.statusListeners.forEach((fn) => fn('connected'));
    this.tick();
  }
  private tick() {
    const t = performance.now();
    const r = this.reference;
    const sample: ImuSample = {
      timestamp: t,
      simulated: true,
      orientation: {
        yaw: (r.x - 0.5) * 90 + this.offsets.yaw,
        pitch: (0.5 - r.y) * 90 + this.offsets.pitch,
        roll: Math.sin(t / 1800) * 0.4,
      },
      acceleration: { x: (r.draw - this.previous.draw) * 12, y: 0, z: 9.81 },
      angularVelocity: { x: (r.y - this.previous.y) * 900, y: (r.x - this.previous.x) * 900, z: 0 },
    };
    this.previous = { ...r };
    this.listeners.forEach((fn) => fn(sample));
  }
  subscribe(fn: (sample: ImuSample) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  subscribeStatus(fn: (status: BandStatus) => void) {
    this.statusListeners.add(fn);
    return () => {
      this.statusListeners.delete(fn);
    };
  }
  async vibrate(pattern: HapticPattern) {
    if (!this.interval) throw new Error('SynapBand disconnesso.');
    this.onVibration?.(pattern);
  }
  disconnect() {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    this.statusListeners.forEach((fn) => fn('disconnected'));
  }
  dispose() {
    this.disconnect();
    this.listeners.clear();
    this.statusListeners.clear();
  }
}
