# SynapSport band – firmware

Firmware Zephyr (nRF Connect SDK) per il braccialetto SynapSport su **Seeed XIAO nRF52840 Sense**.

Legge accelerometro e giroscopio, li invia alla web app via **Bluetooth Low Energy** e fa vibrare il motorino quando la web app lo chiede.

## Collegamenti

| Componente | Pin XIAO |
|---|---|
| Pulsante (un piedino) | D0 (P0.02) |
| Pulsante (piedino in diagonale) | GND |
| Resistenza 1k → Base 2N2222A | D1 (P0.03) |
| Emettitore 2N2222A | GND |
| Collettore 2N2222A | motorino (−, filo blu) |
| Motorino (+, filo rosso) | 3V3 |
| Diodo di ricircolo | in parallelo al motorino, striscia verso il + |
| Batteria LiPo 3.7 V | BAT+ / BAT− (retro della scheda) |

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

| Elemento | UUID |
|---|---|
| Servizio | `d9c70001-eb63-4a7e-87c9-a3ce9460e968` |
| IMU (notify) | `d9c70002-eb63-4a7e-87c9-a3ce9460e968` |
| Vibrazione (write) | `d9c70003-eb63-4a7e-87c9-a3ce9460e968` |

**Pacchetto IMU** (16 byte, little-endian, 50 Hz):

| Byte | Tipo | Contenuto |
|---|---|---|
| 0 | u8 | versione protocollo (`1`) |
| 1 | u8 | flag: bit 0 = pulsante premuto |
| 2–3 | u16 | numero di sequenza |
| 4–9 | i16 ×3 | accelerazione x, y, z in milli-g |
| 10–15 | i16 ×3 | velocità angolare x, y, z in decimi di grado/s |

**Comando vibrazione** (1 byte): `1` = tocca a te, `2` = corretta, `3` = sbagliata.

UUID e formato devono restare allineati con `src/modules/sensors/bleBand.ts` nella web app.

## Compilare

Con l'estensione **nRF Connect for VS Code**:

1. *Open an existing application* → questa cartella.
2. *Add build configuration* → board `xiao_ble/nrf52840/sense`.
3. *Build*.

Da terminale:

```sh
west build -b xiao_ble/nrf52840/sense firmware/synapsport-band
```

## Caricare sulla scheda

1. Collega la XIAO via USB-C.
2. Premi **due volte veloce** il tasto reset: compare un disco chiamato `XIAO-SENSE`.
3. Trascina dentro il file `zephyr.uf2` che trovi nella cartella di build (`build/.../zephyr/zephyr.uf2`).
4. La scheda si riavvia da sola e vibra una volta.
