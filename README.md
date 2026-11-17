# SynapSport

Questo progetto è distribuito sotto licenza **GNU General Public License v3.0 (GPL-3.0-only)**. Consulta [LICENSE](LICENSE) per il testo completo.

**Imparare in movimento. Insieme.**

Prima versione locale di una web app inclusiva: un quiz Vero/Falso diventa un tiro con l’arco, con punteggi di squadra e un ritmo personale. Si gioca subito senza webcam né hardware.

## Avvio

Requisiti: **Node.js 22.12+ (consigliato 24 LTS)**, npm e `curl`. Nessun server applicativo, database, account o chiave API.

### Avvio rapido sul proprio computer

1. Installa Node.js 22.12 o successivo da nodejs.org (con npm incluso).
2. Apri il Terminale nella cartella del progetto (per esempio `cd ~/Desktop/SynapSport`).
3. Installa le dipendenze, solo la prima volta o dopo una modifica a `package.json`:
   ```sh
   npm install
   ```
4. Avvia l’app:
   ```sh
   npm run dev
   ```
5. Apri nel browser l’indirizzo che compare nel Terminale, di solito **http://localhost:5173**. Le modifiche ai file si vedono subito; per fermare il server premi Ctrl+C.

Nell’ambiente cloud gli stessi passaggi sono:

```sh
cd /workspace/SynapSport
npm ci --cache /tmp/synapsport-npm-cache
npm run dev
```

Sul proprio PC basta eseguire i comandi nella cartella clonata; `--cache` è facoltativo. Aprire l’indirizzo indicato da Vite nel browser del PC. La webcam richiede **localhost o HTTPS**; un semplice indirizzo HTTP di rete non basta. Chromium/Chrome sono i browser di riferimento; il controllo manuale funziona anche senza le API della webcam.

`npm ci` prepara automaticamente WASM MediaPipe e il modello Pose Landmarker Lite **all’interno dell’app**. Il modello proviene dall’URL ufficiale Google, versione 1, verificato con SHA-256 in `scripts/pose-model.sha256`. Connessioni di installazione: `registry.npmjs.org` e `storage.googleapis.com`. Non disabilitare TLS o modificare il pin per aggirare un errore. Asset generati, `node_modules` e `dist` sono ignorati da Git; `npm run assets` li prepara nuovamente. Se non sono già presenti, serve la rete durante l’installazione, non durante l’uso dell’app.

```sh
npm test           # logica e contratti, Vitest
npm run test:e2e   # percorsi nel browser, Playwright
npm run build     # TypeScript rigoroso e bundle di produzione
npm run preview   # serve il bundle già generato
```

I test browser usano `/usr/bin/chromium` nell’ambiente cloud. Su un altro PC impostare `CHROMIUM_PATH` al percorso del browser, oppure installare Chromium con Playwright e adattare `playwright.config.ts`. Non sono richiesti dispositivi reali per i test ordinari.

Risultati e limiti delle prove eseguite: [docs/validation.md](docs/validation.md).

## Pubblicazione su Cloudflare Workers

Il repository include `wrangler.jsonc` con nome `synapsport`, data di compatibilità e cartella degli asset `dist`. In Workers Builds, usa `npm run build` come comando di build e `npx wrangler deploy` come comando di deploy. Per le versioni di anteprima usa `npx wrangler versions upload`. Anche i comandi già configurati con `--assets=./dist` sono compatibili. Seleziona `main` come branch di produzione e Node.js 24 per la build.

Ogni push sul branch collegato avvia il deploy automatico quando l’integrazione GitHub è abilitata. Le credenziali sono gestite da Cloudflare: non inserirle nel repository.

## Struttura dell’app

Il menu laterale ha tre voci:

