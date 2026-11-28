import { useState } from 'react';
import { Activity, BookOpen, GraduationCap, Play, Users, Waves } from 'lucide-react';
import type { LocalData } from '../core/types';
import { playableQuestions } from '../modules/quiz/quiz';

// Home: un grande invito a giocare, tre scorciatoie e "Riprendi da dove eri rimasto".
export function HomePage({
  data,
  bandConnected,
  onPlay,
  onMovement,
  onResume,
  onMaterials,
  onOpenTopic,
  onSettings,
}: {
  data: LocalData;
  bandConnected: boolean;
  onPlay: () => void;
  onMovement: () => void;
  onResume: () => void;
  onMaterials: () => void;
  onOpenTopic: (id: string) => void;
  onSettings: () => void;
}) {
  // L'illustrazione è facoltativa: se il file manca, il riquadro resta pulito.
  const [illustration, setIllustration] = useState(true);
  const ready = data.quizzes.filter((q) => playableQuestions(q).length).length;
  const match = data.match && data.match.phase !== 'finished' ? data.match : null;
  const lastTopic = data.quizzes.at(-1);
  const cards = [
    {
      icon: BookOpen,
      tone: 'yellow',
      title: 'Materiali',
      detail: `${ready} ${ready === 1 ? 'argomento pronto' : 'argomenti pronti'}`,
      onClick: onMaterials,
    },
    {
      icon: Users,
      tone: 'pink',
      title: 'Profili',
      detail: `${data.profiles.length} ${data.profiles.length === 1 ? 'profilo' : 'profili'}`,
      onClick: onSettings,
    },
    {
      icon: Waves,
      tone: 'green',
      title: 'Dispositivo',
      detail: bandConnected ? 'SynapBand collegato' : 'SynapBand scollegato',
      onClick: onSettings,
    },
  ];
  return (
    <div className="home-page">
      <span className="home-corner yellow" aria-hidden="true" />
      <span className="home-corner blue" aria-hidden="true" />
      <span className="home-corner coral" aria-hidden="true" />
      <span className="home-corner green" aria-hidden="true" />
      <h1 className="home-title">Home</h1>
      <section className="home-hero">
        <div>
          <h2>Scopri i tuoi movimenti</h2>
          <div className="home-movement-actions">
            <button className="button primary hero-button" onClick={onMovement}>
              <Activity size={22} aria-hidden="true" />
              Apri la demo movimento
            </button>
            <button className="button secondary" onClick={onPlay}>
              <Play size={18} aria-hidden="true" />
              Avvia una partita
            </button>
          </div>
        </div>
        {illustration && (
          <img
            className="home-illustration"
            src="/brand/bambino.png"
            alt=""
            aria-hidden="true"
            onError={() => setIllustration(false)}
          />
        )}
      </section>
      <div className="home-cards">
        {cards.map(({ icon: Icon, tone, title, detail, onClick }) => (
          <button key={title} type="button" className="home-card" onClick={onClick}>
            <span className={`home-card-icon ${tone}`} aria-hidden="true">
              <Icon size={28} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{detail}</small>
            </span>
          </button>
        ))}
      </div>
      {(match || lastTopic) && (
        <>
          <h2 className="home-subtitle">Riprendi da dove eri rimasto</h2>
          <section className="home-resume">
            <span className="home-card-icon light" aria-hidden="true">
              {match ? <Play size={26} /> : <GraduationCap size={26} />}
            </span>
            <strong>
              {match
                ? `Partita in corso · turno ${match.turnIndex + 1} di ${match.turns.length}`
                : lastTopic!.title}
            </strong>
            <button
              className="button primary"
              onClick={() => (match ? onResume() : onOpenTopic(lastTopic!.id))}
            >
              {match ? 'Riprendi' : 'Apri'}
            </button>
          </section>
        </>
      )}
    </div>
  );
}
