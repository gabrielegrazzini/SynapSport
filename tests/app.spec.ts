import { test, expect, type Page } from '@playwright/test';
import { quizExample } from '../src/modules/quiz/quiz';
import AxeBuilder from '@axe-core/playwright';

async function navigate(page: Page, name: string) {
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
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
  await navigate(page, 'Squadre e turni');
  await page.getByLabel('Turni per squadra').selectOption('1');
  await page.getByRole('button', { name: 'Inizia partita', exact: true }).click();
  await expect(
    page.getByText('Movimenti ignorati fino alla conferma.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, true);
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Prossimo turno', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
  await expect(page.getByText('Passa il SynapBand', { exact: false })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.locator('.score-row strong')).toHaveText(['10', '0']);
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, false);
  await page.getByRole('button', { name: 'Vedi risultati', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ben giocato, insieme!' })).toBeVisible();
  await expect(page.getByText('È un pareggio!', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ben giocato, insieme!' })).toBeVisible();
});

test('disconnessione e ricarica mettono in pausa senza perdere il punteggio', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Prova come ospite' }).click();
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await aimAndRelease(page, true);
  await page.getByRole('button', { name: 'Prossimo turno' }).click();
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await page.getByRole('button', { name: 'Simula disconnessione' }).click();
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Scocca la freccia', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ricollega simulatore' }).click();
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeEnabled();
  await page.getByRole('button', { name: 'Riprendi il turno' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeVisible();
  await expect(page.locator('.score-row strong')).toHaveText(['10']);
  await page.getByRole('button', { name: 'Riprendi il turno' }).click();
  await page.getByRole('button', { name: 'Come si gioca?' }).click();
  await page.getByRole('button', { name: 'Chiudi finestra' }).click();
  await expect(page.getByRole('button', { name: 'Riprendi il turno' })).toBeVisible();
  await expect(page.locator('.score-row strong')).toHaveText(['10']);
});

test('JSON importato richiede approvazioni locali e invalida le versioni modificate', async ({
  page,
}) => {
  await page.goto('/');
  await navigate(page, 'Quiz e materiali');
  await page.getByRole('tab', { name: 'Importa JSON' }).click();
  await page.getByLabel('Oppure incolla il JSON').fill('{');
  await page.getByRole('button', { name: 'Valida e importa' }).click();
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
  await page.getByRole('button', { name: 'Valida e importa' }).click();
  await expect(page.getByText('0 domande giocabili')).toBeVisible();
  await page.getByRole('button', { name: 'Approva semplificata', exact: true }).click();
  await expect(page.getByText('0 domande giocabili')).toBeVisible();
  await page.getByRole('button', { name: 'Approva standard', exact: true }).click();
  await expect(page.getByText('1 domande giocabili')).toBeVisible();
  await page.getByLabel('Versione standard', { exact: true }).fill('Una nuova domanda.');
  await expect(page.getByText('0 domande giocabili')).toBeVisible();
  await page.getByRole('button', { name: 'Approva standard', exact: true }).click();
  await page.getByLabel('Risposta corretta').selectOption('false');
  await expect(page.getByRole('button', { name: 'Approva standard', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Approva semplificata', exact: true }),
  ).toBeVisible();
});

test('creazione, preferenze, calibrazione e cancellazione completa del profilo', async ({
  page,
}) => {
  await page.goto('/');
  await navigate(page, 'Gruppi e profili');
  await page.getByRole('button', { name: 'Nuovo profilo' }).click();
  await page.getByLabel('Nome o soprannome').fill('Alex');
  await page.getByLabel('Braccio utilizzato').selectOption('left');
  await page.getByLabel('Domande con parole semplici').check();
  await page.getByRole('button', { name: 'Salva preferenze' }).click();
  const card = page
    .locator('.profile-card')
    .filter({ has: page.getByRole('heading', { name: 'Alex', exact: true }) });
  await expect(card.getByText('Braccio sinistro')).toBeVisible();
  await card.getByRole('button', { name: 'Calibra', exact: true }).click();
  await page.getByRole('button', { name: 'Raccogli per 5 secondi' }).click();
  const area = await page.locator('.calibration-space').boundingBox();
  expect(area).toBeTruthy();
  for (let n = 0; n < 30; n++) {
    await page.mouse.move(
      area!.x + area!.width * (0.42 + (n % 10) * 0.018),
      area!.y + area!.height * (0.42 + (n % 10) * 0.018),
    );
    await page.waitForTimeout(180);
  }
  await expect(page.getByRole('button', { name: 'Salva calibrazione' })).toBeEnabled();
  await page.getByRole('button', { name: 'Salva calibrazione' }).click();
  await expect(card.getByText('Calibrazione salvata')).toBeVisible();
  await page.reload();
  await navigate(page, 'Gruppi e profili');
  await expect(card.getByText('Calibrazione salvata')).toBeVisible();
  await page.getByRole('button', { name: 'Elimina Alex' }).click();
  await page.getByRole('button', { name: 'Elimina definitivamente' }).click();
  await expect(page.getByRole('heading', { name: 'Alex', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('synapsport.local.v1'))).not.toContain(
    'Alex',
  );
});

test('PDF con testo estraibile e download manuale del prompt', async ({ page }) => {
  await page.goto('/');
  await navigate(page, 'Quiz e materiali');
  await page.getByRole('tab', { name: 'PDF e prompt' }).click();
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
  await expect(page.getByLabel('Testo estratto o incollato')).toHaveValue('Il Sole e una stella.');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Scarica prompt', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('SynapSport-prompt-quiz.txt');
});

test('permesso webcam negato: messaggio comprensibile e alternativa manuale', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Attiva webcam' }).click();
  await expect(page.getByRole('alert')).toContainText('Permesso negato');
  await page.getByRole('button', { name: 'Usa controlli manuali', exact: true }).click();
  await page.getByRole('button', { name: 'Prova come ospite' }).click();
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
  await expect(page.getByRole('button', { name: 'Prova come ospite' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: 'Apri menu' }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Gruppi e profili', exact: true })
    .click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(external).toEqual([]);
});

test('accessibilità automatica delle cinque schermate principali', async ({ page }) => {
  await page.goto('/');
  for (const view of [
    'Campo di gioco',
    'Gruppi e profili',
    'Squadre e turni',
    'Quiz e materiali',
    'Sensori e dispositivi',
  ]) {
    await navigate(page, view);
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(result.violations, `Violazioni in ${view}`).toEqual([]);
  }
});

test('webcam senza una persona: il modello locale parte ma non autorizza il tiro', async ({
  page,
}) => {
  test.setTimeout(45000);
  await page.addInitScript(() => {
    // Simulate a camera source, not the pose recognizer: actual WASM/model inference runs.
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      const timer = setInterval(() => {
        ctx.fillStyle = '#ddd';
        ctx.fillRect(0, 0, 640, 480);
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
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Prova come ospite' }).click();
  await page.getByRole('button', { name: 'Attiva webcam', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Spegni webcam' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('Cerca il braccio nell’inquadratura')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Usa controlli manuali', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sono pronto', exact: true })).toBeEnabled();
});

test('il profilo attivo applica parole semplici, movimento ridotto e rilascio per mira stabile', async ({
  page,
}) => {
  await page.goto('/');
  await navigate(page, 'Gruppi e profili');
  const card = page
    .locator('.profile-card')
    .filter({ has: page.getByRole('heading', { name: 'Sofia', exact: true }) });
  await card.getByRole('button', { name: 'Preferenze', exact: true }).click();
  await page.getByLabel('Domande con parole semplici').check();
  await page.getByLabel('Animazioni ridotte').check();
  await page.getByLabel('Modalità di rilascio').selectOption('dwell');
  await page.getByRole('button', { name: 'Salva preferenze' }).click();
  await navigate(page, 'Squadre e turni');
  for (const name of ['Luca', 'Emma', 'Tommaso'])
    await page.getByRole('checkbox', { name, exact: true }).uncheck();
  await expect(page.getByLabel('Numero di squadre')).toHaveValue('1');
  await page.getByRole('button', { name: 'Rigenera squadre' }).click();
  await page.getByLabel('Turni per squadra').selectOption('1');
  await page.getByRole('button', { name: 'Inizia partita', exact: true }).click();
  await expect(page.locator('.player-heading h3')).toHaveText('Sofia');
  await expect(page.locator('.question-line h2')).toHaveText(
    'Le piante usano la luce del Sole per nutrirsi.',
  );
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  await expect(page.getByText('Versione semplificata', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  await page.getByRole('button', { name: 'Mira VERO', exact: true }).click();
  await expect(page.getByText('Centro! Risposta corretta.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vedi risultati', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ben giocato, insieme!' })).toBeVisible();
});
