import { describe, it, expect } from 'vitest';
import { BowRelease, bowFrame, handShape, type BowFrame } from './bow';
import type { Point } from '../../core/types';

function hand(x: number, y: number, open: boolean): Point[] {
  const points = Array.from({ length: 21 }, () => ({ x, y }));
  for (const base of [5, 9, 13, 17]) {
    const xx = x + (base - 11) * 0.002;
    points[base] = { x: xx, y: y - 0.04 };
    points[base + 1] = { x: xx, y: y - 0.08 };
    points[base + 2] = { x: xx, y: y - 0.11 };
    points[base + 3] = { x: xx, y: y - (open ? 0.16 : 0.02) };
  }
  return points;
}
const sample = (timestamp: number, state: 'closed' | 'open'): BowFrame => ({
  timestamp,
  front: { x: 0.2, y: 0.5 },
  rear: { x: 0.7, y: 0.5 },
  draw: 1,
  hand: state,
});
describe('arco e apertura della mano di trazione', () => {
  it('distingue palmo aperto, pugno e rilevamenti incompleti', () => {
    expect(handShape(hand(0.5, 0.5, true))).toBe('open');
    expect(handShape(hand(0.5, 0.5, false))).toBe('closed');
    expect(handShape([])).toBe('uncertain');
  });
  it('associa le mani ai polsi anche se il modello cambia ordine e inverte i ruoli con il braccio scelto', () => {
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
    pose[11].x = 0.4;
    pose[12].x = 0.6;
    pose[15].x = 0.25;
    pose[16].x = 0.75;
    const hands = [hand(0.25, 0.5, true), hand(0.75, 0.5, false)];
    expect(bowFrame(pose, hands, 'left', 0)?.hand).toBe('closed');
    expect(bowFrame(pose, [...hands].reverse(), 'left', 0)?.hand).toBe('closed');
    expect(bowFrame(pose, hands, 'right', 0)?.hand).toBe('open');
    expect(bowFrame(pose, [hands[0]], 'left', 0)).toBeNull();
    pose[16].visibility = 0.1;
    expect(bowFrame(pose, hands, 'left', 0)).toBeNull();
  });
  it('richiede chiusura e tensione mantenute, poi apertura stabile: una sola freccia', () => {
    const g = new BowRelease();
    const run = (t: number, s: 'closed' | 'open') => g.update(sample(t, s), t, true, 400, 0.65);
    expect(run(0, 'open')).toBe(false);
    expect(run(100, 'closed')).toBe(false);
    expect(run(500, 'closed')).toBe(false);
    expect(run(600, 'open')).toBe(false);
    expect(run(700, 'open')).toBe(true);
    expect(run(800, 'open')).toBe(false);
  });
  it('azzera la tensione su pausa, mano persa, campione vecchio e corda non tesa', () => {
    for (const interruption of ['pause', 'missing', 'stale', 'slack']) {
      const g = new BowRelease();
      g.update(sample(0, 'closed'), 0, true, 400, 0.65);
      g.update(sample(400, 'closed'), 400, true, 400, 0.65);
      g.update(
        interruption === 'missing'
          ? null
          : {
              ...sample(interruption === 'stale' ? 0 : 500, 'closed'),
              draw: interruption === 'slack' ? 0 : 1,
            },
        500,
        interruption !== 'pause',
        400,
        0.65,
      );
      expect(g.update(sample(600, 'open'), 600, true, 400, 0.65)).toBe(false);
      expect(g.update(sample(800, 'open'), 800, true, 400, 0.65)).toBe(false);
    }
  });
});
