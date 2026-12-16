import assert from 'node:assert/strict';
import { test } from 'vitest';
import { INITIAL_FEN, playSan, legalMoves, type PlayedMove } from '@chess-coach/shared/chess';
import { moveTrace } from '../src/lib/move-trace.ts';

function line(sans: string): PlayedMove[] {
  const moves: PlayedMove[] = [];
  for (const san of sans.split(/\s+/)) {
    const played = playSan(moves.at(-1)?.fenAfter ?? INITIAL_FEN, san);
    if (!played) throw new Error('Illegal move ' + san);
    moves.push(played);
  }
  return moves;
}

function last(sans: string) {
  const moves = line(sans);
  return moveTrace(moves.at(-1)!, moves.at(-2));
}
function position(fen: string, san: string) {
  const move = playSan(fen, san);
  assert.ok(move, san + ' should be legal');
  return moveTrace(move);
}
function continuation(move: PlayedMove, san: string) {
  const reply = playSan(move.fenAfter, san);
  assert.ok(reply);
  return reply;
}

test('The four opening plies explain an attack and a concrete reply', () => {
  assert.equal(last('e4')?.text, 'The e4 pawn covers d5 and opens the f1 bishop’s diagonal.');
  assert.equal(last('e4 e5 Nf3')?.text, 'The knight on f3 attacks the undefended pawn on e5.');
  assert.equal(last('e4 e5 Nf3 Nc6')?.text, 'If the knight on f3 takes the e5 pawn, the knight on c6 can take back.');
  assert.equal(last('e4 e5 Nf3 Nc6 Bc4')?.text, 'The bishop on c4 attacks the pawn on f7. Only Black’s king defends f7.');
  assert.equal(last('e4 e5 Nf3 Nc6 Bb5')?.text, 'The bishop on b5 attacks the knight on c6, which guards e5.');
});
test('Capturing the checker explains why the king can stay put before an incidental attack', () => {
  const fen = 'r1bq1rk1/ppp2Bpp/2n5/8/1b1Pp3/P4N2/1P3PPP/R1BQ1RK1 b - - 0 11';
  assert.equal(position(fen, 'Rxf7')?.text, 'The rook takes the checking bishop on f7. Black’s king stays on g8.');
  assert.doesNotMatch(position(fen, 'Kxf7')?.text ?? '', /stays/);
  assert.equal(position('r1bq2k1/ppp2rpp/2n5/8/1P1Pp3/5N2/1P3PPP/R1BQ1RK1 b - - 0 12', 'exf3')?.text,
    'The pawn on f3 attacks the pawn on g2. Only White’s king defends g2.');
});

