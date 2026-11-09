import { useState, type CSSProperties } from 'react';
import { Check, Crosshair, Plus, Trash2 } from 'lucide-react';
import {
  GAME_MODES,
  GAME_NAMES,
  RAINBOW,
  uid,
  type LocalData,
  type Profile,
  type Preferences,
} from '../core/types';
import { defaultPreferences, deleteProfile } from '../modules/profiles/profiles';
import { Modal, Toggle } from './shared';

export type UpdateData = (update: (data: LocalData) => LocalData) => void;

// Impostazioni → Profili: solo colore e nome. Un clic apre la personalizzazione completa.
export function ProfilesPage({
  data,
  update,
  onCalibrate,
}: {
  data: LocalData;
  update: UpdateData;
  onCalibrate: (id: string) => void;
}) {
  const [editor, setEditor] = useState<{ profile: Profile; isNew: boolean } | null>(null);
  const [deleting, setDeleting] = useState<Profile | null>(null);
  const save = (profile: Profile) => {
    update((d) => ({
      ...d,
      profiles: d.profiles.some((p) => p.id === profile.id)
        ? d.profiles.map((p) => (p.id === profile.id ? profile : p))
        : [...d.profiles, profile],
    }));
    setEditor(null);
  };
  return (
    <>
      <div className="profile-tiles">
        {data.profiles.map((profile) => (
          <button
            type="button"
            key={profile.id}
            className="profile-tile"
            style={{ '--player': profile.color } as CSSProperties}
            aria-label={`Apri il profilo di ${profile.name}`}
            onClick={() => setEditor({ profile: structuredClone(profile), isNew: false })}
          >
            <span className="player-tile-avatar" aria-hidden="true" />
            <strong>{profile.name}</strong>
          </button>
        ))}
        <button
          type="button"
          className="profile-tile add"
          onClick={() =>
            setEditor({
              profile: {
                id: uid(),
                name: '',
                color: RAINBOW[data.profiles.length % RAINBOW.length].color,
                preferences: defaultPreferences(),
              },
              isNew: true,
            })
          }
        >
          <span className="player-tile-avatar" aria-hidden="true">
            <Plus size={30} />
          </span>
          <strong>Nuovo profilo</strong>
        </button>
      </div>
      {editor && (
        <ProfileEditor
          profile={editor.profile}
          isNew={editor.isNew}
          onClose={() => setEditor(null)}
          onSave={save}
          onCalibrate={() => {
            setEditor(null);
            onCalibrate(editor.profile.id);
          }}
          onDelete={() => {
            setDeleting(editor.profile);
            setEditor(null);
          }}
        />
      )}
      {deleting && (
        <Modal title={`Elimina ${deleting.name}?`} onClose={() => setDeleting(null)}>
          <p>
            Il profilo e i suoi riferimenti nei gruppi e nello storico saranno rimossi. Se partecipa
            alla partita attuale, anche la partita verrà eliminata.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setDeleting(null)}>
              Annulla
            </button>
            <button
              className="button danger-solid"
              onClick={() => {
                update((d) => deleteProfile(d, deleting.id));
                setDeleting(null);
              }}
            >
              Elimina definitivamente
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function ProfileEditor({
  profile,
  isNew,
  onClose,
  onSave,
  onCalibrate,
  onDelete,
}: {
  profile: Profile;
  isNew: boolean;
  onClose: () => void;
  onSave: (p: Profile) => void;
  onCalibrate: () => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(profile);

  const p = draft.preferences;
  const pref = <K extends keyof Preferences>(key: K, value: Preferences[K]) =>
    setDraft((d) => ({ ...d, preferences: { ...d.preferences, [key]: value } }));
  return (
    <Modal
      title={profile.name ? `Le preferenze di ${profile.name}` : 'Crea un profilo'}
      onClose={onClose}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...draft, name: draft.name.trim() });
        }}
      >
        <div className="form-grid">
          <label>
            Nome o soprannome
            <input
              autoFocus
              required
              maxLength={40}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <fieldset className="rainbow-picker">
            <legend>Il tuo colore</legend>
            {RAINBOW.map(({ name, color }) => (
              <label key={color} className="rainbow-swatch" style={{ background: color }}>
                <input
                  type="radio"
                  name="profile-color"
                  aria-label={name}
                  checked={draft.color.toLowerCase() === color}
                  onChange={() => setDraft({ ...draft, color })}
                />
                <Check size={18} aria-hidden="true" />
              </label>
            ))}
          </fieldset>
        </div>
        <div className="form-grid preferences-grid">
          <section>
            <h3>Il movimento</h3>
            <Toggle
              label="Usa la webcam"
              description="Nel suo turno si accende la webcam: si gioca muovendo il braccio. Spenta: pulsanti, frecce e mouse."
              checked={p.camera}
              onChange={(v) => pref('camera', v)}
            />
            <label>
              Braccio utilizzato
              <select
                value={p.arm}
                onChange={(e) => pref('arm', e.target.value as Preferences['arm'])}
              >
                <option value="right">Destro</option>
                <option value="left">Sinistro</option>
              </select>
            </label>
            <Toggle
              label="Gioco da seduti"
              description="Il tracciamento usa solo il braccio e il busto."
              checked={p.seated}
              onChange={(v) => pref('seated', v)}
            />
            <label>
              Modalità di rilascio
              <select
                value={p.releaseMode}
                onChange={(e) => pref('releaseMode', e.target.value as Preferences['releaseMode'])}
              >
                <option value="button">Pulsante o barra spaziatrice</option>
                <option value="gesture">Piega e distendi il braccio</option>
                <option value="dwell">Mantieni la mira sul bersaglio</option>
              </select>
            </label>
            <label>
              Sensibilità: {p.sensitivity.toFixed(1)}×
              <input
                type="range"
                min="0.5"
                max="3"
                step="0.1"
                value={p.sensitivity}
                onChange={(e) => pref('sensitivity', +e.target.value)}
              />
            </label>
            <details>
              <summary>Soglie e tempi del gesto</summary>
              <label>
                Soglia di tensione: {p.drawThreshold.toFixed(2)}
                <input
                  type="range"
                  min="0.4"
                  max="0.95"
                  step="0.05"
                  value={p.drawThreshold}
                  onChange={(e) => pref('drawThreshold', +e.target.value)}
                />
              </label>
              <label>
                Soglia di rilascio: {p.releaseThreshold.toFixed(2)}
                <input
                  type="range"
                  min="0.05"
                  max="0.35"
                  step="0.05"
                  value={p.releaseThreshold}
                  onChange={(e) => pref('releaseThreshold', +e.target.value)}
                />
              </label>
              <label>
                Durata minima della tensione (ms)
                <input
                  type="number"
                  min="200"
                  max="2000"
                  step="50"
                  value={p.holdMs}
                  onChange={(e) => pref('holdMs', +e.target.value)}
                />
              </label>
              <label>
                Tempo di mira stabile (ms)
                <input
                  type="number"
                  min="800"
                  max="6000"
                  step="100"
                  value={p.dwellMs}
                  onChange={(e) => pref('dwellMs', +e.target.value)}
                />
              </label>
            </details>
            {p.calibration && (
              <button
                type="button"
                className="text-button"
                onClick={() => pref('calibration', null)}
              >
                Ripristina ampiezza standard
              </button>
            )}
          </section>
          <section>
            <h3>I giochi</h3>
            <p className="soft-note">
              A ogni turno il gioco è scelto a caso tra quelli selezionati. Almeno uno.
            </p>
            {GAME_MODES.map((game) => (
              <Toggle
                key={game}
                label={GAME_NAMES[game]}
                checked={p.games.includes(game)}
                onChange={(on) => {
                  const next = on
                    ? GAME_MODES.filter((g) => g === game || p.games.includes(g))
                    : p.games.filter((g) => g !== game);
                  if (next.length) pref('games', next);
                }}
              />
            ))}
          </section>
          <section>
            <h3>Il tuo ritmo</h3>
            <Toggle
              label="Domande con parole semplici"
              description="Se la versione è approvata, viene scelta automaticamente."
              checked={p.simplified}
              onChange={(v) => pref('simplified', v)}
            />
            <Toggle
              label="Lettura vocale"
              description="Solo voci italiane locali, se disponibili."
              checked={p.speech}
              onChange={(v) => pref('speech', v)}
            />
            <Toggle
              label="Animazioni ridotte"
              checked={p.reducedMotion}
              onChange={(v) => pref('reducedMotion', v)}
            />
            <Toggle
              label="Suoni di risposta"
              checked={p.sound}
              onChange={(v) => pref('sound', v)}
            />
            <Toggle
              label="Timer della domanda"
              description="Disattivato per giocare senza fretta."
              checked={p.timer}
              onChange={(v) => pref('timer', v)}
            />
            {p.timer && (
              <label>
                Secondi per domanda
                <input
                  type="number"
                  min="15"
                  max="180"
                  value={p.timerSeconds}
                  onChange={(e) => pref('timerSeconds', +e.target.value)}
                />
              </label>
            )}
            <label>
              Corsa al bivio: secondi per arrivare alla porta
              <input
                type="number"
                min="3"
                max="30"
                value={p.runnerSeconds}
                onChange={(e) => pref('runnerSeconds', +e.target.value)}
              />
            </label>
            <p className="soft-note">
              Non servono etichette o diagnosi. Scegli soltanto ciò che rende il gioco più comodo.
            </p>
          </section>
        </div>
        <div className="modal-actions profile-actions">
          {!isNew && (
            <>
              <button type="button" className="text-button danger" onClick={onDelete}>
                <Trash2 size={15} />
                Elimina {profile.name}
              </button>
              <button type="button" className="text-button" onClick={onCalibrate}>
                <Crosshair size={15} />
                Calibra
                <small>
                  {profile.preferences.calibration ? 'Calibrazione salvata' : 'Movimento standard'}
                </small>
              </button>
            </>
          )}
          <button type="button" className="button secondary" onClick={onClose}>
            Annulla
          </button>
          <button type="submit" className="button primary" disabled={!draft.name.trim()}>
            <Check size={17} />
            Salva preferenze
          </button>
        </div>
      </form>
    </Modal>
  );
}