- **Home**: “Siete pronti a giocare?” con **Avvia una partita**, le scorciatoie a Materiali, Profili e Dispositivo e “Riprendi da dove eri rimasto”. L’illustrazione si carica da `public/brand/bambino.png` (PNG con sfondo trasparente); se il file manca il riquadro resta senza immagine.
- **Impostazioni**: una sola pagina con le sezioni una sotto l’altra. **Profili**: ogni persona è un cerchio del suo colore (sette colori dell’arcobaleno) con il nome; un clic apre la personalizzazione (preferenze, giochi permessi, calibrazione, eliminazione). **Sensori e dispositivi**: webcam e SynapBand simulato. In fondo, **Cancella tutti i dati locali**. I gruppi non si usano più.
- **Quiz e materiali → Materiali**: l’elenco degli argomenti e il pulsante **Aggiungi**. Si sceglie **Importa JSON**, **Carica PDF** o **Incolla testo** e si preme **✨ Genera**; le domande si rivedono **una alla volta** (testo, versione semplice facoltativa, Vero/Falso, spiegazione) con Indietro e Avanti, e l’ultimo passo è **Accetta e salva**. Toccando un argomento lo si riapre o lo si elimina. “✨ Genera” da PDF e testo usa un **generatore locale semplice** (`src/modules/quiz/generate.ts`): trasforma le frasi del materiale in domande Vero/Falso, senza servizi esterni. Resta disponibile “Scarica prompt per un’IA esterna”.
- **Gioca**: si separa dal resto. Il menu sparisce e restano solo i pulsanti **Home**, **Pausa** e **Riavvia** in alto.

## Una partita

1. **Gioca → Chi gioca oggi?** Tocca i riquadri delle persone presenti, una a una. Per una prova senza profili ci sono **Prova come ospite** e **Prova la corsa**.
2. **Le squadre** sono sempre casuali e vengono solo presentate: una squadra per una persona, due fino a otto persone, tre oltre.
3. **Argomento e turni**: scegli il quiz e i turni per squadra, poi **Inizia partita**. Parte il conto alla rovescia 3, 2, 1 e viene annunciato il primo gioco.
4. A ogni turno il **gioco è scelto a caso** tra quelli permessi nel profilo di chi gioca (Profili → I giochi). Chi può fare un solo gioco riceve sempre quello.
5. Durante la partita si vede **solo il gioco**. Al cambio di turno compare **“Alza la mano se sei pronto”**: con la webcam basta alzare la mano per 1,2 secondi, altrimenti c’è il pulsante **Sono pronto**. I movimenti durante il passaggio sono ignorati.
6. Ogni risposta corretta assegna **10 punti alla squadra**, mai a una persona. I **punteggi si vedono solo alla fine**.
7. **Pausa** sospende il turno; **Riavvia** ricomincia con le stesse squadre e domande, punti a zero; **Home** sospende la partita e torna al menu. Dopo una ricarica la partita si riprende da Gioca con **Riprendi la partita**.

Webcam, calibrazione e SynapBand si preparano prima, in Impostazioni: durante la partita la webcam lavora senza mostrare l’anteprima.

## Corsa al bivio

Un secondo minigioco in stile arcade con le stesse domande approvate. Il corridore avanza verso una porta divisa in **VERO** (corsia sinistra) e **FALSO** (corsia destra). Si cambia corsia spostando il polso a sinistra o a destra (webcam), con frecce/mouse o con i pulsanti **Corsia VERO / Corsia FALSO**. Vale la corsia in cui ci si trova quando il corridore arriva al bivio.

- **Tempo per scegliere**: per ogni porta il corridore impiega i secondi indicati nel profilo (“Corsa al bivio: secondi per arrivare alla porta”, 3–30, predefinito 6; i profili salvati con il vecchio valore di 12 passano a 6). Se al bivio non è stata scelta una corsia, il corridore si ferma e aspetta: non esiste una risposta automatica per tempo scaduto. Il timer della domanda del tiro con l’arco non si applica.
- **Regola**: ogni porta giusta vale 10 punti **alla squadra** e la corsa continua con una nuova domanda. Alla prima porta sbagliata la corsa finisce e tocca al giocatore successivo. Una corsa termina anche al **traguardo** (massimo 10 porte, o il numero di domande del quiz se minore), così nessuno resta in campo all’infinito e nessuna domanda si ripete nella stessa corsa.
- Il numero scelto in “Turni per squadra” diventa il numero di **corse** per squadra: le opportunità restano uguali tra squadre.
- Pause, disconnessioni, cambio di sorgente e ricarica della pagina fermano la porta dove si trova. Con “Animazioni ridotte” lo scenario non scorre e la porta avanza a scatti.
- **Grafica 3D** (Three.js, WebGL): pista con camera alle spalle del corridore, alberi low-poly, bandierine, porta con cartelli VERO/FALSO, coriandoli alla porta superata, inciampo quando si sbaglia ed esultanza al traguardo. Il corridore è costruito nel codice con forme semplici e indossa il colore del profilo. Three.js viene caricato solo quando si gioca alla corsa.
- Con **“Animazioni ridotte”**, se il browser non supporta WebGL o se il contesto grafico si interrompe, la corsa usa il campo vettoriale 2.5D, con le stesse regole e gli stessi controlli. Il campo 2.5D compare anche per un istante durante il caricamento del 3D.
- La domanda è mostrata in un riquadro in alto sulla pista, con lettura vocale e contatore delle porte.

