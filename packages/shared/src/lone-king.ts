// The ends that beginners most often can't bring home. In 7,646 chess.com games of 103 players rated 250 to 650, a queen
// or a rook against a king alone came up 369 times and wasn't won 122 times; and 61 of the 103 had given stalemate
// while far ahead. Told from the moves alone, with no Engine.
import { normalizeMove } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { otherSide, outcomeOf, piecesOf, playUci, positionFromFen, turnOf, type Side } from './chess.ts';
import { behind } from './material-down.ts';

/** The Lesson for each way to mate a lone king, and how many moves the mate takes at most. */
const MATES = { queen: ['queen-mate', 10, 'a queen'], rooks: ['two-rook-mate', 10, 'two rooks'], rook: ['rook-mate', 16, 'a rook'] } as const;
type Mate = keyof typeof MATES;
/** So many moves more than it takes, and somebody was looking for the way. */
const SPARE = 3;
/** Pawns' worth ahead from which a stalemate gave a won game away. */
const FAR_AHEAD = 5;

/** What a game of the Player's shows of one of these ends. */
export interface HowItWasBroughtHome {
  lessonId: string;
  /** What to say of it, when it went wrong or took long. Undefined when they knew how. */
  trouble?: string;
}

export interface FinishedGame {
  startFen: string;
  moves: readonly string[];
  playerSide: Side;
  result: string;
  /** Moves of theirs that the game stopped at and they took back. */
  retracted?: readonly { position: string; uci: string }[];
}

/** What `side` has to mate with, when the other king stands alone. */
function matesWith(fen: string, side: Side): Mate | undefined {
  const all = piecesOf(fen);
  if (all.filter((p) => p.color !== side).length > 1) return undefined;
  const count = (role: string) => all.filter((p) => p.color === side && p.role === role).length;
  return count('queen') ? 'queen' : count('rook') > 1 ? 'rooks' : count('rook') ? 'rook' : undefined;
}

const stalemate = (fen: string, by: Side): boolean => turnOf(fen) !== by && outcomeOf(fen)?.reason === 'stalemate';

export function broughtHome({ startFen, moves, playerSide: side, result, retracted = [] }: FinishedGame): HowItWasBroughtHome | undefined {
  const pos = positionFromFen(startFen);
  let own = 0;
  let using: Mate | undefined;
  for (const uci of moves) {
    if (!using && pos.turn === side && pos.board[otherSide(side)].size() === 1) using = matesWith(makeFen(pos.toSetup()), side);
    if (using && pos.turn === side) own++;
    const move = parseUci(uci);
    if (!move) return undefined;
    pos.play(normalizeMove(pos, move));
  }
  const last = makeFen(pos.toSetup());
  const gave = stalemate(last, side) ? last : retracted.map((t) => playUci(t.position, t.uci)?.fenAfter).find((fen) => fen && stalemate(fen, side));
  if (gave) {
    const alone = matesWith(gave, side);
    if (!alone && behind(side, gave) > -FAR_AHEAD) return undefined;
    const how = gave === last ? 'it ended in stalemate, a draw' : 'you had to take back a move that was stalemate, a draw';
    return { lessonId: alone ? MATES[alone][0] : 'draws', trouble: `${alone ? `You had ${MATES[alone][2]} against a lone king` : 'You were far ahead'}, and ${how}.` };
  }
  if (!using) return undefined;
  const [lessonId, most, pieces] = MATES[using];
  const long = own > most + SPARE;
  const had = `You had ${pieces} against a lone king`;
  // A draw that came early and by no rule on the board is mostly the Player's own clock.
  if (result === '1/2-1/2') return long || outcomeOf(last) ? { lessonId, trouble: `${had}, and it ended in a draw.` } : undefined;
  return { lessonId, ...(long && outcomeOf(last)?.reason === 'checkmate' ? { trouble: `${had}, and mate took you ${own} moves. It never needs more than ${most}.` } : {}) };
}
