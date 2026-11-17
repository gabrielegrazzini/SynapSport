import { expect, it } from 'vitest';
import {
  bandAim,
  bandCalibrationError,
  calibratedImu,
  decodeImuPacket,
  IMU_PACKET_BYTES,
  isNewer,
  WristOrientation,
  wristAim,
  type RawImuPacket,
} from './bleBand';

function packet(fields: {
  version?: number;
  flags?: number;
  seq?: number;
  accel?: [number, number, number];
  gyro?: [number, number, number];
}) {
  const view = new DataView(new ArrayBuffer(IMU_PACKET_BYTES));
  view.setUint8(0, fields.version ?? 1);
  view.setUint8(1, fields.flags ?? 0);
  view.setUint16(2, fields.seq ?? 0, true);
  (fields.accel ?? [0, 0, 1000]).forEach((v, i) => view.setInt16(4 + i * 2, v, true));
  (fields.gyro ?? [0, 0, 0]).forEach((v, i) => view.setInt16(10 + i * 2, v, true));
  return view;
}

it('decodifica un pacchetto v1 convertendo milli-g e decimi di grado/s', () => {
  const raw = decodeImuPacket(
    packet({ flags: 1, seq: 513, accel: [0, -500, 1000], gyro: [125, -30, 0] }),
  );
  expect(raw).not.toBeNull();
  expect(raw!.seq).toBe(513);
  expect(raw!.button).toBe(true);
  expect(raw!.acceleration.z).toBeCloseTo(9.80665, 4);
  expect(raw!.acceleration.y).toBeCloseTo(-4.903, 3);
  expect(raw!.angularVelocity).toEqual({ x: 12.5, y: -3, z: 0 });
});

it('scarta pacchetti di versione o lunghezza sbagliata', () => {
  expect(decodeImuPacket(packet({ version: 2 }))).toBeNull();
  expect(decodeImuPacket(new DataView(new ArrayBuffer(12)))).toBeNull();
});

it('riconosce i numeri di sequenza nuovi anche dopo il giro a 65535', () => {
  expect(isNewer(5, null)).toBe(true);
  expect(isNewer(6, 5)).toBe(true);
  expect(isNewer(5, 5)).toBe(false);
  expect(isNewer(4, 5)).toBe(false);
  expect(isNewer(1, 65534)).toBe(true);
});

it('legge l’inclinazione laterale assoluta rispetto alla gravità', () => {
  const filter = new WristOrientation();
  const tilted: RawImuPacket = {
    seq: 0,
    button: false,
    acceleration: { x: 0, y: 9.81 * Math.sin(Math.PI / 6), z: 9.81 * Math.cos(Math.PI / 6) },
    angularVelocity: { x: 0, y: 0, z: 0 },
  };
  let out = filter.update(tilted, 0);
  for (let t = 20; t <= 2000; t += 20) out = filter.update(tilted, t);
  expect(out.yaw).toBeCloseTo(30, 0);
});

it('applica la calibrazione del profilo, anche asimmetrica e con sinistra/destra invertite', () => {
  const at = (yaw: number) => ({
    timestamp: 0,
    simulated: false,
    orientation: { yaw, pitch: 0, roll: yaw },
    acceleration: { x: 0, y: 0, z: 9.81 },
    angularVelocity: { x: 0, y: 0, z: 0 },
  });
  const cal = { neutral: 10, left: 40, right: -10, neutralPitch: 0, savedAt: '' };
  expect(bandCalibrationError(cal)).toBeNull();
  expect(bandAim(at(10), cal).x).toBeCloseTo(0.5);
  expect(bandAim(at(40), cal).x).toBeCloseTo(0);
  expect(bandAim(at(25), cal).x).toBeCloseTo(0.25);
  expect(bandAim(at(-10), cal).x).toBeCloseTo(1);
  expect(bandAim(at(-60), cal).x).toBeCloseTo(1);
  expect(wristAim(calibratedImu(at(25), cal)).x).toBeCloseTo(0.25);
  // intorno a ±180°
  const flipped = { neutral: 175, left: -165, right: 155, neutralPitch: 0, savedAt: '' };
  expect(bandAim(at(-170), flipped).x).toBeCloseTo(0.5 - 0.5 * (15 / 20));
  expect(bandCalibrationError({ ...cal, right: 30 })).not.toBeNull();
  expect(bandCalibrationError({ ...cal, left: 12 })).not.toBeNull();
});

it('converte l’orientamento nella stessa mira normalizzata usata dalla fusione', () => {
  const sample = {
    timestamp: 0,
    simulated: false,
    orientation: { yaw: -45, pitch: 0, roll: -45 },
    acceleration: { x: 0, y: 0, z: 9.81 },
    angularVelocity: { x: 0, y: 0, z: 0 },
  };
  expect(wristAim(sample)).toEqual({ x: 0, y: 0.5 });
});
