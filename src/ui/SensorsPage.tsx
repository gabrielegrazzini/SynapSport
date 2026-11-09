import { useState } from 'react';
import { Link, Radio, Watch, Waves } from 'lucide-react';
import type { Sensors } from '../modules/sensors/useSensors';
import { PageHeading, Tag } from './shared';
import { CameraPanel } from './CameraPanel';

export function SensorsPage({ sensors }: { sensors: Sensors }) {
  // Segnaposto: il collegamento allo smartwatch non è ancora implementato.
  const [watchNote, setWatchNote] = useState(false);
  const imu = sensors.imu;
  return (
    <>
      <PageHeading eyebrow="TECNOLOGIA CHE TI SEGUE" title="Connessi al movimento.">
        Un controllo chiaro su sorgenti, simulazione e tracciamento.
      </PageHeading>
      <div className="sensor-layout single">
        <div>
          <section className="camera-device" aria-label="Prova della fotocamera">
            <CameraPanel sensors={sensors} />
            <p className="small-note">
              Prova qui l’inquadratura. Per usarla automaticamente in partita, attiva “Usa la
              webcam” nelle preferenze del giocatore.
            </p>
          </section>
          <section className="card sensor-card">
            <div className="card-title">
              <Waves size={22} />
              <h2>SynapBand</h2>
              <Tag tone="amber">Dati simulati</Tag>
            </div>
            <p>
              Simulazione di un solo dispositivo condiviso: accelerometro, giroscopio e motore
              vibrante. Non è collegato un dispositivo BLE reale.
            </p>
            <div className="sensor-connection">
              <span className={`status-dot ${!sensors.bandConnected ? 'off' : ''}`} />
              <strong>
                {sensors.bandConnected ? 'Simulatore connesso' : 'Simulatore disconnesso'}
              </strong>
              <button
                className="button small secondary"
                onClick={() =>
                  sensors.bandConnected ? sensors.band.disconnect() : void sensors.band.connect()
                }
              >
                <Link size={15} />
                {sensors.bandConnected ? 'Disconnetti' : 'Connetti'}
              </button>
            </div>
            <div className="imu-metrics">
              {[
                ['Yaw', imu?.orientation.yaw, '°'],
                ['Pitch', imu?.orientation.pitch, '°'],
                ['Accel. X', imu?.acceleration.x, 'm/s²'],
                ['Giro. Y', imu?.angularVelocity.y, '°/s'],
              ].map(([label, value, unit]) => (
                <div key={String(label)}>
                  <small>{label}</small>
                  <strong>
                    {typeof value === 'number' && sensors.bandConnected ? value.toFixed(1) : '—'}
                    <span>{unit}</span>
                  </strong>
                </div>
              ))}
            </div>
            <div className="form-grid">
              <label>
                Offset IMU orizzontale (simulato)
                <input
                  type="range"
                  min="-30"
                  max="30"
                  defaultValue="0"
                  onChange={(e) => {
                    sensors.band.offsets.yaw = +e.target.value;
                  }}
                />
              </label>
              <label>
                Offset IMU verticale (simulato)
                <input
                  type="range"
                  min="-30"
                  max="30"
                  defaultValue="0"
                  onChange={(e) => {
                    sensors.band.offsets.pitch = +e.target.value;
                  }}
                />
              </label>
            </div>
            <button
              className="button secondary"
              disabled={!sensors.bandConnected}
              onClick={() => sensors.vibrate('turn')}
            >
              <Radio size={17} />
              Prova vibrazione simulata
            </button>
            {sensors.vibration && (
              <p className="success-note" role="status">
                Ultimo comando simulato:{' '}
                {sensors.vibration.pattern === 'turn'
                  ? 'tocca a te'
                  : sensors.vibration.pattern === 'correct'
                    ? 'corretta'
                    : 'riprova'}
              </p>
            )}
          </section>
          <section className="card sensor-card smartwatch-card">
            <div className="card-title">
              <Watch size={22} />
              <h2>Smartwatch Samsung</h2>
              <Tag tone="muted">Dispositivo dimostrativo</Tag>
            </div>
            <div className="smartwatch-content">
              <img
                src="/brand/galaxy-watch8.jpg"
                alt="Illustrazione di uno smartwatch Samsung con quadrante digitale"
                width="184"
                height="184"
              />
              <div className="smartwatch-details">
                <p>
                  Esempio di smartwatch Galaxy Watch: dispositivo indossabile mostrato a scopo
                  illustrativo.
                </p>
                <div className="sensor-connection smartwatch-status">
                  <span className="status-dot off" />
                  <strong>Non collegato · solo anteprima</strong>
                </div>
                <ul className="smartwatch-specs">
                  <li>Schermo AMOLED touch</li>
                  <li>Sensori di movimento e frequenza cardiaca</li>
                  <li>Connessione Bluetooth (non attiva)</li>
                </ul>
              </div>
            </div>
            <button className="button secondary" onClick={() => setWatchNote(true)}>
              <Watch size={17} />
              Collega Samsung smartwatch
            </button>
            {watchNote && (
              <p className="small-note" role="status">
                Collegamento non ancora disponibile in questo prototipo.
              </p>
            )}
            <p className="small-note">
              Questa scheda è statica: non avvia associazioni, non legge dati e non controlla il
              gioco.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
