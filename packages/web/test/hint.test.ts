import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { playUci } from '@chess-coach/shared/chess';
import type { SoundPoint } from '@chess-coach/shared/second-chance-why';
import { hintFor } from '../src/lib/hint.ts';

const said = (fen: string, line: string, further?: SoundPoint, cp = 100) => hintFor(fen, line.split(' '), { cp }, further);

it('says what kind of answer a check needs', () => {
  expect(said('rn2kb1r/p1ppq1pp/bp1n1p2/3B4/3N4/2N5/PPP2PPP/R1BQ1K1R w kq - 2 10', 'f1g1 c7c6')).toBe('Hint · You’re in check. Step out of it with the king: which square is best for it?');
  // Nothing else can take the rook or stand in between.
  expect(said('4r1k1/5ppp/8/8/8/8/P4PPP/4K3 w - - 0 1', 'e1d2 e8d8')).toBe('Hint · You’re in check, and only your king can move. Which square is best for it?');
});

it('says that a mate is there, from the score or from a Puzzle’s own line, and not which move starts it', () => {
  const fen = '3r4/p1p1k3/7R/1p1B2p1/2nP4/4P1PP/PPP5/5RK1 w - - 9 28';
  expect(hintFor(fen, ['f1f7', 'e7e8', 'h6h8'], { mate: 2 })).toBe('Hint · You can force checkmate. Look at your checks.');
  expect(hintFor(fen, ['f1f7', 'e7e8', 'h6h8'])).toBe('Hint · You can force checkmate. Look at your checks.');
  expect(hintFor('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'])).toBe('Hint · Look for a check that leaves the king no escape.');
});

it('points at something to take without saying what', () => {
  expect(said('rn4k1/pp5r/2q1p1p1/3pB3/3Pp1n1/6P1/PPP2PBP/2RQ1RK1 w - - 6 18', 'd1g4 c6e8')).toBe('Hint · Nothing guards one of Black’s pieces. Which one?');
  // The king stands beside the pawn on f4, but can't take back past the bishop on h6.
  expect(said('5rk1/6pp/4p2b/3p4/4nP2/1BP1K3/PP2R1PP/8 b - - 2 28', 'f8f4 e2c2 e4c5')).toBe('Hint · One of White’s pawns looks guarded, and you can take it all the same. Which one?');
});

it('names the piece the move goes after', () => {
  expect(said('rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/2P5/PP1P1PPP/RNBQK1NR w KQkq - 1 4', 'd2d4 e5d4 e4e5')).toBe('Hint · Look at Black’s bishop on c5. Can one of your pawns challenge it?');
});

it('names what is under attack, whether the move saves it, guards it or meets the threat', () => {
  // Black wants to take the knight on b5: what the Engine would play if White passed.
  expect(said('r3kb1r/p1ppq1pp/bpnn1p2/1N1B4/8/2N5/PPP2PPP/R1BQ1K1R w kq - 4 11', 'a2a4 e8c8', { stops: { pv: ['d6b5'] } } as SoundPoint)).toBe('Hint · Black wants to take your knight on b5. How can you meet that?');
  // Two attackers on e4 and one guard, until the knight on b1 guards it too.
  expect(said('r1bqkb1r/ppp2ppp/2n2n2/3pp3/4P3/1P1P4/PBP2PPP/RN1QKBNR w KQkq - 0 5', 'b1d2 f8c5')).toBe('Hint · Black is aiming at your pawn on e4. How can you support it?');
});

it('asks about a piece at home and about the king when nothing is under attack', () => {
  expect(said('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3 d7d5')).toBe('Hint · Look at your knight on g1. Where could it do more?');
  expect(said('rnbqk2r/pp2ppbp/3p1np1/8/3NP3/2N1BP2/PPP3PP/R2QKB1R b KQkq - 0 7', 'e8g8')).toBe('Hint · Is your king where it should be?');
});

it('asks which pawn only where there is more than one', () => {
  expect(said('4k3/8/8/8/8/8/PP3P2/4K3 w - - 0 1', 'a2a4')).toBe('Hint · Look at your pawns on the queen’s side. Which one is worth moving?');
  expect(said('4k3/8/8/8/8/8/PP3P2/4K3 w - - 0 1', 'f2f4')).toBe('Hint · Look at your pawn on f2. What can it do?');
});

it('never names the move, nor the square it goes to, in any bundled Puzzle', () => {
  const read = (name: string) => (JSON.parse(readFileSync(new URL(`../../../data/${name}.json`, import.meta.url), 'utf8')) as { puzzles: { fen: string; moves: string[] }[] }).puzzles;
  for (const { fen, moves: [set, ...solution] } of [...read('puzzles'), ...read('theme-puzzles')]) {
    const start = playUci(fen, set!)!.fenAfter;
    const hint = hintFor(start, solution);
    expect(hint).toMatch(/^Hint · .+[.?]$/);
    expect(hint, `${start} ${solution[0]}`).not.toContain(solution[0]!.slice(2, 4));
  }
});
