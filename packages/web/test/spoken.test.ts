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
  ['a quiet move', INITIAL_FEN, 'g1f3', 'White knight to f3.'],
  ['a capture with check', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 1', 'c4f7', 'White bishop takes pawn on f7, check.'],
  ['castling, whichever way it is written', 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8', 'Black castles queenside.'],
  ['castling onto the rook', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1h1', 'White castles kingside.'],
  ['en passant', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6', 'White pawn takes pawn, en passant, on d6.'],
  ['a capture that promotes', '1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7b8n', 'White pawn takes knight on b8, becoming a knight.'],
  ['checkmate', 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 1', 'd8h4', 'Black queen to h4, checkmate.'],
  ['stalemate', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7', 'White queen to f7, stalemate.'],
  ['a move that isn’t legal', INITIAL_FEN, 'e2e5', ''],
])('says %s', (_what, fen, uci, words) => expect(moveInWords(fen, uci)).toBe(words));
