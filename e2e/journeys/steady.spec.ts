// The app stands still while it is used: nothing blinks, jumps or shows for an instant between one
// state and the next (everyFrame).
import type { Locator, Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import { isSoundGrade } from '../../packages/shared/src/grader.ts';
import { boxOf, connection, expect, fenOf, finishedReview, play, settled, square, test, type AppFixture } from '../fixtures/app.ts';
import { everyFrame } from '../fixtures/frames.ts';
import { answerTo, tryMove } from '../fixtures/second-chances.ts';

/** Holds back every answer of the desktop, as Wi-Fi in a busy house does. */
async function slowly(page: Page, ms: number): Promise<void> {
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    desktop.onMessage((message) => void setTimeout(() => ws.send(message), ms));
    ws.onMessage((message) => desktop.send(message));
  });
}

/** Lets a test take the connection to the desktop away for a while. Works from the next load on. */
async function losable(paired: Page): Promise<(ms: number) => Promise<void>> {
  await paired.addInitScript(() => {
    const open: WebSocket[] = [];
    const [Socket, ask] = [window.WebSocket, window.fetch];
    let gone = false;
    let back = 0;
    window.WebSocket = class extends Socket { constructor(url: string) { super(url); open.push(this); } } as typeof WebSocket;
    window.fetch = async (...what) => { if (gone) throw new TypeError('Load failed'); return ask(...what); };
    // As a phone does that is locked and picked up again.
    Object.assign(window, { drop: (ms: number) => { gone = true; for (const socket of open.splice(0)) socket.close(); clearTimeout(back); back = window.setTimeout(() => (gone = false), ms); } });
  });
  return (ms: number) => paired.evaluate((time) => (window as unknown as { drop(time: number): void }).drop(time), ms);
}

