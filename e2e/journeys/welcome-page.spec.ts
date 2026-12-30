// Serve the same static files a visitor receives. Local tests never visit a live site.
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const url = 'https://inprealpha.github.io/OpenChessCoach/';
test.beforeEach(async ({ page }) => {
  await page.route(url + '**', async route => {
    const asset = new URL(route.request().url()).pathname.split('/').at(-1) || 'index.html';
    await route.fulfill({ path: fileURLToPath(new URL('../../site/' + asset, import.meta.url)) });
  });
});

test('a phone visitor can solve both sides before setup and choose a desktop system', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(url);
  const square = (name: string) => page.locator(`[data-square="${name}"]`);
  await expect(page.locator('#board')).toBeInViewport({ ratio: 1 });
  await square('d8').click();
  await square('h4').click();
  await expect(page.locator('#moves')).toContainText('Qh4#');
  await page.getByRole('button', { name: /Switch sides/ }).click();
  await square('g2').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.locator('#moves')).toContainText('3. g3');
  await expect(page.getByText(/^Choose the system on your desktop/)).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(['Windows', 'macOS', 'Linux']);
  await page.getByRole('tab', { name: 'Windows' }).click();
  await expect(page.getByRole('link', { name: 'Download for Windows' })).toHaveAttribute('href', /releases\/latest\/download\/OpenChessCoach-Setup\.exe$/);
  await expect(page.locator('#commands')).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(url + '#macos');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'macOS' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#terminal')).toContainText('Open the app called Terminal');
  await expect(page.getByRole('link', { name: 'Download for Windows' })).toBeHidden();
  await expect(page.locator('#commands')).toContainText('releases/latest/download/install.sh');
  await expect(page.getByRole('tabpanel')).toContainText('Try a sample Review');
  await page.getByText('How do I remove it or report a bug?').click();
  await expect(page.getByText(/Keep terminal screenshots, QR codes, pairing codes, private addresses/)).toBeVisible();
});

test('sharing a private preview with the clipboard blocked offers only the puzzle', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.goto(url + 'preview/?private=example#linux');
  await page.locator('#reveal').click();
  await page.locator('#share').click();
  await expect(page.locator('#share-status pre')).toHaveText('White just played g4. Can you find mate in one? 1. f3 e5 2. g4');
  await expect(page.locator('#link')).toBeHidden();
  await page.locator('#copy').click();
  await expect(page.locator('#copied')).toContainText('touch and hold');
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(await page.innerText('#commands'));
});
