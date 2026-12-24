// Presses anything on the Second chances screen, and reads every state the page showed on the way. The
// Player tries before being told (ADR 0016): until a position is over, nothing may name or draw a move
// that works, or the game's own.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { CoachClient } from '../../packages/backend/src/client.ts';
import type { KnownMistake } from '../../packages/shared/src/chance-answer.ts';
import { legalMoves, playUci, turnOf } from '../../packages/shared/src/chess.ts';
import { betterOptions } from '../../packages/shared/src/key-moments.ts';
import { board, expect, fenOf, test } from '../fixtures/app.ts';

const STEPS = Number(process.env.STEPS ?? 60);
const [first = 1, last = first] = (process.env.SEEDS ?? '1-9').split('-').map(Number);
const GAMES = readFileSync('packages/shared/test/fixtures/lichess-games.pgn', 'utf8');

/** The same numbers from 0 to 1 for the same seed (mulberry32). */
const randomFrom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Status = 'solving' | 'checking' | 'answering' | 'wrong' | 'over' | 'none';
const isOver = (text: string) => /was the move\.| works\./.test(text);

async function statusOf(page: Page): Promise<Status> {
  const text = await page.getByRole('region', { name: 'Second chance' }).innerText({ timeout: 500 }).catch(() => '');
  if (isOver(text)) return 'over';
  if (/Now play (White|Black)/.test(text)) return 'answering';
  if (/Checking your move|Getting the answer/.test(text)) return 'checking';
  if (/What would you play|Find a better move/.test(text)) return 'solving';
  return text ? 'wrong' : 'none';
}

interface Shown { fen: string; text: string }