test('A real pin and unpin, without an imaginary line through c1', () => {
  const start = 'e4 d5 exd5 Qxd5 d3 e5 Nc3 Bb4';
  assert.equal(last(start)?.kind, 'pin');
  assert.equal(last(start + ' Bd2')?.text, 'The c3 knight is free of the pin and attacks the queen on d5.');
});
test('A retreat preserves the pressure on f2', () => {
  assert.equal(last('e4 e5 Nf3 Nc6 Bc4 Bc5 a3 Qf6 b4 Bb6')?.text, 'On b6 the bishop escapes the b4 pawn and still attacks f2.');
});
test('A double attack sometimes has only one source', () => {
  assert.equal(last('d4 d5 c4 Nf6 a3 Nc6 Nc3')?.kind, 'pressure');
  assert.equal(position('8/1r1P1k2/8/8/8/8/8/K7 w - - 0 1', 'd8=N')?.text, 'The knight on d8 gives check and attacks the rook on b7.');
  assert.equal(position('4k3/8/8/8/8/8/4B3/K3R3 w - - 0 1','Bb5')?.text, 'Both the rook on e1 and the bishop on b5 give check.');
});
test('A checking line can be blocked and the attacker challenged at once', () => {
  assert.equal(last('e4 e5 f4 Qh4+ g3')?.text, 'The pawn on g3 blocks the check and attacks the queen on h4.');
  assert.equal(last('d4 d5 c4 c6 cxd5 e6 dxe6 fxe6 Nf3 Bb4+')?.text, 'The king has no escape square. The check from b4 has to be blocked.');
});
test('A pinned knight cannot recapture on e5', () => {
  assert.equal(position('1n2k3/8/8/1B2p3/8/5N2/8/4K3 b - - 0 1','Nc6')?.text, 'The knight on c6 blocks the check. The bishop on b5 now pins it.');
  assert.equal(position('4k3/8/2n5/1B2p3/8/8/8/4K1N1 w - - 0 1','Nf3'), undefined);
});
test('An attacker that vacates a line can uncover a second recapture', () => {
  assert.equal(position('5k2/5p2/8/8/p7/1b6/4B3/6K1 w - - 0 1','Bc4'), undefined);
});
test('A knight may look like a defender yet have no reply to a discovered check', () => {
  const m = playSan('5rk1/8/8/5b2/4P3/8/8/1N3K2 w - - 0 1','Nc3')!;
  const reply = continuation(m, 'Bxe4+');
  assert(!legalMoves(reply.fenAfter).includes('c3e4'));
  assert.equal(moveTrace(m), undefined);
});
test('Removing an en passant victim does not necessarily uncover a line through the origin', () => {
  assert.equal(position('8/8/8/R2Pp2k/8/8/8/K7 w - e6 0 1','dxe6')?.kind, 'line');
  assert.equal(position('7k/8/8/3Pp3/8/2B5/8/K7 w - e6 0 1','dxe6'), undefined);
});
test('The rook that gives check by castling was not on f1 a move ago', () => {
  assert.equal(position('5k2/8/8/8/8/8/8/4K2R w K - 0 1','O-O'), undefined);
  assert.equal(last('e4 d5 exd5 Qxd5 d3 e5 Nc3 Bb4 Bd2 Bxc3 Bxc3 Nc6 Nf3 Bg4 Be2 Bxf3 Bxf3 Qc5 O-O')?.text, 'If the queen on c5 takes the f2 pawn, the rook on f1 can take back.');
});
test('A new escape square has to be legal, and a1 counts as a real rook square', () => {
  assert.equal(position('4k3/8/8/8/8/8/5PPP/R5K1 w - - 0 1','h3')?.kind, 'space');
  assert.equal(position('4k3/2b5/8/8/8/8/5PPP/R5K1 w - - 0 1','h3'), undefined);
  assert.deepEqual(position('4k3/8/8/8/8/8/5PPP/R2B1RK1 w - - 0 1','Bc2')?.squares, ['a1','f1']);
});
test('Mate, stalemate, insufficient material and the fifty-move boundary are quiet', () => {
  assert.equal(last('f3 e5 g4 Qh4#'), undefined);
  assert.equal(position('7k/5K2/8/6Q1/8/8/8/8 w - - 0 1','Qg6'), undefined);
  assert.equal(position('7k/8/8/8/8/4p3/5B2/6K1 w - - 0 1','Bxe3'), undefined);
  assert.equal(position('4k3/8/8/8/8/8/5PPP/R2B1RK1 w - - 99 1','Bc2'), undefined);
});
test('Neighbors from unrelated lines have no effect and inputs are immutable', () => {
  const moves = line('e4 e5 Nf3 Nc6 Bc4 Bc5 a3 Qf6 b4 Bb6');
  const m = Object.freeze(moves.at(-1)!);
  assert.deepEqual(moveTrace(m, moves[2], moves[3]), moveTrace(m));
  const actual = moveTrace(m, moves.at(-2));
  assert.notDeepEqual(actual, moveTrace(m));
  assert.deepEqual(actual, moveTrace(m, moves.at(-2)));
});
test('An uneventful move need not speak', () => {
  assert.equal(last('a3'), undefined);
  assert.equal(last('a3 h6'), undefined);
});

test('The first capture can end the game with insufficient material', () => {
  for (const fen of ['6k1/8/8/8/4n3/8/5P2/3K4 w - - 0 1', '6k1/8/8/2b5/8/8/5P2/3K4 w - - 0 1']) {
    assert.notEqual(position(fen, 'Ke1')?.kind, 'defense');
  }
});

test('A legal recapture can allow mate on the same square, elsewhere or by underpromotion', () => {
  for (const [fen, move, take, back, mate] of [
    ['r5k1/pp3ppp/2p1rn2/2Pp4/3Q1P2/2B1P1R1/P4P1q/2K3R1 b - - 1 22', 'Ne8', 'Rxg7+', 'Nxg7', 'Qxg7#'],
    ['2k2bnr/pppr2pp/4Q3/8/1n6/2N5/PPP2PPP/R1BR2K1 b - - 2 15', 'Nf6', 'Rxd7', 'Nxd7', 'Qe8#'],
    ['1n4bb/5Ppk/1p4pp/8/8/8/8/1R1K4 b - - 0 1', 'Nd7', 'Rxb6', 'Nxb6', 'f8=N#'],
  ] as const) {
    const played = playSan(fen, move)!;
    const reply = continuation(played, take);
    assert.equal(continuation(continuation(reply, back), mate).san, mate);
    assert.equal(moveTrace(played), undefined);
    assert.equal(moveTrace(played, undefined, reply), undefined);
  }

  // Without the b7 pawn the king can escape after Qe8+.
  assert.equal(position('2k2bnr/p1pr2pp/4Q3/8/1n6/2N5/PPP2PPP/R1BR2K1 b - - 2 15', 'Nf6')?.kind, 'defense');
});

test('A guarded piece is not called defended or undefended when taking back allows mate', () => {
  // After c4 the a6 pawn attacks b5, but cxb5 axb5 would allow Qxc7#.
  assert.equal(position('2kr3r/1pp2ppp/p3qn2/1b1pN3/3P4/B1P1P3/P1Q2PPP/2R1K2R w K - 7 17', 'c4')?.text,
    'The pawn on c4 attacks both the bishop on b5 and the pawn on d5.');
  // The king alone guards d5, but Bxd5+ Kxd5 would allow c4#.
  assert.equal(position('r1bq4/1pp3Q1/p1nkrR2/3ppB2/3P4/2P1P1P1/PP1N1PP1/R3K3 w Q - 1 20', 'Bxe6'), undefined);
});
