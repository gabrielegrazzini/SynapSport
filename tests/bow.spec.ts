import { test, expect } from '@playwright/test';

test('arco: mano aperta in preparazione non tira, tensione e apertura in turno scoccano una freccia', async ({
  page,
}) => {
  // Simulate sensor output at the camera contract, not match/score/UI behavior.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      setInterval(() => {
        ctx.fillStyle = '#ddd';
        ctx.fillRect(0, 0, 640, 480);
      }, 65);
      return canvas.captureStream(15);
    };
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const modulePath = performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .find((n) => n.includes('/src/modules/sensors/camera.ts'))!;
    const { CameraInput } = await import(modulePath);
    const fixture = globalThis as typeof globalThis & { bowHand: 'open' | 'closed' };
    fixture.bowHand = 'open';
    CameraInput.prototype.latest = () => ({
      x: 0.3328,
      y: 0.4696,
      draw: 1,
      raised: false,
      confidence: 1,
      timestamp: performance.now(),
      source: 'camera',
    });
    CameraInput.prototype.latestBow = () => ({
      timestamp: performance.now() - 50,
      front: { x: 0.3328, y: 0.4696 },
      rear: { x: 0.72, y: 0.5 },
      draw: 1,
      hand: fixture.bowHand,
    });
    CameraInput.prototype.latestLandmarks = () =>
      Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  });
  await page.getByRole('switch', { name: 'Webcam' }).check();
  await page.getByRole('navigation').getByRole('button', { name: 'Gioca', exact: true }).click();
  await page.getByRole('button', { name: 'Prova come ospite', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeEnabled({
    timeout: 20000,
  });
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toHaveCount(0);
  await page.getByLabel('Modalità di tiro').selectOption('bow');
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await expect(page.locator('.camera-pip figcaption')).toHaveText(
    'Chiudi la mano che tira la corda',
    { timeout: 20000 },
  );
  await page.evaluate(() => {
    (globalThis as typeof globalThis & { bowHand: string }).bowHand = 'closed';
  });
  await page.waitForTimeout(650);
  const pixels = await page.locator('.camera-pip canvas').evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 255 && data[i + 1] === 202 && data[i + 2] === 8 && data[i + 3] > 200)
        return true;
    return false;
  });
  expect(pixels).toBe(true);
  await page.evaluate(() => {
    (globalThis as typeof globalThis & { bowHand: string }).bowHand = 'open';
  });
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
});
