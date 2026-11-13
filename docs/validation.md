# Verifica della prima versione

## Aggiornamento arco e mani — 13 novembre 2026

Base verificata contro GitHub prima delle modifiche: `ba45a3a`. Build e preparazione dei due modelli locali con SHA-256 riuscite; **49 test unitari** superati. La verifica browser mirata copre la partita con pulsante, il tiro per mira stabile, il blocco senza persona e il nuovo arco. Il test dell’arco inietta campioni al contratto della camera: verifica il disegno nel canvas e un solo tiro dopo mano chiusa mantenuta e apertura; non sostituisce una prova con mani reali. Il modello Hand Landmarker viene caricato realmente nel browser, ma i suoi landmark di mani reali non sono validati da questo test. Rimane necessaria la verifica dal vivo su ThinkPad/Linux Mint/Chrome.

Verifiche eseguite nell’ambiente cloud il **9 novembre 2026**, con Node.js 24.22.1 e Chromium locale.

| Verifica                                   | Esito                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `npm ci --cache /tmp/synapsport-npm-cache` | Installazione da lockfile riuscita; asset locali e SHA-256 del modello verificati |
| `npm run build`                            | TypeScript e bundle di produzione riusciti                                        |
| `npm test`                                 | **23 test superati**, 6 file; nessun test saltato                                 |
| `npm run test:e2e`                         | **10 test superati**, nessun test saltato                                         |
| `npm run preview -- --port 4173`           | Bundle avviato e provato nel browser                                              |

## Copertura della logica

- Importazione JSON, errori, ID duplicati, approvazioni non fidate, revoca e fallback standard.
- Profili locali, cancellazione dei riferimenti, corruzione/quota della memoria, ripristino protetto della partita.
- Distribuzione equilibrata, riduzione di abbinamenti ripetuti, spostamenti senza duplicazione.
- Rotazione dei turni, parità delle opportunità tra squadre, punteggi, pareggi ed eventi duplicati.
- Blocchi in preparazione, pausa, passaggio e dati non affidabili.
- Calibrazione di piccoli movimenti, rimappatura, fusione video/IMU, freschezza e sincronizzazione.
- Gesto di tensione/rilascio e azzeramento al cambio fase o perdita tracking.
- Contratto bidirezionale del simulatore, stato, vibrazioni e pulizia delle sottoscrizioni.

## Percorsi browser

1. Partita di due squadre fino al pareggio, con passaggio protetto e recupero dei risultati dopo ricarica.
2. Disconnessione e riconnessione del simulatore, ricarica e guida: pausa con conservazione del punteggio e conferma obbligatoria.
3. Importazione JSON errata/corretta, approvazioni separate e loro revoca alla modifica.
4. Creazione del profilo, preferenze, raccolta della calibrazione, persistenza e cancellazione completa.
5. Estrazione di un PDF reale generato dal test e download esplicito del prompt.
6. Permesso webcam negato e passaggio ai controlli manuali.
7. Assenza di richieste esterne automatiche nel percorso e layout mobile senza overflow.
8. Analisi axe delle cinque schermate principali: nessuna violazione rilevata per i tag WCAG 2 A/AA e 2.1 AA nel loro stato iniziale.
9. Video di prova senza persona: avvio del vero modello/WASM locale, tracking assente e inizio turno bloccato; ritorno manuale disponibile.
10. Preferenze del giocatore attivo applicate: domanda semplificata senza etichetta sul campo, animazioni ridotte e tiro automatico per mira stabile.

Il bundle di produzione è stato inoltre usato per un tiro corretto con due squadre: nessun errore JavaScript e nessuna richiesta esterna osservata. Le cinque schermate sono state visitate a larghezza 390 px, senza scorrimento orizzontale. Sono state ispezionate schermate desktop e mobile.

## Verifica integrativa della postura

Con un video Y4M ottenuto dall’immagine di prova ufficiale `https://storage.googleapis.com/mediapipe-assets/pose.jpg`, FFmpeg e la sorgente video simulata di Chromium, la pipeline effettiva MediaPipe ha caricato gli asset locali e rilevato un corpo, mostrando **“Movimento rilevato”**. Il riconoscitore non è stato sostituito con un mock.

Questa è una verifica tecnica con un contenuto preregistrato: **non** dimostra precisione dei gesti con una webcam fisica, inclusività per tutte le ampiezze/posture o affidabilità in condizioni reali. Queste prove restano da eseguire con utenti reali. L’audit automatico non sostituisce prove di usabilità e tecnologie assistive.

Non verificati fisicamente: SynapBand/BLE, motore vibrante, batteria, montaggio, orologio del dispositivo e voci italiane del sistema. L’IMU e i comandi di vibrazione usati nei test sono simulati, come indicato nell’app. Nessun ambiente o sito è stato pubblicato durante questa implementazione.

## Restyling dai materiali visivi

Dopo l’applicazione dell’identità descritta in [visual-identity.md](visual-identity.md), sono stati rieseguiti con esito positivo la build e tutti i **10 test browser**, incluso l’audit di contrasto/accessibilità delle cinque schermate principali. Le anteprime desktop e mobile sono state controllate visivamente. Il font è servito localmente: il test di assenza di richieste esterne rimane superato.
