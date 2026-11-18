# SynapSport band – firmware

Firmware Zephyr (nRF Connect SDK) per il braccialetto SynapSport su **Seeed XIAO nRF52840 Sense**.

Legge accelerometro e giroscopio, li invia alla web app via **Bluetooth Low Energy** e fa vibrare il motorino quando la web app lo chiede.

## Collegamenti

| Componente                      | Pin XIAO                                      |
| ------------------------------- | --------------------------------------------- |
| Pulsante (un piedino)           | D0 (P0.02)                                    |
| Pulsante (piedino in diagonale) | GND                                           |
| Resistenza 1k → Base 2N2222A    | D1 (P0.03)                                    |
| Emettitore 2N2222A              | GND                                           |
| Collettore 2N2222A              | motorino (−, filo blu)                        |
| Motorino (+, filo rosso)        | 3V3                                           |
| Diodo di ricircolo              | in parallelo al motorino, striscia verso il + |
| Batteria LiPo 3.7 V             | BAT+ / BAT− (retro della scheda)              |

## Comportamento

- **Pulsante:** serve solo ad accendere e spegnere. Tenuto premuto 1 s il braccialetto si spegne (System OFF); da spento, una pressione lo riaccende. Non fa vibrare il motorino.
- **LED:** verde = acceso, blu = collegato alla web app, rosso = batteria in carica, rosso lampeggiante = errore grave (il motorino si spegne per sicurezza).
- **Motorino:** vibra solo su comando della web app (turno, risposta corretta, sbagliata) e con due impulsi brevi quando la web app si collega.
- **Calibrazione:** il braccialetto invia angoli assoluti; ogni giocatore calibra neutro, sinistra e destra nel proprio profilo (Profili → Calibra, con il SynapBand collegato).

## Note per la XIAO con nRF Connect SDK

- `sysbuild.conf` disattiva il Partition Manager: il programma deve partire da `0x27000`, dove lo cerca il bootloader UF2 della XIAO.
- In `prj.conf` la console USB è disattivata e il clock lento usa l'oscillatore interno: con le impostazioni predefinite la scheda si bloccava all'avvio.
- L'accelerometro viene avviato dal programma dopo 200 ms (`zephyr,deferred-init` in `app.overlay`).
- Su macOS la copia del file `.uf2` termina spesso con "Input/output error": è normale, la scheda si riavvia appena riceve l'ultimo blocco. Per copiare:

  ```sh
  while [ ! -d /Volumes/XIAO-SENSE ]; do sleep 0.2; done; sleep 2; cp -X build/synapsport-band/zephyr/zephyr.uf2 /Volumes/XIAO-SENSE/
  ```

## Protocollo BLE v1

Nome annunciato: `SynapBand`.

| Elemento           | UUID                                   |
| ------------------ | -------------------------------------- |
| Servizio           | `d9c70001-eb63-4a7e-87c9-a3ce9460e968` |
| IMU (notify)       | `d9c70002-eb63-4a7e-87c9-a3ce9460e968` |
| Vibrazione (write) | `d9c70003-eb63-4a7e-87c9-a3ce9460e968` |

**Pacchetto IMU** (16 byte, little-endian, 50 Hz):

| Byte  | Tipo   | Contenuto                                      |
| ----- | ------ | ---------------------------------------------- |
| 0     | u8     | versione protocollo (`1`)                      |
| 1     | u8     | flag: bit 0 = pulsante premuto                 |
| 2–3   | u16    | numero di sequenza                             |
| 4–9   | i16 ×3 | accelerazione x, y, z in milli-g               |
| 10–15 | i16 ×3 | velocità angolare x, y, z in decimi di grado/s |

**Comando vibrazione** (1 byte): `1` = tocca a te, `2` = corretta, `3` = sbagliata.

UUID e formato devono restare allineati con `src/modules/sensors/bleBand.ts` nella web app.

## Compilare

Con l'estensione **nRF Connect for VS Code**:

1. _Open an existing application_ → questa cartella.
2. _Add build configuration_ → board `xiao_ble/nrf52840/sense`.
3. _Build_.

Da terminale:

```sh
west build -b xiao_ble/nrf52840/sense firmware/synapsport-band
```

## Caricare sulla scheda

