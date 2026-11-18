import { clamp, type BandCalibration, type Point } from '../../core/types';
import type { BandStatus, BandTransport, HapticPattern, ImuSample, Vector3 } from './contracts';

// Protocollo BLE v1 del firmware in firmware/synapsport-band (vedi il suo README).
// UUID e formato del pacchetto devono restare allineati con src/main.c del firmware.
export const SYNAPBAND_NAME = 'SynapBand';
export const SYNAPBAND_SERVICE = 'd9c70001-eb63-4a7e-87c9-a3ce9460e968';
export const SYNAPBAND_IMU = 'd9c70002-eb63-4a7e-87c9-a3ce9460e968';
export const SYNAPBAND_HAPTIC = 'd9c70003-eb63-4a7e-87c9-a3ce9460e968';
export const PROTOCOL_VERSION = 1;
export const IMU_PACKET_BYTES = 16;

const HAPTIC_CODES: Record<HapticPattern, number> = { turn: 1, correct: 2, incorrect: 3 };
const G = 9.80665;
const RAD = 180 / Math.PI;

export type RawImuPacket = {
  seq: number;
  button: boolean;
  acceleration: Vector3; // m/s², gravità inclusa
  angularVelocity: Vector3; // gradi/s
};

/** Decodifica un pacchetto IMU v1. Restituisce null se lunghezza o versione non tornano. */
export function decodeImuPacket(view: DataView): RawImuPacket | null {
  if (view.byteLength !== IMU_PACKET_BYTES || view.getUint8(0) !== PROTOCOL_VERSION) return null;
  const i16 = (offset: number) => view.getInt16(offset, true);
  return {
    seq: view.getUint16(2, true),
    button: (view.getUint8(1) & 0x01) !== 0,
    acceleration: { x: (i16(4) * G) / 1000, y: (i16(6) * G) / 1000, z: (i16(8) * G) / 1000 },
    angularVelocity: { x: i16(10) / 10, y: i16(12) / 10, z: i16(14) / 10 },
  };
}

/** true se `seq` è più recente di `last`, tenendo conto del giro a 65535. */
export function isNewer(seq: number, last: number | null): boolean {
  if (last === null) return true;
  const diff = (seq - last) & 0xffff;
  return diff !== 0 && diff < 0x8000;
}

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
/** Differenza tra due angoli in gradi, nell'intervallo -180..180. */
export const angleDiff = (a: number, b: number) => wrap(a - b);

/**
 * Filtro complementare: l'accelerometro dà l'inclinazione assoluta rispetto alla gravità, il
 * giroscopio la rende fluida. Senza magnetometro non esiste un vero yaw: come "yaw" esponiamo
 * l'inclinazione laterale del polso (rotazione attorno all'asse x della scheda). I valori sono
 * assoluti: la calibrazione del profilo dice quale angolo è neutro, sinistra e destra.
 */
export class WristOrientation {
  private roll: number | null = null;
  private pitch = 0;
  private lastTime = 0;
  reset() {
    this.roll = null;
  }
  update(raw: RawImuPacket, now: number) {
    const a = raw.acceleration;
    const accRoll = Math.atan2(a.y, a.z) * RAD;
    const accPitch = Math.atan2(-a.x, Math.hypot(a.y, a.z)) * RAD;
    if (this.roll === null) {
      this.roll = accRoll;
      this.pitch = accPitch;
    } else {
      const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
      const k = 0.92;
      this.roll = wrap(accRoll + k * wrap(this.roll + raw.angularVelocity.x * dt - accRoll));
      this.pitch = accPitch + k * (this.pitch + raw.angularVelocity.y * dt - accPitch);
    }
    this.lastTime = now;
    return { yaw: this.roll, pitch: this.pitch, roll: this.roll };
  }
}

/** Senza calibrazione: neutro = posizione al collegamento, ±30° per arrivare ai bordi. */
export function defaultBandCalibration(neutral: { yaw: number; pitch: number }): BandCalibration {
  return {
    neutral: neutral.yaw,
    left: wrap(neutral.yaw - 30),
    right: wrap(neutral.yaw + 30),
    neutralPitch: neutral.pitch,
    savedAt: '',
  };
}

