import { clamp, type Calibration, type Point, type Preferences } from '../../core/types';
import type { FusedFrame, ImuSample, MotionSample } from '../sensors/contracts';

export function calibrate(points: Point[], now = new Date().toISOString()): Calibration {
  if (points.length < 10 || points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
    throw new Error('Raccogli almeno 10 campioni validi.');
  const xs = points.map((p) => p.x).sort((a, b) => a - b);
  const ys = points.map((p) => p.y).sort((a, b) => a - b);
  const low = Math.floor(points.length * 0.05);
  const high = Math.ceil(points.length * 0.95) - 1;
  const result = { xMin: xs[low], xMax: xs[high], yMin: ys[low], yMax: ys[high], savedAt: now };
  if (result.xMax - result.xMin < 0.025 || result.yMax - result.yMin < 0.025)
    throw new Error(
      'Movimento insufficiente per una mappatura stabile. Riprova con un piccolo movimento comodo in entrambe le direzioni, oppure usa i pulsanti.',
    );
  return result;
}
export function remap(point: Point, prefs: Preferences): Point {
  const c = prefs.calibration ?? { xMin: 0.12, xMax: 0.88, yMin: 0.12, yMax: 0.88 };
  const axis = (v: number, min: number, max: number) =>
    clamp(0.5 + ((v - min) / Math.max(0.025, max - min) - 0.5) * prefs.sensitivity);
  return { x: axis(point.x, c.xMin, c.xMax), y: axis(point.y, c.yMin, c.yMax) };
}

export class FusionEngine {
  private previous: Point | null = null;
  private previousTime = 0;
  reset() {
    this.previous = null;
    this.previousTime = 0;
  }
  update(
    primary: MotionSample | null,
    imu: ImuSample | null,
    prefs: Preferences,
    now: number,
    mode: 'combined' | 'primary' | 'band' = 'combined',
  ): FusedFrame {
    const needsImu = mode !== 'primary';
    let reason: string | null = null;
    if (
      !primary ||
      now - primary.timestamp > 650 ||
      primary.timestamp > now + 50 ||
      primary.confidence < 0.65
    )
      reason = 'Tracciamento non disponibile: ritrova una posizione comoda.';
    else if (needsImu && (!imu || now - imu.timestamp > 250 || imu.timestamp > now + 50))
      reason = 'In attesa dei dati SynapBand.';
    else if (needsImu && imu && Math.abs(primary.timestamp - imu.timestamp) > 250)
      reason = 'Sensori non sincronizzati.';
    else if (
      ![
        primary.x,
        primary.y,
        primary.draw,
        primary.confidence,
        primary.timestamp,
        ...(needsImu && imu
          ? [
              imu.timestamp,
              ...Object.values(imu.orientation),
              ...Object.values(imu.acceleration),
              ...Object.values(imu.angularVelocity),
            ]
          : []),
      ].every(Number.isFinite)
    )
      reason = 'Dati del sensore non validi.';
    if (reason || !primary || (needsImu && !imu)) {
      this.reset();
      return {
        x: 0.5,
        y: 0.5,
        timestamp: now,
        valid: false,
        draw: 0,
        motion: 0,
        reason,
        cameraReal: primary?.source === 'camera',
        imuSimulated: needsImu && !!imu?.simulated,
      };
    }
    const imuPoint = {
      x: clamp(0.5 + ((imu?.orientation.yaw ?? 0) / 90) * prefs.sensitivity),
      y: clamp(0.5 - ((imu?.orientation.pitch ?? 0) / 90) * prefs.sensitivity),
    };
    const gyro = needsImu && imu ? Math.hypot(...Object.values(imu.angularVelocity)) : 0;
    const acceleration =
      needsImu && imu ? Math.abs(Math.hypot(...Object.values(imu.acceleration)) - 9.81) : 0;
    // Video e IMU hanno calibrazioni diverse: si mappano prima di combinarli.
    // L'IMU è già calibrata sullo spazio del polso nel profilo.
    const cameraPoint = remap(primary, prefs);
    const mapped =
      mode === 'band'
        ? imuPoint
        : mode === 'primary'
          ? cameraPoint
          : {
              x: cameraPoint.x * 0.8 + imuPoint.x * 0.2,
              y: cameraPoint.y * 0.8 + imuPoint.y * 0.2,
            };
    const dt = this.previousTime ? Math.max(1, now - this.previousTime) : 33;
    const alpha = 1 - Math.exp(-dt / (gyro > 30 ? 45 : 80));
    const smooth = this.previous
      ? {
          x: this.previous.x + (mapped.x - this.previous.x) * alpha,
          y: this.previous.y + (mapped.y - this.previous.y) * alpha,
        }
      : mapped;
    this.previous = smooth;
    this.previousTime = now;
    return {
      ...smooth,
      timestamp: now,
      valid: true,
      draw: clamp(primary.draw),
      motion: gyro + acceleration * 8,
      reason: null,
      cameraReal: primary.source === 'camera',
      imuSimulated: needsImu && !!imu?.simulated,
    };
  }
}

export class ReleaseGesture {
  private drawnAt: number | null = null;
  private armed = false;
  private cooldownUntil = 0;
  reset() {
    this.drawnAt = null;
    this.armed = false;
    this.cooldownUntil = 0;
  }
  update(frame: FusedFrame, preferences: Preferences, playing: boolean): boolean {
    if (!playing || !frame.valid || frame.motion > 1200) {
      this.reset();
      return false;
    }
    if (frame.timestamp < this.cooldownUntil) return false;
    if (frame.draw >= preferences.drawThreshold) {
      this.drawnAt ??= frame.timestamp;
      this.armed = frame.timestamp - this.drawnAt >= preferences.holdMs;
    } else if (frame.draw <= preferences.releaseThreshold) {
      const release = this.armed;
      this.drawnAt = null;
      this.armed = false;
      if (release) this.cooldownUntil = frame.timestamp + 1200;
      return release;
    } else if (!this.armed) this.drawnAt = null;
    return false;
  }
}