/** Keeps every state of the screen, also one that shows for a single frame. */
function keepWhatShows(): void {
  const shown: Shown[] = [];
  Object.assign(window, { shown });
  const look = () => {
    const screen = document.querySelector<HTMLElement>('.screen');
    if (!screen) return;
    const labels = [...screen.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')!).filter((l) => !/^[a-h][1-8](,|$)/.test(l));
    const now = { fen: screen.querySelector('.board')?.getAttribute('data-fen') ?? '', text: [screen.innerText, ...labels].join('\n') };
    if (now.fen !== shown.at(-1)?.fen || now.text !== shown.at(-1)?.text) shown.push(now);
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
}

const nameOf = (fen: string, uci: string) => playUci(fen, uci)!.san.replace(/[+#]/, '');

/** The first of these moves that the screen names as the Player's, or draws. */
function toldIn({ fen, text }: Shown, mistake: KnownMistake, moves: readonly string[]): string | undefined {
  // A pawn's move has the name of its square: "bishop to d3" names no move, nor does choosing a piece.
  const words = text.replace(/[a-h][1-8], [a-z ]+ selected\.[^.]*\./g, '').replace(/ (to|on|from) [a-h][1-8]\b/g, '');
  const numbered = [...words.matchAll(mistake.side === 'white' ? /\d+\. ?([^\s.,…]+)/g : /\d+… ?([^\s.,…]+)/g)].map((m) => m[1]!.replace(/[+#?!]/g, ''));
  const all = words.split(/[\s(),;:.…]+/).map((word) => word.replace(/[+#?!]/g, ''));
  // While the opponent's best answer is asked for, theirs may have the same name.
  const theirs = fen && turnOf(fen) !== mistake.side ? legalMoves(fen).map((uci) => nameOf(fen, uci)) : [];
  return moves.find((uci) => {
    const name = nameOf(mistake.fenBefore, uci);
    return numbered.includes(name) || (all.includes(name) && !theirs.includes(name)) || text.includes(`Arrow ${uci.slice(0, 2)} to ${uci.slice(2, 4)}`);
  });
}

for (let seed = first; seed <= last; seed++) {
  test(`walk ${seed}`, async ({ paired: page, app, context }) => {
    const random = randomFrom(seed);
    const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
    const steps: string[] = [];
    const found = new Map<string, string>();
    const report = (what: string, detail: string) => { if (!found.has(what)) found.set(what, `${detail}\n  after: ${steps.slice(-6).join(' > ')}`); };
    page.on('pageerror', (error) => report('An error in the page', String(error)));

    const desktop = await CoachClient.connect(app.url, app.token);
    await desktop.request('games.importPgns', { pgn: GAMES, names: [...GAMES.matchAll(/^\[White "(.*)"\]$/gm)].map((m) => m[1]!) });
    await expect.poll(async () => (await desktop.request('chances.next', {})).scan.running, { timeout: 100_000 }).toBe(false);
    await desktop.close();
    const mistakes = (await app.rows<{ data: string; position: string }>('second_chances')).map((row) => ({ position: row.position, ...(JSON.parse(row.data) as KnownMistake) }));

    await page.addInitScript(keepWhatShows);
    if (random() < 0.5) await page.setViewportSize({ width: 390, height: 844 });
    const open = () => page.goto(`${app.url}/#/second-chances`);
    await open();
    await page.reload();
    await expect(board(page)).toBeVisible();

    let current: (typeof mistakes)[number] | undefined;
    let online = true;
    /** The moves the Player tried themselves, and the positions they were shown or solved. */
    const tried = new Set<string>();
    const over = new Set<string>();

    const readWhatShowed = async () => {
      const shown = await page.evaluate(() => (window as unknown as { shown: Shown[] }).shown.splice(0)).catch(() => []);
      if (!current || over.has(current.position)) return;
      for (const state of shown) {
        if (!state.text.includes('Second chances') || isOver(state.text)) continue;
        // The next position has begun: it is read with the next step.
        if (state.fen !== current.fenBefore && mistakes.some((m) => state.fen.startsWith(m.position))) continue;
        const moves = [current.candidates[0]!.uci, ...betterOptions(current).map((o) => o.uci), current.uci];
        const told = toldIn(state, current, moves.filter((uci) => !tried.has(current!.position + uci)));
        if (told) report(`Told ${nameOf(current.fenBefore, told)} before ${current.position} was over`, state.text.replace(/\s+/g, ' '));
      }
    };

    const playOn = async (fen: string, uci: string) => {
      steps.push(uci);
      const square = (name: string) => page.locator('.board').getByRole('button', { name: new RegExp(`^${name},`) });
      await square(uci.slice(0, 2)).click();
      await square(uci.slice(2, 4)).click();
      if (uci[4]) await page.getByRole('button', { name: 'Promote to queen' }).click();
    };
    const pressAnything = async () => {
      const buttons = page.locator('.screen').locator('button:visible:enabled, a:visible, [role="menuitem"]:visible');
      const names = await buttons.evaluateAll((all) => all.map((e) => `${e.getAttribute('aria-label') ?? ''} ${(e as HTMLElement).innerText}`.replace(/\s+/g, ' ').trim()));
      // Not the squares, nor the ways to the whole game, where the answer is.
      const usable = names.flatMap((name, i) => (name && !/^[a-h][1-8](,|$)|whole game|Open the Review/.test(name) ? [i] : []));
      if (!usable.length) return;
      const at = pick(usable);
      steps.push(`"${names[at]!.slice(0, 40)}"`);
      if (names[at]!.includes('Show me') && current) over.add(current.position);
      await buttons.nth(at).click();
    };

    for (let step = 0; step < STEPS; step++) {
      const status = await statusOf(page);
      const fen = await fenOf(page).catch(() => '');
      if (status === 'solving') {
        current = mistakes.find((m) => fen.startsWith(m.position));
        if (fen && !current) report('Asked for a move on another board', fen);
      }
      if (status === 'over' && current && !over.has(current.position)) {
        const [tryNow] = (await app.rows<{ position: string; grade: string | null }>('chance_tries')).filter((t) => t.position === current!.position).slice(-1);
        if (online && !/Best|Good/.test(tryNow?.grade ?? '')) report('Over before it was solved', `${current.position} ${JSON.stringify(tryNow)}`);
        over.add(current.position);
      }

      const legal = (status === 'solving' || status === 'answering') && fen ? legalMoves(fen) : [];
      const choices: [weight: number, name: string, () => Promise<unknown>][] = [
        [legal.length ? 25 : 0, 'move', () => {
          const chance = random();
          const uci = status === 'solving' && current && chance < 0.5 ? (chance < 0.4 ? current.uci : current.candidates[0]!.uci) : pick(legal);
          if (status === 'solving' && current) tried.add(current.position + uci);
          return playOn(fen, uci);
        }],
        [12, 'press', pressAnything],
        [status === 'none' ? 30 : 1, 'open', open],
        [3, 'key', () => page.keyboard.press(pick(['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape', 'Enter', 'Tab', ' ', 'f']))],
        [2, 'reload', () => page.reload()],
        [2, 'back', () => page.goBack()],
        [1, 'forward', () => page.goForward()],
        [1, 'resize', () => page.setViewportSize(pick([{ width: 390, height: 844 }, { width: 1200, height: 900 }]))],
        [online ? 0.5 : 8, online ? 'offline' : 'online', () => { online = !online; return context.setOffline(!online); }],
      ];
      let at = random() * choices.reduce((sum, [weight]) => sum + weight, 0);
      const [, name, act] = choices.find(([weight]) => (at -= weight) < 0)!;
      steps.push(`${status}: ${name}`);
      // A button may be gone by the time it is pressed, as it may for a person.
      await act().catch(() => steps.push('(missed)'));
      // Sometimes the next press comes at once.
      if (random() < 0.8) {
        const answered = await expect.poll(() => statusOf(page), { timeout: 13_000 }).not.toBe('checking').then(() => true, () => false);
        if (!answered && online) report('Still checking after 13 seconds', current?.position ?? '');
      }
      await readWhatShowed();
    }
    expect(tried.size, 'moves tried').toBeGreaterThan(2);
    expect([...found].map(([what, detail]) => `${what}\n  ${detail}`).join('\n')).toBe('');
  });
}
