// A Player who presses anything, in an order that a seed fixes. Every state that a screen showed on the
// way is read, and some things must hold in each, whatever was pressed: the Player tries before being told
// (ADR 0016), no Move Grade comes before the move, the question is about the board, every screen has a
// way on, and nothing is saved twice.
import type { Page } from '@playwright/test';
import { desktopThreads } from '../../packages/backend/src/engine/node-engine.ts';
import { EnginePool } from '../../packages/backend/src/engine/pool.ts';
import { memoryOnDisk, remembering } from '../../packages/backend/src/verify/remembered-engine.ts';
import { legalMoves, playUci, turnOf } from '../../packages/shared/src/chess.ts';
import { expect, fenOf, test } from '../fixtures/app.ts';
import { placeOf, screenFor, toldIn, type Question, type ScreenName } from './screens.ts';

const STEPS = Number(process.env.STEPS ?? 60);
const [first = 1, last = first] = (process.env.SEEDS ?? '1-3').split('-').map(Number);
const SCREENS = (process.env.SCREENS?.split(',') ?? ['second-chances', 'puzzles', 'lessons', 'live-coaching']) as ScreenName[];
// Every walk starts with the same games: after the first, the Engine's answers are remembered, as in `npm run verify`.
test.use({ appOptions: { engineStarter: async () => remembering(await EnginePool.start(desktopThreads()), memoryOnDisk('.verify')) } });
/** The longest that the app may take over a move while the desktop is there. */
const PATIENCE = 13_000;

/** The same numbers from 0 to 1 for the same seed (mulberry32). */
const randomFrom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

interface Shown { fen: string; words: string; coach: string; labels: string; graded: boolean }

