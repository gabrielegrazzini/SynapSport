<p align="center">
  <img src="public/brand/synapsport-mark.svg" width="72" height="75" alt="">
</p>

<h1 align="center">SynapSport</h1>

<p align="center"><strong>Imparare in movimento. Insieme.</strong></p>

<p align="center">Samsung Innovation Campus · Gruppo 6</p>

<p align="center">
  <a href="#prova-la-demo">Prova la demo</a> ·
  <a href="#quiz-e-materiali">Quiz e materiali</a> ·
  <a href="#astroquest">AstroQuest</a> ·
  <a href="#sviluppo">Sviluppo</a>
</p>

---

SynapSport è un progetto di apprendimento attivo per bambini e ragazzi dai 6 ai 14 anni. L’obiettivo è far ripassare la classe giocando insieme, anche da seduti, con controlli che si adattano ai movimenti di ciascuno.

## Prova la demo

Servono **Node.js 22.12 o successivo** (consigliato **24 LTS**), npm e `curl`. Esegui questi comandi dalla cartella del progetto.

```sh
npm ci
npm run dev
```

Apri l’indirizzo indicato da Vite. Sulla porta predefinita trovi la [Home](http://localhost:5173) e la [Mappa dei movimenti](http://localhost:5173/#movimento).

| Nell’app                | Cosa puoi provare                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Mappa dei movimenti** | Attiva la webcam, alza una mano, spostala di lato o chiudila. La demo mostra quali gesti riconosce per ciascuna mano. |
| **Quiz e materiali**    | Apri gli argomenti dimostrativi o prepara un quiz da un materiale di studio.                                          |
| **Impostazioni**        | Personalizza un profilo, calibra i movimenti e prova webcam e SynapBand.                                              |
| **Gioca**               | Apri l’anteprima **Gioco in arrivo** di AstroQuest.                                                                   |

## Quiz e materiali

1. Apri **Quiz e materiali → Aggiungi**.
2. Scegli **Carica PDF**, **Incolla testo** o **Importa JSON**. Per PDF e testo premi **Genera** per ottenere proposte Vero/Falso.
3. Rivedi le domande una alla volta. Puoi correggere la risposta e la spiegazione e aggiungere una formulazione semplificata. **Accetta e salva** rende disponibili le domande riviste.

La generazione usa regole locali per ricavare domande dal testo. Puoi scaricare il prompt per usarlo con un servizio di IA di tua scelta. L’app accetta PDF con testo estraibile, fino a **15 MB e 60 pagine**.

<details>
<summary>Formato JSON per l’importazione</summary>

```json
{
  "version": 1,
  "title": "Le piante",
  "questions": [
    {
      "id": "q1",
      "type": "true_false",
      "standard": { "text": "Le piante utilizzano la luce del Sole per produrre nutrimento." },
      "simplified": { "text": "Le piante usano la luce del Sole per nutrirsi." },
      "correct": true,
      "explanation": "Questo processo si chiama fotosintesi."
    }
  ]
}
```

Ogni `id` deve essere univoco, `correct` è un booleano e `simplified` è facoltativo. Il limite è di **200 domande e 2 MB** per file. Le domande importate passano sempre dalla revisione nell’app. [Esempio completo sulla Prima guerra mondiale](src/content/prima-guerra-mondiale.json)

</details>

## Controlli e accessibilità

- **Modalità di movimento.** In **Impostazioni → Come vuoi giocare?** puoi scegliere mouse e tastiera, solo webcam, solo SynapBand o webcam e SynapBand insieme.
- **Profilo personale.** In **Impostazioni → Modifica profili** apri un profilo e scegli **Calibra movimento** per registrare i gesti che trovi comodi. Puoi impostare tempi, animazioni ridotte, domande semplificate e lettura vocale con una voce italiana locale.
- **SynapBand.** In **Impostazioni → Test del SynapBand → Collega SynapBand** puoi provare inclinazione e vibrazioni. Il prototipo usa una **Seeed XIAO nRF52840 Sense** con firmware Zephyr. [Firmware, protocollo BLE e guida al collegamento](firmware/synapsport-band/README.md)

Per la webcam e Web Bluetooth apri l’app su **localhost o HTTPS**. Per il braccialetto usa Chrome o Edge su una piattaforma compatibile con Web Bluetooth.

Il browser elabora sul dispositivo il video della webcam e i dati dei sensori ed estrae il testo dai PDF. Profili, quiz e partite vengono salvati nella memoria locale del browser.

## AstroQuest

<p align="center">
  <img src="public/astroquest/razzo.png" width="210" alt="">
</p>

Il gioco in arrivo è un viaggio nel Sistema Solare. Ogni pianeta rappresenta una materia, dall’italiano alle scienze. Il dossier prevede missioni con difficoltà adattiva e domande proposte dall’IA a partire dai materiali di studio. L’insegnante o il genitore rivede le domande prima della partenza.

## Sviluppo

L’app usa **React, TypeScript e Vite**, con MediaPipe per postura e mani, PDF.js per l’estrazione del testo e Three.js per la corsa 3D. `npm ci` scarica gli asset MediaPipe mancanti e verifica i modelli con SHA-256.

| Comando           | Funzione                                           |
| ----------------- | -------------------------------------------------- |
| `npm test`        | Esegue i test unitari con Vitest.                  |
| `npm run build`   | Controlla TypeScript e genera il bundle in `dist`. |
| `npm run preview` | Serve in locale il bundle già generato.            |
| `npm run assets`  | Rigenera gli asset locali di MediaPipe.            |

<details>
<summary>Minigiochi e test nel browser</summary>

Per riaprire il flusso delle partite su una copia locale, imposta `GIOCO_IN_ARRIVO` a `false`. [Impostazione in src/App.tsx](src/App.tsx)

- **Tiro con l’arco.** Mira al bersaglio **VERO** o **FALSO** e tira con il pulsante, con il gesto o mantenendo la mira ferma, secondo la modalità scelta.
- **Corsa al bivio.** Scegli la corsia **VERO** a sinistra o **FALSO** a destra. Una risposta corretta fa proseguire la corsa. Con animazioni ridotte è disponibile la vista 2.5D.

Le squadre si alternano e ogni risposta corretta vale **10 punti alla squadra**. Da **Gioca** puoi anche provare entrambi i minigiochi come ospite.

`npm run test:e2e` esegue i test Playwright. I test che avviano una partita usano il flusso dei minigiochi. Per Chromium puoi usare `/usr/bin/chromium`, indicare il binario con `CHROMIUM_PATH` o installare quello di Playwright con `npx playwright install chromium`.

</details>

<details>
<summary>Pubblicare su Cloudflare Workers</summary>

In Workers Builds usa **Node.js 24**, `npm run build` come comando di build e `npx wrangler deploy` come comando di deploy. Per caricare una versione di anteprima usa `npx wrangler versions upload`. La configurazione serve gli asset da `dist`. [Configurazione Wrangler](wrangler.jsonc)

</details>

[Architettura dei giochi e dei quiz](docs/architecture.md#giochi-e-quiz) · [Storico delle verifiche](docs/validation.md) · [Identità visiva](docs/visual-identity.md)

## Gruppo e licenza

**Giorgia Musacchio · Gabriele Grazzini · Samuele Saletti**

[Presentazione del progetto](presentazione/SynapSport_Review2_aggiornata.pptx) · [GNU GPL v3.0 (GPL-3.0-only)](LICENSE)
