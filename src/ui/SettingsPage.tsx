import { Trash2 } from 'lucide-react';
import type { LocalData } from '../core/types';
import type { Sensors } from '../modules/sensors/useSensors';
import { ProfilesPage, type UpdateData } from './ProfilesPage';
import { SensorsPage } from './SensorsPage';

// Impostazioni su una pagina sola: le sezioni sono una sotto l'altra, come nel telefono.
export function SettingsPage({
  data,
  update,
  sensors,
  onCalibrate,
  onReset,
}: {
  data: LocalData;
  update: UpdateData;
  sensors: Sensors;
  onCalibrate: (id: string) => void;
  onReset: () => void;
}) {
  return (
    <div className="settings-stack">
      <div className="section-title">
        <h1>Impostazioni</h1>
      </div>
      <section aria-labelledby="settings-profiles">
        <h2 id="settings-profiles" className="settings-heading">
          Modifica profili
        </h2>
        <ProfilesPage data={data} update={update} onCalibrate={onCalibrate} />
      </section>
      <section aria-labelledby="settings-sensors">
        <h2 id="settings-sensors" className="settings-heading">
          Sensori e dispositivi
        </h2>
        <SensorsPage sensors={sensors} />
      </section>
      <section aria-labelledby="settings-data">
        <h2 id="settings-data" className="settings-heading">
          Dati
        </h2>
        <ul className="settings-list danger">
          <li>
            <button type="button" className="settings-row" onClick={onReset}>
              <span className="settings-icon reset" aria-hidden="true">
                <Trash2 size={20} />
              </span>
              <span className="settings-text">
                <strong>Cancella tutti i dati locali</strong>
                <small>Ripristina la demo su questo browser</small>
              </span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  );
}
