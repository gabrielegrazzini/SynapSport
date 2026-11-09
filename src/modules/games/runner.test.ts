import { describe, expect, it } from 'vitest';
import { gateDepth, gateProgress, laneAtGate, laneFromAim, laneX, project } from './runner';

describe('corsa al bivio: corsie e tempo', () => {
  it('sinistra è VERO, destra è FALSO, il centro non sceglie', () => {
    expect(laneFromAim(0.2)).toBe(true);
    expect(laneFromAim(0.8)).toBe(false);
    expect(laneFromAim(0.5)).toBe(null);
    expect(laneX(true)).toBeLessThan(laneX(null));
    expect(laneX(false)).toBeGreaterThan(laneX(null));
  });
  it('un piccolo tremolio sul confine non cambia corsia', () => {
    expect(laneFromAim(0.41, true)).toBe(true);
    expect(laneFromAim(0.41, null)).toBe(null);
    expect(laneFromAim(0.59, false)).toBe(false);
    expect(laneFromAim(0.5, true)).toBe(null);
    expect(laneFromAim(Number.NaN, false)).toBe(false);
  });
  it('il tempo per arrivare al bivio è limitato tra 3 e 30 secondi', () => {
    expect(gateProgress(0, 12)).toBe(0);
    expect(gateProgress(6000, 12)).toBeCloseTo(0.5);
    expect(gateProgress(20000, 12)).toBe(1);
    expect(gateProgress(1500, 1)).toBeCloseTo(0.5);
    expect(gateProgress(3000, 6)).toBeCloseTo(0.5);
    expect(gateProgress(-5, 12)).toBe(0);
  });
  it('al bivio senza corsia la corsa aspetta, non risponde da sola', () => {
    expect(laneAtGate(0.99, true)).toBe(undefined);
    expect(laneAtGate(1, null)).toBe(undefined);
    expect(laneAtGate(1, true)).toBe(true);
    expect(laneAtGate(1, false)).toBe(false);
  });
  it('la porta si avvicina in prospettiva', () => {
    expect(project(gateDepth(0)).y).toBeLessThan(project(gateDepth(1)).y);
    expect(project(gateDepth(1)).scale).toBeGreaterThan(project(gateDepth(0)).scale);
  });
});
