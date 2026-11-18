import { test, expect, type Page } from '@playwright/test';

async function bluetoothFixture(
  page: Page,
  options: { silent?: boolean; failWrite?: boolean } = {},
) {
  await page.addInitScript(({ silent, failWrite }) => {
    let seq = 0;
    let angle = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const writes: number[] = [];
    const imu = new EventTarget() as EventTarget & {
      value: DataView;
      startNotifications: () => Promise<unknown>;
    };
    imu.startNotifications = async () => {
      if (!silent)
        timer = setInterval(() => {
          const packet = new DataView(new ArrayBuffer(16));
          packet.setUint8(0, 1);
          packet.setUint16(2, seq++, true);
          packet.setInt16(6, Math.round(1000 * Math.sin(angle)), true);
          packet.setInt16(8, Math.round(1000 * Math.cos(angle)), true);
          imu.value = packet;
          imu.dispatchEvent(new Event('characteristicvaluechanged'));
        }, 20);
      return imu;
    };
    const device = new EventTarget();
    const gatt = {
      connected: false,
      async connect() {
        this.connected = true;
        return this;
      },
      disconnect() {
        this.connected = false;
        clearInterval(timer);
        device.dispatchEvent(new Event('gattserverdisconnected'));
      },
      async getPrimaryService() {
        return {
          async getCharacteristic(uuid: string) {
            return uuid.startsWith('d9c70002')
              ? imu
              : {
                  async writeValueWithoutResponse(data: Uint8Array) {
                    if (failWrite) throw new Error('Scrittura Bluetooth fallita');
                    writes.push(data[0]);
                  },
                };
          },
        };
      },
    };
    Object.assign(device, { name: 'SynapBand', gatt });
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        requestDevice: async () => device,
      },
    });
    Object.assign(window, {
      bandFixture: {
        writes,
        tilt: (degrees = 30) => {
          angle = (degrees * Math.PI) / 180;
        },
        stop: () => clearInterval(timer),
        disconnect: () => gatt.disconnect(),
        clearWrites: () => {
          writes.length = 0;
        },
      },
    });
  }, options);
  await page.goto('/');
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Impostazioni', exact: true })
    .click();
  await page.getByRole('button', { name: 'Collega SynapBand', exact: true }).click();
}

