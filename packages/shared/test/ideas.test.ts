import { expect, it } from 'vitest';
import { gradeFromAnalyses, type GradedMove } from '../src/analysis.ts';
import { playLine } from '../src/chess.ts';
import type { Score } from '../src/engine.ts';
import { ideaOf, ideasIn } from '../src/ideas.ts';

/** White's knight on d5 can fork king and rook on c7. */
const FORK = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
const FORK_LINE = ['d5c7', 'e8d7', 'c7a8'];

it.each<[string, string, string[], Score, ReturnType<typeof ideaOf>]>([
  ['a knight that attacks king and rook', FORK, FORK_LINE, { cp: 500 }, 'knight-fork'],
  ['a queen that attacks king and rook', '4k2r/8/8/8/8/8/3Q4/4K3 w - - 0 1', ['d2h6'], { cp: 0 }, null],
  ['a queen left on the move’s own square to take', '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', ['d1d5'], { cp: 500 }, 'free-piece'],
  ['a trade of rooks', '3rk3/8/8/8/8/8/8/3RK3 w - - 0 1', ['d1d8', 'e8d8'], { cp: 0 }, null],
  ['mate in one', '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['a1a8'], { mate: 1 }, 'mate'],
  ['a mate too far to see', '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['a1a7'], { mate: 6 }, null],
  ['being mated', '6k1/5ppp/8/8/8/8/8/R3K3 b - - 0 1', ['g8f8'], { mate: -1 }, null],
])('%s', (_what, fen, line, score, idea) => {
  expect(ideaOf(fen, line, score)).toBe(idea);
});

/** One move of the Player's from `fen`, with the Engine's line there and its line after the move. */
function moveFrom(fen: string, uci: string, best: { pv: string[]; score: Score }, after: { pv: string[]; score: Score }): GradedMove[] {
  const played = playLine(fen, [uci])[0]!;
  const lines = (l: { pv: string[]; score: Score }) => [{ ...l, depth: 10 }];
  const first = gradeFromAnalyses(1, uci, { fen, depth: 10, lines: lines(best) }, { fen: played.fenAfter, depth: 10, lines: lines(after) });
  if (!after.pv[0]) return [first];
  const reply = gradeFromAnalyses(2, after.pv[0], { fen: played.fenAfter, depth: 10, lines: lines(after) }, undefined);
  return [first, reply];
}

it('says whether the Player took a chance, missed it or gave the opponent one', () => {
  const best = { pv: FORK_LINE, score: { cp: 500 } };
  expect(ideasIn(moveFrom(FORK, 'd5c7', best, { pv: ['e8d7', 'c7a8'], score: { cp: -500 } }), 'white')).toEqual([{ ply: 1, idea: 'knight-fork', did: 'took' }]);
  expect(ideasIn(moveFrom(FORK, 'e1e2', best, { pv: ['a8d8'], score: { cp: 0 } }), 'white')).toEqual([{ ply: 1, idea: 'knight-fork', did: 'missed' }]);
  // Something else as good isn't a miss.
  expect(ideasIn(moveFrom(FORK, 'e1e2', best, { pv: ['a8d8'], score: { cp: -480 } }), 'white')).toEqual([]);
  // The opponent's moves aren't the Player's.
  expect(ideasIn(moveFrom(FORK, 'e1e2', best, { pv: ['a8d8'], score: { cp: 0 } }), 'black')).toEqual([]);
  // Black steps into the fork.
  const [step] = [ 'r7/3k4/8/3N4/8/8/8/4K3 b - - 0 1' ];
  expect(ideasIn(moveFrom(step, 'd7e8', { pv: ['a8a1'], score: { cp: 0 } }, best), 'black')).toEqual([{ ply: 1, idea: 'knight-fork', did: 'allowed' }]);
});

it.each([
  ['a piece for a piece is a trade, and no chance', '4k3/8/8/3q4/8/3Q4/8/3RK3 b - - 0 1', []],
  ['a piece given for a pawn is one', '4k3/8/8/3q4/8/3P4/8/3RK3 b - - 0 1', [{ ply: 2, idea: 'free-piece', did: 'took' }]],
])('taking back: %s', (_what, fen, seen) => {
  const [takes, back] = playLine(fen, ['d5d3', 'd1d3']);
  const grade = (ply: number, m: typeof takes, before: Score, after: Score, pv: string[]) =>
    gradeFromAnalyses(ply, m!.uci, { fen: m!.fenBefore, depth: 10, lines: [{ score: before, pv: [m!.uci], depth: 10 }] }, { fen: m!.fenAfter, depth: 10, lines: [{ score: after, pv, depth: 10 }] });
  const game = [grade(1, takes, { cp: 0 }, { cp: 300 }, ['d1d3']), grade(2, back, { cp: 300 }, { cp: -300 }, ['e8e7'])];
  expect(ideasIn(game, 'white')).toEqual(seen);
});

it('counts a mate as missed however well the Player still stands', () => {
  const fen = '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1';
  const best = { pv: ['a1a8'], score: { mate: 1 } };
  expect(ideasIn(moveFrom(fen, 'a1a7', best, { pv: ['g7g6'], score: { cp: -1500 } }), 'white')).toEqual([{ ply: 1, idea: 'mate', did: 'missed' }]);
  expect(ideasIn(moveFrom(fen, 'a1a7', best, { pv: ['g7g6'], score: { mate: -3 } }), 'white')).toEqual([{ ply: 1, idea: 'mate', did: 'missed' }]);
});

it('counts a quick mate as found only when the move played still mates within two', () => {
  // From one real game: White had mate on the board move after move, and it ended in stalemate.
  const did = (fen: string, uci: string, best: string, mate: number, after: { pv: string[]; score: Score }) => ideasIn(moveFrom(fen, uci, { pv: [best], score: { mate } }, after), 'white')[0]?.did;
  const start = '8/QR6/2p5/8/2kP4/4K3/PPr5/8 w - - 3 30';
  expect(did(start, 'a7c5', 'a7c5', 1, { pv: [], score: { cp: 0 } })).toBe('took');
  expect(did(start, 'a7a4', 'a7c5', 1, { pv: ['c4d5'], score: { mate: -2 } })).toBe('missed');
  // The Engine counts from the next move here, so this one mates in two.
  expect(did(start, 'a7a4', 'a7c5', 1, { pv: ['c4d5'], score: { mate: -1 } })).toBe('took');
  // Stalemate.
  expect(did('8/P2k4/1R6/2Q5/3P4/4K3/1P6/8 w - - 1 38', 'a7a8r', 'b6b7', 2, { pv: [], score: { cp: 0 } })).toBe('missed');
});
