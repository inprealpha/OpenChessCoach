// The second reading of a key moment's explanation (ADR 0036): it only ever takes words out, and an
// explanation never waits long or gets lost because of it.
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, playSan } from '@chess-coach/shared/chess';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { FakeCoach } from '../src/coach/fake.ts';
import { CoachLimitError, type FalseWords, type ProofCall } from '../src/coach/port.ts';
import { answersTo, takeOut } from '../src/coach/second-reading.ts';
import { client, instance, reviewed, rows } from './helpers.ts';

const found = (...out: string[]): FalseWords[] => out.map((words) => ({ why: 'it does not', out: words }));

describe('taking false words out', () => {
  it.each([
    ['a clause at the end', 'The rook takes your bishop, and you can’t take back. Kc7 was better: it guards b7.', ', and you can’t take back', 'The rook takes your bishop. Kc7 was better: it guards b7.'],
    ['a clause in the middle', 'Rb1 was better: it gets out of check, keeps the pawn, and guards b7.', ' keeps the pawn,', 'Rb1 was better: it gets out of check, and guards b7.'],
    ['the start of a sentence', 'After that, the rook takes.', 'After that, ', 'The rook takes.'],
    ['a move stays small', 'Then exd4 wins a pawn.', 'Then ', 'exd4 wins a pawn.'],
    ['a whole sentence', 'It hangs. The rook takes it.', 'It hangs.', 'The rook takes it.'],
  ])('%s', (_, text, out, left) => {
    expect(takeOut(text, found(out))).toEqual({ text: left, out: [out] });
  });

  it.each([
    ['isn’t copied from the text', 'The rook takes it.', 'the queen takes it'],
    ['is empty', 'The rook takes it.', ' '],
    ['is everything', 'The rook takes it.', 'The rook takes it.'],
    ['leaves the better move without a reason', 'The rook takes your bishop. Rb1 was better: it guards b7.', ': it guards b7'],
  ])('leaves the text alone when what to take out %s', (_, text, out) => {
    expect(takeOut(text, found(out))).toEqual({ text, out: [] });
  });
});

it('looks at what the Engine answers to the Player’s move and to each move the text names', async () => {
  const e4 = playSan(INITIAL_FEN, 'e4')!.fenAfter;
  const brief = {
    fen: INITIAL_FEN, move: { san: 'a4' }, candidates: [{ san: 'e4', line: 'e5 Nf3' }], replies: [{ san: 'e5', line: 'h4 d5' }],
  } as unknown as Brief;
  const analyse = vi.fn(async (fen: string) => ({ fen, depth: 1, lines: fen === e4 ? [{ score: { cp: -40 }, pv: ['e7e5', 'g1f3'] }, { score: { mate: -2 }, pv: ['a7a6'] }] : [] }));
  const said = await answersTo(brief, 'Nf3 comes next. e4 was better, and your knight lands on d5.', analyse as never);
  expect(said.split('\n').map((l) => l.split(', the')[0])).toEqual(['After a4', 'After e4 e5 Nf3', 'After e4']);
  expect(said).toContain('After e4, the best answers: e5 Nf3 (White is 0.4 pawns better); or a6 (checkmate in 2 for White)');
});

describe('a Review', () => {
  /** A Review of the seeded game, whose explanations are read again by `proofread`. */
  async function read(proofread: (call: ProofCall) => Promise<FalseWords[]>, quality: 'best' | 'thrifty' = 'best') {
    const calls = vi.fn(proofread);
    const coach = Object.assign(new FakeCoach({ chunkDelayMs: 0 }), { proofread: calls });
    const app = await instance({ coachPort: coach });
    const c = await client(app);
    await c.request('settings.update', { quality });
    const text = 'The bishop is lost, and nothing guards it. Another move was better: it guards the bishop.';
    for (let i = 0; i < 2; i++) coach.script({ kind: 'reply', reply: { text } });
    const { moments } = await reviewed(c, 1);
    return { app, c, calls, text, said: moments.map((m) => m.explanation) };
  }

  it('shows a key moment without what was false in it, and keeps both in the log', async () => {
    const { app, c, calls, text, said } = await read(async () => found(', and nothing guards it'));
    expect(said).toContain('The bishop is lost. Another move was better: it guards the bishop.');
    expect(calls.mock.calls[0]![0]).toMatchObject({ model: 'opus' });
    expect(calls.mock.calls[0]![0].prompt).toContain('More from the engine, about the moves in the text:\nAfter ');
    const logged = rows<{ raw_reply: string }>(app, "SELECT raw_reply FROM coach_calls WHERE job = 'review-moment'").map((r) => JSON.parse(r.raw_reply));
    expect(logged).toContainEqual(expect.objectContaining({ text, takenOut: [', and nothing guards it'] }));
    // An answer to a question has begun to show before it is finished.
    const before = calls.mock.calls.length;
    await c.request('coach.ask', { job: 'why', fen: INITIAL_FEN, recentMoves: [], question: 'What now?' });
    expect(calls).toHaveBeenCalledTimes(before);
  });

  it('shows it as it was written when the second reading fails', async () => {
    const { text, said } = await read(async () => { throw new CoachLimitError('Your Claude usage limit has been reached.'); });
    expect(said).toContain(text);
  });

  it('is not read again on Haiku, which can’t tell what is false', async () => {
    const { calls, text, said } = await read(async () => found(', and nothing guards it'), 'thrifty');
    expect(calls).not.toHaveBeenCalled();
    expect(said).toContain(text);
  });
});
