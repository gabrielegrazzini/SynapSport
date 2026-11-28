import { describe, expect, it } from 'vitest';
import type { BodyPoint } from '../sensors/camera';
import { ARMS, MovementDetector, type MovementId } from './movement';

const ASPECT = 4 / 3;
const landmark = (x: number, y: number, visibility = 1): BodyPoint => ({ x, y, visibility });

function fixture(detector: MovementDetector) {
  let timestamp = 0;
  const send = (
    { leftX = 0, leftY = 0, rightX = 0, rightY = 0, shift = 0, leftVisibility = 1 } = {},
    step = 65,
  ) => {
    const points: BodyPoint[] = [];
    points[ARMS.left.shoulder] = landmark(0.6 + shift, 0.38 + shift);
    points[ARMS.left.elbow] = landmark(0.62 + shift, 0.51 + shift);
    points[ARMS.left.wrist] = landmark(0.64 + leftX + shift, 0.61 + leftY + shift, leftVisibility);
    points[ARMS.right.shoulder] = landmark(0.4 + shift, 0.38 + shift);
    points[ARMS.right.elbow] = landmark(0.38 + shift, 0.51 + shift);
    points[ARMS.right.wrist] = landmark(0.36 + rightX + shift, 0.61 + rightY + shift);
    timestamp += step;
    return detector.observe({ points, timestamp, aspect: ASPECT });
  };
  return send;
}

describe('riconoscimento dei movimenti dalla webcam', () => {
  it('riconosce un sollevamento graduale senza richiedere che la mano superi la spalla', () => {
    const send = fixture(new MovementDetector());
    const detected: MovementId[] = [];
    for (let i = 0; i < 25; i++) {
      detected.push(...send({ leftY: -Math.min(0.1, i * 0.005) }).detected);
    }
    expect(detected).toEqual(['left-up']);
  });

  it('riconosce il movimento verso l’esterno dei due polsi, quindi riconosce una ripetizione', () => {
    const send = fixture(new MovementDetector());
    const detected: MovementId[] = [];
    for (const reach of [
      0, 0.03, 0.06, 0.09, 0.12, 0.12, 0.08, 0.04, 0, 0, 0.03, 0.06, 0.09, 0.12, 0.1,
    ]) {
      detected.push(...send({ leftX: reach, rightX: -reach }).detected);
    }
    expect(detected).toEqual(['left-out', 'right-out', 'left-out', 'right-out']);
  });

  it('ignora lo spostamento del corpo e il rumore del polso', () => {
    const send = fixture(new MovementDetector());
    for (let i = 0; i < 25; i++) {
      expect(send({ shift: i * 0.006, leftY: i % 2 ? 0.007 : -0.007 }).detected).toEqual([]);
    }
  });

  it('non confronta il polso con la posizione prima di un’occlusione o di una pausa', () => {
    const send = fixture(new MovementDetector());
    send();
    expect(send({ leftVisibility: 0.1 }).tracked).toEqual(['right']);
    for (let i = 0; i < 5; i++) {
      expect(send({ leftY: -0.18 }).detected).toEqual([]);
    }
    for (let i = 0; i < 5; i++) {
      expect(send({ rightY: -0.18, leftY: -0.18 }, i ? 65 : 500).detected).toEqual([]);
    }
  });
});
