# Contratti ed estensione

## Flusso di controllo

```text
CameraInput / riferimento manuale ─┐
                                 ├─ FusionEngine → FusedFrame → ReleaseGesture / dwell / pulsante
BandTransport → ImuSample ────────┘                                  │
                                                 mira + rilascio → archery.hitTest
                                                                    │
Question approvata + Profile → Match / transition ← risposta scelta ──┘
                                   │
                           punteggio della squadra
```

`App` è il composition root. Le schermate usano i moduli; i moduli di dominio non importano componenti UI. I campioni non vengono persistiti. Cambiare presentazione del campo non richiede cambiare squadre, turni o quiz.

## Sensori

`sensors/contracts.ts` definisce:

- `MotionInput`: ultimo campione e arresto. `MotionSample` contiene coordinate normalizzate, qualità, tensione del braccio e provenienza `camera` o `manual`.
- `BandTransport`: connessione, disconnessione, sottoscrizione IMU/stato, vibrazione e rilascio delle risorse. `simulated` è esplicito. `SynapBandSimulator` è l’unica implementazione attuale.
- `ImuSample`: timestamp locale monotono in ms, orientamento in gradi, accelerazione in m/s² e velocità angolare in gradi/s. Il simulatore include la gravità sull’asse z.
- `FusedFrame`: mira normalizzata filtrata, validità, motivo del blocco, tensione e intensità del movimento, con indicatori separati per origine del video e simulazione IMU.

### Aggiungere un SynapBand reale

1. Concordare un protocollo versionato e UUID con il firmware. Non inventare UUID e non dichiarare connesso un dispositivo senza lettura verificata.
2. Implementare `BandTransport` con Web Bluetooth in un browser supportato e contesto sicuro, attivato da un gesto esplicito dell’utente. Gestire `gattserverdisconnected`, unsubscribe e riconnessione. Non accoppiare nuovamente il dispositivo a ogni turno.
3. Decodificare/validare i pacchetti e convertire le unità; ricavare l’orientamento da accelerometro/giroscopio con un filtro dedicato. L’orientamento del simulatore non è una stima proveniente da un dispositivo reale.
4. Portare i timestamp del dispositivo sull’orologio monotono dell’host, stimando offset e deriva. **Non usare direttamente `Date.now()` o l’orologio di boot della scheda in `FusionEngine`.** Gestire reset e pacchetti fuori ordine.
5. Sostituire l’istanza nel composition hook, mantenere `simulated: false` e adattare le etichette della UI. Testare lo stesso contratto bidirezionale usato dal simulatore.
6. Validare con il dispositivo reale, includendo perdita pacchetti, latenza, disconnessioni e rimontaggio sul nuovo giocatore. Serve una calibrazione di orientamento/montaggio distinta dalla rimappatura motoria implementata ora.

Nessun cardiofrequenzimetro o NFC è previsto.

### Cambiare la fusione o i gesti

Sostituire `FusionEngine.update`, mantenendo il contratto normalizzato `FusedFrame`, e aggiornare i test di sincronizzazione/qualità. I limiti attuali sono 650 ms per il campione video/manuale, 250 ms per l’IMU e 250 ms di scarto tra le sorgenti. Il filtro si azzera in caso di perdita dati; una misura vecchia non rimane utilizzabile come se fosse corrente.

`ReleaseGesture` richiede superamento della soglia, mantenimento minimo e discesa sotto la soglia di rilascio; si azzera fuori dal turno o su frame invalido. L’intensità inerziale estrema scarta il gesto; non è una classificazione di sicurezza fisica. La modalità “mira stabile” è alternativa al gesto: richiede permanenza sullo stesso bersaglio senza grandi spostamenti. Il pulsante rimane sempre disponibile.

`calibrate` usa percentili 5–95 e rifiuta intervalli inferiori a 0,025 in entrambe le direzioni. `remap` applica intervallo personale e sensibilità. Non stima mobilità clinica né prescrive esercizi. Per una nuova modalità unidimensionale, cambiare il mapper e la sua UI senza toccare il gioco.

## Giochi e quiz

`games/archery.ts` riceve soltanto una posizione normalizzata e restituisce `true`, `false` o `null` (tiro fuori bersaglio). La geometria è indipendente dai sensori e dai testi. I punti sono assegnati da `turns/match.ts`, mai dal gioco.

Per aggiungere un gioco, implementare una geometria/rappresentazione che consumi `GameInput` e produca `GameResult`, poi registrare la relativa schermata nel composition root. Profili, generatore squadre, gestione contenuti e sorgenti sensore non vanno modificati. Per risposte diverse da Vero/Falso, estendere il contratto risposta con un discriminante e lo schema quiz, senza inserire logica del nuovo tipo nei sensori.

Il JSON pubblico ha una versione. `importQuiz` valida e azzera sempre le approvazioni. `playableQuestions` e `questionText` sono gli unici selettori autorizzati per l’uso in partita. La copia nel match mantiene stabile la revisione durante il gioco. Un futuro provider LLM può produrre lo **stesso JSON di importazione**, senza saltare validazione o revisione umana; non è implementato alcun client API.

## Squadre, turni e profili

`teams` prova 80 distribuzioni bilanciate e sceglie quella con costo minore rispetto agli abbinamenti recenti. Accetta un generatore casuale iniettato per i test. Lo spostamento manuale può creare una squadra vuota: il pulsante di avvio viene disabilitato fino alla correzione.

`createTurns` alterna squadre e ruota i relativi membri. Il totale deve essere un multiplo del numero di squadre. Con dimensioni diverse, la rotazione resta equa **all’interno** della squadra; i componenti della squadra più piccola avranno necessariamente più turni individuali. Il punteggio rimane soltanto di squadra.

`transition` è una funzione pura con fasi `preparation → playing → feedback → preparation/finished`, più `paused`. Nessun evento di tiro è valido fuori da `playing` o senza il flag di sicurezza corrente. `App` ricontrolla sensori e calibrazione al confine dell’azione. Il caricamento di un match attivo lo trasforma in `paused`.

`MatchRules` rende sostituibile la regola dei punti. Per cambiare la turnazione, sostituire `createTurns`; non modificare `archery.ts`. I profili contengono preferenze e bisogni, senza campi diagnostici. Aggiungere un’impostazione richiede aggiornare tipo, default, schema di persistenza e relativo controllo UI, senza introdurla nei moduli non interessati. Per modifiche incompatibili dei dati locali, aggiungere una migrazione esplicita dalla versione precedente.

## Limiti di persistenza e sicurezza operativa

Non c’è autenticazione: i pulsanti di amministrazione sono per un facilitatore locale e non proteggono i dati da altri utilizzatori del browser. `localStorage` è locale, non cifrato e soggetto a quota/cancellazione. Un errore di caricamento mostra una demo in memoria senza sovrascrivere il contenuto non valido; per ripartire si usa il ripristino esplicito. I campioni dei sensori e il video non vi entrano mai.

Nessuna riconnessione riavvia automaticamente il tiro. Un cambio profilo, sorgente, schermata o calibrazione azzera il riconoscitore e sospende il turno quando necessario. Il focus viene portato sul nome del nuovo giocatore per evitare di ereditare il pulsante di conferma del turno successivo.
