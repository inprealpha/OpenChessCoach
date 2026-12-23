import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LichessGame } from '@chess-coach/shared/lichess';
import { newestGames, NoGames, usernameIn } from '../src/try/lichess.ts';

const line = (over: object = {}) =>
  JSON.stringify({ id: 'a', status: 'mate', variant: 'standard', speed: 'blitz', pgn: '[White "me"]\n[Black "them"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n', ...over });

/** Answers the next request in pieces of the given text, as a stream does. */
function answer(status: number, ...parts: string[]) {
  const bytes = new TextEncoder();
  const body = new ReadableStream({ start: (c) => { parts.forEach((p) => c.enqueue(bytes.encode(p))); c.close(); } });
  const fetched = vi.fn(async (_url: string, _init: RequestInit) => new Response(body, { status }));
  vi.stubGlobal('fetch', fetched);
  return fetched;
}
async function games(): Promise<LichessGame[]> {
  const got: LichessGame[] = [];
  await newestGames('me', (g) => got.push(g), new AbortController().signal);
  return got;
}
afterEach(() => vi.unstubAllGlobals());

describe('the username someone types', () => {
  it.each([['Some_Name', 'Some_Name'], ['  @some-name ', 'some-name'], ['https://lichess.org/@/some-name/all', 'some-name'], ['lichess.org/@/some-name?x=1', 'some-name']])('reads %j', (typed, name) => {
    expect(usernameIn(typed)).toBe(name);
  });
  it.each(['', '   ', '@', 'two words', 'a', '../api', 'https://example.com/me'])('refuses %j without asking Lichess', (typed) => {
    expect(() => usernameIn(typed)).toThrow(NoGames);
  });
});

describe('their newest games', () => {
  it('asks Lichess alone, and says nothing about the page or its visitor', async () => {
    const fetched = answer(200, `${line()}\n`);
    await games();
    const [url, init] = fetched.mock.calls[0]!;
    expect(new URL(url).origin + new URL(url).pathname).toBe('https://lichess.org/api/games/user/me');
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });
  it('reads games cut anywhere, and leaves out variants, games never played and games still going on', async () => {
    const text = [line(), line({ id: 'b', variant: 'atomic' }), line({ id: 'c', status: 'aborted' }), line({ id: 'd', status: 'started', pgn: '1. e4 *' }), line({ id: 'e' })].join('\n');
    answer(200, text.slice(0, 70), text.slice(70, 300), text.slice(300));
    expect((await games()).map((g) => g.id)).toEqual(['a', 'e']);
  });
  it.each([[404, /no player called “me”/], [429, /too many requests/], [502, /error \(502\)/]])('explains an answer of %i', async (status, words) => {
    answer(status);
    await expect(games()).rejects.toThrow(words);
  });
  it('explains an account without games, and Lichess out of reach', async () => {
    answer(200, '');
    await expect(games()).rejects.toThrow(/no finished games/);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(games()).rejects.toThrow(/couldn’t be reached/);
  });
  it('goes on with the games that arrived before the connection broke', async () => {
    const body = new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(`${line()}\n`)), pull: (c) => c.error(new Error('gone')) }, { highWaterMark: 0 });
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200 }));
    expect(await games()).toHaveLength(1);
  });
});
