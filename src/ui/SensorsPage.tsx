import { useState } from 'react';
import { Watch } from 'lucide-react';
import type { Sensors } from '../modules/sensors/useSensors';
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
          <section className="camera-device" aria-label="Prova della fotocamera">
            <CameraPanel sensors={sensors} />
            <p className="small-note">
              Prova qui l’inquadratura. Per usarla automaticamente in partita, attiva “Usa la
              webcam” nelle preferenze del giocatore.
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