test('BLE: i dati aggiornano gli indicatori durante i render e i tre comandi arrivano al dispositivo', async ({
  page,
}) => {
  await bluetoothFixture(page);
  const card = page.locator('.band-test');
  await expect(card.getByText('SynapBand collegato', { exact: true })).toBeVisible();
  await expect(card.getByRole('meter', { name: 'Sinistra / destra' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
  await page.evaluate(() => (window as any).bandFixture.tilt());
  await expect(card.getByRole('meter', { name: 'Sinistra / destra' })).toHaveAttribute(
    'aria-valuenow',
    '30',
  );
  await expect(card.getByText(/Dati ricevuti: [1-9]\d* al secondo/)).toBeVisible();
  for (const name of ['Tocca a te', 'Risposta giusta', 'Risposta sbagliata'])
    await card.getByRole('button', { name, exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).bandFixture.writes))
    .toEqual([1, 2, 3]);
  await page.evaluate(() => (window as any).bandFixture.stop());
  await expect(card.getByRole('alert')).toContainText('si sono interrotti');
  await expect(card.getByRole('meter', { name: 'Sinistra / destra' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
});

async function guest(page: Page, runner = false) {
  await page.getByRole('navigation').getByRole('button', { name: 'Gioca', exact: true }).click();
  await page
    .getByRole('button', { name: runner ? 'Prova la corsa' : 'Prova come ospite', exact: true })
    .click();
  await expect(page.locator('.countdown-overlay')).toHaveCount(0, { timeout: 8000 });
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
}

async function cameraFixture(page: Page) {
  await page.evaluate(async () => {
    const path = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((name) => name.includes('/src/modules/sensors/camera.ts'))!;
    const { CameraInput } = await import(path);
    Object.assign(window, { cameraFixture: { valid: true, starts: 0 } });
    CameraInput.prototype.start = async function () {
      (window as any).cameraFixture.starts++;
      this.onState?.('ready', null, null);
    };
    CameraInput.prototype.latest = () =>
      (window as any).cameraFixture.valid
        ? {
            x: 0.3328,
            y: 0.4696,
            draw: 0,
            raised: false,
            confidence: 1,
            timestamp: performance.now(),
            source: 'camera',
          }
        : null;
  });
}

test('solo SynapBand: mira e tira senza webcam e vibra sui risultati', async ({ page }) => {
  test.setTimeout(40000);
  let cameraRequests = 0;
  await page.exposeFunction('recordCameraRequest', () => {
    cameraRequests++;
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      await (window as any).recordCameraRequest();
      throw new Error('La webcam non deve essere richiesta');
    };
  });
  await bluetoothFixture(page);
  await page.getByLabel('Modalità di movimento', { exact: true }).selectOption('band');
  await guest(page);
  await expect(page.getByLabel('Modalità di tiro')).toHaveValue('dwell');
  await page.evaluate(() => (window as any).bandFixture.tilt(-13.2));
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toBeVisible({
    timeout: 7000,
  });
  await expect
    .poll(() => page.evaluate(() => (window as any).bandFixture.writes.includes(2)))
    .toBe(true);
  expect(cameraRequests).toBe(0);
  await page.getByRole('button', { name: 'Prossimo turno', exact: true }).click();
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  // Seconda domanda FALSO, mantieni la mira su VERO: errore e vibrazione lunga.
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as any).bandFixture.writes.includes(3)), {
      timeout: 7000,
    })
    .toBe(true);
});

test('solo webcam funziona senza SynapBand; insieme richiede entrambi e conserva lo stream', async ({
  page,
}) => {
  await bluetoothFixture(page);
  await cameraFixture(page);
  await page.getByLabel('Modalità di movimento', { exact: true }).selectOption('camera');
  await guest(page);
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toBeVisible();
  await page
    .getByRole('toolbar', { name: 'Comandi della partita' })
    .getByLabel('Modalità di controllo')
    .selectOption('combined');
  await expect(page.getByRole('button', { name: 'Riprendi il turno', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as any).cameraFixture.starts)).toBe(1);
  await page.getByRole('button', { name: 'Riprendi il turno', exact: true }).click();
  await page.evaluate(() => {
    (window as any).cameraFixture.valid = false;
  });
  await expect(page.getByRole('button', { name: 'Riprendi il turno', exact: true })).toBeDisabled();
  await page.evaluate(() => {
    (window as any).cameraFixture.valid = true;
  });
  await expect(page.getByRole('button', { name: 'Riprendi il turno', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Riprendi il turno', exact: true }).click();
  await page.evaluate(() => (window as any).bandFixture.stop());
  await expect(page.getByRole('button', { name: 'Riprendi il turno', exact: true })).toBeDisabled();
  await page
    .getByRole('toolbar', { name: 'Comandi della partita' })
    .getByLabel('Modalità di controllo')
    .selectOption('camera');
  await expect(page.getByRole('button', { name: 'Riprendi il turno', exact: true })).toBeEnabled();
});

test('corsa con SynapBand: avviso prima del bivio, risposta corretta e vibrazioni disattivabili', async ({
  page,
}) => {
  test.setTimeout(40000);
  await bluetoothFixture(page);
  await page.getByLabel('Modalità di movimento', { exact: true }).selectOption('band');
  await guest(page, true);
  await page.evaluate(() => {
    (window as any).bandFixture.clearWrites();
    (window as any).bandFixture.tilt(-20);
  });
  await expect
    .poll(() => page.evaluate(() => (window as any).bandFixture.writes), { timeout: 11000 })
    .toEqual([1, 2]);
  await page
    .getByRole('toolbar', { name: 'Comandi della partita' })
    .getByRole('button', { name: 'Home', exact: true })
    .click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Impostazioni', exact: true })
    .click();
  await page.getByLabel('Vibrazioni nei giochi', { exact: true }).uncheck();
  await expect(
    page.locator('.band-test').getByRole('button', { name: 'Tocca a te', exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => (window as any).bandFixture.clearWrites());
  await page.getByRole('navigation').getByRole('button', { name: 'Gioca', exact: true }).click();
  await page.getByRole('button', { name: 'Riprendi la partita', exact: true }).click();
  await page.getByRole('button', { name: 'Riprendi il turno', exact: true }).click();
  await expect
    .poll(
      async () => {
        const data = await page.evaluate(() =>
          JSON.parse(localStorage.getItem('synapsport.local.v1')!),
        );
        return data.match.phase;
      },
      { timeout: 11000 },
    )
    .toBe('feedback');
  expect(await page.evaluate(() => (window as any).bandFixture.writes)).toEqual([]);
});

test('BLE: senza dati IMU segnala il firmware e permette di provare il motore', async ({
  page,
}) => {
  await bluetoothFixture(page, { silent: true });
  const card = page.locator('.band-test');
  await card.getByRole('button', { name: 'Tocca a te', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).bandFixture.writes)).toEqual([1]);
  await expect(card.getByRole('alert')).toContainText('nessun dato IMU', { timeout: 11000 });
});

test('BLE: un comando rifiutato mostra l’errore senza confermare la vibrazione', async ({
  page,
}) => {
  await bluetoothFixture(page, { failWrite: true });
  const card = page.locator('.band-test');
  await expect(card.getByText('SynapBand collegato', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Tocca a te', exact: true }).click();
  await expect(card.getByRole('alert')).toContainText('Scrittura Bluetooth fallita');
  await expect(card.getByText(/Inviato «/)).toHaveCount(0);
});
