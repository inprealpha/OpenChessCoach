import assert from 'node:assert/strict';
import { test } from 'vitest';
import { numberedMoves } from '@chess-coach/shared/engine-lines';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { replyNote } from '../src/score/reply-note.ts';

function pair(fen: string, actual: string, better: string) {
  return [actual, better].map((line, i) => {
    const ucis = line.split(' ');
    const moves = numberedMoves(fen, ucis);
    assert.equal(moves.length, ucis.length, line);
    return { moves, played: i === 0, best: i === 1 };
  });
}

const note = (fen: string, a: string, b: string) => replyNote(pair(fen, a, b), { startFen: fen, moves: [] });

test('the same check is possible both ways, but only the bishop move lets Black take back', () => {
  const fen = 'r3r1k1/p4n1p/1q1pbppb/8/2P1N3/1P3N2/PQ2RPPP/R5K1 b - - 0 20';
  const answer = note(fen, 'd6d5 e4f6', 'h6g7 e4f6 g7f6');
  assert.equal(answer?.short, 'Bg7 lets you take back if the e4 knight takes on f6.');
  assert.match(answer!.better, /bishop on g7 can take back/);
});

test('the effective defender can be unpinned instead of moving to the square', () => {
  const fen = '4r1k1/8/8/5n2/3PR3/8/7P/4K3 w - - 0 1';
  const answer = note(fen, 'h2h3 f5d4', 'e1f1 f5d4 e4d4');
  assert.match(answer!.short, /Kf1 lets you take back/);
  assert.doesNotMatch(answer!.better, /your king/);
  assert.equal(note(fen, 'h2h3 f5d4', 'h2h4'), undefined);
});

test('a quiet reply becomes capturable by the better mover', () => {
  const fen = '4k3/8/5n2/8/8/8/8/R3K3 w - - 0 1';
  assert.equal(note(fen, 'e1f1 f6d5', 'a1d1 f6d5 d1d5')?.short, 'Rd1 covers d5 if their knight moves there from f6.');
});

test('a reply still legal without check is distinguished from a blocked capture', () => {
  const check = '4k3/8/5n2/8/8/8/P7/4K3 w - - 0 1';
  assert.match(note(check, 'e1f2 f6e4', 'e1d1')!.short, /avoids that check/);
  const block = '4k3/8/8/8/4b3/8/1P5P/1N2K3 w - - 0 1';
  assert.equal(note(block, 'h2h3 e4b1', 'e1f1'), undefined);
});

test('an interposition and a sidestep refer to the actual victim', () => {
  const fen = '4k3/8/8/8/3b4/8/7P/RN2K3 w - - 0 1';
  assert.equal(note(fen, 'h2h3 d4a1', 'b1c3')?.short, 'Nc3 blocks their bishop’s path to your rook on a1.');
  assert.match(note(fen, 'h2h3 d4a1', 'a1a3')!.better, /rook on a3/);
});

test('a square must be vacated on the alternative alone, then used in the saved line', () => {
  const fen = 'r1bqk1nr/pp5p/4p1p1/3p4/8/6P1/Pb1B1PBP/RN1QR1K1 w kq - 0 14';
  assert.equal(note(fen, 'd2c3 b2a1', 'b1c3 g8f6 a1b1')?.short, 'Nc3 clears b1 for your rook on a1.');
  assert.equal(note(INITIAL_FEN, 'd2d3 e7e6', 'd2d4 e7e6 c1g5'), undefined);
  assert.equal(note(INITIAL_FEN, 'a2a3 e7e6', 'd2d4 e7e6'), undefined);
  assert.equal(note(INITIAL_FEN, 'a2a3 e7e6', 'd2d4 e7e6 c1g5')?.short, 'd4 clears d2 for your bishop on c1.');
});

test('ordinary exchanges, promotion, en passant and terminal material are quiet', () => {
  assert.equal(note('4k3/8/5n2/3P4/8/8/7P/3RK3 w - - 0 1', 'h2h3 f6d5', 'h2h4'), undefined);
  assert.equal(note('7k/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e1f1 h8g8', 'e7e8q'), undefined);
  assert.equal(note('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'e1f1 e8f8', 'e5d6'), undefined);
  assert.equal(note('4k3/8/5n2/3B4/8/8/8/4K3 w - - 0 1', 'e1f1 f6d5', 'd5c4'), undefined);
  assert.equal(note('4k3/8/5n2/8/8/8/8/R3K3 w - - 98 50', 'e1f1 f6d5', 'a1d1 f6d5 d1d5'), undefined);
});

test('an actual third occurrence, a mismatched root and a missing reply all silence the note', () => {
  const startFen = '4k3/8/5n2/8/8/8/8/3RK3 b - - 0 1';
  const moves = playLine(startFen, 'e8e7 d1a1 e7e8 a1d1 e8e7 d1a1 e7e8'.split(' '));
  const fen = moves.at(-1)!.fenAfter;
  const choices = pair(fen, 'e1f1 f6d5', 'a1d1 f6d5 d1d5');
  assert.ok(replyNote(choices, { startFen: fen, moves: [] }));
  assert.equal(replyNote(choices, { startFen, moves }), undefined);
  assert.equal(replyNote(choices, { startFen, moves: [] }), undefined);
  assert.equal(note(fen, 'e1f1', 'a1d1'), undefined);
});

test('does not teach a legal capture or recapture the saved line declined', () => {
  // 31.R8e5 covers h5, but 32.Rxh5+ walks into Qxh5.
  const pawn = '4R3/pp4pk/1pr3rp/8/1P3P2/P5Pq/3B3P/1Q2R1K1 w - - 6 31';
  assert.equal(note(pawn, 'g1h1 h6h5', 'e8e5')?.short.includes('covers h5') ?? false, false);
  // Only the queen can take back. 11…Qxd5 loses her to Qxd5+.
  const knight = 'r1bq1b1r/ppp3pp/4k3/3np3/2B5/P1N2Q2/1PnP1PPP/R1BK3R b - - 1 10';
  const answer = note(knight, 'd8h4 c4d5', 'c2a1 c4d5 e6d7');
  assert.doesNotMatch(answer?.short ?? '', /take back/);
});

test('describes a game belonging to someone else by colour', () => {
  const fen = 'r3r1k1/p4n1p/1q1pbppb/8/2P1N3/1P3N2/PQ2RPPP/R5K1 b - - 0 20';
  const n = replyNote(pair(fen, 'd6d5 e4f6', 'h6g7 e4f6 g7f6'), { startFen: fen, moves: [] }, false);
  assert.match(n!.short, /Black/);
  assert.doesNotMatch(JSON.stringify(n), /\byou(r)?\b/i);
});
