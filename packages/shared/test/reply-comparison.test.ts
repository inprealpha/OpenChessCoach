import { expect, it } from 'vitest';
import { INITIAL_FEN, playLine, playUci } from '../src/chess.ts';
import { changesContinuation, compareReply, replyQuestion } from '../src/reply-comparison.ts';

const italian = 'r1b3k1/pppq1rpp/2n5/2R5/3Pp3/4B3/1P3PPP/3Q1RK1 w - - 4 18';
const rook = 'r1b1kb1r/2q2ppp/2N1pn2/2pp4/4P3/1RN5/P4PPP/3QKB1R b Kkq - 0 14';
const pin = '4r1k1/1R3p1p/3r3n/3p2p1/5P1q/P1Q1P2P/1P3PK1/1B1R4 w - - 0 35';

it('asks about an attack by the replying piece, then verifies the attack and shared pin in the actual positions', () => {
  const [a, b, c] = playLine(italian, ['d1e2', 'c6d4', 'e2c4']);
  const d = playUci(a!.fenAfter, 'd7d6')!;
  expect(replyQuestion(a!, [b!, d])).toBe('Which reply attacks the queen on e2?');
  expect(replyQuestion(a!, [b!, b!])).toBeUndefined();
  expect(replyQuestion(a!, [b!, { uci: 'a2a4' }])).toBeUndefined();
  const result = compareReply(italian, [a!], b!, c!, d.uci);
  expect(result).toMatchObject({
    kind: 'same', note: expect.stringContaining('attacks the knight on d4'),
    detail: 'On both boards the queen on c4 pins the rook on f7 to the king on g8.',
  });
  expect(changesContinuation(a!.fenAfter, [b!.uci, c!.uci], d.uci)).toBe(false);
  expect(compareReply(italian, [a!], b!, c!, b!.uci)).toBeUndefined();
  expect(compareReply(italian, [a!], b!, c!, 'e2e3')).toBeUndefined();
  expect(compareReply(italian, [a!], b!, { ...c!, fenBefore: d.fenAfter }, d.uci)).toBeUndefined();
});

it('counts both direct and discovered attacks', () => {
  const before = '3r2k1/8/3n4/8/8/4Q3/8/6K1 w - - 1 43';
  // Nf5 attacks the queen directly, but both knight moves uncover the rook.
  const move = playUci(before, 'e3d4')!;
  expect(replyQuestion(move, [{ uci: 'd6f5' }, { uci: 'd6e8' }])).toBeUndefined();
});

it.each([
  [rook, 'c5c4', 'e4d5', 'c3d5', 'c4b3', 'Nxc7#'],
  [pin, 'c3d4', 'g5g4', 'h6g4', 'd1h1', 'Qxf2#'],
] as const)('preserves the exact same move but only shows mate where it exists from %s', (fen, first, x, y, follow, mate) => {
  const a = playUci(fen, first)!;
  const [b, c] = playLine(a.fenAfter, [x, follow]);
  const [d, e] = playLine(a.fenAfter, [y, follow]);
  expect(c!.san).toBe(e!.san);
  expect(changesContinuation(a.fenAfter, [x, follow], y)).toBe(true);
  expect(compareReply(fen, [a], b!, c!, y)).toMatchObject({ kind: 'same', detail: expect.not.stringContaining('checkmate') });
  const changed = compareReply(fen, [a], d!, e!, x);
  expect(changed).toMatchObject({
    kind: 'same', note: expect.stringContaining('mate in one'), detail: expect.stringContaining(mate),
  });
});

it.each([
  ['7k/1bn5/8/8/8/8/8/R5K1 b - - 0 1', 'c7a6', 'a1a6', 'b7a6', 'bishop'],
  ['7k/4p3/8/3P4/8/8/8/6K1 b - - 0 1', 'e7e5', 'd5e6', 'e7e6', 'pawn on e6'],
  ['4k3/p7/8/8/8/8/8/1R4K1 b - - 0 1', 'a7a6', 'b1e1', 'e8f7', 'no longer gives check'],
  [INITIAL_FEN, 'e2e4', 'd7d5', 'g1f3', ''],
  ['7k/4p3/8/3P4/8/8/8/6K1 b - - 0 1', 'e7e5', 'd5e6', 'h8g8', 'can’t move to e6'],
  ['4k3/8/8/8/4b3/8/P1N5/3K4 b - - 0 1', 'e4f5', 'c2d4', 'e4c2', 'takes the knight on c2'],
  // Nd4 remains legal for a different knight.
  ['7k/8/8/3b4/8/8/2N1N3/3K4 b - - 0 1', 'd5f3', 'c2d4', 'd5b3', 'knight on c2 can’t move to d4'],
] as const)('checks capture, legality, en passant and check independently of matching notation after %s', (fen, x, follow, y, reason) => {
  const [a, b] = playLine(fen, [x, follow]);
  expect(changesContinuation(fen, [x, follow], y)).toBe(!!reason);
  const result = compareReply(fen, [], a!, b!, y);
  if (reason) expect(result).toMatchObject({ kind: 'changed', reason: expect.stringContaining(reason) });
  else expect(result).toMatchObject({ kind: 'same' });
});

it('does not offer a second move through a repetition, even when the FEN would let it be played', () => {
  const prefix = playLine(INITIAL_FEN, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']);
  const [reply, next] = playLine(prefix.at(-1)!.fenAfter, ['e7e6', 'b1c3']);
  expect(compareReply(INITIAL_FEN, prefix, reply!, next!, 'f6g8')).toMatchObject({
    kind: 'changed', reason: expect.stringContaining('ends the game'),
  });
});
