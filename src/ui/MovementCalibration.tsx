import { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, Play, RotateCcw } from 'lucide-react';
import type { Preferences, Profile } from '../core/types';
import {
  autoTune,
  type Measures,
  type Source,
  type StepId,
  type StepMeasure,
} from '../modules/profiles/autoTune';
import { angleDiff } from '../modules/sensors/bleBand';
import type { Sensors } from '../modules/sensors/useSensors';
import { Modal } from './shared';

const NEUTRAL_MS = 2000;
const MOVE_MS = 3000;
const RAD = Math.PI / 180;

const verb: Record<Source, string> = {
  band: 'inclina il polso',
  camera: 'muovi il braccio',
  manual: 'muovi il mouse nel riquadro',
};
const STEPS: { id: StepId; title: string; text: (s: Source) => string }[] = [
  {
    id: 'neutral',
    title: 'Posizione di riposo',
    text: () =>
      'Mettiti comodo e resta fermo nella posizione in cui riposi il braccio. Misuro il centro del tuo movimento e quanto è ferma la mano.',
  },
  {
    id: 'left',
    title: 'Verso sinistra',
    text: (s) =>
      `Al via ${verb[s]} verso sinistra, solo fin dove è comodo, e resta lì. Misuro quanto spazio hai e quanto tempo ti serve per arrivarci.`,
  },
  {
    id: 'right',
    title: 'Verso destra',
    text: (s) => `Ora ${verb[s]} verso destra, fin dove è comodo, e resta lì.`,
  },
  {
    id: 'up',
    title: 'Verso l’alto',
    text: (s) => `Ora ${verb[s]} verso l’alto, fin dove è comodo, e resta lì.`,
  },
  {
    id: 'down',
    title: 'Verso il basso',
    text: (s) => `Infine ${verb[s]} verso il basso, fin dove è comodo, e resta lì.`,
  },
];

const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / Math.max(1, v.length);
function meanAngle(values: number[]) {
  const s = values.reduce((a, v) => a + Math.sin(v * RAD), 0);
  const c = values.reduce((a, v) => a + Math.cos(v * RAD), 0);
  return Math.atan2(s, c) / RAD;
}

/**
 * «Calibra movimento»: procedura guidata a cinque passi. Funziona con il SynapBand reale,
 * con la webcam o con il mouse; alla fine l'app imposta da sola spazio di movimento,
 * sensibilità, soglie e tempi del gesto e spiega ogni scelta.
 */
