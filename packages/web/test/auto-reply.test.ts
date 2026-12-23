import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { gradeFromAnalyses } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playLine, playUci } from '@chess-coach/shared/chess';
import type { Analysis } from '@chess-coach/shared/engine';
import type { KeyMoment, Review } from '@chess-coach/shared/protocol';
import { analyse } from '../src/lib/engine/engine.svelte.ts';
import { Variation } from '../src/lib/variation.svelte.ts';
import { AutoReply, savedReply } from '../src/score/auto-reply.svelte.ts';

vi.mock('../src/lib/engine/engine.svelte.ts', () => ({ analyse: vi.fn() }));
const engine = vi.mocked(analyse);

beforeEach(() => {
  vi.useFakeTimers();
  // Vitest runs these classes without the Svelte compiler.
  vi.stubGlobal('$state', (value: unknown) => value);
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store) });
});

afterEach(() => {
  engine.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const analysis = (fen: string, ...pv: string[]): Analysis =>
  ({ fen, depth: 10, lines: [{ depth: 10, score: { cp: 0 }, pv }] });
const first = gradeFromAnalyses(1, 'e2e4', analysis(INITIAL_FEN, 'e2e4', 'e7e5', 'g1f3', 'b8c6'), undefined);
const review: Review = { playerSide: 'white', result: '1-0', counted: true, gameId: 1, createdAt: '', moves: [first], moments: [], overview: null };

function deferSearch() {
  let finish!: (result: Analysis) => void;
  engine.mockReturnValueOnce(new Promise<Analysis>(resolve => { finish = resolve; }));
  return finish;
}

// Request before inserting the Player's move, then apply the answer directly as Review does.
function trial(game = review, from = 0) {
  const opponent = new AutoReply();
  const branch = new Variation();
  const start = { cursor: from, fen: game.moves[from - 1]?.fenAfter ?? INITIAL_FEN, analyzeLater: true };
  branch.begin(start);
  const reply = vi.fn((uci: string) => branch.play(uci, start));
  function play(uci: string) {
    const search = opponent.prepare(branch, game, game.moves, playUci(branch.fen, uci)!);
    branch.play(uci, start);
    if (search) opponent.respond(branch, search, reply);
  }
  return { opponent, branch, line: branch.line, play, reply };
}

it('prefers a legal checked reply only when the check found this exact continuation weaker', () => {
  function pick(reply: string, weaker?: string) {
    const checked: KeyMoment = {
      ...first, arrows: [], betterOptions: [], explanation: '',
      checkedReplies: [{ move: first.uci, reply, weaker: weaker ? { uci: weaker, grade: 'Mistake' } : undefined }],
    };
    return savedReply({ ...review, moments: [checked] }, 0, [first]);
  }
  expect(pick('c7c5', 'e7e5')).toBe('c7c5');
  expect(pick('c7c5')).toBe('e7e5');
  expect(pick('c7c5', 'd7d5')).toBe('e7e5');
  expect(pick('e7e4', 'e7e5')).toBe('e7e5');
  expect(savedReply(review, 0, playLine(INITIAL_FEN, ['e2e4', 'c7c5', 'g1f3']))).toBeUndefined();
});

it('plays one saved reply per turn and lets the Player step back and replace it without another reply', async () => {
  const { opponent, line, play, reply } = trial();
  play('e2e4');
  expect(opponent.waiting).toBe(true);
  expect(line.cursor).toBe(1);
  await vi.runAllTimersAsync();
  expect(line.sansUntilCursor()).toEqual(['e4', 'e5']);
  expect(opponent.isReply(line.lastMove)).toBe(true);
  play('g1f3');
  await vi.runAllTimersAsync();
  expect(line.lastMove?.san).toBe('Nc6');
  line.back();
  play('g8f6');
  await vi.runAllTimersAsync();
  expect(opponent.isReply(line.lastMove)).toBe(false);
  expect(reply).toHaveBeenCalledTimes(2);
  expect(engine).not.toHaveBeenCalled();
});

it('keeps the new search alive when an older search for the same move finishes first', async () => {
  const { opponent, line, play, reply } = trial();
  const old = deferSearch();
  const current = deferSearch();
  play('d2d4');
  await vi.advanceTimersToNextTimerAsync();
  line.back();
  play('d2d4');
  old(analysis(line.fen, 'd7d5'));
  await vi.advanceTimersToNextTimerAsync();
  expect(reply).not.toHaveBeenCalled();
  expect(opponent.waiting).toBe(true);
  current(analysis(line.fen, 'g8f6', 'c2c4'));
  await vi.runAllTimersAsync();
  expect(reply).toHaveBeenCalledExactlyOnceWith('g8f6');
  expect(opponent.waiting).toBe(false);
  expect(opponent.failed).toBe(false);
});

it('cancels an outstanding reply on opting out and remembers the choice on the next visit', async () => {
  const { opponent, line, play, reply } = trial();
  const finish = deferSearch();
  play('d2d4');
  await vi.advanceTimersToNextTimerAsync();
  opponent.toggle();
  finish(analysis(line.fen, 'd7d5'));
  await vi.runAllTimersAsync();
  expect(reply).not.toHaveBeenCalled();
  expect(opponent.waiting).toBe(false);
  expect(opponent.failed).toBe(false);
  const next = trial();
  next.play('d2d4');
  expect(next.opponent.enabled).toBe(false);
  expect(engine).toHaveBeenCalledTimes(1);
});

it('on opting back in, answers Black only at the end of the line and only on White’s turn', async () => {
  const { opponent, branch, line, play, reply } = trial(review, 1);
  const request = () => opponent.prepare(branch, review, review.moves);
  expect(request()).toBeUndefined();
  opponent.toggle();
  play('e7e5');
  opponent.toggle();
  engine.mockResolvedValueOnce(analysis(line.fen, 'g1f3'));
  opponent.respond(branch, request()!, reply);
  await vi.runAllTimersAsync();
  expect(line.sansUntilCursor()).toEqual(['e5', 'Nf3']);
  expect(request()).toBeUndefined();
  line.back();
  expect(request()).toBeUndefined();
  expect(engine).toHaveBeenCalledTimes(1);
});

it.each([
  { end: 'checkmate', before: ['f2f3', 'e7e5', 'g2g4'], last: 'd8h4' },
  { end: 'a third occurrence counting the game before the branch', before: ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'], last: 'f6g8' },
])('does not request a reply after $end', ({ before, last }) => {
  const moves = playLine(INITIAL_FEN, before).map((m, i) => gradeFromAnalyses(i + 1, m.uci, analysis(m.fenBefore, m.uci), undefined));
  const { play, opponent } = trial({ ...review, moves }, moves.length);
  play(last);
  expect(engine).not.toHaveBeenCalled();
  expect(opponent.waiting).toBe(false);
});

it.each([
  { problem: 'an illegal move', run: async (fen: string) => analysis(fen, 'e7e4') },
  { problem: 'the wrong position', run: async () => analysis(INITIAL_FEN, 'd7d5') },
  { problem: 'an Engine error', run: async () => { throw new Error('Engine unavailable'); } },
])('leaves the Player in control after $problem', async ({ run }) => {
  engine.mockImplementationOnce(run);
  const { play, line, opponent, reply } = trial();
  play('d2d4');
  await vi.runAllTimersAsync();
  expect(engine).toHaveBeenCalledExactlyOnceWith(line.fen);
  expect(reply).not.toHaveBeenCalled();
  expect(opponent.waiting).toBe(false);
  expect(opponent.failed).toBe(true);
});

it('ignores an otherwise legal reply that arrives after the timeout', async () => {
  const { play, line, opponent, reply } = trial();
  const finish = deferSearch();
  play('d2d4');
  await vi.runAllTimersAsync();
  expect(opponent.waiting).toBe(false);
  expect(opponent.failed).toBe(true);
  finish(analysis(line.fen, 'd7d5'));
  await vi.runAllTimersAsync();
  expect(reply).not.toHaveBeenCalled();
});
