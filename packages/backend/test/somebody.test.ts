import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { theirReply } from '@chess-coach/shared/own-openings';
import { recordedFetch } from '../src/verify/recorded-sites.ts';
import { all } from '../src/db.ts';
import { somebody } from '../src/somebody.ts';
import { instance } from './helpers.ts';

const DAY = 24 * 60 * 60_000;
const after = (...moves: string[]) => playLine(INITIAL_FEN, moves).at(-1)?.fenAfter ?? INITIAL_FEN;
const never = new AbortController().signal;

/** Sam's games on Lichess, each as many days old as it says. */
function lichess(now: number, games: { days: number; side: 'White' | 'Black'; moves: string; status?: string }[]) {
  const asked: { since: number; until: number }[] = [];
  const answers: typeof fetch = async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname === '/api/user/sam') return Response.json({ perfs: { rapid: { rating: 1420, games: 90 } } });
    const since = Number(url.searchParams.get('since')), until = Number(url.searchParams.get('until') ?? Infinity);
    asked.push({ since, until });
    const lines = games.map((g, i) => ({ ...g, i, at: now - g.days * DAY })).filter((g) => g.at >= since && g.at < until).map((g) => JSON.stringify({
      id: `game${g.i}`, variant: 'standard', status: g.status ?? 'mate', createdAt: g.at,
      pgn: `[White "${g.side === 'White' ? 'Sam' : `x${g.i}`}"]\n[Black "${g.side === 'Black' ? 'Sam' : `x${g.i}`}"]\n[Result "${g.status ? '*' : '1-0'}"]\n\n${g.moves} ${g.status ? '*' : '1-0'}`,
    }));
    return new Response(lines.join('\n'), { headers: { 'content-type': 'application/x-ndjson' } });
  };
  return { fetch: answers, asked };
}

it('gives how somebody opens with each colour, and saves none of their games', async () => {
  const { app: { context, db } } = await instance({ seed: 'empty' });
  const now = context.clock.now().getTime();
  const site = lichess(now, [
    ...[1, 2, 3].map((days) => ({ days, side: 'White' as const, moves: '1. e4 c5 2. Bc4' })),
    { days: 200, side: 'White', moves: '1. d4 d5' },
    { days: 40, side: 'Black', moves: '1. e4 c6' }, { days: 5, side: 'Black', moves: '1. e4 e5' },
    // Older than a year, and one still being played: neither counts.
    { days: 400, side: 'White', moves: '1. c4 e5' }, { days: 0, side: 'White', moves: '1. a3 e5', status: 'started' },
  ]);
  const sam = await somebody({ ...context, fetch: site.fetch }, 'lichess', ' sam ', never, () => undefined);
  expect(sam).toMatchObject({ name: 'Sam', rating: 1420, games: 6 });
  const plays = (side: 'white' | 'black', random: number, ...moves: string[]) => theirReply(sam.plays[side], after(...moves), random);
  expect([0, 0.74, 0.76].map((r) => plays('white', r))).toEqual(['e2e4', 'e2e4', 'd2d4']);
  expect(plays('white', 0.9, 'e2e4', 'c7c5')).toBe('f1c4');
  // What Sam's opponents did as Black says nothing about Sam's own Black.
  expect([0, 0.9].map((r) => plays('black', r, 'e2e4')).sort()).toEqual(['c7c6', 'e7e5']);
  // The last month is asked for first, and the rest of the year only as there were few games.
  expect(site.asked.map(({ since, until }) => [Math.round((now - since) / DAY), until === Infinity ? 0 : Math.round((now - until) / DAY)])).toEqual([[30, 0], [365, 30]]);
  expect(all(db, 'SELECT id FROM games')).toEqual([]);
});

it('says so when the site doesn’t know them, or they haven’t played', async () => {
  const { app: { context } } = await instance({ seed: 'empty' });
  await expect(somebody({ ...context, fetch: recordedFetch() }, 'lichess', 'NoSuchPlayer', never, () => undefined)).rejects.toMatchObject({ code: 'unknown-user' });
  await expect(somebody({ ...context, fetch: lichess(0, []).fetch }, 'lichess', 'sam', never, () => undefined)).rejects.toThrow('sam has played no games there in the past year.');
});

it('drops the one it is reading once another is asked for, however long the first takes', async () => {
  const { app: { context } } = await instance({ seed: 'empty' });
  const now = context.clock.now().getTime();
  const sam = lichess(now, [{ days: 1, side: 'White', moves: '1. e4 c5' }]);
  let reading!: () => void;
  const begun = new Promise<void>((done) => (reading = done));
  const app = { ...context, fetch: (async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes('/api/user/busy')) return Response.json({ perfs: { rapid: { rating: 1500, games: 9 } } });
    if (!url.includes('/api/games/user/busy')) return sam.fetch(input, init);
    // Their games never end.
    const { signal } = init!;
    reading();
    return new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason as Error)));
  }) as typeof fetch };
  const first = expect(somebody(app, 'lichess', 'busy', never, () => undefined)).rejects.toMatchObject({ code: 'cancelled' });
  await begun;
  expect((await somebody(app, 'lichess', 'sam', never, () => undefined)).name).toBe('Sam');
  await first;
});
