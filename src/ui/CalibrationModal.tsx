import { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, Play, RotateCcw } from 'lucide-react';
import type { Calibration, Point, Profile } from '../core/types';
import { calibrate } from '../modules/gestures/fusion';
import type { Sensors } from '../modules/sensors/useSensors';
import { Modal, Tag } from './shared';

export function CalibrationModal({
  profile,
  sensors,
  onClose,
  onSave,
}: {
  profile: Profile;
  sensors: Sensors;
  onClose: () => void;
  onSave: (c: Calibration) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(5);
  const [result, setResult] = useState<Calibration | null>(null);
  const [error, setError] = useState('');
  const samples = useRef<Point[]>([]);
  const sensorRef = useRef(sensors);
  sensorRef.current = sensors;
  useEffect(() => {
    if (!recording) return;
    const started = performance.now();
    samples.current = [];
    let lastTimestamp = -1;
    let lostSince: number | null = null;
    const id = setInterval(() => {
      if (!sensorRef.current.frame.valid) {
        lostSince ??= performance.now();
        if (performance.now() - lostSince > 650) {
          clearInterval(id);
          setRecording(false);
          setError(
            'Raccolta interrotta: sensori non disponibili. Ritrova il tracciamento o ricollega il simulatore e riprova. La calibrazione precedente resta invariata.',
          );
          return;
        }
      } else lostSince = null;
      const s = sensorRef.current.primary.current;
      if (
        s &&
        s.confidence >= 0.65 &&
        s.timestamp !== lastTimestamp &&
        performance.now() - s.timestamp < 300
      ) {
        samples.current.push({ x: s.x, y: s.y });
        lastTimestamp = s.timestamp;
      }
      setSeconds(Math.max(0, Math.ceil(5 - (performance.now() - started) / 1000)));
      if (performance.now() - started >= 5000) {
        clearInterval(id);
        setRecording(false);
        try {
          setResult(calibrate(samples.current));
        } catch (e) {
          setError((e as Error).message);
        }
      }
    }, 33);
    return () => clearInterval(id);
  }, [recording]);
  return (
    <Modal title={`Lo spazio di movimento di ${profile.name}`} onClose={onClose}>
      <div className="calibration-intro">
        <span className="circle-icon">
          <Crosshair size={25} />
        </span>
        <p>
          Muovi il braccio solo nello spazio che trovi comodo, in orizzontale e in verticale. Anche
          un piccolo movimento può coprire tutto il campo.
        </p>
      </div>
      <p className="soft-note">
        Puoi stare seduto e usare un solo braccio. Fermati se senti fastidio. Questa regolazione
        serve al gioco e non è una valutazione medica.
      </p>
      <Tag tone={sensors.source === 'camera' ? 'blue' : 'amber'}>
        {sensors.source === 'camera'
          ? 'Webcam reale · IMU simulata'
          : 'Prova manuale · movimento simulato'}
      </Tag>
      <div
        className="calibration-space"
        onPointerMove={(e) => {
          if (sensors.source !== 'manual') return;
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
        <span>
          {recording
            ? `Raccolta in corso · ${seconds} s`
            : result
              ? 'Il tuo spazio è pronto'
              : sensors.source === 'camera'
                ? 'Qui vedrai il movimento del braccio'
                : 'Muovi il mouse in questa area durante la raccolta'}
        </span>
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <p className="success-note">
          <Check size={18} />
          Ampiezza rilevata. Verrà rimappata sull’intero campo.
        </p>
      )}
      <div className="modal-actions">
        <button
          className="button secondary"
          onClick={() => {
            setError('');
            setResult(null);
            setSeconds(5);
            setRecording(true);
          }}
          disabled={recording || !sensors.frame.valid}
        >
          {result ? <RotateCcw size={16} /> : <Play size={16} />}{' '}
          {recording ? 'Raccolta…' : 'Raccogli per 5 secondi'}
        </button>
        <button
          className="button primary"
          disabled={!result || recording}
          onClick={() => result && onSave(result)}
        >
          <Check size={16} />
          Salva calibrazione
        </button>
      </div>
    </Modal>
  );
}
