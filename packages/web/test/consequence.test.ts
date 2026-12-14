import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { INITIAL_FEN, playLine, playUci, turnOf } from '@chess-coach/shared/chess';
import { consequence } from '../src/score/consequence.ts';

// Only the position, grade and Engine line enter the caption.
function attempt(fen: string, uci: string, ...lines: string[]): GradedMove {
  const move = playUci(fen, uci);
  assert.ok(move);
  const candidates = lines.map(line => {
    const pv = line.split(' ');
    const moves = playLine(fen, pv);
    assert.equal(moves.length, pv.length);
    return { uci: pv[0]!, san: moves[0]!.san, pv, score: { cp: 0 } };
  });
  return { ...move, ply: 1, grade: 'Mistake', side: turnOf(fen), candidates, winLoss: 0, playedScore: { cp: 0 } };
}

const italian = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';

test('12. axb4 does not create the attack on f3, and a legal recapture says nothing about a gain', () => {
  const fen = playLine(italian, ['c4f7', 'f8f7'])[1]!.fenAfter;
  const move = attempt(fen, 'a3b4', 'f3g5');
  assert.equal(consequence(move), undefined);
  assert.equal(consequence(move, 'e4f3'), 'The knight on f3 is still under attack. Black can take it with exf3.');
});

test('only a matching candidate supplies a fallback, and the observed reply takes precedence', () => {
  const move = attempt(italian, 'c4f7', 'a3b4 e4f3', 'c4f7 g8f7');
  assert.equal(consequence(move), 'Black can take White’s bishop on f7 with Kxf7.');
  assert.equal(consequence(move, 'f8f7'), 'Black can take White’s bishop on f7 with Rxf7.');
  assert.equal(consequence(move, 'e4f3'), undefined); // does not answer the check
  assert.equal(consequence({ ...move, candidates: [{ ...move.candidates[0]!, uci: move.uci }] }), undefined);
  assert.equal(consequence({ ...move, fenAfter: INITIAL_FEN }, 'f8f7'), undefined);
  assert.equal(consequence({ ...move, grade: 'Good' }, 'f8f7'), undefined);
});

test('checkmate comes from the actual reply on the board, with no search for unselected moves', () => {
  const fen = playLine(INITIAL_FEN, ['f2f3', 'e7e5'])[1]!.fenAfter;
  const move = attempt(fen, 'g2g4', 'g2g4 d8h4');
  assert.equal(consequence({ ...move, grade: 'Blunder' }), 'Black can give checkmate with Qh4#.');
  assert.equal(consequence(move, 'b8c6'), undefined);
  const checked = attempt('4k3/8/5n2/8/8/8/P7/4K3 w - - 0 1', 'e1f2');
  assert.equal(consequence({ ...checked, grade: 'Inaccuracy' }, 'f6e4'), 'Black can give check with Ne4+.');
});

test('an unpinned attacker and a newly opened line both create a new capture', () => {
  const unpin = attempt('4k3/8/8/4n3/8/3N4/8/4R1K1 w - - 0 1', 'e1a1');
  assert.equal(consequence(unpin, 'e5d3'), 'Black can take White’s knight on d3 with Nxd3. White can’t take back.');
  const opened = attempt('3R3K/8/8/3b4/8/3n4/8/6k1 b - - 0 1', 'd5e4');
  assert.equal(consequence(opened, 'd8d3'), 'White can take Black’s knight on d3 with Rxd3.');
  const check = attempt('3R3K/8/8/3b4/8/3n4/8/3k4 b - - 0 1', 'd5e4');
  assert.equal(consequence(check, 'd8d3'), 'White can take Black’s knight on d3 and give check with Rxd3+.');
});

test('a rook pinned to its king cannot take back even though it covers the square', () => {
  const note = 'Black can take White’s knight on d4 with exd4.';
  const pinned = attempt('k5r1/8/8/4p3/6R1/5N2/8/6K1 w - - 0 1', 'f3d4');
  const free = attempt('k7/8/8/4p3/6R1/5N2/8/6K1 w - - 0 1', 'f3d4');
  assert.equal(consequence(pinned, 'e5d4'), note + ' White can’t take back.');
  assert.equal(consequence(free, 'e5d4'), note);
});

test('en passant removes the pawn on e4, but a recapture lands on e3', () => {
  const note = 'Black can take White’s pawn on e4 en passant with dxe3.';
  assert.equal(consequence(attempt('4k3/8/8/8/3p4/8/3PP3/4K3 w - - 0 1', 'e2e4'), 'd4e3'), note);
  assert.equal(consequence(attempt('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'e2e4'), 'd4e3'),
    note + ' White can’t take back.');
});

test('a promotion can be the victim, the reply or the only legal recapture', () => {
  assert.equal(consequence(attempt('r6k/4P3/8/8/8/8/8/6K1 w - - 0 1', 'e7e8n'), 'a8e8'),
    'Black can take White’s knight on e8 with Rxe8. White can’t take back.');
  assert.equal(consequence(attempt('4k3/8/8/8/8/8/1p5P/R3K3 w - - 0 1', 'h2h3'), 'b2a1n'),
    'Black can take White’s rook on a1 and promote to a knight with bxa1=N.');
  assert.equal(consequence(attempt('r6k/3P4/4R3/8/8/8/8/6K1 w - - 0 1', 'e6e8'), 'a8e8'),
    'Black can take White’s rook on e8 with Rxe8.');
});

test('no tactical claim for a routine trade or a move past a draw', () => {
  const fen = playLine(INITIAL_FEN, ['e2e4', 'd7d5'])[1]!.fenAfter;
  assert.equal(consequence(attempt(fen, 'e4d5'), 'd8d5'), undefined);
  assert.equal(consequence(attempt('3qk3/8/8/8/8/8/7P/3QK3 w - - 0 1', 'd1d8'), 'e8d8'), undefined);
  const draw = attempt('4k3/8/5n2/8/8/8/P7/4K3 w - - 99 50', 'e1f2');
  assert.equal(consequence(draw, 'f6e4'), undefined);
});