1. Collega la XIAO via USB-C.
2. Premi **due volte veloce** il tasto reset: compare un disco chiamato `XIAO-SENSE`.
3. Trascina dentro il file `zephyr.uf2` che trovi nella cartella di build (`build/.../zephyr/zephyr.uf2`).
4. La scheda si riavvia da sola: il LED è verde (oppure rosso se la batteria è in carica). Le due vibrazioni brevi arrivano al collegamento Bluetooth, non all'accensione.

## Prova con la web app e diagnosi

La web app richiede questo firmware: la sola presenza del braccialetto nell'elenco Bluetooth non conferma che sia compatibile. La scheda deve essere la versione **Sense**, con accelerometro e giroscopio integrati.

1. Apri il sito in HTTPS, poi **Impostazioni → Test del SynapBand → Collega SynapBand**. Scegli il dispositivo dalla finestra del browser; non serve associarlo prima nelle impostazioni del sistema operativo. Chiudi altre schede o app già collegate al braccialetto (il firmware ammette un solo collegamento).
2. Dopo il collegamento il LED è blu. Nella sezione Movimento devono comparire gli angoli e circa 50 dati al secondo. Inclina il polso, senza limitarti a spostare la mano lateralmente: il sensore misura l'inclinazione rispetto alla gravità.
3. Prova le tre vibrazioni. Il comando può essere provato anche se il sensore IMU non invia dati; la conferma sul sito indica che la scrittura Bluetooth è riuscita, non che il motore sia stato verificato fisicamente.
4. Scegli **Solo SynapBand** (nessuna videocamera) oppure **Webcam + SynapBand**, poi in **Profili → apri il profilo → Calibra movimento** registra i movimenti comodi della persona che gioca. Con **Solo webcam** puoi giocare senza braccialetto e la calibrazione misura il braccio; un SynapBand collegato può comunque fornire le vibrazioni. **Mouse e tastiera** resta disponibile senza sensori.
5. In **Impostazioni → Come vuoi giocare?** puoi attivare/disattivare **Vibrazioni nei giochi**: impulso breve a inizio turno, al tiro e prima del bivio; due impulsi per una risposta corretta; impulso lungo per un errore. Il firmware BLE v1 usa gli stessi tre comandi già descritti sopra, senza richiedere nuovi codici. La conferma tattile del firmware al collegamento Bluetooth è indipendente da questa opzione.

Nella modalità Solo SynapBand la mira segue l’inclinazione del polso; per l’arco è disponibile il tiro automatico mantenendo la mira ferma sul bersaglio, oltre al pulsante sullo schermo. Il pulsante fisico del braccialetto resta dedicato all’alimentazione. Nella modalità combinata la webcam contribuisce per l’80% alla mira e il polso per il 20%, dopo le rispettive calibrazioni; se manca uno dei due segnali il gioco va in pausa.

Usa Chrome/Edge su Windows, macOS o Android. Safari e Firefox non espongono Web Bluetooth. Su Chrome per Linux il supporto dipende anche dalla configurazione di Chrome e BlueZ: se Web Bluetooth non è disponibile, può servire abilitare **Experimental Web Platform features** in `chrome://flags` e riavviare il browser. Per distinguere un problema del computer da quello del braccialetto, prova anche Chrome su Android.

| Cosa osservi                                                            | Cosa controllare                                                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Nessun LED                                                              | Alimentazione USB/batteria, pulsante e firmware caricato sulla scheda.                               |
| LED acceso ma SynapBand non compare                                     | Bluetooth del computer, supporto del browser, distanza e altre app già connesse.                     |
| Errore sui servizi SynapBand                                            | Firmware e protocollo BLE v1 di questa cartella; il nome del dispositivo da solo non basta.          |
| LED blu, ma nessun dato IMU dopo 8 secondi                              | Versione Sense della scheda, inizializzazione del sensore e firmware. Prova il motore separatamente. |
| Angoli funzionanti, ma nessuna vibrazione nonostante scrittura riuscita | Collegamenti D1, transistor (verifica la piedinatura del componente usato), motore e alimentazione.  |
| Dati interrotti o collegamento perso                                    | Distanza, alimentazione e altre connessioni. Il sito sospende il gioco e tenta di ricollegarsi.      |

Per segnalare un guasto, invia il messaggio mostrato in questa pagina, il colore del LED, modello della scheda, browser/sistema operativo e risultato delle prove Movimento/Vibrazione. I test automatici della web app simulano il protocollo BLE: non sostituiscono una prova sulla scheda fisica o la compilazione con il proprio nRF Connect SDK.