/** Controlla che sinistra e destra siano da parti opposte del neutro e abbastanza ampie. */
export function bandCalibrationError(c: BandCalibration): string | null {
  const left = angleDiff(c.left, c.neutral);
  const right = angleDiff(c.right, c.neutral);
  if (Math.abs(left) < 5 || Math.abs(right) < 5)
    return 'Movimento troppo piccolo: inclina un po’ di più verso sinistra e verso destra.';
  if (Math.sign(left) === Math.sign(right))
    return 'Sinistra e destra risultano dalla stessa parte: ripeti la calibrazione.';
  return null;
}

/**
 * Mira normalizzata dal polso secondo la calibrazione del giocatore: il neutro è il centro,
 * l'angolo misurato a sinistra e quello a destra sono i bordi del campo (anche se diversi
 * tra loro, per chi si muove di più da un lato).
 */
export function bandAim(imu: ImuSample, c: BandCalibration): Point {
  const d = angleDiff(imu.orientation.yaw, c.neutral);
  const toLeft = angleDiff(c.left, c.neutral);
  const toRight = angleDiff(c.right, c.neutral);
  let x = 0.5;
  if (d !== 0 && Math.sign(d) === Math.sign(toLeft)) x = 0.5 - 0.5 * clamp(d / toLeft);
  else if (d !== 0 && Math.sign(d) === Math.sign(toRight)) x = 0.5 + 0.5 * clamp(d / toRight);
  const p = angleDiff(imu.orientation.pitch, c.neutralPitch);
  let y = clamp(0.5 - p / 60);
  if (c.up !== undefined && c.down !== undefined) {
    const toUp = angleDiff(c.up, c.neutralPitch);
    const toDown = angleDiff(c.down, c.neutralPitch);
    y = 0.5;
    if (p !== 0 && Math.sign(p) === Math.sign(toUp)) y = 0.5 - 0.5 * clamp(p / toUp);
    else if (p !== 0 && Math.sign(p) === Math.sign(toDown)) y = 0.5 + 0.5 * clamp(p / toDown);
  }
  return { x, y };
}

/** Campione con l'orientamento già calibrato, nella scala che usano wristAim e la fusione. */
export function calibratedImu(imu: ImuSample, c: BandCalibration): ImuSample {
  const aim = bandAim(imu, c);
  return {
    ...imu,
    orientation: { yaw: (aim.x - 0.5) * 90, pitch: (0.5 - aim.y) * 90, roll: imu.orientation.roll },
  };
}

/** Mira normalizzata ricavata dal polso, con la stessa scala che FusionEngine usa per l'IMU. */
export function wristAim(imu: ImuSample): Point {
  return {
    x: clamp(0.5 + imu.orientation.yaw / 90),
    y: clamp(0.5 - imu.orientation.pitch / 90),
  };
}

// Tipi minimi di Web Bluetooth (non inclusi nelle librerie DOM di TypeScript).
type BtCharacteristic = EventTarget & {
  value?: DataView;
  startNotifications(): Promise<BtCharacteristic>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  writeValue(value: BufferSource): Promise<void>;
};
type BtServer = {
  connected: boolean;
  connect(): Promise<BtServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<{
    getCharacteristic(uuid: string): Promise<BtCharacteristic>;
  }>;
};
type BtDevice = EventTarget & { name?: string; gatt?: BtServer };
type BtBluetooth = {
  requestDevice(options: {
    filters: ({ services: string[] } | { namePrefix: string })[];
    optionalServices: string[];
  }): Promise<BtDevice>;
};

export function bluetoothSupport(): string | null {
  if (
    typeof navigator === 'undefined' ||
    typeof (navigator as Navigator & { bluetooth?: BtBluetooth }).bluetooth?.requestDevice !==
      'function'
  )
    return 'Web Bluetooth non è disponibile. Usa Chrome o Edge su Windows, macOS o Android. Su Chrome per Linux può servire abilitare “Experimental Web Platform features” in chrome://flags e riavviare il browser.';
  if (typeof window !== 'undefined' && !window.isSecureContext)
    return 'Web Bluetooth funziona solo su https o su localhost.';
  return null;
}

const RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY_MS = 1500;

/** SynapBand reale via Web Bluetooth. `connect()` va chiamato da un clic dell'utente. */
export class WebBluetoothBand implements BandTransport {
  readonly simulated = false;
  readonly orientation = new WristOrientation();
  private device: BtDevice | null = null;
  private imuChar: BtCharacteristic | null = null;
  private hapticChar: BtCharacteristic | null = null;
  private listeners = new Set<(sample: ImuSample) => void>();
  private statusListeners = new Set<(status: BandStatus) => void>();
  private lastSeq: number | null = null;
  /** Orientamento al primo campione dopo il collegamento: neutro se il profilo non è calibrato. */
  neutral: { yaw: number; pitch: number } | null = null;
  /** Pacchetti IMU validi ricevuti dall'ultimo collegamento (per il test del braccialetto). */
  packets = 0;
  private live = false;
  private manualDisconnect = false;
  private session = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lastPacketAt = 0;
  private writes: Promise<void> = Promise.resolve();
  error: string | null = null;

  get gattConnected() {
    return !!this.device?.gatt?.connected && !!this.hapticChar;
  }

  get deviceName() {
    return this.device?.name ?? SYNAPBAND_NAME;
  }

  async connect() {
    if (this.device?.gatt?.connected && this.imuChar) return;
    const unsupported = bluetoothSupport();
    if (unsupported) throw new Error(unsupported);
    if (!this.device) {
      const bluetooth = (navigator as Navigator & { bluetooth: BtBluetooth }).bluetooth;
      this.device = await bluetooth.requestDevice({
        filters: [{ services: [SYNAPBAND_SERVICE] }, { namePrefix: SYNAPBAND_NAME }],
        optionalServices: [SYNAPBAND_SERVICE],
      });
      this.device.addEventListener('gattserverdisconnected', this.onGattDisconnected);
    }
    this.manualDisconnect = false;
    this.error = null;
    const session = ++this.session;
    try {
      await this.openGatt(session);
    } catch (error) {
      if (session === this.session) {
        this.disconnect();
        // Una nuova scelta permette di cambiare dispositivo o firmware dopo un errore GATT.
        this.device?.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
        this.device = null;
      }
      // NotFoundError durante la scelta significa annullamento; durante la scoperta
      // GATT significa invece servizio/caratteristica assente e va mostrato all'utente.
      if (error instanceof DOMException && error.name === 'NotFoundError')
        throw new Error(
          'Il dispositivo non espone i servizi SynapBand richiesti. Controlla che sia installato il firmware SynapSport per XIAO nRF52840 Sense.',
        );
      throw error;
    }
  }

  private async openGatt(session: number) {
    const gatt = this.device?.gatt;
    if (!gatt) throw new Error('Il dispositivo scelto non espone servizi Bluetooth.');
    const server = await gatt.connect();
    if (session !== this.session || this.manualDisconnect) {
      server.disconnect();
      throw new Error('Collegamento annullato.');
    }
    const service = await server.getPrimaryService(SYNAPBAND_SERVICE);
    const imuChar = await service.getCharacteristic(SYNAPBAND_IMU);
    const hapticChar = await service.getCharacteristic(SYNAPBAND_HAPTIC);
    if (session !== this.session || this.manualDisconnect)
      throw new Error('Collegamento annullato.');
    this.clearNotifications();
    this.imuChar = imuChar;
    this.hapticChar = hapticChar;
    this.lastSeq = null;
    this.live = false;
    this.neutral = null;
    this.packets = 0;
    this.orientation.reset();
    this.error = null;
    this.lastPacketAt = performance.now();
    this.imuChar.addEventListener('characteristicvaluechanged', this.onValue);
    await this.imuChar.startNotifications();
    if (session !== this.session || this.manualDisconnect) return;
    this.watchdog = setInterval(() => {
      const silentFor = performance.now() - this.lastPacketAt;
      if (this.live && silentFor > 1000) {
        this.live = false;
        this.error = 'I dati di movimento si sono interrotti. Avvicina il SynapBand o ricollegalo.';
        this.emitStatus('disconnected');
      } else if (!this.live && silentFor > 8000 && !this.error) {
        this.error =
          'Bluetooth collegato, ma nessun dato IMU ricevuto. Controlla il firmware per XIAO nRF52840 Sense e il sensore della scheda. Puoi provare separatamente la vibrazione.';
      }
    }, 500);
  }

