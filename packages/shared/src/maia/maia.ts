// Maia-3 (CSSLab, University of Toronto; weights AGPL-3.0, see THIRD_PARTY_NOTICES.md): a network
// trained only to predict the move a person of a given rating plays. The same code runs it on the
// desktop and in the browser (network.ts). How a game becomes its input is written from Maia-3's own
// maia3/dataset.py; packages/backend/test/tempting-moves.test.ts checks it gives the original's moves.
import { legalMoves, piecesOf, playUci, turnOf } from '../chess.ts';
import { PLANES, type MaiaNetwork } from './network.ts';

/** Maia-3 reads the last 8 positions of the game. */
export const MAIA_HISTORY = 8;

const ROLES = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const squareIndex = (name: string) => (Number(name[1]) - 1) * 8 + (name.charCodeAt(0) - 97);

/** Every position of the game, from its first to the one asked about. */
export function gamePositions(startFen: string, moves: readonly string[]): string[] {
  const fens = [startFen];
  for (const uci of moves) {
    const next = playUci(fens.at(-1)!, uci);
    if (!next) throw new Error(`The move ${uci} is not legal in ${fens.at(-1)}.`);
    fens.push(next.fenAfter);
  }
  return fens;
}

/**
 * Maia-3's input for the last position in `fens`: for each square (a1 = 0), 12 piece planes for
 * each of the last 8 positions, oldest first, the earliest repeated when there are fewer. Each
 * position is seen from its own side to move, as python-chess's mirror() does when Black is to
 * move: planes 0–5 are that side's pawn to king, 6–11 the other side's.
 */
export function maiaPlanes(fens: readonly string[]): Uint8Array {
  const last = fens.slice(-MAIA_HISTORY);
  const padded = [...Array<string>(MAIA_HISTORY - last.length).fill(last[0]!), ...last];
  const out = new Uint8Array(64 * PLANES);
  padded.forEach((fen, h) => {
    const turn = turnOf(fen);
    for (const piece of piecesOf(fen)) {
      const sq = turn === 'black' ? squareIndex(piece.square) ^ 56 : squareIndex(piece.square);
      out[sq * PLANES + h * 12 + ROLES.indexOf(piece.role) + (piece.color === turn ? 0 : 6)] = 1;
    }
  });
  return out;
}

/**
 * A move's index in Maia-3's 4,352 scores, from the side to move's point of view (ranks mirrored
 * when Black is to move): from × 64 + to for the 4,096 plain moves, then 256 promotions by from
 * file, to file and piece (q, r, b, n).
 */
export function maiaMoveIndex(uci: string, black: boolean): number {
  const m = black ? uci.replace(/[1-8]/g, (r) => String(9 - Number(r))) : uci;
  if (m.length === 5) return 4096 + (m.charCodeAt(0) - 97) * 32 + (m.charCodeAt(2) - 97) * 4 + 'qrbn'.indexOf(m[4]!);
  return squareIndex(m.slice(0, 2)) * 64 + squareIndex(m.slice(2, 4));
}

/** The game up to the move to guess, and who plays it. */
export interface MaiaQuestion {
  startFen: string;
  /** The moves played (UCI); all of them must be legal. */
  moves: readonly string[];
  /** On the Lichess blitz scale. */
  rating: number;
  opponentRating?: number | undefined;
}

/** How likely a person of that rating is to play each legal move, the likeliest first. */
export function maiaChances(network: MaiaNetwork, { startFen, moves, rating, opponentRating = rating }: MaiaQuestion): Map<string, number> {
  const fens = gamePositions(startFen, moves);
  const fen = fens.at(-1)!;
  const black = turnOf(fen) === 'black';
  const legal = legalMoves(fen);
  const scores = network.run(maiaPlanes(fens), Math.round(rating), Math.round(opponentRating), legal.map((uci) => maiaMoveIndex(uci, black)));
  if (!scores.every(Number.isFinite)) throw new Error('Maia-3 gave no usable answer.');
  const top = Math.max(...scores);
  const weights = scores.map((score) => Math.exp(score - top));
  const total = weights.reduce((sum, w) => sum + w, 0);
  return new Map(legal.map((uci, i) => [uci, weights[i]! / total] as const).sort((a, b) => b[1] - a[1]));
}
