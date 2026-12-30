import { expect, it, vi } from 'vitest';
import { alreadyGraded, answerTo, looksFree, NO_REASONS, type KnownMistake } from '../src/chance-answer.ts';
import { playUci } from '../src/chess.ts';
import type { Analysis } from '../src/engine.ts';

// From a Lichess game of October 2026: 21. Kc2 leaves the rook on h8, which White could have taken, for
// one more move. The line after it goes 21... Ne7 22. Rxh8.
const fenBefore = '1k1r2nr/p1p5/1p2p3/5pq1/Q2P2p1/2P5/PP1N1PP1/2KR3R w - - 2 21';
const mistake: KnownMistake = {
  ply: 41, side: 'white', uci: 'c1c2', san: 'Kc2', fenBefore, fenAfter: playUci(fenBefore, 'c1c2')!.fenAfter,
  grade: 'Blunder', winLoss: 0.67, playedScore: { cp: 0 },
  candidates: [
    { uci: 'h1h8', san: 'Rxh8', score: { cp: 438 }, pv: ['h1h8', 'g4g3'] },
    { uci: 'f2f4', san: 'f4', score: { cp: 43 }, pv: ['f2f4', 'g5g7'] },
  ],
  replies: ['g8e7', 'h1h8', 'd8h8', 'a4d7'],
};
const answer = (m: KnownMistake, shown = false) => answerTo(m, shown ? null : { move: m, replies: m.replies }, [], 0, NO_REASONS).answer;

it('says how far the line after a wrong try goes before it plays the answer', () => {
  expect(answer(mistake).open).toBe(1);
  // The opponent's own rook going to that square is no answer of the Player's.
  expect(answer({ ...mistake, replies: ['g8e7', 'a4d7', 'h8h1'] })).not.toHaveProperty('open');
  // Any other move that works counts, and the one that held in the game.
  expect(answer({ ...mistake, candidates: [...mistake.candidates, { uci: 'a4d7', san: 'Qd7', score: { cp: 430 }, pv: ['a4d7'] }], replies: ['g8e7', 'c2b1', 'd8c8', 'a4d7'] }).open).toBe(3);
  // All of them, not only the three a screen names: 9... Qd6 is the fourth here.
  const fourth = 'r2qkb1r/ppp1pp1p/5p2/3n1b2/8/1P1P1P2/PBP1N1PP/R2QKB1R b KQkq - 2 9';
  const sound = [['e7e5', 'e5', -122], ['h8g8', 'Rg8', -106], ['h7h5', 'h5', -95], ['d8d6', 'Qd6', -90]] as const;
  const four: KnownMistake = { ...mistake, side: 'black', uci: 'd5e3', san: 'Ne3', fenBefore: fourth, fenAfter: playUci(fourth, 'd5e3')!.fenAfter, candidates: sound.map(([uci, san, cp]) => ({ uci, san, score: { cp: -cp }, pv: [uci] })), replies: ['d1d2', 'e3f1', 'h1f1', 'd8d6'] };
  expect(answer(four).open).toBe(3);
  // So does one of the same name, by a king that stands elsewhere by then.
  const king = '1r6/2Rbkppp/4P3/8/8/1P2B3/1K3PPP/8 b - - 0 27';
  const elsewhere: KnownMistake = { ...mistake, side: 'black', uci: 'e7d6', san: 'Kd6', fenBefore: king, fenAfter: playUci(king, 'e7d6')!.fenAfter, candidates: [{ uci: 'e7e6', san: 'Kxe6', score: { cp: -61 }, pv: ['e7e6'] }], replies: ['c7d7', 'd6e6', 'd7c7'] };
  expect(answer(elsewhere).open).toBe(1);
  // Once it is over there is nothing to keep back.
  expect(answer(mistake, true)).not.toHaveProperty('open');
});

