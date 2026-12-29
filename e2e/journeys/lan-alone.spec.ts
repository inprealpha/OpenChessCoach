// Feature map: Offline mode, on the desktop's Wi-Fi address. That is plain http, where a browser gives no
// service worker: the app keeps itself there by its files' headers (lib/keep-app.svelte.ts).
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { webRoot } from '../../packages/backend/src/runtime.ts';
import { startVerifyInstance, type VerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { board, connection, expect, play, storedOnDevice, test } from '../fixtures/app.ts';

const lanAddress = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address ?? '';
const noProxy = [process.env.NO_PROXY ?? process.env.no_proxy, lanAddress].filter(Boolean).join(',');

test('on the plain Wi-Fi address the app opens with the desktop gone, plays, and takes the next version once it is back', { tag: '@browsers' }, async ({ playwright, browserName, isMobile, hasTouch, userAgent, viewport }) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'chess-coach-lan-'));
  // A context of Playwright's own is a private window, where Safari keeps no files.
  const context = await playwright[browserName].launchPersistentContext(join(dataDir, 'browser'), {
    env: { ...process.env, NO_PROXY: noProxy, no_proxy: noProxy }, viewport, ...(isMobile ? { isMobile, hasTouch } : {}), ...(userAgent ? { userAgent } : {}),
  });
  const page = await context.newPage();
  let app: VerifyInstance = await startVerifyInstance({ dataDir, host: '0.0.0.0' });
  const port = app.app.port;
  const url = app.url.replace('127.0.0.1', lanAddress);
  try {
    await page.goto(`${url}/#pair=${app.code}`);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    expect(await page.evaluate(() => isSecureContext)).toBe(false);
    await expect.poll(() => storedOnDevice(page, 'keptApp'), { timeout: 60_000 }).toBeTruthy();
    await page.close();

    await app.stop({ keepData: true });
    const alone = await context.newPage();
    const failed: string[] = [];
    alone.on('requestfailed', (r) => { if (!r.url().includes('/api/') && r.url() !== `${url}/`) failed.push(r.url()); });
    await alone.goto(`${url}/`);
    await expect(connection(alone)).toHaveText(/Desktop offline/);
    await expect(alone.getByRole('note')).toContainText('The board, Engine, Lessons and Puzzles are saved on this device.');
    await alone.goto(`${url}/#/engine-game`);
    await alone.getByRole('button', { name: 'Start the Engine Game' }).click();
    await play(alone, 'e2e4', 'Engine Game board');
    await expect(alone.getByRole('list', { name: 'Moves' }).getByRole('button')).toHaveCount(2);
    // Screens that weren't opened while the desktop was there.
    await alone.goto(`${url}/#/lesson/italian-game`);
    await alone.getByRole('button', { name: 'Start the Lesson' }).click();
    await expect(board(alone, 'Italian Game Lesson board')).toBeVisible();
    await alone.goto(`${url}/#/puzzles/italian-game`);
    await expect(alone.getByRole('region', { name: 'Puzzle' })).toContainText('Find the best move for');
    expect(failed).toEqual([]);
    await alone.close();

    // The desktop comes back with another version.
    const next = join(dataDir, 'next');
    cpSync(webRoot(), next, { recursive: true });
    const index = readFileSync(join(next, 'index.html'), 'utf8');
    const script = /\/assets\/index-[^"]+\.js/.exec(index)![0];
    renameSync(join(next, script), join(next, 'assets/index-next.js'));
    writeFileSync(join(next, 'index.html'), index.replace(script, '/assets/index-next.js'));
    writeFileSync(join(next, 'files.json'), readFileSync(join(next, 'files.json'), 'utf8').replace(script, '/assets/index-next.js'));
    app = await startVerifyInstance({ dataDir, port, host: '0.0.0.0', webRoot: next });
    const later = await context.newPage();
    await later.goto(`${url}/`);
    await expect(later.locator('script[src="/assets/index-next.js"]')).toHaveCount(1);
    await expect(connection(later)).toHaveText(/Desktop connected/);
    // That one opens alone too.
    await expect.poll(() => storedOnDevice(later, 'keptApp'), { timeout: 60_000 }).toContain('index-next.js');
    await later.close();
    await app.stop({ keepData: true });
    const again = await context.newPage();
    await again.goto(`${url}/#/lesson/italian-game`);
    await expect(again.getByRole('button', { name: 'Start the Lesson' })).toBeVisible();
    await expect(again.locator('script[src="/assets/index-next.js"]')).toHaveCount(1);
  } finally {
    await context.close();
    await app.stop({ keepData: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
