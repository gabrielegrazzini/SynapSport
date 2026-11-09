import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileText,
  Pencil,
  Upload,
} from 'lucide-react';
import type { LocalData, Question, Quiz } from '../core/types';
import {
  createQuizPrompt,
  editQuestion,
  importQuiz,
  playableQuestions,
  quizExample,
} from '../modules/quiz/quiz';
import { extractPdf } from '../modules/quiz/pdf';
import type { UpdateData } from './ProfilesPage';
import { downloadText, PageHeading, Tag } from './shared';

export function QuizPage({ data, update }: { data: LocalData; update: UpdateData }) {
  const [tab, setTab] = useState<'review' | 'materials' | 'import'>('review');
  const [quizId, setQuizId] = useState(data.quizzes[0]?.id ?? '');
  const [index, setIndex] = useState(0);
  const [material, setMaterial] = useState('');
  const [pdfName, setPdfName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [json, setJson] = useState('');
  const [notice, setNotice] = useState('');
  const quiz = data.quizzes.find((q) => q.id === quizId);
  const question = quiz?.questions[index];
  const doImport = (text: string) => {
    try {
      const imported = importQuiz(text);
      update((d) => ({ ...d, quizzes: [...d.quizzes, imported] }));
      setQuizId(imported.id);
      setIndex(0);
      setTab('review');
      setError('');
      setJson('');
      setNotice(
        `${imported.questions.length} domande importate. Revisiona e approva ciascuna versione prima di giocare.`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const changeQuestion = (patch: Partial<Question>) => {
    if (!question || !quiz) return;
    const changed = editQuestion(question, patch);
    update((d) => ({
      ...d,
      quizzes: d.quizzes.map((q) =>
        q.id === quiz.id
          ? { ...q, questions: q.questions.map((old, i) => (i === index ? changed : old)) }
          : q,
      ),
    }));
  };
  return (
    <>
      <PageHeading eyebrow="DAI MATERIALI ALLE SCOPERTE" title="Una domanda, tante possibilità.">
        Prepara, rivedi e approva. Il contenuto resta nelle tue mani.
      </PageHeading>
      <div className="tabs" role="tablist" aria-label="Gestione quiz">
        {(
          [
            ['review', 'Revisione quiz', Pencil],
            ['materials', 'PDF e prompt', FileText],
            ['import', 'Importa JSON', FileJson],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
              setError('');
            }}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <pre className="inline-error error-box" role="alert">
          {error}
        </pre>
      )}
      {tab === 'review' && (
        <section className="card quiz-review">
          <div className="review-toolbar">
            <label>
              Quiz da rivedere
              <select
                value={quizId}
                onChange={(e) => {
                  setQuizId(e.target.value);
                  setIndex(0);
                }}
              >
                {data.quizzes.map((q) => (
                  <option value={q.id} key={q.id}>
                    {q.title}
                  </option>
                ))}
              </select>
            </label>
            <Tag>{quiz ? playableQuestions(quiz).length : 0} domande giocabili</Tag>
            {quiz && (
              <button className="button small secondary" onClick={() => exportQuiz(quiz)}>
                <Download size={15} />
                Esporta JSON
              </button>
            )}
          </div>
          {question && (
            <>
              <div className="question-pagination">
                <span>
                  Domanda <strong>{index + 1}</strong> di {quiz!.questions.length}
                </span>
                <div>
                  <button
                    className="icon-button"
                    aria-label="Domanda precedente"
                    disabled={index === 0}
                    onClick={() => setIndex((n) => n - 1)}
                  >
                    <ChevronLeft size={19} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Domanda successiva"
                    disabled={index === quiz!.questions.length - 1}
                    onClick={() => setIndex((n) => n + 1)}
                  >
                    <ChevronRight size={19} />
                  </button>
                </div>
              </div>
              <div className="question-versions">
                <VersionEditor
                  title="Versione standard"
                  version={question.standard}
                  required
                  onEdit={(text) => changeQuestion({ standard: { text, approved: false } })}
                  onApprove={() =>
                    changeQuestion({
                      standard: { ...question.standard, approved: !question.standard.approved },
                    })
                  }
                />
                <VersionEditor
                  title="Versione semplificata"
                  version={question.simplified}
                  onEdit={(text) =>
                    changeQuestion({
                      simplified: text.trim() ? { text, approved: false } : undefined,
                    })
                  }
                  onApprove={() =>
                    question.simplified &&
                    changeQuestion({
                      simplified: {
                        ...question.simplified,
                        approved: !question.simplified.approved,
                      },
                    })
                  }
                />
              </div>
              <div className="answer-editor">
                <label>
                  Risposta corretta
                  <select
                    value={String(question.correct)}
                    onChange={(e) => changeQuestion({ correct: e.target.value === 'true' })}
                  >
                    <option value="true">VERO</option>
                    <option value="false">FALSO</option>
                  </select>
                </label>
                <label>
                  Spiegazione
                  <textarea
                    value={question.explanation}
                    maxLength={3000}
                    onChange={(e) => changeQuestion({ explanation: e.target.value })}
                  />
                </label>
              </div>
              <p className="soft-note">
                La versione standard deve essere approvata. La semplificata viene usata soltanto se
                presente e approvata. Una modifica al testo richiede una nuova approvazione;
                cambiare risposta o spiegazione le revoca entrambe.
              </p>
            </>
          )}
        </section>
      )}
      {tab === 'materials' && (
        <div className="materials-layout">
          <section className="card material-card">
            <span className="step-label">01 · IL MATERIALE</span>
            <h2>Partiamo da un PDF.</h2>
            <p>Estrai il testo sul tuo dispositivo. Nessun caricamento su servizi esterni.</p>
            <label className="upload-zone">
              <Upload size={28} />
              <strong>
                {busy ? 'Estrazione in corso…' : pdfName || 'Scegli un PDF didattico'}
              </strong>
              <span>PDF con testo · massimo 15 MB e 60 pagine</span>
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
                    setMaterial(await extractPdf(file));
                    setPdfName(file.name);
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setBusy(false);
                    e.target.value = '';
                  }
                }}
              />
            </label>
            <label>
              Testo estratto o incollato
              <textarea
                className="material-text"
                maxLength={200000}
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="Puoi anche incollare qui il materiale didattico…"
              />
            </label>
            <small className="muted">
              {material.length.toLocaleString('it')} caratteri · scansioni e OCR non supportati
            </small>
          </section>
          <section className="card prompt-card">
            <span className="step-label">02 · IL PROMPT</span>
            <h2>Un ponte verso le domande.</h2>
            <ol className="steps-list">
              <li>Scarica il prompt con il materiale e lo schema JSON.</li>
              <li>
                Leggi il materiale prima di condividerlo e invialo manualmente al servizio che
                scegli, ad esempio ChatGPT o Claude.
              </li>
              <li>Importa il JSON ottenuto nella scheda “Importa JSON”.</li>
              <li>Rivedi e approva ogni versione prima di giocare.</li>
            </ol>
            <p className="soft-note">
              SynapSport non chiama modelli AI e non invia automaticamente i tuoi documenti. Il
              prompt richiede frasi standard e semplificate con lo stesso significato.
            </p>
            <button
              className="button primary full"
              disabled={!material.trim() || busy}
              onClick={() => downloadText('SynapSport-prompt-quiz.txt', createQuizPrompt(material))}
            >
              <Download size={17} />
              Scarica prompt
            </button>
          </section>
        </div>
      )}
      {tab === 'import' && (
        <section className="card import-card">
          <span className="step-label">IL PROSSIMO PASSO</span>
          <h2>Porta qui le tue domande.</h2>
          <p>
            JSON versione 1, domande Vero/Falso. Le approvazioni eventualmente presenti nel file
            vengono ignorate.
          </p>
          <div className="import-actions">
            <label className="button secondary">
              <Upload size={17} />
              Scegli file JSON
              <input
                className="file-input"
                aria-label="Carica quiz JSON"
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 2_000_000) {
                    setError('Il file supera 2 MB.');
                    return;
                  }
                  try {
                    doImport(await file.text());
                  } catch {
                    setError('Impossibile leggere il file.');
                  }
                  e.target.value = '';
                }}
              />
            </label>
            <button
              className="text-button"
              onClick={() =>
                downloadText(
                  'SynapSport-esempio.json',
                  JSON.stringify(quizExample, null, 2),
                  'application/json',
                )
              }
            >
              <Download size={16} />
              Scarica esempio
            </button>
          </div>
          <label>
            Oppure incolla il JSON
            <textarea
              className="json-input"
              value={json}
              onChange={(e) => setJson(e.target.value)}
              maxLength={2000000}
              placeholder={JSON.stringify(quizExample, null, 2)}
              spellCheck={false}
            />
          </label>
          <button className="button primary" disabled={!json.trim()} onClick={() => doImport(json)}>
            <Check size={17} />
            Valida e importa
          </button>
        </section>
      )}
    </>
  );
}
function VersionEditor({
  title,
  version,
  required = false,
  onEdit,
  onApprove,
}: {
  title: string;
  version?: { text: string; approved: boolean };
  required?: boolean;
  onEdit: (text: string) => void;
  onApprove: () => void;
}) {
  return (
    <div className={`version-editor ${version?.approved ? 'approved' : ''}`}>
      <div className="version-heading">
        <h3>{title}</h3>
        <Tag tone={version?.approved ? 'green' : 'amber'}>
          {version?.approved ? 'Approvata' : required ? 'Da approvare' : 'Facoltativa'}
        </Tag>
      </div>
      <label className="sr-only" htmlFor={required ? 'standard-text' : 'simple-text'}>
        {title}
      </label>
      <textarea
        id={required ? 'standard-text' : 'simple-text'}
        maxLength={1500}
        value={version?.text ?? ''}
        onChange={(e) => onEdit(e.target.value)}
        placeholder={
          required ? 'Scrivi la domanda…' : 'Una frase breve, parole comuni, stesso significato…'
        }
      />
      <button
        className={`button small ${version?.approved ? 'secondary' : 'primary'}`}
        onClick={onApprove}
        disabled={!version?.text.trim()}
      >
        <Check size={15} />
        {version?.approved
          ? `Revoca ${required ? 'standard' : 'semplificata'}`
          : `Approva ${required ? 'standard' : 'semplificata'}`}
      </button>
    </div>
  );
}
function exportQuiz(quiz: Quiz) {
  downloadText(
    'SynapSport-quiz.json',
    JSON.stringify({ version: 1, title: quiz.title, questions: quiz.questions }, null, 2),
    'application/json',
  );
}
