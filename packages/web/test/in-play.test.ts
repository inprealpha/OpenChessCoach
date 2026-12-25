import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachRequest } from '@chess-coach/shared/coach/types';

const request = vi.fn();
vi.mock('../src/lib/api.svelte.ts', () => ({ api: { coachReady: true, state: 'online', request } }));

const move = (uci: string): CoachRequest => ({ job: 'try', fen: 'x', recentMoves: [], playerSide: 'white', moveUci: uci });
const signalOf = (call: number) => request.mock.calls[call]![4] as AbortSignal;

describe('the Coach on the move just played', () => {
  let askInPlay: typeof import('../src/lib/in-play.ts').askInPlay;
  let COACH_MS: number;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    // A Coach that writes until it is stopped.
    request.mockReset().mockImplementation((...call: unknown[]) => new Promise((_done, fail) => (call[4] as AbortSignal).addEventListener('abort', () => fail(new Error('stopped')))));
    ({ askInPlay, COACH_MS } = await import('../src/lib/in-play.ts'));
  });
  afterEach(() => void vi.useRealTimers());

  it('stops writing about a move when the next one is asked about, and when the time is up', async () => {
    const first = askInPlay(move('a2a3')).inTime();
    const second = askInPlay(move('b2b3')).inTime();
    expect(await first).toBeUndefined();
    expect([signalOf(0).aborted, signalOf(1).aborted]).toEqual([true, false]);
    await vi.advanceTimersByTimeAsync(COACH_MS);
    expect(await second).toBeUndefined();
    expect(signalOf(1).aborted).toBe(true);
  });

  it('goes on writing while nobody waits', async () => {
    void askInPlay(move('a2a3'));
    await vi.advanceTimersByTimeAsync(5 * COACH_MS);
    expect(signalOf(0).aborted).toBe(false);
  });

  it('lets the Player wait twice for nothing, then not again for some minutes, until it answers', async () => {
    const wait = async () => {
      const from = Date.now();
      const words = askInPlay(move('a2a3')).inTime();
      await vi.runAllTimersAsync();
      return { words: await words, ms: Date.now() - from };
    };
    const nothing = { words: undefined, ms: COACH_MS };
    expect([await wait(), await wait(), await wait(), await wait()]).toEqual([nothing, nothing, { words: undefined, ms: 0 }, { words: undefined, ms: 0 }]);
    expect(request).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(6 * 60_000);
    expect(await wait()).toEqual(nothing);
    expect(await wait()).toMatchObject({ ms: 0 });
    vi.advanceTimersByTime(6 * 60_000);
    request.mockResolvedValueOnce({ text: 'It loses a pawn.' });
    expect(await wait()).toMatchObject({ words: 'It loses a pawn.' });
    expect([await wait(), await wait()]).toEqual([nothing, nothing]);
  });
});
