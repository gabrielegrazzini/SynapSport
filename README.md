# SynapSport

**Imparare in movimento. Insieme.**

Prima versione locale di una web app inclusiva: un quiz Vero/Falso diventa un tiro con l’arco, con punteggi di squadra e un ritmo personale. Si gioca subito senza webcam né hardware.

## Avvio

Requisiti: **Node.js 22.12+ (consigliato 24 LTS)**, npm e `curl`. Nessun server applicativo, database, account o chiave API.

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

## Una prima partita

1. **Prova come ospite** sul Campo di gioco per una partita dimostrativa di quattro domande. L’ospite è temporaneo: non viene aggiunto ai profili.
2. Premi **Sono pronto**. I movimenti durante preparazione e passaggio sono ignorati.
3. Usa **Mira VERO / Mira FALSO**, oppure muovi il mouse nel campo. Premi **Scocca la freccia**. Con il campo attivo sono disponibili frecce della tastiera e spazio. Su schermi touch usa i pulsanti.
4. Leggi il feedback e passa al turno successivo. Ogni risposta corretta assegna **10 punti alla squadra**, mai a una persona. Non conta la velocità.
5. Per giocare in gruppo, crea/modifica i profili, aggiungili a un gruppo e apri **Squadre e turni**. Seleziona i presenti, genera le squadre, eventualmente sposta i membri e scegli i turni per squadra. Le opportunità sono uguali tra squadre; i membri ruotano all’interno della propria.

I quattro profili iniziali sono esempi modificabili. Le domande dimostrative sono già approvate. Lo storico delle ultime 100 partite **completate** aiuta a ridurre gli abbinamenti ripetuti, senza garantire una composizione nuova se non è possibile.

## Webcam, movimento e simulazione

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

Funzionano: partita manuale completa, bersagli e animazione, quiz, revisione, PDF/prompt, profili/gruppi locali, squadre e turni, calibrazione, webcam con inferenza locale, fusione dimostrativa, riconoscimento base del gesto, pausa e ripresa. I test automatizzati coprono il flusso principale, i blocchi di sicurezza e i contratti.

**Da realizzare/verificare con l’hardware:** firmware XIAO, servizio BLE, UUID, notifiche IMU, orientamento inerziale, invio fisico di vibrazioni, riallineamento dell’orologio del dispositivo e calibrazione del montaggio. `BandTransport` è il punto di sostituzione; non è incluso un adattatore BLE reale e non viene mostrato un finto collegamento hardware.

**Da validare con persone reali:** riconoscimento di movimento in differenti illuminazioni, angoli, posture e ampiezze, soglie del gesto, precisione della fusione e accessibilità motoria. La verifica tecnica con video di prova non equivale a una prova dal vivo. Nessuna pretesa di validazione clinica.

Non inclusi: OCR, generazione AI automatica, risposta multipla, altri minigiochi, sincronizzazione cloud, autenticazione e ottimizzazione specifica smartphone/hardware mobile. La UI è responsive e ha controlli touch alternativi.

**Identità visiva:** lo stile riprende i mockup caricati di confezione, opuscolo e biglietto, insieme al contesto dei PDF `SynapSport_idee.pdf` e `SynapSport_AIoT.pdf`: blu notte, azzurro, giallo, verde e corallo, pannelli pastello e motivi agli angoli. Il logo è una ricostruzione SVG dai riferimenti visivi, sostituibile con il file vettoriale originale quando disponibile. Il font Nunito Sans è distribuito localmente con l’app. Palette, asset e criteri sono descritti in [docs/visual-identity.md](docs/visual-identity.md).