export function MovementCalibration({
  profile,
  sensors,
  onClose,
  onSave,
}: {
  profile: Profile;
  sensors: Sensors;
  onClose: () => void;
  onSave: (patch: Partial<Preferences>) => void;
}) {
  const source: Source = sensors.usesBand ? 'band' : sensors.source;
  const [arm, setArm] = useState(profile.preferences.arm);
  const [index, setIndex] = useState(-1); // -1 = introduzione
  const [recording, setRecording] = useState(false);
  const [measures, setMeasures] = useState<Partial<Measures>>({});
  const [error, setError] = useState('');
  const ref = useRef({ sensors, measures });
  ref.current = { sensors, measures };
  const step = index >= 0 && index < STEPS.length ? STEPS[index] : null;
  const done = index >= STEPS.length;

  useEffect(() => {
    if (!recording || !step) return;
    const isAngle = source === 'band';
    const samples: { t: number; a: number; b: number }[] = [];
    const started = performance.now();
    const duration = step.id === 'neutral' ? NEUTRAL_MS : MOVE_MS;
    let last = -1;
    const id = setInterval(() => {
      const s = ref.current.sensors;
      let sample: { ts: number; a: number; b: number } | null = null;
      if (isAngle) {
        const imu = s.latestImu();
        if (imu && s.bandConnected)
          sample = { ts: imu.timestamp, a: imu.orientation.yaw, b: imu.orientation.pitch };
      } else {
        const p = s.primary.current;
        if (p && p.confidence >= 0.65 && performance.now() - p.timestamp < 300)
          sample = { ts: p.timestamp, a: p.x, b: p.y };
      }
      if (!sample && performance.now() - started > 700 && samples.length === 0) {
        clearInterval(id);
        setRecording(false);
        setError(
          source === 'band'
            ? 'Il SynapBand non manda dati: ricollegalo in Impostazioni → Sensori e riprova.'
            : 'Non vedo il movimento: controlla la webcam o il mouse e riprova.',
        );
        return;
      }
      if (sample && sample.ts !== last) {
        samples.push({ t: performance.now() - started, a: sample.a, b: sample.b });
        last = sample.ts;
      }
      if (performance.now() - started < duration) return;
      clearInterval(id);
      setRecording(false);
      const avg = isAngle ? meanAngle : mean;
      const tail = samples.filter((x) => x.t >= duration - 800);
      const measure: StepMeasure = {
        a: avg(tail.map((x) => x.a)),
        b: avg(tail.map((x) => x.b)),
      };
      const diff = (x: number, y: number) => (isAngle ? angleDiff(x, y) : x - y);
      if (step.id === 'neutral') {
        const dev = samples.map((x) => diff(x.a, measure.a));
        measure.jitter = Math.sqrt(mean(dev.map((d) => d * d)));
      } else {
        const start = ref.current.measures.neutral ?? measure;
        const axis = step.id === 'left' || step.id === 'right' ? 'a' : 'b';
        const target = Math.abs(diff(measure[axis], start[axis]));
        const reached = samples.find((x) => Math.abs(diff(x[axis], start[axis])) >= 0.8 * target);
        measure.reachMs = reached ? reached.t : duration;
      }
      setMeasures((m) => ({ ...m, [step.id]: measure }));
      setIndex((i) => i + 1);
    }, 30);
    return () => clearInterval(id);
  }, [recording, step, source]);

  const result =
    done && measures.neutral && measures.left && measures.right && measures.up && measures.down
      ? autoTune(source, measures as Measures)
      : null;
  const restart = () => {
    setMeasures({});
    setError('');
    setIndex(0);
  };

  return (
    <Modal title={`Calibra il movimento di ${profile.name}`} onClose={onClose} wide>
      {index === -1 && (
        <>
          <div className="calibration-intro">
            <span className="circle-icon">
              <Crosshair size={25} />
            </span>
            <p>
              Ti guido in cinque passi: riposo, sinistra, destra, alto e basso. Muoviti solo fin
              dove è comodo. Alla fine l’app sceglie da sola sensibilità, soglie e tempi del gesto,
              e ti spiega perché.
            </p>
          </div>
          <p className="soft-note">
            {source === 'band'
              ? 'Indossa il SynapBand come durante il gioco.'
              : source === 'camera'
                ? 'Mettiti davanti alla webcam come durante il gioco.'
                : 'Nessun sensore attivo: userai il mouse. Per il braccialetto, collegalo prima in Impostazioni → Sensori.'}{' '}
            Fermati se senti fastidio: questa regolazione serve al gioco e non è una valutazione
            medica.
          </p>
          <fieldset className="arm-choice">
            <legend>Con quale braccio giochi?</legend>
            {(['right', 'left'] as const).map((a) => (
              <label key={a}>
                <input type="radio" name="arm" checked={arm === a} onChange={() => setArm(a)} />{' '}
                {a === 'right' ? 'Destro' : 'Sinistro'}
              </label>
            ))}
          </fieldset>
        </>
      )}

      {index >= 0 && (
        <ol className="calibration-steps">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === index ? 'step' : undefined}
              className={measures[s.id] ? 'done' : ''}
            >
              {measures[s.id] && <Check size={15} aria-hidden="true" />} {s.title}
            </li>
          ))}
        </ol>
      )}

      {step && (
        <div className="calibration-step">
          <h3>{step.title}</h3>
          <p>{step.text(source)}</p>
          {source === 'manual' && (
            <div
              className="calibration-space"
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                sensors.setManualAim({
                  x: (e.clientX - r.left) / r.width,
                  y: (e.clientY - r.top) / r.height,
                });
              }}
            >
              <div
                className="calibration-cross"
                style={{
                  left: `${(sensors.primary.current?.x ?? 0.5) * 100}%`,
                  top: `${(sensors.primary.current?.y ?? 0.5) * 100}%`,
                }}
              >
                <Crosshair size={30} />
              </div>
              <span>{recording ? 'Misura in corso…' : 'Muovi il mouse qui'}</span>
            </div>
          )}
          {recording && (
            <p className="soft-note" role="status">
              Misura in corso… resta nella posizione finché il passo non si spunta.
            </p>
          )}
        </div>
      )}

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}

      {result && !result.ok && (
        <p className="inline-error" role="alert">
          {result.error}
        </p>
      )}
      {result && result.ok && (
        <div className="calibration-result">
          <p className="success-note">
            <Check size={18} /> Fatto! Ecco cosa ho impostato per {profile.name}:
          </p>
          <dl>
            {result.items.map((item) => (
              <div key={item.label}>
                <dt>
                  {item.label}: <strong>{item.value}</strong>
                </dt>
                <dd>{item.why}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="modal-actions">
        {index === -1 && (
          <button className="button primary" onClick={() => setIndex(0)}>
            <Play size={16} /> Inizia
          </button>
        )}
        {step && (
          <button
            className="button primary"
            disabled={recording}
            onClick={() => {
              setError('');
              setRecording(true);
            }}
          >
            <Play size={16} /> {recording ? 'Misura in corso…' : 'Via!'}
          </button>
        )}
        {done && (
          <button className="button secondary" onClick={restart}>
            <RotateCcw size={16} /> Ripeti
          </button>
        )}
        {done && result?.ok && (
          <button className="button primary" onClick={() => onSave({ ...result.patch, arm })}>
            <Check size={16} /> Salva
          </button>
        )}
      </div>
    </Modal>
  );
}
