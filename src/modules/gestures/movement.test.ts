import { describe, expect, it } from 'vitest';
import type { BodyPoint, CameraHand } from '../sensors/camera';
import { ARMS, MovementDetector, type MovementId } from './movement';

const ASPECT = 4 / 3;
const landmark = (x: number, y: number, visibility = 1): BodyPoint => ({ x, y, visibility });

function hand(x: number, y: number, open: boolean, side?: CameraHand['side']): CameraHand {
  const points = Array.from({ length: 21 }, () => ({ x, y }));
  for (const base of [5, 9, 13, 17]) {
    const fingerX = x + (base - 11) * 0.002;
    points[base] = { x: fingerX, y: y - 0.04 };
    points[base + 1] = { x: fingerX, y: y - 0.08 };
    points[base + 2] = { x: fingerX, y: y - 0.1 };
    points[base + 3] = { x: fingerX, y: y - (open ? 0.15 : 0.02) };
  }
  return { points, side };
}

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

  it('usa il polso della posa, attende la chiusura stabile e la riconosce di nuovo dopo l’apertura', () => {
    const detector = new MovementDetector();
    const points: BodyPoint[] = [];
    points[ARMS.left.wrist] = landmark(0.7, 0.6);
    points[ARMS.right.wrist] = landmark(0.3, 0.6);
    let timestamp = 0;
    const send = (open: boolean) => {
      timestamp += 65;
      const hands = [hand(0.3, 0.6, true, 'left'), hand(0.7, 0.6, open, 'right')];
      return detector.observe({ points, hands, timestamp, aspect: ASPECT }).detected;
    };
    expect(send(true)).toEqual([]);
    expect(send(false)).toEqual([]);
    expect(send(false)).toEqual(['left-close']);
    expect(send(false)).toEqual([]);
    expect(send(true)).toEqual([]);
    expect(send(true)).toEqual([]);
    expect(send(false)).toEqual([]);
    expect(send(false)).toEqual(['left-close']);
  });

  it('segue la mano in primo piano e distingue le dita distese lungo la profondità', () => {
    const detector = new MovementDetector();
    const gesture = hand(0.45, 0.7, true, 'right');
    const worldPoints = gesture.points.map(({ x, y }) => ({ x, y: 0, z: y - 0.7 }));
    const send = (hands: CameraHand[], timestamp: number) =>
      detector.observe({ points: [], hands, timestamp, aspect: ASPECT });
    expect(send([{ ...gesture, worldPoints }], 0).tracked).toEqual(['right']);
    expect(send([{ ...gesture, worldPoints }], 65).detected).toEqual([]);
    const pointing = hand(0.45, 0.7, false, 'right');
    pointing.points[8] = gesture.points[8];
    expect(send([pointing], 130).detected).toEqual([]);
    expect(send([pointing], 195).detected).toEqual([]);
    const fist = hand(0.45, 0.7, false, 'right');
    expect(send([fist], 260).detected).toEqual([]);
    expect(send([fist], 325).detected).toEqual(['right-close']);
  });
});
