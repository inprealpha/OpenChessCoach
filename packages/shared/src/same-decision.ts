// Whether two positions put the same decision to the Player: h3 asks the bishop on g4, and they go back to h5 again,
// with a knight standing somewhere else this time. Worked out from the board and the Engine's moves, never by the Coach.
//
// In 79 players' games, somebody who had gone wrong in two of the last three went wrong again in a position
// they had never met in 53 of 100, where players of their rating do so in 26; of 40 pairs read, 37 were one mistake with one
// reason. Without the opponent's move, the better move and the punishment, many were two (docs/research/play-questions.md).
import { playUci, turnOf } from './chess.ts';

/** A position the Player had to decide in. */
export interface Faced {
  /** `positionKey` of it. */
  position: string;
  /** The opponent's move that led there. */
  asked?: string | undefined;
  /** What the Engine would play. */
  best?: string | undefined;
}

/** More squares than this that stand differently, and the same move had different reasons. A piece somewhere else makes two. */
const SQUARES = 8;

const boards = new Map<string, string>();
/** The 64 squares from a8 to h1, one letter each. */
function boardOf(position: string): string {
  const known = boards.get(position) ?? position.split(' ')[0]!.replaceAll('/', '').replace(/\d/g, (n) => '.'.repeat(Number(n)));
  boards.set(position, known);
  return known;
}
const pieceOn = (position: string, square: string) => boardOf(position)[(8 - Number(square[1])) * 8 + square.charCodeAt(0) - 97];
/** A move with its piece: the queen's way to h5 isn't the bishop's. */
const from = (position: string, uci?: string) => uci && pieceOn(position, uci) + uci;
const cameTo = ({ position, asked }: Faced) => asked && pieceOn(position, asked.slice(2)) + asked;
const alike = (a?: string, b?: string) => !!a && a === b;

function differs(a: string, b: string): number {
  const [x, y] = [boardOf(a), boardOf(b)];
  let n = 0;
  for (let i = 0; i < 64; i++) n += Number(x[i] !== y[i]);
  return n;
}

const playable = new Map<string, boolean>();
/** With a pawn in its way, the queen can't make the same mistake. */
function canPlay(position: string, uci: string): boolean {
  const move = `${position} ${uci}`;
  const known = playable.get(move) ?? !!playUci(`${position} 0 1`, uci);
  playable.set(move, known);
  return known;
}

/**
 * How alike a position is to one where `uci` was wrong, before anybody knows what it would run into there:
 * `yes`, or `answer`: only if the same reply punishes it. Either way it also has to be wrong there.
 */
export function alikeFor(uci: string, wrong: Faced, other: Faced): 'yes' | 'answer' | null {
  const [a, b] = [wrong.position, other.position];
  if (from(a, uci) !== from(b, uci) || turnOf(a) !== turnOf(b)) return null;
  const same = Number(alike(cameTo(wrong), cameTo(other))) + Number(alike(from(a, wrong.best), from(b, other.best)));
  if (!same || differs(a, b) > SQUARES || !canPlay(b, uci)) return null;
  return same === 2 ? 'yes' : 'answer';
}

/** Whether the same reply, by the same piece, punishes the move in both. */
export const sameAnswer = (a: { position: string; reply?: string | undefined }, b: { position: string; reply?: string | undefined }): boolean => alike(from(a.position, a.reply), from(b.position, b.reply));
