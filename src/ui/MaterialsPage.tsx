import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardType,
  Download,
  FileJson,
  FileText,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uid, type LocalData, type Question, type Quiz } from '../core/types';
import { createQuizPrompt, importQuiz, playableQuestions } from '../modules/quiz/quiz';
import { extractPdf } from '../modules/quiz/pdf';
import { generateQuestions } from '../modules/quiz/generate';
import type { UpdateData } from './ProfilesPage';
import { downloadText, Modal } from './shared';

type Source = 'json' | 'pdf' | 'text';
type Draft = { id: string | null; title: string; questions: Question[] };

// Materiali: elenco degli argomenti → Aggiungi → JSON, PDF o testo → ✨ Genera →
// domande una alla volta → Accetta e salva.
export function MaterialsPage({
  data,
  update,
  openId,
  onOpened,
}: {
  data: LocalData;
  update: UpdateData;
  /** Argomento da aprire subito (dalla Home, "Riprendi da dove eri rimasto"). */
  openId?: string | null;
  onOpened?: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(() => {
    const quiz = data.quizzes.find((q) => q.id === openId);
    return quiz ? toDraft(quiz) : null;
  });
  const opened = useRef(onOpened);
  opened.current = onOpened;
  useEffect(() => {
    if (openId) opened.current?.();
  }, [openId]);
  const save = (quiz: Quiz) => {
    update((d) => ({
      ...d,
      quizzes: d.quizzes.some((q) => q.id === quiz.id)
        ? d.quizzes.map((q) => (q.id === quiz.id ? quiz : q))
        : [...d.quizzes, quiz],
    }));
    setDraft(null);
  };
  return (
    <>
      <div className="section-title with-action">
        <h1>Materiali</h1>
        <button className="button primary" onClick={() => setAdding(true)}>
          <Plus size={18} />
          Aggiungi
        </button>
      </div>
      <ul className="settings-list topics-list">
        {data.quizzes.map((quiz) => {
          const ready = playableQuestions(quiz).length;
          return (
            <li key={quiz.id}>
              <button
                type="button"
                className="settings-row"
                onClick={() => setDraft(toDraft(quiz))}
              >
                <span className="settings-icon topic" aria-hidden="true">
                  <BookOpen size={20} />
                </span>
                <span className="settings-text">
                  <strong>{quiz.title}</strong>
                  <small>
                    {ready}/{quiz.questions.length} domande pronte
                  </small>
                </span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {!data.quizzes.length && (
        <p className="muted">Nessun argomento. Premi “Aggiungi” per crearne uno.</p>
      )}
      {adding && (
        <AddMaterial
          onClose={() => setAdding(false)}
          onGenerated={(next) => {
            setAdding(false);
            setDraft(next);
          }}
        />
      )}
      {draft && (
        <QuestionWizard
          draft={draft}
          onClose={() => setDraft(null)}
          onSave={save}
          onDelete={
            draft.id
              ? () => {
                  update((d) => ({ ...d, quizzes: d.quizzes.filter((q) => q.id !== draft.id) }));
                  setDraft(null);
                }
              : undefined
          }
        />
      )}
    </>
  );
}

const toDraft = (quiz: Quiz): Draft => ({
  id: quiz.id,
  title: quiz.title,
  questions: structuredClone(quiz.questions),
});

function AddMaterial({
  onClose,
  onGenerated,
}: {
  onClose: () => void;
  onGenerated: (draft: Draft) => void;
}) {
  const [source, setSource] = useState<Source | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generate = () => {
    setError('');
    try {
      if (source === 'json') {
        const quiz = importQuiz(text);
        onGenerated({ id: null, title: quiz.title, questions: quiz.questions });
        return;
      }
      const questions = generateQuestions(text);
      if (!questions.length)
        throw new Error(
          'Non ho trovato frasi adatte. Prova con un testo più lungo, fatto di frasi complete.',
        );
      onGenerated({ id: null, title: title.trim() || 'Nuovo argomento', questions });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const choices = [
    { id: 'json' as const, icon: FileJson, label: 'Importa JSON', hint: 'Domande già pronte' },
    { id: 'pdf' as const, icon: FileText, label: 'Carica PDF', hint: 'Dal materiale didattico' },
    {
      id: 'text' as const,
      icon: ClipboardType,
      label: 'Incolla testo',
      hint: 'Da appunti o pagine',
    },
  ];
  return (
    <Modal title="Aggiungi materiale" onClose={onClose} wide>
      {!source ? (
        <div className="source-choices">
          {choices.map(({ id, icon: Icon, label, hint }) => (
            <button key={id} type="button" className="source-choice" onClick={() => setSource(id)}>
              <span className="settings-icon topic" aria-hidden="true">
                <Icon size={22} />
              </span>
              <strong>{label}</strong>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="source-panel">
          <button type="button" className="back-button" onClick={() => setSource(null)}>
            <ArrowLeft size={16} />
            Cambia tipo
          </button>
          {source !== 'json' && (
            <label>
              Nome dell’argomento
              <input
                value={title}
                maxLength={150}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Es. Le piante"
              />
            </label>
          )}
          {source === 'pdf' && (
            <label className="upload-zone">
              <Upload size={26} />
              <strong>{busy ? 'Estrazione in corso…' : 'Scegli un PDF con testo'}</strong>
              <span>Massimo 15 MB e 60 pagine · elaborato sul tuo dispositivo</span>
              <input
                aria-label="Carica PDF didattico"
                type="file"
                accept=".pdf,application/pdf"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  setError('');
                  try {
                    setText(await extractPdf(file));
                    if (!title) setTitle(file.name.replace(/\.pdf$/i, ''));
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setBusy(false);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          )}
          {source === 'json' && (
            <label className="upload-zone">
              <Upload size={26} />
              <strong>Scegli un file JSON</strong>
              <span>Formato SynapSport, versione 1</span>
              <input
                aria-label="Carica file JSON"
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setText(await file.text());
                  e.target.value = '';
                }}
              />
            </label>
          )}
          <label>
            {source === 'json'
              ? 'Oppure incolla il JSON'
              : source === 'pdf'
                ? 'Testo estratto'
                : 'Testo del materiale'}
            <textarea
              className="material-text"
              value={text}
              maxLength={source === 'json' ? 2_000_000 : 200_000}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                source === 'text' ? 'Incolla qui appunti, un paragrafo del libro…' : undefined
              }
            />
          </label>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            {source !== 'json' && (
              <button
                type="button"
                className="text-button"
                disabled={!text.trim()}
                onClick={() =>
                  downloadText('SynapSport-prompt-quiz.txt', createQuizPrompt(text.trim()))
                }
              >
                <Download size={15} />
                Scarica prompt per un’IA esterna
              </button>
            )}
            <button
              type="button"
              className="button primary generate"
              disabled={!text.trim() || busy}
              onClick={generate}
            >
              ✨ Genera
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function QuestionWizard({
  draft,
  onClose,
  onSave,
  onDelete,
}: {
  draft: Draft;
  onClose: () => void;
  onSave: (quiz: Quiz) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(draft.title);
  const [questions, setQuestions] = useState(draft.questions);
  const [index, setIndex] = useState(0);
  const q = questions[Math.min(index, questions.length - 1)];
  const last = index >= questions.length - 1;
  const change = (patch: Partial<Question>) =>
    setQuestions((all) => all.map((x, i) => (i === index ? { ...x, ...patch } : x)));
  const valid = (x: Question) => !!x.standard.text.trim() && !!x.explanation.trim();
  const accept = () => {
    // "Accetta e salva" è la revisione umana: tutte le domande viste diventano giocabili.
    onSave({
      id: draft.id ?? uid(),
      title: title.trim(),
      questions: questions.map((x) => ({
        ...x,
        standard: { text: x.standard.text.trim(), approved: true },
        simplified: x.simplified?.text.trim()
          ? { text: x.simplified.text.trim(), approved: true }
          : undefined,
        explanation: x.explanation.trim(),
      })),
    });
  };
  return (
    <Modal title={draft.id ? 'Modifica argomento' : 'Nuove domande'} onClose={onClose} wide>
      <div className="wizard">
        <label>
          Argomento
          <input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="wizard-progress" aria-live="polite">
          <strong>
            Domanda {index + 1} di {questions.length}
          </strong>
          <span className="wizard-dots" aria-hidden="true">
            {questions.map((x, i) => (
              <span key={x.id} className={i === index ? 'current' : i < index ? 'done' : ''} />
            ))}
          </span>
        </div>
        <label>
          Testo della domanda
          <textarea
            className="question-text"
            value={q.standard.text}
            maxLength={1500}
            onChange={(e) => change({ standard: { text: e.target.value, approved: false } })}
          />
        </label>
        <label>
          Con parole semplici (facoltativo)
          <input
            value={q.simplified?.text ?? ''}
            maxLength={1500}
            onChange={(e) => change({ simplified: { text: e.target.value, approved: false } })}
          />
        </label>
        <div className="answer-toggle" role="group" aria-label="Risposta corretta">
          <span>Risposta corretta</span>
          {[true, false].map((value) => (
            <button
              key={String(value)}
              type="button"
              className={`answer-option ${value ? 'true' : 'false'} ${q.correct === value ? 'selected' : ''}`}
              aria-pressed={q.correct === value}
              onClick={() => change({ correct: value })}
            >
              {value ? '✓ Vero' : '× Falso'}
            </button>
          ))}
        </div>
        <label>
          Spiegazione
          <textarea
            value={q.explanation}
            maxLength={3000}
            onChange={(e) => change({ explanation: e.target.value })}
          />
        </label>
        <div className="wizard-tools">
          {questions.length > 1 && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setQuestions((all) => all.filter((_, i) => i !== index));
                setIndex((i) => Math.max(0, Math.min(i, questions.length - 2)));
              }}
            >
              <X size={15} />
              Togli questa domanda
            </button>
          )}
          {onDelete && (
            <button type="button" className="text-button danger" onClick={onDelete}>
              <Trash2 size={15} />
              Elimina argomento
            </button>
          )}
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="button secondary"
            disabled={index === 0}
            onClick={() => setIndex((i) => i - 1)}
          >
            <ArrowLeft size={17} />
            Indietro
          </button>
          {last ? (
            <button
              type="button"
              className="button primary"
              disabled={!title.trim() || !questions.every(valid)}
              onClick={accept}
            >
              <Check size={17} />
              Accetta e salva
            </button>
          ) : (
            <button
              type="button"
              className="button primary"
              disabled={!valid(q)}
              onClick={() => setIndex((i) => i + 1)}
            >
              Avanti
              <ArrowRight size={17} />
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
