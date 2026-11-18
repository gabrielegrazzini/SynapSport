import { describe, expect, it } from 'vitest';
import { calibrate, FusionEngine, ReleaseGesture, remap } from './fusion';
import { defaultPreferences } from '../profiles/profiles';
import { hitTest } from '../games/archery';
import type { FusedFrame, ImuSample, MotionSample } from '../sensors/contracts';
const primary: MotionSample = {
  x: 0.25,
  y: 0.5,
  timestamp: 1000,
  confidence: 1,
  draw: 0,
  raised: false,
  source: 'camera',
};
const imu: ImuSample = {
  timestamp: 1000,
  simulated: true,
  orientation: { yaw: 0, pitch: 0, roll: 0 },
  acceleration: { x: 0, y: 0, z: 9.81 },
  angularVelocity: { x: 0, y: 0, z: 0 },
};
const frame = (timestamp: number, draw: number): FusedFrame => ({
  x: 0.28,
  y: 0.46,
  timestamp,
  draw,
  motion: 0,
  valid: true,
  reason: null,
  cameraReal: true,
  imuSimulated: true,
});
describe('calibrazione e contratti dei sensori', () => {
  it('espande piccoli movimenti su tutta la mira senza richiedere ampiezze forzate', () => {
    const points = Array.from({ length: 100 }, (_, n) => ({
      x: 0.45 + n / 1000,
      y: 0.45 + n / 1000,
    }));
    const calibration = calibrate(points);
    const prefs = { ...defaultPreferences(), calibration };
    expect(remap({ x: calibration.xMin, y: calibration.yMin }, prefs)).toEqual({ x: 0, y: 0 });
    expect(remap({ x: calibration.xMax, y: calibration.yMax }, prefs)).toEqual({ x: 1, y: 1 });
    expect(() => calibrate(Array.from({ length: 20 }, () => ({ x: 0.5, y: 0.5 })))).toThrow(
      'insufficiente',
    );
  });
  it('fonde orientamento simulato e video reale senza confonderne la provenienza', () => {
    const engine = new FusionEngine();
    const prefs = defaultPreferences();
    const a = engine.update(primary, imu, prefs, 1000);
    const b = new FusionEngine().update(
      primary,
      { ...imu, orientation: { ...imu.orientation, yaw: 30 } },
      prefs,
      1000,
    );
    expect(a.valid).toBe(true);
    expect(a.cameraReal).toBe(true);
    expect(a.imuSimulated).toBe(true);
    expect(b.x).toBeGreaterThan(a.x);
    const manual = engine.update({ ...primary, source: 'manual' }, imu, prefs, 1000);
    expect(manual.cameraReal).toBe(false);
  });
  it('rifiuta dati assenti, vecchi, futuri, non finiti, poco affidabili o fuori sincronia', () => {
    const engine = new FusionEngine();
    const prefs = defaultPreferences();
    const samples: [MotionSample | null, ImuSample | null][] = [
      [null, imu],
      [primary, null],
      [{ ...primary, timestamp: 0 }, imu],
      [primary, { ...imu, timestamp: 700 }],
      [{ ...primary, confidence: 0.2 }, imu],
      [{ ...primary, x: NaN }, imu],
      [{ ...primary, timestamp: 1200 }, imu],
      [{ ...primary, timestamp: 500 }, imu],
    ];
    for (const [p, i] of samples) expect(engine.update(p, i, prefs, 1000).valid).toBe(false);
  });
  it('richiede tensione mantenuta e rilascio, azzerando il gesto tra turni e tracking perso', () => {
    const gesture = new ReleaseGesture();
    const prefs = defaultPreferences();
    expect(gesture.update(frame(0, 1), prefs, true)).toBe(false);
    expect(gesture.update(frame(100, 0), prefs, true)).toBe(false);
    gesture.update(frame(1000, 1), prefs, true);
    gesture.update(frame(1500, 1), prefs, true);
    expect(gesture.update(frame(1600, 0), prefs, true)).toBe(true);
    gesture.update(frame(3000, 1), prefs, true);
    gesture.update(frame(3500, 1), prefs, false);
    expect(gesture.update(frame(3600, 0), prefs, true)).toBe(false);
    gesture.update(frame(5000, 1), prefs, true);
    gesture.update({ ...frame(5500, 1), valid: false }, prefs, true);
    expect(gesture.update(frame(5600, 0), prefs, true)).toBe(false);
  });
  it('il gioco interpreta soltanto mira normalizzata e bersagli', () => {
    expect(hitTest({ x: 0.28, y: 0.46 })).toBe(true);
    expect(hitTest({ x: 0.72, y: 0.46 })).toBe(false);
    expect(hitTest({ x: 0.5, y: 0.9 })).toBe(null);
  });
});

it('solo webcam funziona senza IMU e non usa dati del braccialetto nella mira', () => {
  const prefs = defaultPreferences();
  const without = new FusionEngine().update(primary, null, prefs, 1000, 'primary');
  const withBand = new FusionEngine().update(primary, imu, prefs, 1000, 'primary');
  expect(without.valid).toBe(true);
  expect(without.cameraReal).toBe(true);
  expect(without.imuSimulated).toBe(false);
  expect(without.x).toBeCloseTo(withBand.x);
  expect(without.x).toBeCloseTo(remap(primary, prefs).x);
});

it('solo SynapBand usa la calibrazione del polso senza applicare quella della webcam', () => {
  const prefs = {
    ...defaultPreferences(),
    calibration: { xMin: 0.4, xMax: 0.6, yMin: 0.4, yMax: 0.6, savedAt: '' },
  };
  const band = { ...imu, simulated: false, orientation: { yaw: -19.8, pitch: 0, roll: 0 } };
  const result = new FusionEngine().update(
    { ...primary, source: 'manual' },
    band,
    prefs,
    1000,
    'band',
  );
  expect(result.valid).toBe(true);
  expect(result.x).toBeCloseTo(0.28);
  expect(result.y).toBeCloseTo(0.5);
  expect(result.cameraReal).toBe(false);
  expect(new FusionEngine().update(primary, null, prefs, 1000, 'band').valid).toBe(false);
  const gentle = new FusionEngine().update(
    { ...primary, source: 'manual' },
    band,
    { ...prefs, sensitivity: 0.5 },
    1000,
    'band',
  );
  expect(gentle.x).toBeCloseTo(0.39);
});

it('webcam e SynapBand insieme richiedono entrambi i segnali e combinano coordinate già calibrate', () => {
  const prefs = defaultPreferences();
  const band = { ...imu, simulated: false };
  const result = new FusionEngine().update(primary, band, prefs, 1000, 'combined');
  expect(result.x).toBeCloseTo(remap(primary, prefs).x * 0.8 + 0.5 * 0.2);
  expect(new FusionEngine().update(null, band, prefs, 1000, 'combined').valid).toBe(false);
  expect(new FusionEngine().update(primary, null, prefs, 1000, 'combined').valid).toBe(false);
});