it('says when a pawn was all there was to win, and not when it was a piece for pawns', () => {
  const at = (fen: string, uci: string, pv: string, best: string): KnownMistake => ({
    ply: 1, side: fen.split(' ')[1] === 'w' ? 'white' : 'black', ...playUci(fen, uci)!, grade: 'Mistake', winLoss: 0.26, playedScore: { cp: -104 },
    candidates: [{ uci: pv.split(' ')[0]!, san: best, score: { cp: 78 }, pv: pv.split(' ') }], replies: [],
  });
  const back = at('rnbqkb1r/ppp2ppp/4pn2/3P4/2B5/3P1Q2/PPP2PPP/RNB1K1NR b KQkq - 0 5', 'e6e5', 'e6d5 c4b3 b8c6 g1e2 f8d6 b1c3 c6e5 f3e3 e8g8', 'exd5');
  expect(answer(back)).toMatchObject({ chance: null, pawn: true });
  expect(answer(back, true)).not.toHaveProperty('pawn');
  const piece = at('4rrk1/p1p2ppp/2p1b3/8/4P3/2P1B3/P1P1NKPb/R3R3 w - - 0 17', 'e3a7', 'g2g3 f7f5 f2g2 h2g3 g2g3 e6c4 e3c5 f8f7 e2f4 f5e4 a1d1 g7g5 f4g2', 'g3');
  expect(answer(piece)).not.toHaveProperty('pawn');
});

it('leaves out a threat that comes after the answer in the line, until the position is over', () => {
  const threat = (at: number) => ({ at, pv: ['d8d4'], score: { cp: -500 } });
  const further = (at: number, shown = false) => answerTo(mistake, shown ? null : { move: mistake, replies: mistake.replies }, [], 0, { ...NO_REASONS, further: { threat: threat(at), wins: { from: 0, to: 3 } } }).answer.further;
  // 21... Ne7 comes before 22. Rxh8, 22... Rxh8 after it.
  expect(further(0)).toMatchObject({ threat: threat(0) });
  expect(further(2)).toEqual({ wins: { from: 0, to: 3 } });
  expect(further(2, true)).toMatchObject({ threat: threat(2) });
});

it('needs no search for the trap, which comes with its line: on a phone away from the desktop too', () => {
  const trap = { move: { ...mistake, uci: 'a4a7' }, replies: ['b8a7'] };
  expect(alreadyGraded({ ...mistake, held: { danger: 0.4, trap } }, 'a4a7')).toBe(trap);
  expect(alreadyGraded(mistake, 'a4a7')).toBeNull();
});

it('says with a failed try which piece the best move gives up too, and never which move that is', () => {
  const fen = 'r7/6R1/8/8/p2r2k1/R3K3/5p2/8 b - - 1 45';
  const rook: KnownMistake = {
    ply: 90, side: 'black', ...playUci(fen, 'g4h3')!, grade: 'Blunder', winLoss: 0.7, playedScore: { cp: -445 },
    candidates: [{ uci: 'g4f5', san: 'Kf5', score: { cp: 0 }, pv: ['g4f5', 'e3d4', 'f5f6', 'g7g3', 'f2f1q'] }], replies: ['e3d4', 'h3h2', 'a3f3', 'f2f1q'],
  };
  expect(answer(rook).goesAnyway).toEqual({ role: 'rook', check: true });
  expect(answer({ ...rook, candidates: [{ uci: 'g4f5', san: 'Kf5', score: { cp: 0 }, pv: ['g4f5', 'a3f3', 'a8e8'] }] })).not.toHaveProperty('goesAnyway');
});

it('knows a wrong move that failed on an earlier day, and whether a better one was found after it', () => {
  const day = (d: number, minute = 0) => new Date(2026, 11, d, 20, minute).getTime();
  const wrong = (at: number, uci: string, first = true) => ({ at, uci, first, sound: false });
  const right = (at: number) => ({ at, uci: 'h1h8', first: false, sound: true });
  const shown = (at: number) => ({ at, uci: null, first: false, sound: false, shown: true });
  const before = (...tries: Parameters<typeof answerTo>[2]) => answerTo(mistake, { move: mistake, replies: mistake.replies }, tries, day(27), NO_REASONS).answer.before;
  expect(before()).toBeUndefined();
  // Another wrong move is no repeat, and neither is the same one a minute ago.
  expect(before(wrong(day(26), 'a2a3'), wrong(day(27), 'c1c2'))).toBeUndefined();
  expect(before(wrong(day(23), 'c1c2'), wrong(day(23, 1), 'a2a3', false), right(day(23, 2)))).toEqual({ days: 4, found: true });
  // Tried twice that day, then shown: once, and not found.
  expect(before(wrong(day(26), 'c1c2'), wrong(day(26, 1), 'c1c2', false), shown(day(26, 2)), right(day(26, 3)))).toEqual({ days: 1, found: false });
  // The last day counts. Left open that evening and found the next: not after it.
  expect(before(wrong(day(20), 'c1c2'), right(day(21)), wrong(day(24), 'c1c2'))).toEqual({ days: 3, found: false });
  expect(before(wrong(day(20), 'c1c2'), right(day(21)))).toEqual({ days: 7, found: false });
  // A move that works is no failure, however often it was tried.
  expect(answerTo(mistake, alreadyGraded(mistake, 'h1h8'), [right(day(26))], day(27), NO_REASONS).answer).not.toHaveProperty('before');
});