test.describe('on a phone', { tag: '@browsers' }, () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox can’t act as a phone');

  test('Safari adds nothing of its own to a tap', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    await expect(paired.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await paired.evaluate(() => {
      const hovers = (rules: CSSRuleList): string[] => [...rules].flatMap((rule) =>
        rule instanceof CSSMediaRule && rule.conditionText === '(hover: hover)' ? []
          : rule instanceof CSSStyleRule ? (rule.selectorText.includes(':hover') ? [rule.selectorText] : [])
            : 'cssRules' in rule ? hovers(rule.cssRules as CSSRuleList) : []);
      return {
        turnsGreyWhenTapped: [...document.querySelectorAll('button, a[href], summary, label')].map((el) => getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color')).filter((colour) => colour !== 'rgba(0, 0, 0, 0)'),
        zoomsOnTwoQuickTaps: getComputedStyle(document.documentElement).touchAction !== 'manipulation',
        staysHoveredAfterATap: [...document.styleSheets].flatMap((sheet) => hovers(sheet.cssRules)),
      };
    })).toEqual({ turnsGreyWhenTapped: [], zoomsOnTwoQuickTaps: false, staysHoveredAfterATap: [] });
  });

  // The real Safari of iOS 26 left them out: the words of a Game summary were gone for a tenth of a second on the way to the menu.
  test('nothing scrolls and fades in the picture of the last screen while the next one comes', async ({ paired, app }) => {
    await finishedReview(app);
    for (const [at, there] of [['review/1?view=score&start=1&ply=0', '.detail'], ['second-chances', '.line']] as const) {
      await paired.goto(`${app.url}/#/${at}`);
      await expect(paired.locator(there).first()).toBeVisible();
      await settled(paired);
      const { usually, held } = await paired.evaluate(() => {
        const both = () => [...document.querySelectorAll('main *')].filter((el) => {
          const { maskImage, overflowX, overflowY } = getComputedStyle(el);
          return maskImage !== 'none' && [overflowX, overflowY].includes('auto');
        }).map((el) => el.className);
        const usually = both();
        document.body.ariaBusy = 'true';
        const held = both();
        document.body.ariaBusy = null;
        return { usually, held };
      });
      expect(usually.length, at).toBeGreaterThan(0);
      expect(held, at).toEqual([]);
    }
  });

  test('the Winning Chances bar keeps its numbers while the Engine thinks', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    const numbers = paired.getByTestId('bar-percent');
    await expect(numbers).toHaveText(['47%', '53%']);
    const seen = await everyFrame(paired, () => [...document.querySelectorAll('[data-testid="bar-percent"]')].length, async () => {
      await play(paired, 'e2e4');
      await play(paired, 'g7g5');
      await expect(numbers).not.toHaveText(['47%', '53%']);
    });
    expect(seen).toEqual([2]);
  });

  test('a screen that waits for the desktop opens once and whole', async ({ paired, app, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright’s WebKit goes on drawing during a view transition, which Safari doesn’t');
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await slowly(paired, 60);
    await paired.goto(`${app.url}/#/menu`);
    await paired.reload();
    const screens = [
      ['Choose your move', 'Second chances'],
      [/^Your games/, 'Your games'],
      [/^Lessons/, 'Lessons'],
    ] as const;
    for (const [row, name] of screens) {
      const link = paired.getByRole('main').getByRole('link', { name: row }).first();
      await expect(link).toBeVisible();
      const seen = await everyFrame(paired, () => {
        const main = document.querySelector('main')!;
        return { name: main.querySelector('h1')?.textContent.trim(), waiting: [...main.querySelectorAll('p')].some((p) => p.innerText.endsWith('…') && getComputedStyle(p).opacity !== '0'), pieces: main.querySelectorAll('[role="gridcell"] img').length > 0 };
      }, async () => {
        await link.tap();
        await expect(paired.getByRole('heading', { level: 1, name })).toBeVisible();
        await paired.waitForTimeout(300);
      });
      expect(seen, `${name}`).toHaveLength(2);
      expect(seen[1]!.waiting).toBe(false);
      await paired.goBack();
    }
  });

  test('the form for a game from a position stays in sight until its board is there', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/engine-game?${new URLSearchParams({ side: 'white', moves: 'e2e4 e7e5 d1h5 b8c6' }).toString()}`);
    const start = paired.getByRole('button', { name: 'Play on' });
    await expect(start).toBeVisible();
    // The browser holds its picture of the old screen while the body is busy (lib/in-one.ts).
    await paired.evaluate(() => {
      const waited: string[] = [];
      Object.assign(window, { waited });
      new MutationObserver(() => { if (!document.body.ariaBusy && document.querySelector('main')!.textContent.includes('Loading…')) waited.push('Loading…'); }).observe(document.querySelector('main')!, { subtree: true, childList: true });
    });
    await start.tap();
    await expect(paired.getByRole('group', { name: 'Engine Game board' })).toBeVisible();
    expect(await paired.evaluate(() => (window as unknown as { waited: string[] }).waited)).toEqual([]);
  });

  test('a new board has its pieces from its first frame', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/lessons`);
    await expect(paired.getByRole('heading', { level: 1, name: 'Lessons' })).toBeVisible();
    // The service worker takes over during the first visit, and no picture loaded before counts any more.
    await paired.waitForFunction(() => navigator.serviceWorker.controller);
    await paired.waitForTimeout(500);
    // A browser lets go of a picture that nothing holds.
    await paired.requestGC();
    const seen = await everyFrame(paired, () => [...document.querySelectorAll<HTMLImageElement>('.sq .piece')].every((piece) => piece.complete), async () => {
      await paired.evaluate(() => { location.hash = '#/board'; });
      await expect(paired.locator('.sq .piece')).toHaveCount(32);
      await paired.waitForTimeout(300);
    });
    expect(seen).toEqual([true]);
  });

  test('words and buttons stay while a move is checked', async ({ paired, app }) => {
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await slowly(paired, 60);
    await paired.goto(`${app.url}/#/second-chances?game=1`);
    await paired.reload();
    const wrong = (await answerTo(app, await fenOf(paired))).uci;
    const seen = await everyFrame(paired, () => [document.querySelector('main .lead')?.textContent.trim(), [...document.querySelectorAll('main .late')].some((el) => getComputedStyle(el).opacity !== '0')], async () => {
      await tryMove(paired, wrong);
      await expect(paired.getByRole('button', { name: 'Try again' })).toBeVisible();
    });
    const words = (text: RegExp) => [expect.stringMatching(text), false];
    expect(seen).toEqual([words(/^(What would you play|Find a better move)/), words(/has a good answer to that/), words(/Mistake|Blunder|Inaccuracy/)]);
  });

  test('the answer in a Lesson stays where it is when its arrows come', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/lesson/italian-game`);
    await paired.getByRole('button', { name: 'Start the Lesson' }).click();
    const seen = await everyFrame(paired, () => document.querySelector('.side.answered')?.getBoundingClientRect().top, async () => {
      // The button stood where a square is now: a tap there at once is still the button's.
      await paired.waitForTimeout(500);
      await play(paired, 'e2e4', 'Italian Game Lesson board');
      await expect(paired.getByRole('list', { name: 'Arrow colours' })).toBeVisible();
      await paired.waitForTimeout(300);
    });
    expect(seen).toHaveLength(1);
  });

  test('a Review keeps its words while it is made and while the desktop looks further', async ({ paired, app }) => {
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await slowly(paired, 60);
    await paired.goto(`${app.url}/#/review/1`);
    await paired.reload();
    await expect(paired.getByRole('link', { name: /^Try (it|them) first/ })).toBeVisible();
    const seen = await everyFrame(paired, () => {
      const words = document.querySelector<HTMLElement>('.caption span');
      return words ? getComputedStyle(words).visibility === 'visible' && words.innerText : /worth another try/.test(document.querySelector('main')!.textContent);
    }, async () => {
      await paired.getByRole('button', { name: 'Start the Review' }).tap();
      await expect(paired.locator('.caption span:not(.unsettled)')).toBeVisible({ timeout: 60_000 });
      await paired.waitForTimeout(600);
    });
    // The offer, then the reason the desktop found. The Coach's own words come later.
    expect(seen.slice(0, 2)).toEqual([true, expect.stringMatching(/costs you a move/)]);
    expect(seen.length, JSON.stringify(seen)).toBeLessThanOrEqual(3);
  });

  /** Without the Coach, whose words come later and take the place of the app's. Says how many searches for words are done. */
  async function wordsAlone(paired: Page, app: AppFixture, ms: number): Promise<() => number> {
    const desktop = await CoachClient.connect(app.url, app.token);
    await desktop.request('settings.update', { coachProvider: 'off' });
    await desktop.close();
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    const searches = new Set<string>();
    let done = 0;
    await paired.routeWebSocket(/\/ws\b/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        const { id, type } = JSON.parse(String(message)) as { id: string; type: string };
        if (type === 'review.points') searches.add(id);
        server.send(message);
      });
      server.onMessage((message) => {
        const searched = searches.delete((JSON.parse(String(message)) as { id: string }).id);
        setTimeout(() => { ws.send(message); if (searched) done++; }, searched ? ms : 0);
      });
    });
    await paired.goto(`${app.url}/#/review/1`);
    await paired.reload();
    await paired.getByRole('button', { name: 'Start the Review' }).tap();
    await expect(paired.locator('.caption span')).toBeVisible({ timeout: 60_000 });
    return () => done;
  }

  test('words that a slow desktop could make better stay as they are while they are read', async ({ paired, app }) => {
    await wordsAlone(paired, app, 4000);
    const seen = await everyFrame(paired, () => document.querySelector<HTMLElement>('.caption span')!.innerText, () => paired.waitForTimeout(4000));
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toMatch(/costs you a move/);
    // Opened again, the move says what the desktop has found.
    await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
    for (let step = 0; step < 2; step++) await paired.getByRole('button', { name: 'Next move', exact: true }).click();
    await expect(paired.locator('.caption span')).toHaveText(/costs you a move/);
  });

  test('each move of a Review has its words as soon as it is on the board', async ({ paired, app }) => {
    const done = await wordsAlone(paired, app, 300);
    const desktop = await CoachClient.connect(app.url, app.token);
    const { review } = await desktop.request('review.get', { gameId: 1 });
    await desktop.close();
    await expect.poll(done).toBe(review!.moves.filter((m) => !isSoundGrade(m.grade)).length);
    const seen = await everyFrame(paired, () => getComputedStyle(document.querySelector('.caption span')!).visibility, async () => {
      for (let step = 0; step < 6; step++) await paired.getByRole('button', { name: 'Previous move', exact: true }).click();
    });
    expect(seen).toEqual(['visible']);
  });

  test('a refused move says why, and nothing under the board moves', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    await expect(paired.getByRole('tablist')).toBeVisible();
    const seen = await everyFrame(paired, () => document.querySelector('[role="tablist"]')!.getBoundingClientRect().top, async () => {
      const [from, to] = [await square(paired, 'f1').boundingBox(), await square(paired, 'f5').boundingBox()];
      await paired.mouse.move(from!.x + 20, from!.y + 20);
      await paired.mouse.down();
      await paired.mouse.move(to!.x + 20, to!.y + 20, { steps: 4 });
      await paired.mouse.up();
      await expect(paired.locator('.board-status.feedback')).toBeInViewport();
    });
    expect(seen).toHaveLength(1);
  });

  test('two quick taps do one thing, not also what the first one put under the finger', async ({ paired, app }) => {
    // A busy machine can put more than half a second between them. Those are two taps, and the app does both.
    const QUICK_MS = 480;
    await paired.addInitScript(() => {
      const taps: number[] = [];
      Object.assign(window, { taps });
      addEventListener('click', () => taps.push(performance.now()), true);
    });
    const twice = async (from: string, thing: Locator, apart: number, before?: string) => {
      for (;;) {
        if (before) await paired.goto(`${app.url}/#/${before}`);
        await paired.goto(`${app.url}/#/${from}`);
        await paired.reload();
        await expect(thing).toBeEnabled();
        await thing.scrollIntoViewIfNeeded();
        const box = (await boxOf(thing));
        const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
        const first = paired.touchscreen.tap(...at);
        await new Promise((next) => setTimeout(next, apart));
        await Promise.all([first, paired.touchscreen.tap(...at)]);
        await paired.waitForTimeout(800);
        await settled(paired);
        const [one, two] = await paired.evaluate(() => (window as unknown as { taps: number[] }).taps);
        if (two! - one! < QUICK_MS) return;
      }
    };
    const button = (name: string) => paired.getByRole('button', { name, exact: true });
    for (const apart of [90, 330]) {
      await twice('puzzles', button('Hint'), apart);
      await expect(button('Show the solution')).toBeVisible();
      await twice('lessons', paired.getByRole('navigation', { name: 'Tracks' }).getByRole('link').first(), apart);
      await expect(paired.getByRole('heading', { level: 1, name: 'Lessons' })).toBeVisible();
      // Back to the Lessons before it, and not a step further. They are opened anew for each try: a slow
      // second tap may have led on from them.
      await twice('board', paired.locator('a.back', { hasText: 'Lessons' }), apart, 'lessons');
      await expect(paired.getByRole('heading', { level: 1, name: 'Lessons' })).toBeVisible();
      await twice('lesson/italian-game', button('Start the Lesson'), apart);
      await expect(paired.locator('.sq')).toHaveCount(64);
      await expect(paired.locator('.sq.selected')).toHaveCount(0);
    }
    // The same button twice is two presses.
    await paired.goto(`${app.url}/#/board`);
    for (const move of ['e2e4', 'e7e5']) await play(paired, move);
    const back = await boxOf(button('Previous move'));
    for (let tap = 0; tap < 2; tap++) await paired.touchscreen.tap(back.x + back.width / 2, back.y + back.height / 2);
    await expect(square(paired, 'e2')).toHaveAccessibleName(/pawn/);
  });

  test('a press does what was under the finger as it went down, though the page moves before it comes up', async ({ paired, app }) => {
    // What comes in above moves everything down while the button is held, by its own height or more.
    const press = async (thing: Locator, meanwhile: 'moves' | 'goes', slides = 0) => {
      await settled(paired);
      await thing.scrollIntoViewIfNeeded();
      const box = await boxOf(thing);
      await thing.evaluate((el, goes) => addEventListener('pointerdown', () => {
        if (goes) return el.remove();
        const above = document.createElement('div');
        above.style.height = `${el.getBoundingClientRect().height + 8}px`;
        el.closest('main')!.style.overflowAnchor = 'none';
        el.closest('ul, nav, form, section')!.before(above);
      }, { once: true }), meanwhile === 'goes');
      await paired.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await paired.mouse.down();
      if (meanwhile === 'moves') await expect.poll(async () => (await boxOf(thing)).y - box.y).toBeGreaterThan(box.height);
      if (slides) await paired.mouse.move(box.x + box.width / 2 - slides, box.y + box.height / 2);
      await paired.mouse.up();
    };
    await paired.goto(`${app.url}/#/menu`);
    await press(paired.getByRole('link', { name: /^Lessons/ }).first(), 'moves');
    await expect(paired.getByRole('heading', { level: 1, name: 'Lessons' })).toBeVisible();
    // Who slides off it means to let it be.
    await paired.goto(`${app.url}/#/menu`);
    await press(paired.getByRole('link', { name: /^Lessons/ }).first(), 'moves', 60);
    await paired.waitForTimeout(500);
    await expect(paired).toHaveURL(/#\/menu$/);
    // What takes the place of a thing that went wasn't pressed.
    await paired.goto(`${app.url}/#/menu`);
    await press(paired.getByRole('link', { name: /^Lessons/ }).first(), 'goes');
    await paired.waitForTimeout(500);
    await expect(paired).toHaveURL(/#\/menu$/);
  });

  test('a connection that is back within a moment changes nothing in sight', async ({ paired, app }) => {
    const drop = await losable(paired);
    await expect.poll(async () => (await app.rows('game_scans')).length).toBe(1);
    await paired.goto(`${app.url}/#/board`);
    await paired.reload();
    for (const where of ['menu', 'games', 'profile', 'lesson/italian-game']) {
      await paired.goto(`${app.url}/#/${where}`);
      await paired.waitForTimeout(500);
      const seen = await everyFrame(paired, () => [document.querySelector('main')!.innerText, document.querySelector('main')!.offsetHeight], async () => {
        await drop(700);
        await paired.waitForTimeout(1500);
      });
      expect(seen, where).toHaveLength(1);
    }
    // What is asked for meanwhile waits for it.
    await drop(700);
    await paired.evaluate(() => { location.hash = '#/games'; });
    await expect(paired.getByRole('link', { name: /^Review: / })).toBeVisible();
    // One that stays away is said to be.
    await drop(60_000);
    await expect(connection(paired)).toHaveText(/Desktop offline/);
  });

  test.describe('with a Coach that takes a moment', () => {
    // Long enough that the connection goes before the answer's first words, also on a slow computer: one that has begun isn't asked for again.
    test.use({ appOptions: { chunkDelayMs: 1000 } });
    test('what was asked just before the connection was lost is still answered', async ({ paired, app }) => {
      const drop = await losable(paired);
      await paired.goto(`${app.url}/#/board`);
      await paired.reload();
      await paired.getByLabel('Your Why Question').fill('What should I look at?');
      // The moment it is sent: an answer that has begun isn't asked for again, and on a busy machine it had.
      await paired.evaluate(() => {
        const { send } = WebSocket.prototype;
        WebSocket.prototype.send = function (data) {
          send.call(this, data);
          if (!String(data).includes('"coach.ask"')) return;
          WebSocket.prototype.send = send;
          (window as unknown as { drop(time: number): void }).drop(500);
        };
      });
      await paired.keyboard.press('Enter');
      await expect(paired.getByText('What should I look at?')).toBeVisible();
      await expect(paired.getByText('That answers your Why Question.')).toBeVisible();
      await expect(paired.getByText(/can’t be reached/)).toHaveCount(0);
      // A screen that was reading when it went shows what it read.
      await paired.evaluate(() => { location.hash = '#/profile'; });
      await paired.waitForFunction(() => document.querySelector('h1')?.textContent === 'Player Profile');
      await drop(500);
      await paired.waitForTimeout(1000);
      await expect(paired.getByText(/couldn’t work this out/)).toHaveCount(0);
      // Nor did the desktop fail at what it was asked while it was away.
      await paired.evaluate(() => { location.hash = '#/'; });
      await drop(60_000);
      await paired.evaluate(() => { location.hash = '#/profile'; });
      // What stood there before stays, and the rest says why it is empty.
      await expect(paired.getByRole('region', { name: 'How you play' })).toContainText('From your last');
      await expect(paired.getByText(/couldn’t work this out/)).toHaveCount(0);
    });
  });

  test('words that go on under the bar at the foot fade into it, and the last ones do not', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/lesson/threats`);
    await paired.getByRole('button', { name: 'Start the Lesson' }).click();
    const panel = paired.locator('.panel-body');
    const faded = () => panel.evaluate((e) => getComputedStyle(e).maskImage !== 'none');
    await expect.poll(faded).toBe(true);
    await panel.evaluate((e) => e.scrollTo(0, e.scrollHeight));
    await expect.poll(faded).toBe(false);
  });

  test('a swipe back keeps the picture that Safari already shows', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/lessons`);
    await paired.evaluate(() => {
      const held = { count: 0 };
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (change) => { held.count++; return start(change); };
      Object.assign(window, { held });
    });
    const holds = () => paired.evaluate(() => (window as unknown as { held: { count: number } }).held.count);
    const forth = async () => {
      await paired.evaluate(() => { location.hash = '#/puzzles'; });
      await expect(paired.locator('.sq')).toHaveCount(64);
    };
    await forth();
    expect(await holds()).toBe(1);
    await paired.goBack();
    expect(await holds()).toBe(2);
    await forth();
    // No browser of Playwright's can be swiped. Safari says so with this.
    await paired.evaluate(() => Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { get: () => true }));
    await paired.goBack();
    await expect(paired.getByRole('heading', { level: 1, name: 'Lessons' })).toBeVisible();
    expect(await holds()).toBe(3);
  });
});

test('two steps in quick succession end on the second', async ({ paired, app }) => {
  await paired.goto(`${app.url}/#/puzzles`);
  await expect(paired.getByRole('heading', { level: 1, name: 'Puzzles' })).toBeVisible();
  // The browser shows a new step a frame later, so the second one overtakes the first.
  await paired.evaluate(async () => {
    const arrives = () => new Promise((resolve) => addEventListener('hashchange', resolve, { once: true }));
    const first = arrives();
    location.hash = '#/second-chances';
    await first;
    const second = arrives();
    location.hash = '#/second-chances?game=1';
    await second;
  });
  // The seeded game has something to try, and only its own page leads to the whole game.
  await expect(paired.getByText('Find a better move for')).toBeVisible();
});
