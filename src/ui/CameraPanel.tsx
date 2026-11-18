import { useEffect, useRef } from 'react';
import { Camera, CameraOff, ScanLine, Radio, UserRound } from 'lucide-react';
import type { Profile, Team } from '../core/types';
import type { Sensors } from '../modules/sensors/useSensors';
import { Avatar, Tag } from './shared';

export function CameraPanel({
  sensors,
  profile,
  team,
  turnKey,
  showMessage = true,
}: {
  sensors: Sensors;
  profile?: Profile;
  team?: Team;
  turnKey?: string;
  showMessage?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const playerName = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = sensors.stream;
  }, [sensors.stream]);
  // Do not carry keyboard focus from the previous turn's action onto a new confirmation.
  useEffect(() => {
    if (turnKey) playerName.current?.focus({ preventScroll: true });
  }, [turnKey]);
  return (
    <section className="card camera-card">
      {profile ? (
        <div className="player-heading">
          <Avatar profile={profile} />
          <div>
            <small>È IL TURNO DI</small>
            <h3 ref={playerName} tabIndex={-1}>
              {profile.name}
            </h3>
          </div>
          <span className="team-label" style={{ color: team?.color }}>
            {team?.name ?? 'Pronti a giocare'}
          </span>
        </div>
      ) : (
        <div className="player-heading">
          <Camera size={22} />
          <h3>Fotocamera</h3>
        </div>
      )}
      <div className="camera-preview">
        {sensors.stream ? (
          <>
            <video ref={ref} autoPlay muted playsInline aria-label="Anteprima webcam dal vivo" />
            <div className="camera-corners" />
            <span className="camera-live">
              <span className="status-dot" /> VIDEO LOCALE
            </span>
          </>
        ) : (
          <div className="camera-placeholder">
            <div className="camera-person">
              <UserRound size={48} strokeWidth={1.2} />
            </div>
            <span>
              {sensors.cameraState === 'loading'
                ? 'Avvio del tracciamento…'
                : 'Il tuo spazio di movimento'}
            </span>
            <small>Un braccio, anche da seduti.</small>
          </div>
        )}
        {showMessage && sensors.source === 'camera' && sensors.stream && (
          <span className="tracking-status">
            <ScanLine size={14} />
            {sensors.frame.valid ? 'Movimento rilevato' : 'Cerca il braccio nell’inquadratura'}
          </span>
        )}
      </div>
      <div className="camera-actions">
        <button
          className="button small secondary"
          disabled={sensors.cameraState === 'loading'}
          onClick={() => {
            if (sensors.cameraState === 'ready') {
              sensors.camera.stop();
              sensors.setSource('manual');
            } else {
              if (sensors.usesCamera) void sensors.camera.start();
              else sensors.setSource('camera');
            }
          }}
        >
          {sensors.cameraState === 'ready' ? <CameraOff size={15} /> : <Camera size={15} />}
          {sensors.cameraState === 'ready' ? 'Spegni webcam' : 'Attiva webcam'}
        </button>
        <Tag tone={sensors.source === 'camera' ? 'blue' : 'muted'}>
          {sensors.source === 'camera' ? 'Video reale' : 'Senza webcam'}
        </Tag>
      </div>
      {showMessage && sensors.cameraMessage && (
        <p className="inline-error" role="alert">
          {sensors.cameraMessage}
        </p>
      )}
      {showMessage && sensors.source === 'camera' && (
        <button
          className="text-button manual-fallback"
          onClick={() => {
            sensors.camera.stop();
            sensors.setInputMode('manual');
          }}
        >
          Usa controlli manuali
        </button>
      )}
      <p className="privacy-note">
        <Radio size={12} />
        Il video resta qui. Nessuna registrazione.
      </p>
    </section>
  );
}
