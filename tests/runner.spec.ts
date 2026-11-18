import { test, expect } from '@playwright/test';

test('ogni bivio aspetta il proprio tempo e accetta sia VERO sia FALSO', async ({ page }) => {
  test.setTimeout(45000);
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('same key'))
      errors.push(message.text());
  });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Gioca', exact: true }).click();
  await page.getByRole('button', { name: 'Prova la corsa', exact: true }).click();
  await expect(page.locator('.countdown-overlay')).toHaveCount(0, { timeout: 8000 });
  await page.getByRole('button', { name: 'Sono pronto', exact: true }).click();
  const choose = (value: boolean) =>
    page.getByRole('button', {
      name: value ? '← Corsia VERO' : 'Corsia FALSO →',
      exact: true,
    });
  const count = page.locator('.runner-question-count b');
  for (const [index, correct] of [true, false, true].entries()) {
    await choose(correct).click();
    await expect(choose(correct)).toHaveAttribute('aria-pressed', 'true');
    await expect(count).toHaveText(new RegExp(`^${index + 1}/`), { timeout: 11000 });
    // La nuova porta deve lasciare il tempo di cambiare corsia.
    await expect(choose(!correct)).toBeVisible();
    await expect(page.getByText('Ops! Porta sbagliata.', { exact: false })).toHaveCount(0);
  }
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('synapsport.local.v1')!));
  expect(saved.match.streak).toBe(3);
  expect(saved.match.lastResult.correct).toBe(true);
  expect(Object.values(saved.match.scores)).toEqual([30]);
  await expect(page.locator('.runner-question')).toHaveCount(1);
  expect(errors).toEqual([]);
});