/** Keeps every state of the screen, also one that shows for a single frame. */
function keepWhatShows(): void {
  const shown: Shown[] = [];
  Object.assign(window, { shown });
  const look = () => {
    const screen = document.querySelector<HTMLElement>('.screen');
    if (!screen) return;
    const labels = [...screen.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')!).filter((l) => !/^[a-h][1-8](,|$)/.test(l));
    const now = {
      fen: screen.querySelector('.board')?.getAttribute('data-fen') ?? '',
      words: screen.innerText,
      coach: screen.querySelector<HTMLElement>('[aria-label="Coach conversation"]')?.innerText ?? '',
      labels: labels.join('\n'),
      graded: !!screen.querySelector('.grade') || labels.some((l) => /^(Best|Good|Inaccuracy|Mistake|Blunder) on [a-h][1-8]$/.test(l)),
    };
    const before = shown.at(-1);
    if (!before || now.fen !== before.fen || now.words !== before.words || now.labels !== before.labels || now.graded !== before.graded) shown.push(now);
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
}

const wordsOf = (page: Page) => page.locator('.screen').innerText({ timeout: 500 }).catch(() => '');

for (const name of SCREENS) for (let seed = first; seed <= last; seed++) {
  test(`${name}, walk ${seed}`, async ({ paired: page, app, context }) => {
    const random = randomFrom(seed);
    const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
    const screen = await screenFor(name, app, random);
    const live = name === 'live-coaching';
    const steps: string[] = [];
    const found = new Map<string, string>();
    const report = (what: string, detail: string) => { if (!found.has(what)) found.set(what, `${detail}\n  after: ${steps.slice(-8).join(' > ')}`); };
    page.on('pageerror', (error) => report('An error in the page', String(error)));

    await page.addInitScript(keepWhatShows);
    if (random() < 0.5) await page.setViewportSize({ width: 390, height: 844 });
    const open = () => page.goto(`${app.url}/${screen.open}`);
    await open();
    await page.reload();
    await expect(page.locator('.screen')).toBeVisible();

    let question: Question | undefined;
    let online = true;
    let results = 0;
    /** The Player asked why: the Coach's answer may go on to the next question's move, as the reason. */
    let why = false;
    let last = '';
    let moves = 0;
    const savedBefore = (await screen.results?.saved()) ?? 0;
    /** The moves the Player tried themselves, by position, and the positions whose answer is out. */
    const tried = new Set<string>();
    const out = new Set<string>();
    const key = (q: Question) => placeOf(q.fen);

    const readWhatShowed = async () => {
      const shown = await page.evaluate(() => (window as unknown as { shown: Shown[] }).shown.splice(0)).catch(() => []);
      for (const state of shown) {
        const status = screen.status(state.words);
        const from = last;
        last = state.fen;
        if (status === 'none') continue;
        // In a game any position may be asked about: there it is the one the Player moved in.
        if (status === 'asked' && !live) question = screen.question(state.fen, state.words) ?? question;
        if (!question) continue;
        if (status === 'over') {
          if (!out.has(key(question)) && online && screen.solved && !(await screen.solved(question))) report('Over before it was solved', question.fen);
          out.add(key(question));
        }
        if (out.has(key(question))) continue;
        const words = why && state.coach ? state.words.replace(state.coach, '') : state.words;
        const text = `${words}\n${state.labels}`.replace(/\s+/g, ' ');
        // The step buttons and the arrow keys must stop where the words do.
        if (status === 'wrong' && from && from !== state.fen && turnOf(from) === turnOf(question.fen) && placeOf(from) !== placeOf(question.fen)) {
          const kept = question.kept.map((uci) => playUci(from, uci)?.fenAfter);
          if (kept.some((fen) => fen && placeOf(fen) === placeOf(state.fen))) report('The board plays the answer', `${question.fen}: ${from} > ${state.fen}`);
        }
        if (!live && status !== 'wrong' && state.graded) report('A Move Grade before the move', `${question.fen}: ${text}`);
        if (live && status !== 'answering' && status !== 'wrong') continue;
        const told = toldIn(text, state.fen, question, question.kept.filter((uci) => !tried.has(key(question!) + uci)), live);
        if (told) report(`The words give ${told} away`, `${question.fen}: ${text}`);
      }
    };

    const play = async (fen: string, uci: string) => {
      moves++;
      steps.push(uci);
      const square = (at: string) => page.locator('.board').getByRole('button', { name: new RegExp(`^${at},`) });
      await square(uci.slice(0, 2)).click();
      await square(uci.slice(2, 4)).click();
      if (uci[4]) await page.getByRole('button', { name: 'Promote to queen' }).click();
    };
    /** What a press of this button lets the Player know. */
    const pressed = (label: string) => {
      steps.push(`"${label.slice(0, 40)}"`);
      if (/^Why|\bAsk\b/.test(label)) why = true;
      // Pressed, not seen: the answer may be out a moment later.
      if (screen.gives.test(label) && question) { out.add(key(question)); results++; }
    };
    const pressAnything = async () => {
      const buttons = page.locator('.screen').locator('button:visible:enabled, a[href^="#"]:visible, [role="menuitem"]:visible, summary:visible');
      const names = await buttons.evaluateAll((all) => all.map((e) => `${e.getAttribute('aria-label') ?? ''} ${(e as HTMLElement).innerText}`.replace(/\s+/g, ' ').trim()));
      const usable = names.flatMap((label, i) => (label && !/^[a-h][1-8](,|$)/.test(label) && !screen.avoid.test(label) ? [i] : []));
      if (!usable.length) return;
      const at = pick(usable);
      pressed(names[at]!);
      await buttons.nth(at).click();
    };
    const pressKey = async () => {
      const name = pick(['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape', 'Enter', 'Tab', ' ', 'f']);
      if (name === 'Enter' || name === ' ') pressed(await page.evaluate(() => (document.activeElement?.closest('button, a') as HTMLElement | null)?.innerText ?? ''));
      else steps.push(name);
      await page.keyboard.press(name);
    };

    for (let step = 0; step < STEPS; step++) {
      await readWhatShowed();
      const words = await wordsOf(page);
      const status = screen.status(words);
      const fen = await fenOf(page).catch(() => '');
      const wanted = (status === 'asked' || status === 'answering') && fen !== '';
      if (status === 'asked' && !live && !screen.question(fen, words)) {
        const settled = await expect.poll(async () => { const now = await wordsOf(page); return screen.status(now) !== 'asked' || !!screen.question(await fenOf(page).catch(() => ''), now); }, { timeout: PATIENCE, intervals: [50, 100] }).toBe(true).then(() => true, () => false);
        if (!settled && online) report('A move is asked for on another board', await fenOf(page));
        continue;
      }
      const legal = wanted ? legalMoves(fen) : [];
      const choices: [weight: number, name: string, () => Promise<unknown>][] = [
        [legal.length ? 25 : 0, 'move', () => {
          const known = status === 'asked' && !live ? question?.kept : undefined;
          const uci = known && random() < 0.4 ? pick(known) : pick(legal);
          if (status === 'asked') {
            question = screen.question(fen, words);
            if (question) { tried.add(key(question) + uci); if (live) out.delete(key(question)); }
          }
          if (question && screen.results?.made?.(status, question, uci)) results++;
          return play(fen, uci);
        }],
        [18, 'press', pressAnything],
        [status === 'none' ? 20 : 1, 'open', open],
        [3, 'key', pressKey],
        // The line after a wrong move, step by step.
        [status === 'wrong' ? 6 : 0, 'look on', async () => { for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80); } }],
        [2, 'reload', () => page.reload()],
        [2, 'back', () => page.goBack()],
        [1, 'forward', () => page.goForward()],
        [1, 'resize', () => page.setViewportSize(pick([{ width: 390, height: 844 }, { width: 1200, height: 900 }]))],
        [online ? 1 : 6, online ? 'offline' : 'online', () => { online = !online; return context.setOffline(!online); }],
      ];
      let at = random() * choices.reduce((sum, [weight]) => sum + weight, 0);
      const [, what, act] = choices.find(([weight]) => (at -= weight) < 0)!;
      steps.push(`${status}: ${what}`);
      // A button may be gone by the time it is pressed, as it may for a person.
      await act().catch(() => steps.push('(missed)'));
      // Sometimes the next press comes at once.
      if (random() < 0.8) {
        const done = await expect.poll(async () => screen.status(await wordsOf(page)), { timeout: PATIENCE, intervals: [50, 100] }).not.toBe('busy').then(() => true, () => false);
        if (!done && online) report('Still busy after 13 seconds', question?.fen ?? '');
      }
    }
    // Back with the desktop, what the device kept is sent: once.
    await context.setOffline(false);
    await open();
    await expect(page.locator('.screen').locator('button:visible:enabled, a:visible').first(), 'a way on').toBeVisible({ timeout: PATIENCE });
    await readWhatShowed();
    await page.waitForTimeout(1_000);
    const saved = ((await screen.results?.saved()) ?? 0) - savedBefore;
    if (saved > results) report('Saved more than the Player did', `${saved} saved, ${results} made`);
    console.log(`${name}, walk ${seed}: ${moves} moves, ${tried.size} tried, ${out.size} answers out, ${saved} results saved`);
    expect([...found].map(([what, detail]) => `${what}\n  ${detail}`).join('\n')).toBe('');
  });
}
