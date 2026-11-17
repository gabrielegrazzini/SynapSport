import type { BandCalibration, Calibration, Preferences } from '../../core/types';
import { angleDiff, bandCalibrationError } from '../sensors/bleBand';

// Calibrazione guidata del movimento: dalle misure prese nel profilo l'app ricava da sola
// spazio di movimento, sensibilità, soglie e tempi del gesto. Nessun valore clinico.

export type StepId = 'neutral' | 'left' | 'right' | 'up' | 'down';
export const MOVE_STEPS: StepId[] = ['left', 'right', 'up', 'down'];

/** Misura di un passo. `a`/`b`: angoli in gradi (SynapBand) o coordinate 0..1 (webcam/mouse). */
export type StepMeasure = {
  a: number;
  b: number;
  /** Solo nei passi di movimento: millisecondi per arrivare all'80% della posizione finale. */
  reachMs?: number;
  /** Solo nel passo neutro: oscillazione (deviazione standard) di `a` stando fermi. */
  jitter?: number;
};
export type Measures = Record<StepId, StepMeasure>;
export type Source = 'band' | 'camera' | 'manual';

export type TuneItem = { label: string; value: string; why: string };
export type TuneResult =
  { ok: true; patch: Partial<Preferences>; items: TuneItem[] } | { ok: false; error: string };

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const round = (v: number, step: number) => Math.round(v / step) * step;

export function autoTune(source: Source, m: Measures, now = new Date().toISOString()): TuneResult {
  const patch: Partial<Preferences> = {};
  let halfRange: number;
  if (source === 'band') {
    const band: BandCalibration = {
      neutral: m.neutral.a,
      left: m.left.a,
      right: m.right.a,
      neutralPitch: m.neutral.b,
      savedAt: now,
    };
    const error = bandCalibrationError(band);
    if (error) return { ok: false, error };
    const up = angleDiff(m.up.b, m.neutral.b);
    const down = angleDiff(m.down.b, m.neutral.b);
    // Su/giù servono solo al tiro con l'arco: se non sono chiari si usa la scala standard.
    if (Math.abs(up) >= 5 && Math.abs(down) >= 5 && Math.sign(up) !== Math.sign(down)) {
      band.up = m.up.b;
      band.down = m.down.b;
    }
    patch.bandCalibration = band;
    halfRange =
      (Math.abs(angleDiff(m.left.a, m.neutral.a)) + Math.abs(angleDiff(m.right.a, m.neutral.a))) /
      2;
  } else {
    const xs = Object.values(m).map((s) => s.a);
    const ys = Object.values(m).map((s) => s.b);
    const c: Calibration = {
      xMin: Math.min(...xs),
      xMax: Math.max(...xs),
      yMin: Math.min(...ys),
      yMax: Math.max(...ys),
      savedAt: now,
    };
    if (c.xMax - c.xMin < 0.025 || c.yMax - c.yMin < 0.025)
      return {
        ok: false,
        error: 'Movimento troppo piccolo: allarga un po’ il movimento in tutte le direzioni.',
      };
    patch.calibration = c;
    halfRange = (c.xMax - c.xMin) / 2;
  }

  const unit = source === 'band' ? '°' : '';
  const jitterRel = (m.neutral.jitter ?? 0) / Math.max(halfRange, 1e-6);
  const reach = MOVE_STEPS.map((s) => m[s].reachMs ?? 800);
  const seconds = clamp(reach.reduce((a, v) => a + v, 0) / reach.length / 1000, 0.3, 5);

  patch.sensitivity = jitterRel < 0.08 ? 1 : jitterRel < 0.15 ? 0.9 : jitterRel < 0.25 ? 0.8 : 0.7;
  patch.dwellMs = clamp(round(1200 + 600 * seconds, 100), 1200, 4000);
  patch.holdMs = clamp(round(300 + 200 * seconds, 50), 300, 1200);
  patch.runnerSeconds = clamp(Math.round(4 + 2 * seconds), 4, 15);
  // Con la webcam: l'arco si scocca aprendo la mano che tende la corda (modalità «bow»).
  patch.releaseMode = source === 'camera' ? 'bow' : 'dwell';
  patch.drawThreshold = 0.65;
  patch.releaseThreshold = 0.3;

  const items: TuneItem[] = [
    {
      label: 'Spazio di movimento',
      value:
        source === 'band'
          ? `${Math.round(halfRange)}${unit} per lato`
          : `${Math.round(halfRange * 200)}% del campo`,
      why: 'Il movimento che hai fatto diventa tutto il campo di gioco: non serve allungarsi di più.',
    },
    {
      label: 'Sensibilità',
      value: `${patch.sensitivity.toFixed(1)}×`,
      why:
        patch.sensitivity === 1
          ? 'La mano è ferma quando riposa: la mira segue il movimento così com’è.'
          : 'Da fermo la mano oscilla un po’: la mira viene resa più tranquilla per non sobbalzare.',
    },
    {
      label: 'Soglie',
      value: 'corsia al 20% del movimento',
      why:
        'Nella corsa basta superare un quinto del tuo spazio per cambiare corsia; vicino al centro ' +
        'c’è una zona neutra, così un piccolo tremolio non cambia la scelta.' +
        (source === 'camera' ? ' Per l’arco: tensione al 65% e rilascio sotto il 30%.' : ''),
    },
    {
      label: 'Tempi del gesto',
      value: `${(patch.dwellMs / 1000).toFixed(1)} s di mira · ${patch.runnerSeconds} s per porta`,
      why: `Per raggiungere i bordi ti servono circa ${seconds.toFixed(1)} s: la mira va tenuta ferma per ${(patch.dwellMs / 1000).toFixed(1)} s e nella corsa hai ${patch.runnerSeconds} s per arrivare alla porta.`,
    },
    {
      label: 'Tiro con l’arco',
      value: patch.releaseMode === 'bow' ? 'apri la mano che tende la corda' : 'mira ferma',
      why:
        patch.releaseMode === 'bow'
          ? 'La webcam vede le mani: tendi la corda e la freccia parte quando apri la mano.'
          : 'La freccia parte quando tieni la mira ferma sul bersaglio. Il pulsante resta sempre disponibile.',
    },
  ];
  return { ok: true, patch, items };
}