I quattro profili iniziali sono esempi modificabili. Le domande dimostrative sono già approvate. Lo storico delle ultime 100 partite **completate** aiuta a ridurre gli abbinamenti ripetuti, senza garantire una composizione nuova se non è possibile.

## Webcam: come farla funzionare

1. Usa **Chrome** (o Edge) e apri l’app da **http://localhost:5173**: la webcam funziona solo su localhost o HTTPS.
2. In **Impostazioni → Sensori e dispositivi → Fotocamera**, premi **Attiva webcam** e consenti l’accesso per provare l’inquadratura. Per usarla in partita, apri il profilo in Impostazioni e attiva **Usa la webcam**: nel turno di quella persona apparirà anche l’anteprima video.
3. Mettiti a **1–2 metri**, con spalla, gomito e polso del braccio scelto nel profilo ben inquadrati e con buona luce davanti (non in controluce). Il riquadro dice “Ti vedo” quando il tracciamento è valido.
4. Se il browser aveva negato il permesso: icona della videocamera nella barra degli indirizzi → Consenti → ricarica la pagina. Su Mac controlla anche Impostazioni di Sistema → Privacy e sicurezza → Fotocamera → Chrome.

## Webcam, movimento e simulazione

### Tiro con arco tra le mani

Nel tiro con l’arco, attiva la webcam e scegli **Modalità di tiro → Arco: apri la mano dietro**. Il braccio scelto nel profilo regge l’arco e controlla la mira; l’altra mano tende la corda. Inquadra busto e **entrambe le mani**, con le dita della mano che tira visibili alla camera (posizione di tre quarti, evitando di nasconderla dietro il corpo).

Il riquadro video disegna arco, corda e freccia sulle mani. Separa le mani quanto ti è comodo, tieni chiusa la mano di trazione per il tempo di mantenimento del profilo (400 ms di base), quindi aprila. L’apertura deve restare riconoscibile per almeno 100 ms. Non si tira semplicemente mostrando un palmo aperto o facendo sparire la mano. La distanza di tensione è normalizzata rispetto alle spalle; soglia e mantenimento si regolano nel profilo. Si tratta di un riconoscimento da immagine 2D, non di una simulazione fisica dell’arco né di una misura della profondità.

**Il pulsante “Scocca la freccia” resta sempre disponibile.** Come alternativa senza mouse e tastiera, scegli **Mira stabile: tiro automatico**: con la webcam mantieni il mirino sul bersaglio per il tempo configurato (1,8 s di base). Non serve aprire la mano e basta un braccio. La vecchia flessione del braccio resta una modalità separata. La scelta rapida vale per la sessione del giocatore; la preferenza abituale si salva nel profilo. I profili esistenti mantengono la modalità precedentemente salvata.

Il riconoscimento delle dita usa Hand Landmarker in locale, caricato solo quando serve il tiro con l’arco. Il relativo modello viene preparato all’installazione con verifica SHA-256. Se le mani non sono visibili, i dati sono vecchi o il modello non è disponibile, il rilascio con le dita è disarmato; pulsante e mira stabile restano alternative. Preparazione, pausa e cambio giocatore azzerano il gesto. Accuratezza e comfort vanno ancora verificati dal vivo con persone reali, soprattutto su Linux Mint/Chrome e con mani parzialmente nascoste.

