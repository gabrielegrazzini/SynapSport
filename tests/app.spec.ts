import { test, expect, type Page } from '@playwright/test';
import { quizExample } from '../src/modules/quiz/quiz';
import AxeBuilder from '@axe-core/playwright';

// Profili e Sensori sono sezioni della pagina Impostazioni, una sotto l'altra.
const SETTINGS = ['Profili', 'Sensori e dispositivi'];
// Menu: Home, Quiz e materiali, Gioca, Impostazioni. Da Gioca si esce con Home.
async function navigate(page: Page, name: string) {
  const home = page.getByRole('toolbar', { name: 'Comandi della partita' }).getByRole('button', {
    name: 'Home',
    exact: true,
  });
  if (await home.isVisible()) await home.click();
  if (SETTINGS.includes(name))
    await page
      .getByRole('navigation')
      .getByRole('button', { name: 'Impostazioni', exact: true })
      .click();
  else await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
}
const openProfile = (page: Page, name: string) =>
  page.getByRole('button', { name: `Apri il profilo di ${name}`, exact: true }).click();
// Gioca: chi gioca oggi (con argomento e turni) → Avanti → squadre presentate → 3, 2, 1 → turno.
async function startMatch(page: Page, players: string[], teams: number, rounds: number) {
  await navigate(page, 'Gioca');
  for (const name of players) await page.locator('.player-tile').filter({ hasText: name }).click();
  await page.getByLabel('Turni per squadra').selectOption(String(rounds));
  await page.getByRole('button', { name: 'Avanti', exact: true }).click();
  // Le squadre compaiono e la partita parte da sola, senza altri tocchi.
  await expect(page.locator('.team-pop')).toHaveCount(teams);
  await expect(page.locator('.turn-card')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.countdown-overlay')).toHaveCount(0, { timeout: 8000 });
}
// Il gioco di ogni turno è casuale: per i test del tiro con l'arco i profili ne hanno uno solo.
async function onlyArchery(page: Page, names: string[]) {
  await navigate(page, 'Profili');
  for (const name of names) {
    await openProfile(page, name);
    await page.getByLabel('Corsa al bivio', { exact: true }).uncheck();
    await page.getByRole('button', { name: 'Salva', exact: true }).click();
  }
}
async function useCamera(page: Page) {
  // Levetta unica nel menu laterale: vale per tutti i giocatori.
  await page.getByRole('switch', { name: 'Webcam' }).check();
}
// Durante la partita il SynapBand si gestisce da Impostazioni → Sensori e dispositivi.
async function inSensors(page: Page, button: string) {
  await navigate(page, 'Sensori e dispositivi');
  await page.getByRole('button', { name: button, exact: true }).click();
  await navigate(page, 'Gioca');
  await page.getByRole('button', { name: 'Riprendi la partita' }).click();
}
async function aimAndRelease(page: Page, answer: boolean) {
  await page
    .getByRole('button', { name: answer ? 'Mira VERO' : 'Mira FALSO', exact: true })
    .click();
  // Wait for continuous fusion/filter to settle after changing the reference.
  await expect
    .poll(async () =>
      page.locator('.aim').evaluate((el) => parseFloat((el as HTMLElement).style.left)),
    )
    .toBeCloseTo(answer ? 28 : 72, 0);
  await page.getByRole('button', { name: 'Scocca la freccia', exact: true }).click();
}
test('partita completa con due squadre, passaggio protetto, feedback e pareggio', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  const everyone = ['Sofia', 'Luca', 'Emma', 'Tommaso'];
  await onlyArchery(page, everyone);
  await startMatch(page, everyone, 2, 1);
  // In partita si vede solo il gioco: niente menu e niente punteggi fino alla fine.
  await expect(page.getByRole('navigation')).toBeHidden();
  await expect(page.locator('.score-row')).toHaveCount(0);
  await expect(page.locator('.turn-game-reveal')).toContainText('Tiro con l’arco');
  await expect(
    page.getByText('Premi «Sono pronto» quando vuoi partire.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, true);
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Prossimo turno', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
  await expect(page.getByText('Usa mouse, frecce e pulsanti.', { exact: false })).toBeVisible();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, false);
  await page.getByRole('button', { name: 'Vedi risultati', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ben giocato, insieme!' })).toBeVisible();
  await expect(page.getByText('È un pareggio!', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
  await page.reload();
  await navigate(page, 'Gioca');
  await expect(page.getByRole('heading', { name: 'Ben giocato, insieme!' })).toBeVisible();
});

test('corsa al bivio: la porta giusta dà punti, la prima sbagliata passa il turno', async ({
  page,
}) => {
  // Il tempo predefinito per arrivare al bivio è di 6 secondi per porta.
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await navigate(page, 'Gioca');
  await page.getByRole('button', { name: 'Prova la corsa', exact: true }).click();
  await expect(page.locator('.countdown-overlay')).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByRole('heading', { name: 'Corsa al bivio' })).toBeVisible();
  await expect(page.getByRole('button', { name: '← Corsia VERO', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  // Prima domanda dimostrativa: le piante usano la luce del Sole → VERO.
  await page.getByRole('button', { name: '← Corsia VERO', exact: true }).click();
  await expect(page.locator('.runner-question-count b')).toHaveText(/^1\//, { timeout: 25_000 });
  // Seconda domanda: la Luna è una stella → FALSO. Scegliendo VERO la corsa finisce.
  await page.getByRole('button', { name: '← Corsia VERO', exact: true }).click();
  await expect(page.getByText('Ops! Porta sbagliata.', { exact: false })).toBeVisible({
    timeout: 25_000,
  });
  await expect(page.getByText('+10 punti alla squadra', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Tocca al prossimo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('pausa e ricarica conservano la partita; senza sensori i controlli manuali restano disponibili', async ({
  page,
}) => {
  await page.goto('/');
  await navigate(page, 'Gioca');
  await page.getByRole('button', { name: 'Prova come ospite' }).click();
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, true);
  await page.getByRole('button', { name: 'Prossimo turno' }).click();
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await inSensors(page, 'Disconnetti');
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
  await inSensors(page, 'Connetti');
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeEnabled();
  await page.getByRole('button', { name: 'Riprendi il turno' }).click();
  await page.reload();
  // Dopo una ricarica la partita non si riapre da sola: si riprende con un clic, in pausa.
  await navigate(page, 'Gioca');
  await page.getByRole('button', { name: 'Riprendi la partita' }).click();
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeVisible();
  await page.getByRole('button', { name: 'Riprendi il turno' }).click();
  // Il pulsante Pausa in alto sospende il turno.
  await page
    .getByRole('toolbar', { name: 'Comandi della partita' })
    .getByRole('button', { name: 'Pausa', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeVisible();
  await expect(page.getByText('Turno 2 di 4', { exact: false })).toBeVisible();
});

test('Materiali: JSON importato, revisione una alla volta e Accetta e salva', async ({ page }) => {
  await page.goto('/');
  await navigate(page, 'Quiz e materiali');
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await page.getByRole('button', { name: /Importa JSON/ }).click();
  await page.getByLabel('Oppure incolla il JSON').fill('{');
  await page.getByRole('button', { name: /Genera/ }).click();
  await expect(page.getByRole('alert')).toContainText('JSON non valido');
  const input = {
    ...quizExample,
    title: 'Il mio quiz',
    questions: quizExample.questions.map((q) => ({
      ...q,
      standard: { ...q.standard, approved: true },
      simplified: { ...q.simplified, approved: true },
    })),
  };
  await page.getByLabel('Oppure incolla il JSON').fill(JSON.stringify(input));
  await page.getByRole('button', { name: /Genera/ }).click();
  await expect(page.getByText('Domanda 1 di 1')).toBeVisible();
  // Le approvazioni del file non contano: finché non si accetta, l'argomento non esiste.
  expect(
    await page.evaluate(() => localStorage.getItem('synapsport.local.v1') ?? ''),
  ).not.toContain('Il mio quiz');
  await page.getByLabel('Testo della domanda').fill('Una nuova domanda.');
  await page
    .getByRole('group', { name: 'Risposta corretta' })
    .getByRole('button', { name: /Falso/ })
    .click();
  await page.getByRole('button', { name: 'Accetta e salva', exact: true }).click();
  const row = page.locator('.settings-row').filter({ hasText: 'Il mio quiz' });
  await expect(row).toContainText('1/1 domande pronte');
  await row.click();
  await expect(page.getByLabel('Testo della domanda')).toHaveValue('Una nuova domanda.');
  await page.getByRole('button', { name: 'Elimina argomento' }).click();
  await expect(row).toHaveCount(0);
});

test('creazione, colore, calibrazione guidata e cancellazione completa del profilo', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/');
  await navigate(page, 'Profili');
  await page.getByRole('button', { name: 'Nuovo profilo' }).click();
  await page.getByLabel('Nome o soprannome').fill('Alex');
  await page.getByRole('radio', { name: 'Verde', exact: true }).focus();
  await page.keyboard.press('Space');
  await page.getByLabel('Domande semplificate').check();
  // «Calibra movimento» salva il profilo e apre la procedura guidata (qui con il mouse).
  await page.getByRole('button', { name: 'Calibra movimento' }).click();
  await page.getByLabel('Sinistro').check();
  await page.getByRole('button', { name: 'Inizia' }).click();
  const targets = [
    [0.5, 0.5],
    [0.2, 0.5],
    [0.8, 0.5],
    [0.5, 0.2],
    [0.5, 0.8],
  ];
  for (const [x, y] of targets) {
    await page.getByRole('button', { name: 'Via!' }).click();
    const area = await page.locator('.calibration-space').boundingBox();
    expect(area).toBeTruthy();
    await page.mouse.move(area!.x + area!.width * x, area!.y + area!.height * y, { steps: 8 });
    await page.waitForTimeout(3300);
  }
  await expect(page.getByText('Spazio di movimento:')).toBeVisible();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await page.reload();
  await navigate(page, 'Profili');
  await openProfile(page, 'Alex');
  await expect(page.getByText('Movimento calibrato. Puoi ripetere quando vuoi.')).toBeVisible();
  await expect(page.getByLabel('Domande semplificate')).toBeChecked();
  const saved = await page.evaluate(() => localStorage.getItem('synapsport.local.v1'));
  expect(saved).toContain('"arm":"left"');
  expect(saved).toContain('"releaseMode":"dwell"');
  expect(saved).toContain('"color":"#00c853"');
  await page.getByRole('button', { name: 'Elimina Alex' }).click();
  await page.getByRole('button', { name: 'Elimina definitivamente' }).click();
  await expect(
    page.getByRole('button', { name: 'Apri il profilo di Alex', exact: true }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('synapsport.local.v1'))).not.toContain(
    'Alex',
  );
});

test('PDF con testo estraibile e download manuale del prompt', async ({ page }) => {
  await page.goto('/');
  await navigate(page, 'Quiz e materiali');
  await page.getByRole('button', { name: 'Aggiungi', exact: true }).click();
  await page.getByRole('button', { name: /Carica PDF/ }).click();
  // A real minimal PDF: cross-reference offsets are computed, not a mocked parser response.
  const stream = 'BT /F1 18 Tf 60 700 Td (Il Sole e una stella.) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, '0') + ' 00000 n \n')
    .join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  await page
    .getByLabel('Carica PDF didattico')
    .setInputFiles({ name: 'lezione.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
  await expect(page.getByLabel('Testo estratto')).toHaveValue('Il Sole e una stella.');
  await expect(page.getByLabel('Nome dell’argomento')).toHaveValue('lezione');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica prompt per un’IA esterna', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('SynapSport-prompt-quiz.txt');
  // ✨ Genera crea le domande sul dispositivo, da rivedere una alla volta.
  await page.getByRole('button', { name: /Genera/ }).click();
  await expect(page.getByText('Domanda 1 di 1')).toBeVisible();
  await expect(page.getByLabel('Testo della domanda')).toHaveValue('Il Sole e una stella.');
});

test('permesso webcam negato: messaggio comprensibile e alternativa manuale', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    });
  });
  await page.goto('/');
  await useCamera(page);
  await startMatch(page, ['Sofia'], 1, 1);
  // Con la levetta accesa l'errore della webcam compare nel riquadro del turno.
  await expect(page.getByRole('alert')).toContainText('Permesso negato');
  await page.getByRole('button', { name: 'Usa controlli manuali', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeEnabled();
});

test('nessuna richiesta esterna automatica e layout mobile senza scorrimento orizzontale', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (r) => {
    if (!new URL(r.url()).hostname.match(/^(127\.0\.0\.1|localhost)$/)) external.push(r.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  // Si apre sulla Home.
  await expect(page.getByRole('button', { name: 'Avvia una partita' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Apri menu' }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Impostazioni', exact: true })
    .click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Apri menu' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Gioca', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Prova come ospite' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(external).toEqual([]);
});

test('accessibilità automatica delle schermate principali', async ({ page }) => {
  await page.goto('/');
  for (const view of ['Home', 'Impostazioni', 'Quiz e materiali', 'Gioca']) {
    await navigate(page, view);
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(result.violations, `Violazioni in ${view}`).toEqual([]);
  }
});

async function canvasCamera(page: Page, width: number, height: number) {
  await page.addInitScript(
    ({ width, height }) => {
      // Simulate a camera source, not the pose recognizer: actual WASM/model inference runs.
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        const timer = setInterval(() => {
          ctx.fillStyle = '#ddd';
          ctx.fillRect(0, 0, width, height);
        }, 65);
        const stream = canvas.captureStream(15);
        stream.getTracks().forEach((track) => {
          const stop = track.stop.bind(track);
          track.stop = () => {
            clearInterval(timer);
            stop();
          };
        });
        return stream;
      };
    },
    { width, height },
  );
}

test('webcam senza una persona: il modello locale parte ma non autorizza il tiro', async ({
  page,
}) => {
  test.setTimeout(45000);
  await canvasCamera(page, 640, 480);
  await page.goto('/');
  // La webcam si accende dalla levetta nel menu laterale.
  await useCamera(page);
  await startMatch(page, ['Sofia'], 1, 1);
  await expect(page.getByText('Cerca il braccio nell’inquadratura')).toBeVisible({
    timeout: 30000,
  });
  await expect(page.getByLabel('Anteprima webcam dal vivo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Usa controlli manuali', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeEnabled();
});

test('la mappa analizza lo stesso video che mostra e lo allinea alla tela in verticale', async ({
  page,
}) => {
  test.setTimeout(45000);
  await canvasCamera(page, 480, 640);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    const cameraPlayers: HTMLMediaElement[] = [];
    Object.assign(window, { cameraPlayers });
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLVideoElement && this.srcObject) cameraPlayers.push(this);
      return play.call(this);
    };
  });
  await page.goto('/#movimento');
  await page.getByRole('button', { name: 'Attiva webcam', exact: true }).click();
  await expect(page.getByText('In cerca del movimento', { exact: true })).toBeVisible({
    timeout: 30000,
  });
  const preview = page.getByLabel('Webcam dal vivo');
  expect(
    await preview.evaluate((video) => {
      const players = (window as Window & { cameraPlayers?: HTMLMediaElement[] }).cameraPlayers;
      return players?.length === 1 && players[0] === video;
    }),
  ).toBe(true);
  const image = (await preview.boundingBox())!;
  expect(image.width / image.height).toBeCloseTo(480 / 640, 3);
  expect(await page.locator('.movement-overlay').boundingBox()).toEqual(image);
  await page.getByRole('button', { name: 'Spegni webcam', exact: true }).click();
  expect(
    await page
      .locator('.movement-video')
      .evaluate((video) => (video as HTMLVideoElement).srcObject),
  ).toBeNull();
});

test('fotocamera raggiungibile dalle impostazioni con gestione del permesso negato', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Permission denied', 'NotAllowedError');
    };
  });
  await page.goto('/');
  await navigate(page, 'Sensori e dispositivi');
  const camera = page.getByRole('region', { name: 'Prova della fotocamera' });
  await camera.getByRole('button', { name: 'Attiva webcam', exact: true }).click();
  await expect(camera.getByRole('alert')).toContainText('Permesso negato');
  await camera.getByRole('button', { name: 'Usa controlli manuali', exact: true }).click();
  await expect(camera.getByText('Senza webcam', { exact: true })).toBeVisible();
});

test('il profilo attivo applica domande semplificate e movimento ridotto', async ({ page }) => {
  await page.goto('/');
  await navigate(page, 'Profili');
  await openProfile(page, 'Sofia');
  await page.getByLabel('Corsa al bivio', { exact: true }).uncheck();
  await page.getByLabel('Domande semplificate').check();
  await page.getByLabel('Animazioni ridotte').check();
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await startMatch(page, ['Sofia'], 1, 1);
  await expect(page.getByText('Tocca a Sofia!', { exact: true })).toBeVisible();
  await expect(page.locator('.question-line h2')).toHaveText(
    'Le piante usano la luce del Sole per nutrirsi.',
  );
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  await expect(page.getByText('Versione semplificata', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, true);
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vedi risultati', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ben giocato, insieme!' })).toBeVisible();
});
