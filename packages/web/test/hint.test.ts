import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { legalMoves, piecesOf, playLine, turnOf } from '@chess-coach/shared/chess';
import type { LessonData } from '@chess-coach/shared/content/lessons';
import type { SoundPoint } from '@chess-coach/shared/second-chance-why';
import { hintFor } from '../src/lib/hint.ts';

const said = (fen: string, line: string, further?: SoundPoint, cp = 100) => hintFor(fen, line.split(' '), { cp }, further);

it('says what kind of answer a check needs', () => {
  expect(said('4r1k1/5ppp/8/8/8/3B4/P4PPP/4K3 w - - 0 1', 'e1d2 e8d8')).toBe('Hint · You’re in check. Step out of it with the king: which square is best for it?');
  // Nothing else can take the rook or stand in between.
  expect(said('4r1k1/5ppp/8/8/8/8/P4PPP/4K3 w - - 0 1', 'e1d2 e8d8')).toBe('Hint · You’re in check, and only your king can move. Which square is best for it?');
});

it('says that a mate is there, from the score or from a Puzzle’s own line, and not which move starts it', () => {
  const fen = '3r4/p1p1k3/7R/1p1B2p1/2nP4/4P1PP/PPP5/5RK1 w - - 9 28';
  expect(hintFor(fen, ['f1f7', 'e7e8', 'h6h8'], { mate: 2 })).toBe('Hint · You can force checkmate. Look at your checks.');
  expect(hintFor(fen, ['f1f7', 'e7e8', 'h6h8'])).toBe('Hint · You can force checkmate. Look at your checks.');
  expect(hintFor('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'])).toBe('Hint · Look for a check that leaves the king no escape.');
});

it('promises a mate only where no answer avoids it, though the Lesson’s own line ends in one', () => {
  // Black takes the knight back instead of the queen, and has lost a pawn.
  expect(hintFor('rn1qkbnr/ppp2pp1/3p3p/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5', ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'])).toBe('Hint · One of Black’s pawns looks guarded, and you can take it all the same. Which one?');
});

it('names the ways out of a check, not the one way that has a single move', () => {
  expect(said('8/1P2k3/8/1K6/3R4/8/8/1r6 w - - 12 7', 'd4b4 b1b4')).toBe('Hint · You’re in check. You can move the king or put something in between. Which works best here?');
});

it('says when a capture costs more than it takes, and when the cheapest capture isn’t the one', () => {
  expect(said('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 5 4', 'f6e4 c3e4 d7d5 c4d3 d5e4', undefined, 0)).toBe('Hint · You can take one of White’s pawns with something worth more. What could you do after White takes back?');
  expect(said('rn2k2r/1bqpb1pp/pp2p3/2pNP3/8/5N2/PPP1BPPP/R1BQ1RK1 b kq - 0 11', 'b7d5 d1d5', undefined, 0)).toBe('Hint · One of White’s pieces can be taken in more than one way. Which one, and which way is best?');
});

it('says when more than one check takes something', () => {
  expect(said('3rr1k1/ppq2p1p/2p1p1pQ/4Pn2/2B4R/P6P/1P3PP1/4R1K1 w - - 7 24', 'h6h7 g8f8')).toBe('Hint · Look at your checks. More than one of them takes something. Which is best?');
});

it('calls a piece unguarded only if nothing behind the taker can take back', () => {
  expect(said('r6k/1pqn2pp/p2P1p2/2p2P2/P1Br1b2/7P/1PQ3P1/R4RK1 w - - 1 21', 'd6c7 f4c7')).toBe('Hint · One of Black’s pieces can be taken by something worth less. Which one?');
});

it('asks which file has no pawns only where that sets a file apart', () => {
  expect(said('8/8/8/4k3/R7/3K4/8/8 w - - 6 4', 'a4d4')).toBe('Hint · Look at your rook. Where could it do more?');
});

it('says no more of a check than it knows', () => {
  expect(said('8/8/8/8/8/5qk1/7R/6K1 w - - 26 86', 'h2h3 g3h3', undefined, 0)).toBe('Hint · Look at your checks. How can Black answer them?');
});

it('says what the position is about where the piece has only one move', () => {
  const pawn = (fen: string, line: string) => said(fen, line, undefined, 0);
  expect(pawn('8/8/1P6/4k3/2K4p/5p2/7P/8 w - - 0 49', 'b6b7 f3f2')).toBe('Hint · Both sides have a passed pawn. How many moves does each need to promote?');
  expect(pawn('8/8/3k1K2/8/8/4P3/8/8 w - - 5 4', 'e3e4 d6d7')).toBe('Hint · You have a passed pawn. How can Black try to stop it?');
  expect(pawn('8/6p1/5k2/p4p1P/5K2/P4P2/8/8 b - - 0 45', 'a5a4 f4e3')).toBe('Hint · If it were White’s turn now, what would White have to play?');
  expect(pawn('rnb1kbnr/pp1p1ppp/4p3/2q5/8/2N1P3/PPP2PPP/R1BQKBNR w KQkq - 0 5', 'e3e4 b8c6')).toBe('Hint · Look at your pawns. Which one is worth moving?');
  expect(pawn('r1bqk2r/ppp2ppp/2p2n2/2b5/4P3/3P4/PPP2PPP/RNBQKB1R w KQkq - 1 6', 'f1e2 e8g8')).toBe('Hint · Is your king where it should be?');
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

it('never tells the move in any bundled Puzzle or Lesson: not its name, not its square, and no piece or group of pawns with only one move', () => {
  const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../../../data/${name}.json`, import.meta.url), 'utf8')) as T;
  const asked = [
    ...['puzzles', 'theme-puzzles'].flatMap((name) => read<{ puzzles: { fen: string; moves: string[] }[] }>(name).puzzles).flatMap(({ fen, moves }) =>
      playLine(fen, moves).flatMap((m, i) => i % 2 ? [] : [{ fen: m.fenAfter, line: moves.slice(i + 1) }])),
    ...read<{ id: string }[]>('lessons/index').flatMap(({ id }) => read<LessonData>(`lessons/${id}`).parts).flatMap((p) => p.nodes.filter((n) => n.decision).map((n) => ({ fen: n.fen, line: p.mainLine.slice(n.ply) }))),
  ].filter(({ line }) => line.length);
  expect(asked.length).toBeGreaterThan(2500);
  const side: Record<string, string> = { 'queen’s side': 'abc', centre: 'de', 'king’s side': 'fgh' };
  for (const { fen, line: [move, ...rest] } of asked) {
    const hint = hintFor(fen, [move!, ...rest]);
    expect(hint).toMatch(/^Hint · .+[.?]$/);
    const own = piecesOf(fen).filter((p) => p.color === turnOf(fen));
    const [, role, on, group] = /Look at your (\w+?)s?(?: on (\w\d)| (?:on|in) the ([^.]+))?\./.exec(hint) ?? [];
    const named = role === 'check' ? [] : own.filter((p) => p.role === role && (!on || p.square === on) && (!group || side[group]!.includes(p.square[0]!)));
    if (named.length) expect(new Set(legalMoves(fen).filter((uci) => named.some((p) => uci.startsWith(p.square))).map((uci) => uci.slice(0, 4))).size, `${fen} ${move}: ${hint}`).toBeGreaterThan(1);
    // The square is no news where something already stands on it.
    if (!piecesOf(fen).some((p) => p.square === move!.slice(2, 4))) expect(hint, `${fen} ${move}`).not.toContain(move!.slice(2, 4));
  }
});
