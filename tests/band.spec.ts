import { test, expect, type Page } from '@playwright/test';

async function bluetoothFixture(
  page: Page,
  options: { silent?: boolean; failWrite?: boolean } = {},
) {
  await page.addInitScript(({ silent, failWrite }) => {
    let seq = 0;
    let angle = 0;
    let angularVelocity = 0;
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
          packet.setInt16(10, Math.round(angularVelocity * 10), true);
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
        rotate: (rate: number) => {
          angularVelocity = rate;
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

test('la mappa usa la webcam e il segnale BLE del polso scelto nella stessa prova', async ({
  page,
}) => {
  await bluetoothFixture(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Apri la demo movimento' }).click();
  await expect(page).toHaveURL(/#movimento$/);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByText('Dati Bluetooth in diretta')).toBeVisible();
  const cameraView = page.locator('.movement-viewport');
  const corners = await cameraView.evaluate((element) => getComputedStyle(element).backgroundImage);
  for (const color of [
    'rgb(255, 202, 8)',
    'rgb(64, 196, 56)',
    'rgb(255, 98, 91)',
    'rgb(0, 159, 243)',
  ])
    expect(corners).toContain(color);
  const desktop = await cameraView.boundingBox();
  expect(desktop?.width).toBeGreaterThan(1000);
  expect(desktop?.height).toBeGreaterThan(340);
  await page.getByLabel('Polso con SynapBand').selectOption('left');

  await page.evaluate(async () => {
    const path = performance
      .getEntriesByType('resource')
      .find((entry) => entry.name.includes('/src/modules/sensors/camera.ts'))!.name;
    const { CameraInput } = await import(path);
    (window as any).bandFixture.rotate(70);
    const animate = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (this.classList.contains('movement-flying-icon')) {
        animation.pause();
        animation.currentTime = 0;
      }
      return animation;
    };
    (window as any).landGestureIcons = () => {
      for (const icon of document.querySelectorAll('.movement-flying-icon')) {
        for (const animation of icon.getAnimations()) animation.finish();
      }
    };
    CameraInput.prototype.start = async function (preview: HTMLVideoElement) {
      let aspect = 4 / 3;
      const resizeVideo = (width: number, height: number) => {
        aspect = width / height;
        Object.defineProperties(preview, {
          videoWidth: { configurable: true, value: width },
          videoHeight: { configurable: true, value: height },
        });
        preview.dispatchEvent(new Event('resize'));
      };
      resizeVideo(640, 480);
      this.onState?.('ready', null, null);
      (window as any).resizeMovementVideo = resizeVideo;
      (window as any).showWrist = () => {
        const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
        points[15] = { x: 0.78, y: 0.36, visibility: 1 };
        this.onPose?.({ points, timestamp: performance.now(), aspect });
      };
      (window as any).sendMovement = () => {
        const now = performance.now();
        for (let i = 0; i <= 7; i++) {
          const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
          points[11] = { x: 0.6, y: 0.38, visibility: 1 };
          points[12] = { x: 0.4, y: 0.38, visibility: 1 };
          points[15] = { x: 0.64, y: 0.61 - i * 0.025, visibility: 1 };
          points[16] = { x: 0.36, y: 0.61 - i * 0.025, visibility: 1 };
          this.onPose?.({ points, timestamp: now - (7 - i) * 65, aspect });
        }
      };
      (window as any).sendFist = () => {
        const x = 0.64;
        const y = 0.61;
        const points = Array.from({ length: 21 }, () => ({ x, y }));
        for (const base of [5, 9, 13, 17]) {
          const fingerX = x + (base - 11) * 0.002;
          points[base] = { x: fingerX, y: y - 0.04 };
          points[base + 1] = { x: fingerX, y: y - 0.08 };
          points[base + 2] = { x: fingerX, y: y - 0.1 };
          points[base + 3] = { x: fingerX, y: y - 0.02 };
        }
        const now = performance.now();
        for (const timestamp of [now - 65, now]) {
          this.onPose?.({
            points: [],
            hands: [{ side: 'left', points }],
            timestamp,
            aspect,
          });
        }
      };
    };
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (text === 'SynapBand') this.canvas.dataset.bandMarker = text;
      if (maxWidth === undefined) fillText.call(this, text, x, y);
      else fillText.call(this, text, x, y, maxWidth);
    };
    const arc = CanvasRenderingContext2D.prototype.arc;
    CanvasRenderingContext2D.prototype.arc = function (x, y, radius, start, end, reverse) {
      if (radius === 3.3) this.canvas.dataset.fingerMarker = 'visible';
      if (radius === 5.5) this.canvas.dataset.wrist = JSON.stringify({ x, y });
      arc.call(this, x, y, radius, start, end, reverse);
    };
  });

  await page.getByRole('button', { name: 'Attiva webcam' }).click();
  const lift = page.getByRole('region', { name: 'Solleva la mano' });
  const leftLift = lift.getByRole('listitem').filter({ hasText: 'Sinistra' });
  const flying = page.locator('.movement-flying-icon');
  await page.evaluate(() => (window as any).sendMovement());
  await expect(flying).toHaveCount(2);
  await expect(leftLift).toHaveAttribute('data-detected', 'false');
  const frame = (await page.locator('.movement-overlay').boundingBox())!;
  const leftIcon = flying
    .filter({ has: page.locator('svg.lucide-arrow-up') })
    .and(page.locator('[data-movement="left-up"]'));
  const icon = (await leftIcon.boundingBox())!;
  const expectedX = frame.x + (1 - 0.64) * frame.width;
  const expectedY = frame.y + (0.61 - 7 * 0.025) * frame.height;
  expect(Math.abs(icon.x + icon.width / 2 - expectedX)).toBeLessThan(2);
  expect(Math.abs(icon.y + icon.height / 2 - expectedY)).toBeLessThan(2);
  await leftIcon.evaluate((element) => {
    const [animation] = element.getAnimations();
    animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) - 1;
  });
  const landing = (await leftIcon.boundingBox())!;
  const slot = (await leftLift.locator('.movement-gesture-symbol').boundingBox())!;
  expect(Math.abs(landing.x + landing.width / 2 - slot.x - slot.width / 2)).toBeLessThan(3);
  expect(Math.abs(landing.y + landing.height / 2 - slot.y - slot.height / 2)).toBeLessThan(3);
  await page.evaluate(() => (window as any).landGestureIcons());
  await expect(leftLift).toHaveAttribute('data-detected', 'true');
  await expect(lift.getByText('Rilevato da webcam e SynapBand', { exact: true })).toBeAttached();
  await expect(lift.getByText('Rilevato dalla webcam', { exact: true })).toBeAttached();
  await expect(page.locator('.movement-overlay')).toHaveAttribute('data-band-marker', 'SynapBand');

  await page.evaluate(() => (window as any).sendFist());
  const fist = page.getByRole('region', { name: 'Chiudi la mano' });
  const leftFist = fist.getByRole('listitem').filter({ hasText: 'Sinistra' });
  await expect(flying.and(page.locator('[data-movement="left-close"]'))).toBeAttached();
  await expect(leftFist).toHaveAttribute('data-detected', 'false');
  await page.evaluate(() => (window as any).landGestureIcons());
  await expect(leftFist).toHaveAttribute('data-detected', 'true');
  await expect(fist.getByRole('listitem').filter({ hasText: 'Destra' })).toHaveAttribute(
    'data-detected',
    'false',
  );
  await expect(page.locator('.movement-overlay')).toHaveAttribute('data-finger-marker', 'visible');
  await page.getByRole('button', { name: 'Azzera' }).click();
  await page.evaluate(() => (window as any).sendMovement());
  await expect(flying).toHaveCount(2);
  await page.getByRole('button', { name: 'Azzera' }).click();
  await expect(flying).toHaveCount(0);
  await expect(page.locator('.movement-gesture-icon[data-detected="false"]')).toHaveCount(6);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => (window as any).sendFist());
  await expect(leftFist).toHaveAttribute('data-detected', 'true');
  await expect(flying).toHaveCount(0);
  await page.getByRole('button', { name: 'Azzera' }).click();
  await expect(page.locator('.movement-gesture-icon[data-detected="false"]')).toHaveCount(6);
  const gestureDock = page.getByRole('region', { name: 'Gesti in diretta' });
  const dockDesktop = await gestureDock.boundingBox();
  expect(dockDesktop?.y).toBeGreaterThan(desktop!.y + desktop!.height);
  const overlay = page.locator('.movement-overlay');
  const video = page.getByLabel('Webcam dal vivo');
  for (const [width, height] of [
    [960, 540],
    [480, 640],
  ]) {
    await page.evaluate(
      ([width, height]) => {
        const fixture = window as any;
        fixture.resizeMovementVideo(width, height);
        fixture.showWrist();
      },
      [width, height],
    );
    const cameraImage = (await video.boundingBox())!;
    const skeleton = (await overlay.boundingBox())!;
    expect(cameraImage.width / cameraImage.height).toBeCloseTo(width / height, 3);
    expect(skeleton).toEqual(cameraImage);
    expect(
      Math.abs(cameraImage.x + cameraImage.width / 2 - desktop!.x - desktop!.width / 2),
    ).toBeLessThan(1);
    await expect
      .poll(async () =>
        overlay.evaluate((element) => {
          const { width, height } = element.getBoundingClientRect();
          const point = JSON.parse((element as HTMLCanvasElement).dataset.wrist ?? '{}');
          return Math.hypot(point.x - (1 - 0.78) * width, point.y - 0.36 * height);
        }),
      )
      .toBeLessThan(1);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await cameraView.boundingBox();
  const results = await gestureDock.boundingBox();
  expect(mobile?.width).toBeLessThanOrEqual(390);
  expect(results?.y).toBeGreaterThan(mobile!.y + mobile!.height);
  await page.setViewportSize({ width: 320, height: 700 });
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Avvia una partita' })).toBeVisible();
});
