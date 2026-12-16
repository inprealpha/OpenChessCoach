import { piecesOf } from '@chess-coach/shared/chess';

/** The first occupied intermediate square on a sliding piece's route. */
export function obstruction(fen: string, move: string) {
  const pieces = piecesOf(fen);
  const from = move.slice(0, 2);
  const role = pieces.find(p => p.square === from)?.role;
  const x = from.charCodeAt(0), y = Number(from[1]);
  const dx = move.charCodeAt(2) - x, dy = Number(move[3]) - y;
  const diagonal = Math.abs(dx) === Math.abs(dy);
  if (!(diagonal && (role === 'bishop' || role === 'queen')) &&
      !((!dx || !dy) && (role === 'rook' || role === 'queen'))) return;
  for (let i = 1; i < Math.max(Math.abs(dx), Math.abs(dy)); i++) {
    const sq = String.fromCharCode(x + i * Math.sign(dx)) + (y + i * Math.sign(dy));
    const piece = pieces.find(p => p.square === sq);
    if (piece) return piece;
  }
}
