// The board and its moves as a screen reader says them.
import { expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { moveInWords, positionInWords } from '../src/lib/spoken.ts';

it('lists each side from the king down, and whose turn it is', () => {
  expect(positionInWords('r5k1/5ppp/8/8/8/8/1P3P2/R4RK1 b - - 0 1')).toBe(
    'White: king g1, rooks a1 and f1, pawns b2 and f2. Black: king g8, rook a8, pawns f7, g7 and h7. It’s Black’s turn.',
  );
});

it.each([
  ['a checkmate', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', 'Checkmate. Black wins.'],
  ['a stalemate', '8/8/8/8/8/5q1k/8/6K1 w - - 0 87', 'Stalemate. It’s a draw.'],
  ['two kings', '8/8/8/8/8/7k/8/6K1 w - - 0 87', 'Neither side has enough left to mate. It’s a draw.'],
  // A recorded game goes on when nobody claims the draw.
  ['fifty moves without a capture', '8/8/8/8/8/7k/R7/6K1 w - - 100 87', 'It’s White’s turn.'],
])('ends on how the game stands: %s', (_what, fen, words) => expect(positionInWords(fen)).toMatch(new RegExp(`\\. ${words}$`)));

it.each([
  ['a quiet move', INITIAL_FEN, 'g1f3', 'White knight to f3.'],
  ['a capture with check', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 1', 'c4f7', 'White bishop takes pawn on f7, check.'],
  ['castling, whichever way it is written', 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8', 'Black castles queenside.'],
  ['castling onto the rook', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1h1', 'White castles kingside.'],
  ['en passant', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6', 'White pawn to d6, taking the pawn on d5 en passant.'],
  ['which knight, where both could', 'rnbqkb1r/ppp1pppp/3p1n2/8/8/3P1N2/PPP1PPPP/RNBQKB1R w KQkq - 0 3', 'b1d2', 'White knight from b1 to d2.'],
  ['no square for the other knight when it is pinned', '4k3/8/8/8/1b6/2N5/8/4K1N1 w - - 0 1', 'g1e2', 'White knight to e2.'],
  ['which pawn takes', '4k3/8/8/3p4/2P1P3/8/8/4K3 w - - 0 1', 'c4d5', 'White pawn from c4 takes pawn on d5.'],
  ['which pawn takes en passant', '4k3/8/8/2PpP3/8/8/8/4K3 w - d6 0 1', 'e5d6', 'White pawn from e5 to d6, taking the pawn on d5 en passant.'],
  ['a capture that promotes', '1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7b8n', 'White pawn takes knight on b8, becoming a knight.'],
  ['checkmate', 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 1', 'd8h4', 'Black queen to h4, checkmate.'],
  ['stalemate', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7', 'White queen to f7, stalemate.'],
  ['a move that isn’t legal', INITIAL_FEN, 'e2e5', ''],
])('says %s', (_what, fen, uci, words) => expect(moveInWords(fen, uci)).toBe(words));