- **Attiva webcam** richiede il permesso e avvia analisi della postura nel browser con MediaPipe. Nessun video viene registrato o trasmesso. Il riconoscimento usa spalla, gomito e polso del braccio scelto: non richiede gambe inquadrate e funziona come controllo del busto anche da seduti. L’opzione “gioco da seduti” documenta la preferenza: l’algoritmo usa il solo braccio in entrambi i casi.
- La posizione specchiata del polso controlla la mira; la flessione/estensione del braccio controlla il gesto di tensione e rilascio. La soglia e la durata minima sono personali. È un primo riconoscitore sperimentale, non una classificazione affidabile di tutti i gesti possibili.
- **SynapBand è esclusivamente simulato**. Genera orientamento, accelerazioni e velocità angolari a circa 30 Hz; segue la sorgente di movimento con offset modificabili in Sensori. Non è una misura indipendente del braccio. La vibrazione è un indicatore grafico del comando, non un motore fisico né la vibrazione del telefono.
- La fusione viene eseguita continuamente: 80% posizione video/manuale e 20% orientamento IMU, rimappati e filtrati. Il giroscopio adatta il filtro e gli impulsi di accelerazione contribuiscono al controllo dei movimenti estremi del riconoscitore. Non si tratta di un algoritmo di fusione inerziale clinicamente validato.
- Campioni assenti, incerti, non finiti, vecchi o fuori sincronia bloccano il tiro e sospendono il turno. Disconnessione simulata, cambio sorgente, uscita dal campo e ritorno dopo una ricarica richiedono conferma per riprendere. Punteggi e domanda restano conservati.
- Un solo simulatore rimane connesso tra i giocatori. Il passaggio è una fase di preparazione protetta. Puoi ricalibrare prima di confermare; con la webcam è disponibile una conferma alternativa tramite mano alzata mantenuta, attivata esplicitamente.

La calibrazione raccoglie cinque secondi di movimento comodo, elimina gli estremi isolati e rimappa anche un intervallo piccolo su tutto il campo. Non serve tendere il braccio al massimo. Se il campione è troppo piccolo o incerto, la configurazione precedente rimane invariata. Senza webcam si può provare la calibrazione muovendo il cursore nell’area dedicata.

Sono sempre disponibili rilascio tramite pulsante e, dalle preferenze, rilascio per mira stabile o gesto. Timer, voce locale, suoni e animazioni sono configurabili per ciascun profilo. La voce richiede una voce **italiana locale** installata nel sistema: non si passa automaticamente a servizi vocali remoti. Le preferenze del profilo di turno vengono applicate prima della conferma. Il browser rispetta anche `prefers-reduced-motion`.

## PDF e quiz

1. In **Quiz e materiali → PDF e prompt**, carica un PDF con testo (max 15 MB, 60 pagine) oppure incolla il materiale. L’estrazione usa PDF.js in locale; scansioni, OCR e PDF protetti non leggibili non sono supportati.
2. Scarica il prompt e controlla il contenuto prima di condividerlo manualmente con un servizio a tua scelta. **Non ci sono chiamate automatiche a LLM.**
3. Importa il JSON da file o testo. Il formato è documentato sotto e scaricabile dall’interfaccia. Gli errori indicano il campo da correggere. Gli ID duplicati, i booleani scritti come stringhe e i tipi diversi da `true_false` sono rifiutati.
4. Rivedi le versioni affiancate e approvale separatamente. **Le approvazioni nei file importati vengono sempre azzerate.** La standard deve essere approvata prima dell’uso. La semplificata è utilizzata soltanto se richiesta dal profilo, presente e approvata; altrimenti si usa la standard. Il campo di gioco non mostra quale versione è stata scelta; il punteggio è identico.
5. Cambiare il testo revoca l’approvazione della versione modificata; cambiare risposta o spiegazione revoca entrambe. Una partita già iniziata conserva una copia delle domande approvate all’avvio, per non alterare i contenuti a metà turno.

```json
{
  "version": 1,
  "title": "Le piante",
  "questions": [
    {
      "id": "q1",
      "type": "true_false",
      "standard": { "text": "Le piante usano la luce del Sole per produrre nutrimento." },
      "simplified": { "text": "Le piante usano la luce del Sole per nutrirsi." },
      "correct": true,
      "explanation": "Questo processo si chiama fotosintesi."
    }
  ]
}
```

`simplified` è facoltativo. Massimo 200 domande / 2 MB per importazione. Approvare implica controllare anche l’equivalenza delle due formulazioni: non viene dedotta automaticamente.

## Architettura

**React + TypeScript + Vite**: UI responsive, contratti espliciti, build semplice e nessuna infrastruttura remota. **Zod** valida importazioni e salvataggi. **MediaPipe** e **PDF.js** eseguono i rispettivi compiti localmente, caricati solo quando servono. Vitest verifica le funzioni di dominio; Playwright verifica i flussi completi. Non c’è uno stato globale esterno aggiuntivo: `App` compone i moduli, mentre la logica di dominio rimane indipendente da React.

