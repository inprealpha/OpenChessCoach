// The board in words, for a Player who hears it: where every piece stands, and what each move did.
import { legalDests, outcomeOf, piecesOf, playUci, SIDE_NAMES, turnOf, type BoardPiece, type Side } from '@chess-coach/shared/chess';
import { ending } from './ending.ts';

const ORDER: BoardPiece['role'][] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];

function listed(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/** Whose turn it is, or how the game ended. A draw by the fifty-move rule has to be claimed, and a recorded game can go on without. */
export function turnInWords(fen: string): string {
  const outcome = outcomeOf(fen);
  return outcome && outcome.reason !== 'draw' ? ending(outcome) : `It’s ${SIDE_NAMES[turnOf(fen)]}’s turn.`;
}

/** Each side's pieces from the king down: "White: king g1, rooks a1 and f1, pawns a2, b2 and c2." */
export function positionInWords(fen: string): string {
  const pieces = piecesOf(fen);
  const army = (side: Side): string => {
    const groups = ORDER.flatMap((role) => {
      const on = pieces.filter((p) => p.color === side && p.role === role).map((p) => p.square).sort();
      return on.length ? [`${role}${on.length > 1 ? 's' : ''} ${listed(on)}`] : [];
    });
    return `${SIDE_NAMES[side]}: ${groups.join(', ')}.`;
  };
  return `${army('white')} ${army('black')} ${turnInWords(fen)}`;
}

/** What a move did, from the position before it: "White bishop takes pawn on f7, check." Where another piece of its kind could go there too, it says which: "White knight from b1 to d2." */
export function moveInWords(fen: string, uci: string): string {
  const move = playUci(fen, uci);
  if (!move) return '';
  const { san } = move;
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)];
  const at = (sq: string): BoardPiece | undefined => piecesOf(fen).find((p) => p.square === sq);
  const mover = at(from);
  const side = SIDE_NAMES[turnOf(fen)];
  const either = [...legalDests(fen)].some(([sq, dests]) => sq !== from && at(sq)?.role === mover?.role && dests.includes(to));
  const piece = `${side} ${mover?.role}${either ? ` from ${from}` : ''}`;
  let words: string;
  if (san.startsWith('O-O')) words = `${side} castles ${san.startsWith('O-O-O') ? 'queenside' : 'kingside'}`;
  // En passant takes a pawn from a square the move doesn't end on.
  else if (san.includes('x')) words = `${piece} ${at(to) ? `takes ${at(to)?.role} on ${to}` : `to ${to}, taking the pawn on ${to[0]}${from[1]} en passant`}`;
  else words = `${piece} to ${to}`;
  if (san.includes('=')) words += `, becoming a ${piecesOf(move.fenAfter).find((p) => p.square === to)?.role}`;
  const end = outcomeOf(move.fenAfter);
  if (end?.reason === 'checkmate' || end?.reason === 'stalemate') words += `, ${end.reason}`;
  else if (san.includes('+')) words += ', check';
  return `${words}.`;
}