it('ties a position that is over to the last earlier day it was here, and whether they found it then', () => {
  const day = (d: number, minute = 0) => new Date(2026, 11, d, 20, minute).getTime();
  const wrong = (at: number, first = true) => ({ at, uci: 'c1c2', first, sound: false });
  const right = (at: number, first = false) => ({ at, uci: 'h1h8', first, sound: true });
  const shown = (at: number, first = false) => ({ at, uci: null, first, sound: false, shown: true });
  type Tries = Parameters<typeof answerTo>[2];
  const over = (how: 'found' | 'shown', tries: Tries, at = day(27, 30)) => answerTo(mistake, how === 'found' ? alreadyGraded(mistake, 'h1h8') : null, tries, at, NO_REASONS).answer.solution!.earlier;
  expect(over('found', [])).toBeUndefined();
  // Tonight alone is no earlier day.
  expect(over('found', [wrong(day(27))])).toBeUndefined();
  expect(over('found', [wrong(day(23)), shown(day(23, 1))])).toEqual({ days: 4, found: false });
  expect(over('found', [wrong(day(23)), right(day(23, 1)), wrong(day(27))])).toEqual({ days: 4, found: true });
  expect(over('shown', [right(day(24), true), wrong(day(27))])).toEqual({ days: 3, found: true });
  // Read in the game's Review, they never tried it, and the day before that they did.
  expect(over('found', [shown(day(26))])).toBeUndefined();
  expect(over('found', [right(day(24), true), shown(day(26))])).toEqual({ days: 3, found: true });
  expect(over('found', [wrong(day(26))])).toEqual({ days: 1, found: false });
  // The last day counts, and an evening goes on after midnight.
  expect(over('found', [wrong(day(20)), shown(day(20, 1)), right(day(23), true)])).toEqual({ days: 4, found: true });
  expect(over('found', [wrong(day(26)), shown(new Date(2026, 11, 27, 1).getTime())])).toEqual({ days: 1, found: false });
  // Shown a minute ago and played then: they didn't find it.
  expect(over('found', [shown(day(23), true), wrong(day(27)), shown(day(27, 1))])).toBeUndefined();
  // While it is still open nothing of this is said.
  expect(answerTo(mistake, { move: mistake, replies: mistake.replies }, [shown(day(23))], day(27), NO_REASONS).answer.solution).toBeNull();
});

it('finds the capture that looks free after the best move and isn’t, and searches for nothing else', async () => {
  const best = (fenBefore: string, pv: string[]): KnownMistake => ({ ...mistake, side: 'black', fenBefore, candidates: [{ uci: pv[0]!, san: playUci(fenBefore, pv[0]!)!.san, score: { cp: 300 }, pv }] });
  const analyse = (lines: Record<string, Analysis['lines']>) => vi.fn((fen: string) => Promise.resolve({ fen, depth: 16, lines: lines[fen.split(' ')[1]!]! }));
  // 10… Qxh4 leaves the bishop on b4 to a pawn, and 11. cxb4 is mate with 11… Qxf2.
  const bishop = best('r2qk2r/ppp3pp/2n1p1b1/3p1p2/1b1PnBPN/2PBP2P/PP1N1P2/R2QK2R b KQkq - 0 10', ['d8h4', 'e1g1']);
  const found = analyse({ w: [{ depth: 16, score: { cp: -300 }, pv: ['e1g1', 'b4d6'] }], b: [{ depth: 16, score: { mate: 1 }, pv: ['h4f2'] }] });
  expect(await looksFree(found, bishop)).toMatchObject({ move: { san: 'cxb4', side: 'white', grade: 'Blunder' }, replies: ['h4f2'] });
  // Taking it is right after all.
  const fine = analyse({ w: [{ depth: 16, score: { cp: -300 }, pv: ['e1g1', 'b4d6'] }], b: [{ depth: 16, score: { cp: 290 }, pv: ['h4h6'] }] });
  expect(await looksFree(fine, bishop)).toBeUndefined();
  // Nothing looks free after 3… Nf6: 4. Bxc6 is a plain trade.
  const trade = analyse({});
  expect(await looksFree(trade, best('r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', ['g8f6', 'e1g1']))).toBeUndefined();
  expect(trade).not.toHaveBeenCalled();
});
