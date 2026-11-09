// Corsa al bivio: il gioco consuma soltanto la posizione orizzontale normalizzata e il tempo
// trascorso. Non conosce quiz, sensori o punteggi; la regola "chi sbaglia passa il turno" è in
// turns/match.ts.

/** Corsia scelta: true = VERO (sinistra), false = FALSO (destra), null = centro, nessuna scelta. */
export type Lane = boolean | null;

export const LANES = [
  { answer: true, x: 0.3 },
  { answer: false, x: 0.7 },
] as const;
export const CENTER_X = 0.5;

/** Mezza larghezza della zona centrale neutra, in coordinate normalizzate. */
export const DEAD_ZONE = 0.1;
/** Margine extra per tornare al centro, così un tremolio sul confine non cambia corsia. */
export const HYSTERESIS = 0.04;

export function laneFromAim(x: number, current: Lane = null): Lane {
  if (!Number.isFinite(x)) return current;
  const left = CENTER_X - DEAD_ZONE;
  const right = CENTER_X + DEAD_ZONE;
  if (x < left) return true;
  if (x > right) return false;
  // Nella zona neutra si resta nella corsia attuale finché non si supera l'isteresi.
  if (current === true && x < left + HYSTERESIS) return true;
  if (current === false && x > right - HYSTERESIS) return false;
  return null;
}

export const laneX = (lane: Lane) => LANES.find((l) => l.answer === lane)?.x ?? CENTER_X;

export const MIN_RUNNER_SECONDS = 3;
export const MAX_RUNNER_SECONDS = 30;

/** Avanzamento verso la porta, da 0 (orizzonte) a 1 (bivio). */
export function gateProgress(elapsedMs: number, runnerSeconds: number): number {
  const seconds = Math.min(MAX_RUNNER_SECONDS, Math.max(MIN_RUNNER_SECONDS, runnerSeconds));
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.min(1, elapsedMs / (seconds * 1000));
}

/**
 * Al bivio la risposta vale soltanto se è stata scelta una corsia. Senza scelta la corsa si ferma
 * davanti alla porta e aspetta: non esiste una risposta automatica per tempo scaduto.
 */
export function laneAtGate(progress: number, lane: Lane): boolean | null | undefined {
  if (progress < 1 || lane === null) return undefined;
  return lane;
}

// Prospettiva della pista: profondità z (1 = vicino, valori alti = lontano) → coordinate SVG.
export const VIEW = { width: 900, height: 440, horizon: 150 } as const;
export const GATE_FAR = 14;
export const GATE_NEAR = 2;
export const project = (z: number) => {
  const scale = 1 / Math.max(z, 0.5);
  return {
    y: VIEW.horizon + (VIEW.height - VIEW.horizon) * scale,
    halfWidth: 430 * scale,
    scale,
  };
};
export const gateDepth = (progress: number) => GATE_FAR - progress * (GATE_FAR - GATE_NEAR);
