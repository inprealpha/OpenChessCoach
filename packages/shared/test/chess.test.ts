// How a game ends: the final position decides checkmate, stalemate, insufficient material and the
// fifty-move rule; a threefold repetition needs the whole line, so it is judged from the moves.
import { describe, expect, it } from 'vitest';
import { illegalReason, INITIAL_FEN, outcomeOf, outcomeOfLine, playLine, sansIn } from '../src/chess.ts';

/** Both sides' king's knights out and back: each round trip returns to the start position. */
const SHUFFLE = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];

describe('outcomeOfLine', () => {
  it('calls the third occurrence of a position a draw by repetition', () => {
    const line = playLine(INITIAL_FEN, [...SHUFFLE, ...SHUFFLE]);
    expect(outcomeOfLine(INITIAL_FEN, line)).toEqual({ winner: undefined, reason: 'repetition' });
  });

  it('plays on after only two occurrences', () => {
    const line = playLine(INITIAL_FEN, [...SHUFFLE, ...SHUFFLE.slice(0, 3)]);
    expect(outcomeOfLine(INITIAL_FEN, line)).toBeUndefined();
    expect(outcomeOfLine(INITIAL_FEN, playLine(INITIAL_FEN, SHUFFLE))).toBeUndefined();
  });

  it('counts a position with an en passant capture available as a different position', () => {
    // 1.e4 Nf6 2.e5 d5: White may take en passant. After the knights' round trips the same pieces
    // stand on the same squares twice more, but the capture is no longer possible.
    const start = playLine(INITIAL_FEN, ['e2e4', 'g8f6', 'e4e5', 'f6g4', 'g1f3', 'd7d5']);
    const fen = start.at(-1)?.fenAfter as string;
    const trips = playLine(fen, ['f3g1', 'g4h6', 'g1f3', 'h6g4', 'f3g1', 'g4h6', 'g1f3', 'h6g4']);
    expect(trips).toHaveLength(8);
    expect(outcomeOfLine(fen, trips)).toBeUndefined();
    const third = playLine(trips.at(-1)?.fenAfter as string, ['f3g1', 'g4h6', 'g1f3', 'h6g4']);
    expect(outcomeOfLine(fen, [...trips, ...third])).toEqual({ winner: undefined, reason: 'repetition' });
  });

  it('gives the final position’s outcome first: a mate on a repeated position is still a mate', () => {
    const fools = playLine(INITIAL_FEN, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(outcomeOfLine(INITIAL_FEN, fools)).toEqual({ winner: 'black', reason: 'checkmate' });
  });

  it('is undefined for a game in progress, and for no moves at all', () => {
    expect(outcomeOfLine(INITIAL_FEN, [])).toBeUndefined();
    expect(outcomeOfLine(INITIAL_FEN, playLine(INITIAL_FEN, ['e2e4', 'e7e5']))).toBeUndefined();
  });

  it('counts the start position however its FEN is written', () => {
    // After 1. e4 a FEN often names e3 for en passant, though no Black pawn can take there; the
    // positions played from it never name it, so the start must be read the same way.
    const start = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const line = playLine(start, ['g8f6', 'g1f3', 'f6g8', 'f3g1', 'g8f6', 'g1f3', 'f6g8', 'f3g1']);
    expect(line).toHaveLength(8);
    expect(outcomeOfLine(start, line)).toEqual({ winner: undefined, reason: 'repetition' });
  });
});

describe('outcomeOf', () => {
  it('ends the game by the fifty-move rule and on insufficient material', () => {
    expect(outcomeOf('8/8/4k3/8/8/4K3/4R3/8 w - - 100 80')).toEqual({ winner: undefined, reason: 'draw' });
    expect(outcomeOf('8/8/4k3/8/8/4K3/4N3/8 w - - 0 80')).toEqual({ winner: undefined, reason: 'insufficient' });
    expect(outcomeOf('8/8/4k3/8/8/4K3/4R3/8 w - - 99 80')).toBeUndefined();
  });
});

describe('sansIn', () => {
  it('finds piece moves, captures and castling, and a pawn push only where the words make it a move', () => {
    expect(sansIn('Why not Nxe5, or 0-0 and then exd5?')).toEqual(['Nxe5', 'O-O', 'exd5']);
    expect(sansIn('Why not d4?')).toEqual([]);
    for (const text of ['Why not d4?', 'Why d4?', 'I wanted to play d4!?', 'What about d4', 'd4?']) {
      expect(sansIn(text, { pushes: true })).toEqual(['d4']);
    }
    // A square named for a piece, or as a square, is not a pawn push.
    for (const text of ['Why can’t my knight go to d4?', 'Is the pawn on d4 weak?', 'Why is d4 weak?', 'Who controls d4?']) {
      expect(sansIn(text, { pushes: true })).toEqual([]);
    }
    expect(sansIn('Why not Bb5 instead of putting it on c4?', { pushes: true })).toEqual(['Bb5']);
  });

  it('reads moves typed in small letters', () => {
    expect(sansIn('ok but why not qxc6, or bb5+ then o-o? nbd7 was fine')).toEqual(['Qxc6', 'Bb5', 'O-O', 'Nbd7']);
    expect(sansIn('why not bxf7+? or exd8=q')).toEqual(['bxf7', 'exd8=Q']);
    expect(sansIn('Why not D4?', { pushes: true })).toEqual(['d4']);
  });
});

describe('illegalReason', () => {
  // Black's rook on e8 checks the white king on e1.
  const inCheck = '4r1k1/8/8/8/8/8/P7/4K3 w - - 0 1';
  // White's knight on e2 stands between its king and Black's rook: it is pinned.
  const pinned = '4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1';

  it('says the king is in check when a move ignores the check', () => {
    expect(illegalReason(inCheck, 'a2', 'a3')).toBe('White’s king is in check, and that move doesn’t get it out of check.');
  });

  it('says the king would be in check on its new square, in check or not', () => {
    expect(illegalReason(inCheck, 'e1', 'e2')).toBe('White’s king can’t go to e2: it would be in check there.');
    // The beginner's case: the king takes a knight that Black's rook guards.
    expect(illegalReason('8/8/2r5/8/8/8/2n5/2K3k1 w - - 0 1', 'c1', 'c2')).toBe('White’s king can’t go to c2: it would be in check there.');
  });

  it('names the piece that pins, for either side', () => {
    expect(illegalReason(pinned, 'e2', 'c3')).toBe('White’s knight on e2 is pinned to its king by the rook on e8: moving it would put that king in check.');
    // A black pawn pinned on a diagonal can't take off it.
    expect(illegalReason('4k3/5p2/4N3/7B/8/8/8/4K3 b - - 0 1', 'f7', 'e6')).toBe(
      'Black’s pawn on f7 is pinned to its king by the bishop on h5: moving it would put that king in check.',
    );
  });

  it.each([
    ['k4r2/8/8/8/8/8/8/4K2R w K - 0 1', 'g1', 'White’s king can’t castle through check: the rook on f8 attacks f1.'],
    ['4k2r/8/8/8/8/8/8/K4R2 b k - 0 1', 'g8', 'Black’s king can’t castle through check: the rook on f1 attacks f8.'],
    ['3r3k/8/8/8/8/8/8/R3K3 w Q - 0 1', 'c1', 'White’s king can’t castle through check: the rook on d8 attacks d1.'],
    ['k3r3/8/8/8/8/8/8/4K2R w K - 0 1', 'g1', 'White’s king is in check from the rook on e8, and it can’t castle out of check.'],
    ['k5r1/8/8/8/8/8/8/4K2R w K - 0 1', 'g1', 'White’s king can’t castle into check: the rook on g8 attacks g1.'],
    ['k7/8/8/8/8/8/8/4KN1R w K - 0 1', 'g1', 'White can’t castle yet: the knight on f1 is in the way.'],
    // The king dropped on its own rook, as Lichess allows.
    ['7k/8/8/8/8/8/8/RN2K3 w Q - 0 1', 'a1', 'White can’t castle yet: the knight on b1 is in the way.'],
    ['r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w kq - 8 6', 'g1', 'White can’t castle on this side any more: the king or that rook has moved.'],
    // Only b1 is attacked, which the king never crosses; and no rook to castle with.
    ['1r5k/8/8/8/8/8/8/R3K3 w Q - 0 1', 'c1', undefined],
    ['7k/8/8/8/8/8/8/4K3 w - - 0 1', 'g1', undefined],
  ])('says what stops the king from castling: %s to %s', (fen, to, words) => {
    expect(illegalReason(fen, fen.includes(' b ') ? 'e8' : 'e1', to)).toBe(words);
  });

  it('gives no reason for a legal move, or for a move the piece can’t make at all', () => {
    expect(illegalReason(pinned, 'e1', 'd1')).toBeUndefined();
    expect(illegalReason(pinned, 'e2', 'e4')).toBeUndefined();
    expect(illegalReason(INITIAL_FEN, 'e2', 'e5')).toBeUndefined();
    // The other side's piece, or an empty square.
    expect(illegalReason(INITIAL_FEN, 'e7', 'e5')).toBeUndefined();
    expect(illegalReason(INITIAL_FEN, 'e4', 'e5')).toBeUndefined();
  });
});
