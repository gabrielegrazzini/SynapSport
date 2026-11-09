# Identità visiva SynapSport

Il restyling segue i mockup di confezione, opuscolo e biglietto caricati dall’utente. I PDF `SynapSport_idee.pdf` e `SynapSport_AIoT.pdf` forniscono contesto e riferimenti di progetto; i testi progettuali non cambiano l’ambito funzionale della demo.

## Elementi ripresi

- Logo con figure in movimento, “Synap” blu notte, “Sport” multicolore e slogan **Imparare in movimento. Insieme.**
- Fondi bianchi, quarti di cerchio colorati agli angoli e titoli blu notte marcati.
- Riquadri arrotondati azzurri, gialli, verdi e rosa, con bordi leggeri.
- Campo di tiro illustrato con cielo azzurro, colline verdi e bersagli azzurri, corallo e gialli.
- Font Nunito Sans, leggibile e arrotondato. I file sono serviti dall’app tramite `@fontsource/nunito-sans`; nessuna richiesta a servizi font esterni durante l’uso.

## Palette e contrasto

| Token             | Colore    | Utilizzo                              |
| ----------------- | --------- | ------------------------------------- |
| `--navy`, `--ink` | `#11154f` | Titoli e testo principale             |
| `--primary`       | `#006bb6` | Pulsanti con testo bianco e controlli |
| `--sky`           | `#009ff3` | Accenti decorativi del marchio        |
| `--yellow`        | `#ffca08` | Angoli, centro dei bersagli e accenti |
| `--green`         | `#40c438` | Accenti del marchio                   |
| `--coral`         | `#ff625b` | Angoli e anelli dei bersagli          |
| `--muted`         | `#54627e` | Testo secondario                      |
| `--pastel-blue`   | `#eaf5ff` | Domande, selezioni e pannelli         |
| `--pastel-yellow` | `#fff7dc` | Simulatore e riquadri informativi     |
| `--pastel-mint`   | `#edf8e7` | Conferme e risposte corrette          |
| `--pastel-rose`   | `#fff0f3` | Accenti nelle sezioni                 |

I colori vivaci sono riservati a illustrazioni e decorazioni. Testi, pulsanti e stati usano tonalità più scure per mantenere il contrasto. Colore, etichetta e icona rimangono associati: VERO/FALSO e gli stati non dipendono solo dal colore. I colori personali già salvati nei profili sono conservati.

## File da modificare

- `src/styles.css`: geometria responsive, componenti e token condivisi.
- `src/brand.css`: trattamento visivo del marchio, angoli, pannelli e rifiniture delle schermate.
- `public/brand/synapsport-logo.svg`: logo con scritta e slogan.
- `public/brand/synapsport-mark.svg`: simbolo con figure in movimento.
- `public/favicon.svg`: variante del simbolo per la scheda del browser.
- `src/ui/ArcheryField.tsx`: colori dell’illustrazione vettoriale del campo.

Gli SVG sono **ricostruzioni dai mockup**, non file originali estratti dai materiali. Per inserire il logo vettoriale ufficiale, sostituire gli asset mantenendo nomi, proporzioni e testo alternativo. Non sono state incorporate schermate raster dei documenti: testi e controlli del sito restano nativi e ridimensionabili.

Il restyling mantiene le impostazioni di animazione ridotta, il focus visibile e i controlli touch/tastiera. Le illustrazioni decorative non aggiungono annunci ai lettori di schermo.
