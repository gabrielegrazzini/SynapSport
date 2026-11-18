import { useState } from 'react';
import { Watch } from 'lucide-react';
import { INPUT_LABELS, type InputMode, type Sensors } from '../modules/sensors/useSensors';
import { PageHeading, Tag } from './shared';
import { BandTestCard } from './BandTestCard';
import { CameraPanel } from './CameraPanel';

export function SensorsPage({ sensors }: { sensors: Sensors }) {
  // Segnaposto: il collegamento allo smartwatch non è ancora implementato.
  const [watchNote, setWatchNote] = useState(false);
  return (
    <>
      <PageHeading eyebrow="TECNOLOGIA CHE TI SEGUE" title="Connessi al movimento.">
        Prova la webcam e il SynapBand prima di giocare.
      </PageHeading>
      <div className="sensor-layout single">
        <div>
          <section
            className="card sensor-card input-settings"
            aria-labelledby="input-settings-title"
          >
            <h2 id="input-settings-title">Come vuoi giocare?</h2>
            <label>
              Modalità di movimento
              <select
                aria-label="Modalità di movimento"
                value={sensors.inputMode}
                onChange={(e) => sensors.setInputMode(e.target.value as InputMode)}
              >
                {Object.entries(INPUT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {sensors.inputMode === 'band'
                ? 'Inclina il polso per mirare o cambiare corsia. Non serve la videocamera. Nell’arco tieni la mira ferma per tirare; il pulsante resta disponibile.'
                : sensors.inputMode === 'combined'
                  ? 'La webcam segue il braccio e il SynapBand contribuisce alla mira. Servono entrambi: se uno perde il movimento, il gioco si ferma.'
                  : sensors.inputMode === 'camera'
                    ? 'La webcam segue il movimento. Puoi giocare senza braccialetto; se lo colleghi, puoi comunque ricevere le vibrazioni.'
                    : 'Gioca con mouse, frecce e pulsanti. Nessuna webcam o braccialetto richiesti.'}
            </p>
            <label className="haptics-toggle">
              <input
                type="checkbox"
                checked={sensors.hapticsEnabled}
                onChange={(e) => sensors.setHapticsEnabled(e.target.checked)}
              />
              Vibrazioni nei giochi
            </label>
            <p className="small-note">
              Con SynapBand collegato: una vibrazione breve all’inizio del turno, al tiro e prima
              del bivio; due brevi per una risposta corretta; una lunga per un errore. Puoi
              riceverle anche giocando con la sola webcam.
            </p>
          </section>
          <section className="camera-device" aria-label="Prova della fotocamera">
            <CameraPanel sensors={sensors} />
            <p className="small-note">
              Prova qui l’inquadratura. Scegli Solo webcam o Webcam + SynapBand per usare la
              telecamera nella partita.
            </p>
          </section>
          <BandTestCard sensors={sensors} />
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
