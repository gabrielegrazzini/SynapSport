import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import './AstroQuestInArrivo.css';

// Schermata di AstroQuest mentre il gioco è in preparazione: si apre con «Gioca» e
// «Avvia una partita».
const BASE = `${import.meta.env.BASE_URL}astroquest/`;

export function AstroQuestInArrivo({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div
      className="aq-arrivo"
      role="dialog"
      aria-modal="true"
      aria-label="AstroQuest, gioco in arrivo"
      style={{ backgroundImage: `url(${BASE}sfondo-spazio.jpg)` }}
    >
      <span className="aq-stelle" aria-hidden="true" />
      <span className="aq-stelle lente" aria-hidden="true" />
      <button className="aq-indietro" onClick={onClose}>
        <ArrowLeft size={18} />
        Torna indietro
      </button>
      <div className="aq-centro">
        <img className="aq-arrivo-razzo" src={`${BASE}razzo.png`} alt="" />
        <img className="aq-arrivo-logo" src={`${BASE}logo.png`} alt="AstroQuest" />
        <h1>Gioco in arrivo</h1>
        <p>La navicella sta facendo il pieno di stelle. Presto si parte per esplorare i pianeti!</p>
      </div>
    </div>
  );
}
