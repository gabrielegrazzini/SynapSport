import { useState } from 'react';
import { Check, Crosshair, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { TEAM_COLORS, uid, type LocalData, type Profile, type Preferences } from '../core/types';
import { defaultPreferences, deleteProfile } from '../modules/profiles/profiles';
import { Avatar, Modal, PageHeading, Tag, Toggle } from './shared';

export type UpdateData = (update: (data: LocalData) => LocalData) => void;
export function ProfilesPage({
  data,
  update,
  onCalibrate,
  onReset,
}: {
  data: LocalData;
  update: UpdateData;
  onCalibrate: (id: string) => void;
  onReset: () => void;
}) {
  const [groupId, setGroupId] = useState(data.groups[0]?.id ?? '');
  const group = data.groups.find((g) => g.id === groupId);
  const [editor, setEditor] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState<Profile | null>(null);
  const [newGroup, setNewGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const saveProfile = (profile: Profile) => {
    const existing = data.profiles.some((p) => p.id === profile.id);
    update((d) => ({
      ...d,
      profiles: existing
        ? d.profiles.map((p) => (p.id === profile.id ? profile : p))
        : [...d.profiles, profile],
      groups: !existing
        ? d.groups.map((g) =>
            g.id === groupId ? { ...g, profileIds: [...g.profileIds, profile.id] } : g,
          )
        : d.groups,
    }));
    setEditor(null);
  };
  return (
    <>
      <PageHeading
        eyebrow="UNO SPAZIO PER TUTTI"
        title="Persone, prima di tutto."
        action={
          <button
            className="button primary"
            onClick={() =>
              setEditor({
                id: uid(),
                name: '',
                color: TEAM_COLORS[data.profiles.length % 6],
                preferences: defaultPreferences(),
              })
            }
          >
            <Plus size={17} />
            Nuovo profilo
          </button>
        }
      >
        Nomi, colori e preferenze. Ogni esperienza parte da qui.
      </PageHeading>
      <section className="card group-toolbar">
        <Users size={24} />
        <label>
          Il gruppo
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="" disabled>
              Seleziona un gruppo
            </option>
            {data.groups.map((g) => (
              <option value={g.id} key={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        {group && (
          <label>
            Nome del gruppo
            <input
              aria-label="Nome del gruppo"
              value={group.name}
              maxLength={60}
              onChange={(e) => {
                const name = e.target.value;
                update((d) => ({
                  ...d,
                  groups: d.groups.map((g) => (g.id === groupId ? { ...g, name } : g)),
                }));
              }}
            />
          </label>
        )}
        <button className="button secondary" onClick={() => setNewGroup(true)}>
          <Plus size={16} />
          Crea gruppo
        </button>
      </section>
      <div className="section-heading">
        <h2>I profili</h2>
        <span className="muted">
          {data.profiles.length} profili locali · {group?.profileIds.length ?? 0} nel gruppo
        </span>
      </div>
      <div className="profile-grid">
        {data.profiles.map((profile) => (
          <article className="card profile-card" key={profile.id}>
            <div className="profile-card-heading">
              <Avatar profile={profile} large />
              <div>
                <h3>{profile.name}</h3>
                <span>Il tuo modo di giocare</span>
              </div>
              <button
                className="icon-button danger"
                aria-label={`Elimina ${profile.name}`}
                onClick={() => setDeleting(profile)}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <div className="profile-tags">
              <Tag tone="muted">
                {profile.preferences.arm === 'right' ? 'Braccio destro' : 'Braccio sinistro'}
              </Tag>
              <Tag tone={profile.preferences.calibration ? 'green' : 'muted'}>
                {profile.preferences.calibration ? 'Calibrazione salvata' : 'Movimento standard'}
              </Tag>
            </div>
            {group && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={group.profileIds.includes(profile.id)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    update((d) => ({
                      ...d,
                      groups: d.groups.map((g) =>
                        g.id === groupId
                          ? {
                              ...g,
                              profileIds: checked
                                ? [...new Set([...g.profileIds, profile.id])]
                                : g.profileIds.filter((id) => id !== profile.id),
                            }
                          : g,
                      ),
                    }));
                  }}
                />
                Nel gruppo {group.name}
              </label>
            )}
            <div className="card-actions">
              <button
                className="button small secondary"
                onClick={() => setEditor(structuredClone(profile))}
              >
                <Pencil size={15} />
                Preferenze
              </button>
              <button className="text-button" onClick={() => onCalibrate(profile.id)}>
                <Crosshair size={15} />
                Calibra
              </button>
            </div>
          </article>
        ))}
      </div>
      {!data.profiles.length && (
        <div className="empty-state card">
          <Users size={36} />
          <h3>Iniziamo da un nome.</h3>
          <p>Crea un profilo oppure prova il gioco come ospite.</p>
        </div>
      )}
      <div className="local-note">
        <div>
          <strong>Solo su questo browser.</strong>
          <p>
            Nessun account, nessuna diagnosi. Profili, preferenze e storico rimangono sul
            dispositivo.
          </p>
        </div>
        <button className="text-button danger" onClick={onReset}>
          Cancella tutti i dati locali
        </button>
      </div>
      {editor && (
        <ProfileEditor profile={editor} onClose={() => setEditor(null)} onSave={saveProfile} />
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
      {newGroup && (
        <Modal title="Un nuovo gruppo" onClose={() => setNewGroup(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const id = uid();
              update((d) => ({
                ...d,
                groups: [...d.groups, { id, name: groupName.trim(), profileIds: [] }],
              }));
              setGroupId(id);
              setGroupName('');
              setNewGroup(false);
            }}
          >
            <label>
              Nome del gruppo
              <input
                required
                maxLength={60}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Es. Gli esploratori"
              />
            </label>
            <div className="modal-actions">
              <button type="submit" className="button primary" disabled={!groupName.trim()}>
                <Plus size={16} />
                Crea gruppo
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
function ProfileEditor({
  profile,
  onClose,
  onSave,
}: {
  profile: Profile;
  onClose: () => void;
  onSave: (p: Profile) => void;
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
          <label>
            Il tuo colore
            <input
              aria-label="Colore del profilo"
              type="color"
              value={draft.color}
              onChange={(e) => setDraft({ ...draft, color: e.target.value })}
            />
          </label>
        </div>
        <div className="form-grid preferences-grid">
          <section>
            <h3>Il movimento</h3>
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
            <p className="soft-note">
              Non servono etichette o diagnosi. Scegli soltanto ciò che rende il gioco più comodo.
            </p>
          </section>
        </div>
        <div className="modal-actions">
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
