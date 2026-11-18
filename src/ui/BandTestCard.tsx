import { useEffect, useState } from 'react';
import { Bluetooth, Link, Radio, Waves } from 'lucide-react';
import { angleDiff } from '../modules/sensors/bleBand';
import type { HapticPattern } from '../modules/sensors/contracts';
import type { Sensors } from '../modules/sensors/useSensors';
import { Tag } from './shared';

const VIBRATIONS: { pattern: HapticPattern; label: string; expect: string }[] = [
  { pattern: 'turn', label: 'Tocca a te', expect: 'una vibrazione' },
  { pattern: 'correct', label: 'Risposta giusta', expect: 'due vibrazioni brevi' },
  { pattern: 'incorrect', label: 'Risposta sbagliata', expect: 'una vibrazione lunga' },
];

/** Barra da -45° a +45°: il pallino mostra dove si trova il polso rispetto alla partenza. */
function TiltMeter({
  label,
  left,
  right,
  value,
}: {
  label: string;
  left: string;
  right: string;
  value: number | null;
}) {
  const pos = value === null ? 50 : 50 + Math.max(-45, Math.min(45, value)) * (50 / 45);
  return (
    <div className="tilt-meter">
      <div className="tilt-meter-head">
        <small>{label}</small>
        <strong>{value === null ? '—' : `${value > 0 ? '+' : ''}${Math.round(value)}°`}</strong>
      </div>
      <div
        className="tilt-track"
        role="meter"
        aria-label={label}
        aria-valuemin={-45}
        aria-valuemax={45}
        aria-valuenow={value === null ? 0 : Math.round(value)}
      >
        <span className="tilt-center" aria-hidden="true" />
        {value !== null && <span className="tilt-dot" style={{ left: `${pos}%` }} />}
      </div>
      <div className="tilt-labels" aria-hidden="true">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

/** Impostazioni → Sensori: prova del SynapBand reale (collegamento, movimento, vibrazione). */
export function BandTestCard({ sensors }: { sensors: Sensors }) {
  const [live, setLive] = useState<{ side: number; tilt: number; rate: number } | null>(null);
  const [lastTest, setLastTest] = useState<(typeof VIBRATIONS)[number] | null>(null);
  const ready = sensors.bandReal && sensors.bandConnected;
  const { band, latestImu } = sensors;
  const bluetoothReady = sensors.bandReal && !!band.realBand?.gattConnected;
  const error = sensors.bandError ?? band.realBand?.error;

  useEffect(() => {
    if (!ready) {
      setLive(null);
      return;
    }
    let lastCount = band.realBand?.packets ?? 0;
    let lastTime = performance.now();
    let rate = 0;
    const id = setInterval(() => {
      const real = band.realBand;
      const imu = latestImu();
      if (!real || !imu || !real.neutral) return;
      const now = performance.now();
      if (now - lastTime >= 1000) {
        rate = Math.round(((real.packets - lastCount) * 1000) / (now - lastTime));
        lastCount = real.packets;
        lastTime = now;
      }
      setLive({
        side: angleDiff(imu.orientation.yaw, real.neutral.yaw),
        tilt: angleDiff(imu.orientation.pitch, real.neutral.pitch),
        rate,
      });
    }, 100);
    return () => clearInterval(id);
  }, [ready, band, latestImu]);

  return (
    <section className="card sensor-card band-test">
      <div className="card-title">
        <Waves size={22} />
        <h2>Test del SynapBand</h2>
        {ready ? (
          <Tag tone="green">Collegato</Tag>
        ) : sensors.bandReal ? (
          <Tag tone="amber">{bluetoothReady ? 'In attesa di dati' : 'Disconnesso'}</Tag>
        ) : (
          <Tag tone="muted">Non collegato</Tag>
        )}
      </div>
      <p>Prima di giocare, controlla in tre passi che il braccialetto funzioni.</p>

      <ol className="band-test-steps">
        <li>
          <h3>1. Collegamento</h3>
          {sensors.bandReal ? (
            <div className="sensor-connection">
              <span className={`status-dot ${!sensors.bandConnected ? 'off' : ''}`} />
              <strong>
                {sensors.bandConnected
                  ? `${sensors.band.realBand?.deviceName ?? 'SynapBand'} collegato`
                  : bluetoothReady
                    ? 'Bluetooth collegato, in attesa dei dati di movimento…'
                    : 'SynapBand disconnesso'}
              </strong>
              <button className="button small secondary" onClick={sensors.switchToSimulatedBand}>
                <Link size={15} />
                Scollega
              </button>
            </div>
          ) : (
            <>
              <p className="small-note">
                Accendi il braccialetto (LED verde), poi premi il pulsante e scegli «SynapBand»
                nella finestra di Chrome. Quando si collega, il LED diventa blu.
              </p>
              <button
                className="button"
                disabled={sensors.bandConnecting}
                onClick={() => void sensors.connectRealBand()}
              >
                <Bluetooth size={16} />
                {sensors.bandConnecting ? 'Collegamento…' : 'Collega SynapBand'}
              </button>
              {/* Solo per noi del progetto (npm run dev e test): il simulatore del SynapBand.
                  Nella versione pubblicata questa riga non compare. */}
              {import.meta.env.DEV && (
                <div className="sensor-connection band-simulator">
                  <span className={`status-dot ${!sensors.bandConnected ? 'off' : ''}`} />
                  <small>Sviluppo · simulatore {sensors.bandConnected ? 'attivo' : 'spento'}</small>
                  <button
                    className="text-button"
                    onClick={() =>
                      sensors.bandConnected
                        ? sensors.band.disconnect()
                        : void sensors.band.connect()
                    }
                  >
                    <Link size={14} />
                    {sensors.bandConnected ? 'Disconnetti' : 'Connetti'}
                  </button>
                </div>
              )}
            </>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </li>

        <li className={ready ? '' : 'disabled'}>
          <h3>2. Movimento</h3>
          <p className="small-note">
            Inclina il polso: il pallino deve seguirti. Lo zero è la posizione al momento del
            collegamento.
          </p>
          <TiltMeter
            label="Sinistra / destra"
            left="sinistra"
            right="destra"
            value={live ? live.side : null}
          />
          <TiltMeter
            label="Avanti / indietro"
            left="indietro"
            right="avanti"
            value={live ? live.tilt : null}
          />
          <p className="small-note" role="status">
            Dati ricevuti: {live ? `${live.rate} al secondo` : '—'}
            {live && live.rate > 0 && live.rate < 20
              ? ' · un po’ lento, avvicina il braccialetto'
              : ''}
          </p>
        </li>

        <li className={bluetoothReady ? '' : 'disabled'}>
          <h3>3. Vibrazione</h3>
          <div className="band-test-buttons">
            {VIBRATIONS.map((v) => (
              <button
                key={v.pattern}
                className="button secondary small"
                disabled={!bluetoothReady || !sensors.hapticsEnabled}
                onClick={async () => {
                  setLastTest(null);
                  if (await sensors.vibrate(v.pattern)) setLastTest(v);
                }}
              >
                <Radio size={15} />
                {v.label}
              </button>
            ))}
          </div>
          {!sensors.hapticsEnabled && (
            <p className="small-note">Attiva «Vibrazioni nei giochi» per provare il motore.</p>
          )}
          {lastTest && bluetoothReady && !error && (
            <p className="success-note" role="status">
              Inviato «{lastTest.label}»: dovresti sentire {lastTest.expect}.
            </p>
          )}
        </li>
      </ol>
      <p className="small-note">
        Per calibrare il polso, scegli Solo SynapBand o Webcam + SynapBand, poi Profili → apri il
        profilo → Calibra movimento. In Solo webcam la calibrazione misura il braccio.
      </p>
    </section>
  );
}