```text
src/
  core/                 tipi condivisi, persistenza versionata
  modules/
    profiles/           preferenze standard e cancellazione completa
    teams/              generazione, storico abbinamenti, spostamenti
    turns/              macchina a stati, rotazione, regole e punteggi
    games/archery.ts    bersagli e geometria; nessuna dipendenza da quiz/sensori
    games/runner.ts     corsie, tempo al bivio e prospettiva della corsa
    quiz/               schema, approvazioni, prompt, estrazione PDF
    sensors/            contratti, simulatore, acquisizione webcam, hook di composizione
    gestures/           calibrazione, filtro/fusione e riconoscitore di rilascio
  ui/                   schermate e componenti accessibili
```

Vedi [docs/architecture.md](docs/architecture.md) per i contratti e le istruzioni di estensione. Il repository va usato direttamente: ogni task cloud ha già un ambiente isolato e non serve creare worktree aggiuntivi.

## Dati e affidabilità

Profili, gruppi, quiz, calibrazioni, storico e partita corrente sono in `localStorage`, chiave `synapsport.local.v1`. Le ultime impostazioni dell’ospite sono temporanee. Video e campioni sensore rimangono soltanto in memoria. Il testo estratto dal PDF non viene salvato tra ricariche; il prompt viene salvato solo con download esplicito. Nessuna telemetria, pubblicità, CDN runtime o account.

La memoria è **locale a browser, origine e dispositivo**: un altro utente dello stesso browser può leggerla. Non è un sistema multiutente con autenticazione o cifratura. L’“amministratore” è il facilitatore nell’interfaccia locale, non un ruolo di sicurezza. Eliminare un profilo rimuove i riferimenti nei gruppi e nello storico e annulla l’eventuale partita che lo contiene. “Cancella tutti i dati locali” ripristina la demo. Un errore di memoria viene segnalato; dati corrotti non vengono sovrascritti automaticamente.

## Stato reale e limiti

Funzionano: partita manuale completa, bersagli e animazione, corsa al bivio, quiz, revisione, PDF/prompt, profili/gruppi locali, procedura guidata di Gioca con squadre casuali e gioco casuale per turno, calibrazione, webcam con inferenza locale, fusione dimostrativa, riconoscimento base del gesto, pausa e ripresa. I test automatizzati coprono il flusso principale, i blocchi di sicurezza e i contratti.

**Da realizzare/verificare con l’hardware:** firmware XIAO, servizio BLE, UUID, notifiche IMU, orientamento inerziale, invio fisico di vibrazioni, riallineamento dell’orologio del dispositivo e calibrazione del montaggio. `BandTransport` è il punto di sostituzione; non è incluso un adattatore BLE reale e non viene mostrato un finto collegamento hardware.

**Da validare con persone reali:** riconoscimento di movimento in differenti illuminazioni, angoli, posture e ampiezze, soglie del gesto, precisione della fusione e accessibilità motoria. La verifica tecnica con video di prova non equivale a una prova dal vivo. Nessuna pretesa di validazione clinica.

Non inclusi: OCR, generazione AI automatica, risposta multipla, ulteriori minigiochi oltre a tiro con l’arco e corsa al bivio, sincronizzazione cloud, autenticazione e ottimizzazione specifica smartphone/hardware mobile. La UI è responsive e ha controlli touch alternativi.

**Font:** Nunito Sans **Black** (900) per i titoli e **SemiBold** (600) per il testo, serviti in locale da `@fontsource/nunito-sans`. Per usare il Nunito “classico” al posto del Nunito Sans: `npm install @fontsource/nunito` e cambiare gli import in `src/main.tsx` e il nome del font in `src/play.css`.

**Identità visiva:** lo stile riprende i mockup caricati di confezione, opuscolo e biglietto, insieme al contesto dei PDF `SynapSport_idee.pdf` e `SynapSport_AIoT.pdf`: blu notte, azzurro, giallo, verde e corallo, pannelli pastello e motivi agli angoli. Il logo è una ricostruzione SVG dai riferimenti visivi, sostituibile con il file vettoriale originale quando disponibile. Il font Nunito Sans è distribuito localmente con l’app. Palette, asset e criteri sono descritti in [docs/visual-identity.md](docs/visual-identity.md).
