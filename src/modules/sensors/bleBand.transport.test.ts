import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SYNAPBAND_HAPTIC, SYNAPBAND_IMU, SYNAPBAND_SERVICE, WebBluetoothBand } from './bleBand';

class Characteristic extends EventTarget {
  value?: DataView;
  startNotifications = vi.fn(async () => this);
  writeValueWithoutResponse = vi.fn(async (_value: BufferSource) => {});
  writeValue = vi.fn(async (_value: BufferSource) => {});
  packet(seq = 0, version = 1) {
    this.value = new DataView(new ArrayBuffer(16));
    this.value.setUint8(0, version);
    this.value.setUint16(2, seq, true);
    this.value.setInt16(8, 1000, true);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

function fixture() {
  const imu = new Characteristic();
  const haptic = new Characteristic();
  const device = new EventTarget();
  const getCharacteristic = vi.fn(async (uuid: string) => {
    if (uuid === SYNAPBAND_IMU) return imu;
    if (uuid === SYNAPBAND_HAPTIC) return haptic;
    throw new Error('Caratteristica sconosciuta');
  });
  const gatt = {
    connected: false,
    connect: vi.fn(async () => {
      gatt.connected = true;
      return gatt;
    }),
    disconnect: vi.fn(() => {
      gatt.connected = false;
      device.dispatchEvent(new Event('gattserverdisconnected'));
    }),
    getPrimaryService: vi.fn(async (uuid: string) => {
      if (uuid !== SYNAPBAND_SERVICE) throw new Error('Servizio sconosciuto');
      return { getCharacteristic };
    }),
  };
  Object.assign(device, { gatt, name: 'SynapBand' });
  const requestDevice = vi.fn(async () => device);
  vi.stubGlobal('navigator', { bluetooth: { requestDevice } });
  return { imu, haptic, device, gatt, requestDevice };
}

let band: WebBluetoothBand;
beforeEach(() => {
  vi.useFakeTimers();
  band = new WebBluetoothBand();
});
afterEach(() => {
  band.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('separa il collegamento Bluetooth dai primi dati IMU, senza usare campioni duplicati', async () => {
  const f = fixture();
  const samples = vi.fn();
  band.subscribe(samples);
  await band.connect();
  expect(band.gattConnected).toBe(true);
  expect(band.connected).toBe(false);
  f.imu.packet(65535);
  f.imu.packet(65535);
  f.imu.packet(0);
  expect(band.connected).toBe(true);
  expect(samples).toHaveBeenCalledTimes(2);
  expect(samples.mock.calls[0][0].simulated).toBe(false);
});

it('se non arrivano notifiche segnala il problema IMU e lascia testare il motore', async () => {
  const f = fixture();
  await band.connect();
  await vi.advanceTimersByTimeAsync(8500);
  expect(band.error).toContain('nessun dato IMU');
  await band.vibrate('turn');
  expect(f.haptic.writeValueWithoutResponse).toHaveBeenCalledWith(Uint8Array.of(1));
});

it('ferma il gioco quando i dati si interrompono e recupera quando riprendono', async () => {
  const f = fixture();
  const statuses = vi.fn();
  band.subscribeStatus(statuses);
  await band.connect();
  f.imu.packet(1);
  await vi.advanceTimersByTimeAsync(1500);
  expect(band.connected).toBe(false);
  expect(band.error).toContain('interrotti');
  f.imu.packet(2);
  expect(band.connected).toBe(true);
  expect(band.error).toBeNull();
  expect(statuses.mock.calls.flat()).toEqual(['connected', 'disconnected', 'connected']);
});

it('rende visibile una versione di firmware incompatibile', async () => {
  const f = fixture();
  await band.connect();
  f.imu.packet(0, 2);
  expect(band.connected).toBe(false);
  expect(band.error).toContain('versione 2');
});

it('serializza i comandi GATT anche se i pulsanti sono premuti velocemente', async () => {
  const f = fixture();
  await band.connect();
  let release!: () => void;
  f.haptic.writeValueWithoutResponse.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const first = band.vibrate('turn');
  const second = band.vibrate('correct');
  await Promise.resolve();
  expect(f.haptic.writeValueWithoutResponse).toHaveBeenCalledTimes(1);
  release();
  await Promise.all([first, second]);
  expect(
    f.haptic.writeValueWithoutResponse.mock.calls.map(([data]) => Array.from(data as Uint8Array)),
  ).toEqual([[1], [2]]);
});

it('un errore di scrittura non blocca i comandi successivi', async () => {
  const f = fixture();
  await band.connect();
  f.haptic.writeValueWithoutResponse.mockRejectedValueOnce(new Error('Radio occupata'));
  await expect(band.vibrate('turn')).rejects.toThrow('Radio occupata');
  await expect(band.vibrate('incorrect')).resolves.toBeUndefined();
});

it('un firmware con servizio mancante non lascia una connessione bloccata e permette una nuova scelta', async () => {
  const f = fixture();
  f.gatt.getPrimaryService.mockRejectedValueOnce(new Error('Servizio assente'));
  await expect(band.connect()).rejects.toThrow('Servizio assente');
  expect(f.gatt.connected).toBe(false);
  await band.connect();
  expect(f.requestDevice).toHaveBeenCalledTimes(2);
});

it('NotFoundError nella scoperta GATT viene spiegato e non scambiato per scelta annullata', async () => {
  const f = fixture();
  f.gatt.getPrimaryService.mockRejectedValueOnce(
    new DOMException('Service not found', 'NotFoundError'),
  );
  const error = await band.connect().catch((error: unknown) => error);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).name).not.toBe('NotFoundError');
  expect((error as Error).message).toContain('firmware SynapSport');
});

it('ricollega dopo una caduta radio e non moltiplica i listener delle notifiche', async () => {
  const f = fixture();
  const sample = vi.fn();
  band.subscribe(sample);
  await band.connect();
  f.imu.packet(4);
  f.gatt.disconnect();
  await vi.advanceTimersByTimeAsync(1500);
  f.imu.packet(0);
  expect(f.gatt.connect).toHaveBeenCalledTimes(2);
  expect(sample).toHaveBeenCalledTimes(2);
  expect(band.connected).toBe(true);
});

it('Scollega annulla la riconnessione automatica', async () => {
  const f = fixture();
  await band.connect();
  f.imu.packet();
  f.gatt.disconnect();
  band.disconnect();
  await vi.advanceTimersByTimeAsync(10000);
  expect(f.gatt.connect).toHaveBeenCalledTimes(1);
  expect(band.gattConnected).toBe(false);
});

it('una connessione ancora in corso non si riattiva dopo dispose', async () => {
  const f = fixture();
  let finish!: () => void;
  f.gatt.connect.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => {
          f.gatt.connected = true;
          resolve(f.gatt);
        };
      }),
  );
  const connecting = band.connect();
  // requestDevice risolve prima che inizi gatt.connect.
  await Promise.resolve();
  band.dispose();
  finish();
  await expect(connecting).rejects.toThrow('annullato');
  expect(f.gatt.connected).toBe(false);
  expect(band.connected).toBe(false);
});
