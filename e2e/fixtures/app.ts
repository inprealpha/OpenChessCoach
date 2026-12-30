// Journey fixtures: a fresh verify-mode instance per test and helpers that drive the web app
// the way a Player does, by accessible name. Database readback goes through the verify route.
import type { IncomingMessage } from 'node:http';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { expect, test as base, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { startVerifyInstance, type VerifyInstance, type VerifyOptions } from '../../packages/backend/src/verify/instance.ts';
import type { ScriptedReply } from '../../packages/backend/src/coach/fake.ts';
import { READABLE_TABLES } from '../../packages/backend/src/db.ts';
import type { Seed } from '../../packages/backend/src/verify/runs.ts';

export interface AppFixture extends VerifyInstance {
  /** Reads a table back from the instance's database. */
  rows<T = Record<string, unknown>>(table: string): Promise<T[]>;
  /** Scripts the fake Coach's next reply. */
  script(body: ScriptedReply): Promise<void>;
}

interface Options {
  seed: Seed;
  appOptions: Omit<VerifyOptions, 'seed'>;
}

export const test = base.extend<Options & { app: AppFixture; paired: Page }>({
  // Firefox has no mobile mode and refuses the option. Its size and touch screen still apply.
  browser: [async ({ browser }, use) => {
    if (browser.browserType().name() === 'firefox') {
      const open = browser.newContext.bind(browser);
      browser.newContext = (options) => open({ ...options, isMobile: undefined });
    }
    await use(browser);
  }, { scope: 'worker' }],
  // Playwright's Firefox reports a reload as aborted when it starts within milliseconds of the load
  // before it, though the app loads. Let that load settle and reload again, so the journey goes on
  // from a whole load.
  page: async ({ page, browserName }, use) => {
    atAPersonsPace(page);
    if (browserName === 'firefox') {
      const reload = page.reload.bind(page);
      page.reload = async (options) => {
        for (let attempt = 1; ; attempt++) {
          try {
            return await reload(options);
          } catch (error) {
            if (attempt === 5 || !/NS_BINDING_ABORTED|NS_ERROR_FAILURE/.test(String(error))) throw error;
            await page.waitForTimeout(250);
          }
        }
      };
      // It also reports a visit to about:blank as interrupted by itself, though the page gets there.
      const goto = page.goto.bind(page);
      page.goto = async (url, options) => {
        try {
          return await goto(url, options);
        } catch (error) {
          if (url !== 'about:blank' || !/interrupted by another navigation to "about:blank"/.test(String(error))) throw error;
          await page.waitForURL('about:blank');
          return null;
        }
      };
    }
    await use(page);
  },
  seed: ['default', { option: true }],
  appOptions: [{}, { option: true }],
  app: async ({ seed, appOptions }, use) => {
    const instance = await startVerifyInstance({ seed, chunkDelayMs: 0, ...appOptions });
    const app: AppFixture = Object.assign(instance, {
      // Read straight from the instance's database: a pairing reset revokes the fixture's token.
      async rows<T>(table: string): Promise<T[]> {
        if (!(READABLE_TABLES as readonly string[]).includes(table)) throw new Error(`Unknown table ${table}`);
        return instance.app.db.prepare(`SELECT * FROM ${table}`).all() as T[];
      },
      async script(body: ScriptedReply): Promise<void> {
        instance.coach.script(body);
      },
    });
    await use(app);
    await instance.stop();
  },
  /** A page already paired with the instance, through the pairing link the QR code carries. */
  paired: async ({ page, app }, use) => {
    // In CI, WebKit's first page of a test has hung for the whole test: say what it was waiting for.
    const waiting = new Set<string>();
    const asked = (r: Request) => waiting.add(new URL(r.url()).pathname);
    const answered = (r: Request) => waiting.delete(new URL(r.url()).pathname);
    page.on('request', asked).on('requestfinished', answered).on('requestfailed', answered);
    // The desktop runs in this process, so Node says what reached it.
    const reached: string[] = [];
    const onStart = (message: unknown) => reached.push(`asked ${(message as { request: IncomingMessage }).request.url}`);
    const onFinish = (message: unknown) => reached.push(`answered ${(message as { request: IncomingMessage }).request.url}`);
    subscribe('http.server.request.start', onStart);
    subscribe('http.server.response.finish', onFinish);
    try {
      await page.goto(`${app.url}/#pair=${app.code}`, { timeout: 60_000 });
    } catch (error) {
      const state = await Promise.race([page.evaluate(() => `${document.readyState}, ${location.origin}, ${document.body?.childElementCount} parts`).catch(String), new Promise((done) => setTimeout(() => done('no answer'), 5_000))]);
      throw new Error(`The app's first page didn't load. ${await desktopSays(app)} The page: ${String(state)}. Still waiting for: ${[...waiting].join(', ') || 'nothing'}. What reached the desktop: ${reached.slice(0, 20).join(', ') || 'nothing'}.`, { cause: error });
    } finally {
      unsubscribe('http.server.request.start', onStart);
      unsubscribe('http.server.response.finish', onFinish);
    }
    page.off('request', asked).off('requestfinished', answered).off('requestfailed', answered);
    await expect(connection(page)).toHaveText(/Desktop connected/);
    // About once in a thousand journeys a page has lost the desktop and not found it again: say what passed between them.
    const said: string[] = [];
    const say = (what: string, url: string) => said.push(`${new Date().toISOString().slice(11, 23)} ${what} ${new URL(url).pathname}`);
    page.on('request', (r) => say('asked', r.url())).on('requestfinished', (r) => say('answered', r.url())).on('requestfailed', (r) => say('failed', r.url()));
    page.on('websocket', (ws) => {
      say('opened', ws.url());
      ws.on('close', () => say('closed', ws.url()));
    });
    arrives(page);
    await use(page);
    const { status, expectedStatus } = base.info();
    if (status !== expectedStatus && !page.isClosed() && await connection(page).filter({ hasText: /Desktop connected/ }).count() === 0) {
      console.log(`The page had lost the desktop. ${await desktopSays(app)} What passed between them last:\n${said.slice(-40).join('\n')}`);
    }
  },
});

/** When each page's last tap was, and whether it was on a square. */
const lastTap = new WeakMap<Page, { at: number; square: boolean }>();
/** The app may take two taps within this time for one intention (lib/second-tap.ts). */
const PERSONS_PACE_MS = 900;

/**
 * A person reads what a tap brought before tapping on that, and the app does nothing on a tap that comes sooner.
 * So a journey's taps wait for that too, except from square to square. For quicker ones, use `page.touchscreen`.
 */
function atAPersonsPace(page: Page): void {
  const touch = page.touchscreen.tap.bind(page.touchscreen);
  page.touchscreen.tap = async (x, y) => {
    await touch(x, y);
    lastTap.set(page, { at: Date.now(), square: false });
  };
  const twice = page.mouse.dblclick.bind(page.mouse);
  page.mouse.dblclick = async (...at) => {
    await settled(page).catch(() => undefined);
    await twice(...at);
    lastTap.set(page, { at: Date.now(), square: false });
  };
  const locators = Object.getPrototypeOf(page.locator('body')) as Record<'click' | 'tap', (this: Locator, options?: object) => Promise<void>> & { paced?: true };
  if (locators.paced) return;
  locators.paced = true;
  for (const way of ['click', 'tap'] as const) {
    const tap = locators[way];
    locators[way] = async function (options) {
      const on = this.page();
      const square = /\^[a-h][1-8],/.test(String(this));
      const last = lastTap.get(on);
      if (last && !(square && last.square)) {
        await settled(on).catch(() => undefined);
        await new Promise((go) => setTimeout(go, last.at + PERSONS_PACE_MS - Date.now()));
      }
      await tap.call(this, options);
      lastTap.set(on, { at: Date.now(), square });
    };
  }
}

/** From here on, going somewhere ends once its screen is there: the one before stays in sight until then. */
function arrives(page: Page): void {
  for (const way of ['goto', 'goBack', 'goForward', 'reload'] as const) {
    const go = page[way].bind(page) as (...to: unknown[]) => Promise<Response | null>;
    Object.assign(page, { [way]: async (...to: unknown[]) => {
      const response = await go(...to);
      // The page hears of a new address just after it has it. One that loads itself anew meanwhile can't say so.
      await page.evaluate(() => new Promise((heard) => setTimeout(heard))).catch(() => undefined);
      await settled(page);
      return response;
    } });
  }
}

export { expect };

/** Whether the desktop still answers, asked past the page. */
function desktopSays(app: AppFixture): Promise<string> {
  return fetch(`${app.url}/api/health`, { signal: AbortSignal.timeout(5_000) })
    .then((r) => `The desktop answers ${r.status}.`, (e: unknown) => `The desktop doesn't answer (${String(e)}).`);
}

/** One refused launch as if the desktop had changed while this tab was
 * closed. Keep the actual pairing request and subsequent session checks.
 * The service worker can consume a routed session before Playwright sees it. */
export async function launchAfterRefusal(tab: Page, app: AppFixture, pause?: () => Promise<void>) {
  if (pause) await tab.exposeFunction('holdLaunch', pause);
  await tab.addInitScript(() => {
    if (!location.hash.startsWith('#pair=')) return;
    const original = window.fetch;
    let refused = false;
    window.fetch = async (input, init) => {
      if (!refused && input === '/api/session') {
        refused = true;
        return new Response(null, { status: 401 });
      }
      const result = await original(input, init);
      if (input === '/api/pair') await (window as Window & { holdLaunch?: () => Promise<void> }).holdLaunch?.();
      return result;
    };
  });
  await tab.goto(app.url + '/#pair=' + app.code);
}

export function connection(page: Page): Locator {
  return page.getByRole('status', { name: 'Connection' });
}

/** Answers first run's questions without an online account, and waits until they are saved: a page opened sooner has no level. */
export async function setUp(page: Page, start: 'Skip to the main menu' | 'Start with this Lesson' = 'Skip to the main menu'): Promise<void> {
  await page.getByRole('button', { name: 'Choose my level instead' }).click();
  const go = page.getByRole('button', { name: start });
  await go.click();
  await expect(go).toHaveCount(0);
}

/** Makes a game's Review with everything the Coach writes about it, for a journey that isn't about how those arrive. */
export async function finishedReview(app: AppFixture, gameId = 1): Promise<void> {
  const desktop = await CoachClient.connect(app.url, app.token);
  const { moments } = await desktop.request('review.start', { gameId });
  await desktop.request('review.explain', { gameId });
  for (const { ply } of moments) await desktop.request('review.explain', { gameId, ply });
  await desktop.close();
}

/** As when the Player turned Auto reply off before: they move for both sides of a Review. Reloads the page. */
export async function bothSides(page: Page): Promise<void> {
  await page.evaluate(() => localStorage.setItem('choice:review-replies', 'manual'));
  await page.reload();
}

/** Ends the seeded game with 18. Qf3, a Mistake where Qe2 was best. */
export function endWithQf3(app: AppFixture): void {
  const { moves } = app.app.db.prepare('SELECT moves FROM games WHERE id = 1').get() as { moves: string };
  app.app.db.prepare('UPDATE games SET moves = ? WHERE id = 1').run([...moves.split(' ').slice(0, 34), 'd1f3'].join(' '));
}

/** Waits until the Review is made: it opens on its costliest key moment. */
export async function reviewMade(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Next key moment' })).toBeVisible({ timeout: 90_000 });
}

/** Opens the summary of a finished Review: the overview, the key moments and, on a phone, every move. */
export async function openSummary(page: Page): Promise<Locator> {
  const options = page.getByRole('button', { name: 'Review options' });
  await expect(page.getByRole('button', { name: 'Start the Review' })).toHaveCount(0);
  await options.click({ timeout: 90_000 });
  await page.getByRole('menuitem', { name: /^(Game summary|Summary and all moves)$/ }).click({ timeout: 90_000 });
  const summary = page.getByRole('region', { name: 'Game summary' });
  await expect(summary).toBeVisible();
  return summary;
}

export function board(page: Page, name?: string): Locator {
  return name ? page.getByRole('group', { name }) : page.locator('.board[role="group"]');
}

export function square(page: Page, sq: string, boardName?: string): Locator {
  return board(page, boardName).getByRole('button', { name: new RegExp(`^${sq},`) });
}

/** Plays a move in UCI by clicking its two squares, and a promotion piece if needed. */
export async function play(page: Page, uci: string, boardName?: string): Promise<void> {
  await square(page, uci.slice(0, 2), boardName).click();
  await square(page, uci.slice(2, 4), boardName).click();
  const promo = uci[4];
  if (promo) {
    const names: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
    await page.getByRole('button', { name: `Promote to ${names[promo]}` }).click();
  }
}

/** Until the next screen or position is ready, the one before is still in sight. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toHaveAttribute('aria-busy');
}

/** Where it stands. From one screen to the next the old board goes just before the new one comes, and then there is none to measure. */
export async function boxOf(shown: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  let box: Awaited<ReturnType<Locator['boundingBox']>> = null;
  await expect.poll(async () => (box = await shown.boundingBox())).not.toBeNull();
  return box!;
}

export async function fenOf(page: Page, boardName?: string): Promise<string> {
  await settled(page);
  return (await board(page, boardName).getAttribute('data-fen')) ?? '';
}

/** The Coach's panel: a region, or on the Board's Coach tab, that tab's panel (#52). */
export function coachPanel(page: Page): Locator {
  return page.getByRole('region', { name: 'Coach' }).or(page.getByRole('tabpanel', { name: 'Coach' }));
}

/** On a phone, an answered Puzzle or second chance keeps the Ask box behind Ask why. On a desktop it is always there. */
export async function openQuestion(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(Ask|Say) why$/, exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Your Why Question' })).toBeFocused();
}

/** Waits until the Coach has finished its reply (no entry still streaming). */
export async function coachIdle(page: Page): Promise<void> {
  await expect(coachPanel(page).locator('[aria-busy="true"]')).toHaveCount(0);
}

/** Resigns an Engine Game: Resign, then Yes, resign in the confirmation. */
/** Picks an item from an Engine Game's ⋯ Game menu: Offer a draw, Resign or New game. */
export async function gameMenu(page: Page, item: 'Offer a draw' | 'Resign' | 'New game'): Promise<void> {
  await page.getByRole('button', { name: 'Game options' }).click();
  await page.getByRole('menu', { name: 'Game options' }).getByRole('menuitem', { name: item }).click();
}

export async function resign(page: Page): Promise<void> {
  await gameMenu(page, 'Resign');
  await page.getByRole('alertdialog', { name: 'Resign this game?' }).getByRole('button', { name: 'Yes, resign' }).click();
}

/**
 * Holds the desktop's Engine: from `hold()` to `release()` it starts no new analysis, so a Review
 * stays where it has got to while a journey reloads the page or drops the connection.
 */
export function engineGate(instance: VerifyInstance): { hold(): void; release(): void } {
  const engine = instance.app.context.desktopEngine;
  const analyse = engine.analyse.bind(engine);
  let held: Promise<void> | undefined;
  let open = () => {};
  engine.analyse = async (fen) => {
    await held;
    return analyse(fen);
  };
  return {
    hold: () => void (held ??= new Promise((resolve) => (open = resolve))),
    release: () => {
      open();
      held = undefined;
    },
  };
}

/** A value from the web app's offline store (IndexedDB), as the device saved it. */
export function storedOnDevice(page: Page, key: string): Promise<unknown> {
  return page.evaluate(
    (k) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('ai-chess-coach', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('kv').objectStore('kv').get(k);
          get.onsuccess = () => resolve(get.result ?? null);
          get.onerror = () => reject(get.error);
        };
      }),
    key,
  );
}

/** Sets up a pasted FEN or PGN on the Board. */
export async function setUpBoard(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Set up a position' }).click();
  await page.getByRole('textbox', { name: /a FEN .* or a PGN/ }).fill(text);
  await page.getByRole('button', { name: 'Set up', exact: true }).click();
}
