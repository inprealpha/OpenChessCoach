// The second reading of a key moment's explanation: it only ever takes words out, and an
// explanation never waits long or gets lost because of it.
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, playSan } from '@chess-coach/shared/chess';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { FakeCoach } from '../src/coach/fake.ts';
import { CoachLimitError, type FalseWords, type FormCall } from '../src/coach/port.ts';
import { answersTo, lostTheReason, takeOut } from '../src/coach/second-reading.ts';
import { client, instance, reviewed, rows } from './helpers.ts';

const found = (...out: string[]): FalseWords[] => out.map((words) => ({ why: 'it does not', out: words }));

describe('taking false words out', () => {
  it.each([
    ['a clause at the end', 'The rook takes your bishop, and you can’t take back. Kc7 was better: it guards b7.', ', and you can’t take back', 'The rook takes your bishop. Kc7 was better: it guards b7.'],
    ['a clause in the middle', 'Rb1 was better: it gets out of check, keeps the pawn, and guards b7.', ' keeps the pawn,', 'Rb1 was better: it gets out of check, and guards b7.'],
    ['the start of a sentence', 'After that, the rook takes.', 'After that, ', 'The rook takes.'],
    ['a move stays small', 'Then exd4 wins a pawn.', 'Then ', 'exd4 wins a pawn.'],
    ['the dots of Black’s move stay', 'Your knight is stuck, and ...h6 chases it. d4 was better: it keeps the knight home, and fights for the centre.', ' it keeps the knight home, and', 'Your knight is stuck, and …h6 chases it. d4 was better: fights for the centre.'],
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

it.each([
  ['The rook has to block. Kc8 was better: your king steps to b8.', 'Kc8 was better: your king steps to b8.', true],
  ['It hangs. Playing e5 right away was better: it wins the knight.', 'Playing e5 right away was better: it wins the knight.', true],
  ['It hangs, and nothing guards it. Kc8 was better: it guards b7.', 'It hangs. Kc8 was better: it guards b7.', false],
  ['Kc8 was better: it guards b7, and a7 too.', 'Kc8 was better: it guards b7.', false],
])('sees when the reason went: %s', (before, after, lost) => {
  expect(lostTheReason(before, after)).toBe(lost);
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
  async function read(proofread: (call: FormCall) => Promise<FalseWords[]>, quality: 'best' | 'thrifty' = 'best', again?: string) {
    const calls = vi.fn(async (call: FormCall) => ({ false: await proofread(call) }));
    const coach = Object.assign(new FakeCoach({ chunkDelayMs: 0 }), { fillIn: calls });
    const app = await instance({ coachPort: coach });
    const c = await client(app);
    await c.request('settings.update', { quality });
    const text = 'The bishop is lost, and nothing guards it. Another move was better: it guards the bishop.';
    for (const said of [text, text, ...(again === undefined ? [] : [again])]) coach.script({ kind: 'reply', reply: { text: said } });
    const { moments } = await reviewed(c, 1);
    return { app, c, calls, text, briefs: coach.briefs, said: moments.map((m) => m.explanation) };
  }

  it('shows a key moment without what was false in it, and keeps both in the log', async () => {
    const { app, c, calls, text, said } = await read(async () => found(', and nothing guards it'));
    expect(said).toContain('The bishop is lost. Another move was better: it guards the bishop.');
    expect(calls.mock.calls[0]![0]).toMatchObject({ model: 'sonnet' });
    expect(calls.mock.calls[0]![0].prompt).toContain('More from the engine, about the moves in the text:\nAfter ');
    const logged = rows<{ raw_reply: string }>(app, "SELECT raw_reply FROM coach_calls WHERE job = 'review-moment'").map((r) => JSON.parse(r.raw_reply));
    expect(logged).toContainEqual(expect.objectContaining({ text, takenOut: [', and nothing guards it'] }));
    // An answer to a question has begun to show before it is finished.
    const before = calls.mock.calls.length;
    await c.request('coach.ask', { job: 'why', fen: INITIAL_FEN, recentMoves: [], question: 'What now?' });
    expect(calls).toHaveBeenCalledTimes(before);
  });

  it('is written once more when what was false was the whole reason', async () => {
    const { calls, briefs, said } = await read(async ({ prompt }) => (prompt.includes('nothing guards it.') ? found('The bishop is lost, and nothing guards it.') : []), 'best', 'The queen takes your bishop. Another move was better: it guards it.');
    expect(said).toContain('The queen takes your bishop. Another move was better: it guards it.');
    // Told what was false in it: asked afresh, the real Coach mostly wrote the same.
    const foundFalse = [{ said: 'The bishop is lost, and nothing guards it.', because: 'it does not' }];
    expect(briefs.filter((b) => b.foundFalse).map((b) => b.foundFalse)).toEqual([foundFalse]);
    // The second reading holds a text against facts, and this is another reader's opinion.
    expect(calls.mock.calls.some(([{ prompt }]) => prompt.includes('foundFalse'))).toBe(false);
  });

  it('keeps what is left when writing it once more fails', async () => {
    const { said } = await read(async () => found('The bishop is lost, and nothing guards it.'), 'best', '');
    expect(said).toContain('Another move was better: it guards the bishop.');
  });

  it('shows it as it was written when the second reading fails', async () => {
    const { text, said } = await read(async () => { throw new CoachLimitError('Your Claude usage limit has been reached.'); });
    expect(said).toContain(text);
  });

  it('is not read again when Haiku wrote it', async () => {
    const { calls, text, said } = await read(async () => found(', and nothing guards it'), 'thrifty');
    expect(calls).not.toHaveBeenCalled();
    expect(said).toContain(text);
  });
});
