import { Activity, Camera, Keyboard, Link, Radio, Watch, Waves } from 'lucide-react';
import type { Profile } from '../core/types';
import type { Sensors } from '../modules/sensors/useSensors';
import { CameraPanel } from './CameraPanel';
import { PageHeading, Tag } from './shared';

export function SensorsPage({ sensors, profile }: { sensors: Sensors; profile: Profile }) {
  const imu = sensors.imu;
  return (
    <>
      <PageHeading eyebrow="TECNOLOGIA CHE TI SEGUE" title="Connessi al movimento.">
        Un controllo chiaro su sorgenti, simulazione e tracciamento.
      </PageHeading>
      <div className="sensor-layout">
        <div>
          <section className="card sensor-card">
            <div className="card-title">
              <Activity size={22} />
              <h2>Come vuoi giocare?</h2>
            </div>
            <div className="source-options">
              <button
                className={sensors.source === 'manual' ? 'selected' : ''}
                onClick={() => sensors.setSource('manual')}
              >
                <Keyboard size={24} />
                <strong>Controlli manuali</strong>
                <span>Mouse, tastiera o pulsanti. Senza webcam.</span>
              </button>
              <button
                className={sensors.source === 'camera' ? 'selected' : ''}
                onClick={() => {
                  sensors.setSource('camera');
                  if (sensors.cameraState !== 'ready') void sensors.camera.start();
                }}
              >
                <Camera size={24} />
                <strong>Webcam + IMU simulata</strong>
                <span>Il movimento reale incontra il simulatore.</span>
              </button>
            </div>
            <p className="small-note">
              Cambiare sorgente durante un turno mette la partita in pausa e richiede una nuova
              conferma.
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
            <p className="small-note">
              Questa scheda è statica: non avvia associazioni, non legge dati e non controlla il
              gioco.
            </p>
          </section>
          <section className="card sensor-card">
            <h3>Una fusione continua, trasparente.</h3>
            <p>
              Campioni ricevuti sullo stesso orologio, controllo della qualità e filtro
              esponenziale. La mira combina 80% movimento e 20% orientamento IMU; il giroscopio
              regola la risposta del filtro. Dati assenti, troppo vecchi o non sincronizzati
              bloccano il tiro.
            </p>
            <Tag tone={sensors.frame.valid ? 'green' : 'amber'}>
              {sensors.frame.valid
                ? 'Flusso valido'
                : (sensors.frame.reason ?? 'In attesa dei sensori')}
            </Tag>
            <p className="small-note">
              Il simulatore segue il movimento di riferimento: la fusione è dimostrativa, non una
              misura indipendente. Il gesto usa la flessione del braccio; l’hardware e la sua
              calibrazione andranno validati con utenti reali.
            </p>
          </section>
        </div>
        <aside>
          <CameraPanel sensors={sensors} profile={profile} />
          <section className="card sensor-card">
            <h3>Il dispositivo previsto</h3>
            <p>Seeed XIAO nRF52840 Sense, IMU a 6 assi, motore vibrante e batteria.</p>
            <p className="muted">
              L’interfaccia software è pronta per un adattatore BLE. Firmware, UUID e protocollo del
              dispositivo reale restano da concordare e verificare.
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
