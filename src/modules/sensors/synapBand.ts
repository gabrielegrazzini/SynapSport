import type {
  BandStatus,
  BandTransport,
  HapticPattern,
  ImuSample,
  MotionSample,
} from './contracts';
import { WebBluetoothBand } from './bleBand';
import { SynapBandSimulator } from './simulator';

/**
 * Punto unico usato da useSensors: parte con il simulatore e passa al SynapBand reale
 * quando l'utente lo collega via Bluetooth. Il resto dell'app vede sempre un solo
 * BandTransport e non sa quale dei due è attivo.
 */
export class SynapBand implements BandTransport {
  readonly simulator = new SynapBandSimulator();
  private real: WebBluetoothBand | null = null;
  private mode: 'simulated' | 'real' = 'simulated';
  private listeners = new Set<(sample: ImuSample) => void>();
  private statusListeners = new Set<(status: BandStatus) => void>();
  onVibration?: (pattern: HapticPattern) => void;

  constructor() {
    this.attach(this.simulator, 'simulated');
  }

  get simulated() {
    return this.mode === 'simulated';
  }
  get active(): BandTransport {
    return this.mode === 'real' && this.real ? this.real : this.simulator;
  }
  get offsets() {
    return this.simulator.offsets;
  }
  get realBand() {
    return this.real;
  }
  setReference(sample: Pick<MotionSample, 'x' | 'y' | 'draw'>) {
    this.simulator.setReference(sample);
  }

  private attach(source: BandTransport, mode: 'simulated' | 'real') {
    source.subscribe((sample) => {
      if (this.mode === mode) this.listeners.forEach((fn) => fn(sample));
    });
    source.subscribeStatus((status) => {
      if (this.mode === mode) this.statusListeners.forEach((fn) => fn(status));
    });
  }

  async connect() {
    await this.active.connect();
  }

  /** Apre la scelta del dispositivo Bluetooth: va chiamato dentro un clic. */
  async connectReal() {
    if (!this.real) {
      this.real = new WebBluetoothBand();
      this.attach(this.real, 'real');
    }
    await this.real.connect();
    this.mode = 'real';
    this.simulator.disconnect(); // ignorato: il simulatore non è più attivo
    if (this.real.connected) this.statusListeners.forEach((fn) => fn('connected'));
    else this.statusListeners.forEach((fn) => fn('disconnected'));
  }

  /** Torna al simulatore e scollega il dispositivo reale. */
  async useSimulator() {
    this.real?.disconnect();
    this.mode = 'simulated';
    await this.simulator.connect();
  }

  async vibrate(pattern: HapticPattern) {
    await this.active.vibrate(pattern);
    this.onVibration?.(pattern);
  }

  disconnect() {
    this.active.disconnect();
  }

  dispose() {
    this.real?.dispose();
    this.real = null;
    this.mode = 'simulated';
    this.simulator.disconnect();
    this.listeners.clear();
    this.statusListeners.clear();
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
}