  private clearNotifications() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.imuChar?.removeEventListener('characteristicvaluechanged', this.onValue);
    this.imuChar = null;
    this.hapticChar = null;
  }

  // Lo stato diventa "connected" solo al primo pacchetto valido ricevuto.
  private onValue = (event: Event) => {
    const value = (event.target as BtCharacteristic).value;
    if (!value) return;
    const raw = decodeImuPacket(value);
    if (!raw) {
      this.error = `Firmware non compatibile: ricevuti ${value.byteLength} byte, versione ${value.byteLength ? value.getUint8(0) : 'assente'}. Servono pacchetti BLE v1 di 16 byte.`;
      return;
    }
    if (!isNewer(raw.seq, this.lastSeq)) return;
    this.lastSeq = raw.seq;
    this.packets++;
    // L'orologio della scheda non viene usato: il campione prende il tempo di arrivo sull'host.
    const timestamp = performance.now();
    this.lastPacketAt = timestamp;
    this.error = null;
    const sample: ImuSample = {
      timestamp,
      simulated: false,
      orientation: this.orientation.update(raw, timestamp),
      acceleration: raw.acceleration,
      angularVelocity: raw.angularVelocity,
      button: raw.button,
    };
    this.neutral ??= { yaw: sample.orientation.yaw, pitch: sample.orientation.pitch };
    if (!this.live) {
      this.live = true;
      this.emitStatus('connected');
    }
    this.listeners.forEach((fn) => fn(sample));
  };

  private onGattDisconnected = () => {
    const wasLive = this.live;
    this.live = false;
    this.clearNotifications();
    if (wasLive) this.emitStatus('disconnected');
    if (!this.manualDisconnect) {
      this.error = 'Collegamento Bluetooth perso. Provo a ricollegare il SynapBand…';
      void this.reconnect(++this.session);
    }
  };

  private async reconnect(session: number) {
    for (let i = 0; i < RECONNECT_ATTEMPTS; i++) {
      await new Promise((resolve) => setTimeout(resolve, RECONNECT_DELAY_MS));
      if (this.manualDisconnect || session !== this.session) return;
      try {
        await this.openGatt(session);
        return;
      } catch {
        /* riprova */
      }
    }
    if (session === this.session && !this.manualDisconnect)
      this.error = 'SynapBand disconnesso. Premi Scollega e poi Collega SynapBand per riprovare.';
  }

  private emitStatus(status: BandStatus) {
    this.statusListeners.forEach((fn) => fn(status));
  }

  get connected() {
    return this.live;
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

  vibrate(pattern: HapticPattern): Promise<void> {
    const char = this.hapticChar;
    // Chrome rifiuta operazioni GATT sovrapposte. Una coda preserva anche i feedback rapidi.
    const result = this.writes.then(async () => {
      if (!char || char !== this.hapticChar || !this.gattConnected)
        throw new Error('SynapBand disconnesso.');
      const data = Uint8Array.of(HAPTIC_CODES[pattern]);
      if (char.writeValueWithoutResponse) await char.writeValueWithoutResponse(data);
      else await char.writeValue(data);
    });
    this.writes = result.catch(() => {});
    return result;
  }

  disconnect() {
    this.manualDisconnect = true;
    this.session++;
    const wasLive = this.live;
    this.live = false;
    this.clearNotifications();
    this.error = null;
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    if (wasLive) this.emitStatus('disconnected');
  }

  dispose() {
    this.disconnect();
    this.device?.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
    this.device = null;
    this.listeners.clear();
    this.statusListeners.clear();
  }
}
