import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import './SplashScreen.css';

type SplashScreenProps = {
  reducedMotion: boolean;
  onFinish: () => void;
};

// I rimbalzi finiscono a circa 0,85 s: il logo resta visibile, poi sfuma (ultimi 250 ms).
const DISPLAY_TIME = 2200;

function prefersReducedMotion() {
  return (
    document.documentElement.dataset.reducedMotion === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function SplashScreen({ reducedMotion, onFinish }: SplashScreenProps) {
  const [reduceMotion, setReduceMotion] = useState(() => reducedMotion || prefersReducedMotion());
  const [exiting, setExiting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const audioContext = useRef<AudioContext | null>(null);
  const soundEnabledRef = useRef(true);
  const splashStartedAt = useRef(performance.now());
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onFinish();
  }, [onFinish]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotionPreference = () => {
      setReduceMotion(
        reducedMotion || document.documentElement.dataset.reducedMotion === 'true' || media.matches,
      );
    };
    updateMotionPreference();
    media.addEventListener('change', updateMotionPreference);
    return () => media.removeEventListener('change', updateMotionPreference);
  }, [reducedMotion]);

  const playBounceSounds = useCallback(
    async (fromUserGesture = false) => {
      if (reduceMotion || !soundEnabledRef.current || !('AudioContext' in window)) return;

      try {
        let context = audioContext.current;
        if (!context || context.state === 'closed') {
          context = new AudioContext();
          audioContext.current = context;
        }
        if (context.state !== 'running' && fromUserGesture) await context.resume();
        if (context.state !== 'running') {
          setSoundBlocked(true);
          return;
        }
        setSoundBlocked(false);

        const elapsed = (performance.now() - splashStartedAt.current) / 1000;
        const impacts = [0.07, 0.28, 0.49, 0.7].filter(
          (offset) => offset > elapsed + 0.02 && offset < DISPLAY_TIME / 1000,
        );
        impacts.forEach((offset, index) => {
          const startAt = context.currentTime + Math.max(0.035, offset - elapsed);
          const oscillator = context.createOscillator();
          const volume = context.createGain();
          oscillator.type = 'sine';
          oscillator.frequency.setValueAtTime(330 - index * 22, startAt);
          oscillator.frequency.exponentialRampToValueAtTime(105, startAt + 0.16);
          volume.gain.setValueAtTime(0.0001, startAt);
          volume.gain.exponentialRampToValueAtTime(0.12, startAt + 0.018);
          volume.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.2);
          oscillator.connect(volume);
          volume.connect(context.destination);
          oscillator.start(startAt);
          oscillator.stop(startAt + 0.21);
        });
      } catch {
        setSoundBlocked(true);
      }
    },
    [reduceMotion],
  );

  useEffect(() => {
    if (!reduceMotion) void playBounceSounds();
    return () => {
      if (audioContext.current?.state !== 'closed') void audioContext.current?.close();
    };
  }, [playBounceSounds, reduceMotion]);

  const toggleSound = () => {
    const contextNeedsGesture = !audioContext.current || audioContext.current.state !== 'running';
    if (!soundEnabledRef.current || soundBlocked || contextNeedsGesture) {
      soundEnabledRef.current = true;
      setSoundEnabled(true);
      void playBounceSounds(true);
      return;
    }
    soundEnabledRef.current = false;
    setSoundEnabled(false);
  };

  useEffect(() => {
    const exitTimer = window.setTimeout(() => setExiting(true), DISPLAY_TIME - 250);
    const finishTimer = window.setTimeout(finish, DISPLAY_TIME);
    const skipWithKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', skipWithKey);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(finishTimer);
      window.removeEventListener('keydown', skipWithKey);
    };
  }, [finish]);

  return (
    <div
      className={`splash-screen${reduceMotion ? ' splash-screen-static' : ''}${exiting ? ' splash-screen-exiting' : ''}`}
      role="status"
      aria-label="Schermata iniziale SynapSport"
      tabIndex={0}
      onClick={finish}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          finish();
        }
      }}
    >
      <div className="splash-bubbles" aria-hidden="true">
        <span className="splash-bubble splash-bubble-yellow" />
        <span className="splash-bubble splash-bubble-coral" />
        <span className="splash-bubble splash-bubble-green" />
        <span className="splash-bubble splash-bubble-blue" />
      </div>
      {!reduceMotion && (
        <button
          className="splash-audio"
          type="button"
          aria-label={
            soundEnabled && !soundBlocked ? 'Disattiva audio' : 'Attiva audio dell’introduzione'
          }
          title={soundEnabled && !soundBlocked ? 'Disattiva audio' : 'Attiva audio'}
          onClick={(event) => {
            event.stopPropagation();
            toggleSound();
          }}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {soundEnabled && !soundBlocked ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
      )}
      <img
        className="splash-logo"
        src="/brand/synapsport-logo.svg"
        alt="SynapSport. Imparare in movimento. Insieme."
      />
    </div>
  );
}
