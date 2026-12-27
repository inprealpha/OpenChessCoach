// The better move is kept back until the Player finds it or asks for it. Whatever the app shows or
// sends the Coach before that asks here whether it tells the move: a move of a line (`tells`) or words
// (`namedIn`). Moves are in SAN. Words that point at some moves without naming one ask `leavesChoice`.
import { legalMoves } from './chess.ts';

const MOVE = /(?<![\p{L}\d_-])(?:\p{Lu}[a-h]?[1-8]?x?|[a-h]x)?[a-h][1-8](?:=?[QRBN])?(?![\w-])|\b(?:O-O(?:-O)?|0-0(?:-0)?)(?![\w-])/gu;

/** Nxd2+ and Nd2 are one, and so are 0-0 and O-O. */
const plain = (san: string): string => san.replace(/[+#x=]/g, '').replace(/0/g, 'O');

/** The piece and its square, without what tells two of a kind apart: Nbd2 is Nd2. */
const goes = (san: string): string => plain(san).replace(/^([KQRBN]).*(?=[a-h][1-8]$)/, '$1');

/** Where the piece lands, as far as a move tells it: a king that castles, on the g-file or the c-file. */
const lands = (san: string): string => san.startsWith('O-O-O') ? 'c' : san.startsWith('O-O') ? 'g' : goes(san).match(/[a-h][1-8]/)![0];

/**
 * Whether `san`, a move of the Player's own in a line, tells `kept`: the same piece goes to the same square, or
 * another capture is made where `kept` captures.
 */
export function tells(san: string, kept: string): boolean {
  const captured = /x[a-h][1-8]/.exec(kept)?.[0];
  return goes(san) === goes(kept) || (!!captured && san.includes(captured));
}

/**
 * The first of the moves `kept` that these words name. "The knight on f3" and "from f1 to f3" say a place, not
 * the pawn's move; "put your pawn on f3" says the move. The Coach answers in the Player's language, where Nd2
 * can be "Sd2": such a letter is any piece's. ♘d2 and b1-d2 name it too.
 */
export function namedIn(words: string, kept: readonly string[]): string | undefined {
  const moves = words.replace(/[♔-♟]/g, (piece) => [...'KQRBN', ''][(piece.charCodeAt(0) - '♔'.charCodeAt(0)) % 6]!)
    .replace(/(?<!\bput(?:ting)? [^.,]*) (?:on|off|from)(?: [a-h][1-8] to)? [a-h][1-8]\b/gi, '');
  const named = new Set((moves.match(MOVE) ?? []).map((san) => plain(san).replace(/^(?![KQRBNO])\p{Lu}/u, '?')));
  const squares = [...words.matchAll(/(?<![a-z\d])[a-h][1-8][-–]?([a-h][1-8])\b/g)].map((m) => m[1]!);
  const castles = /\bcastl(?:e|es|ing)\b/i.test(words);
  return kept.find((san) => [plain(san), goes(san), goes(san).replace(/^[KQRBN]/, '?')].some((name) => named.has(name))
    || squares.some((to) => to.startsWith(lands(san))) || (castles && san.startsWith('O-O')));
}

/** The app's words without the moves they give in brackets: the Player's own next one there is often still the kept one. Nor what they say of a capture that only those moves show. */
export const withoutLines = (words: string): string => words.replace(/ \([^()]*\)| Taking back on [a-h][1-8] is no better\./g, '');

/**
 * Whether words that point at the legal moves which `fits` still leave more than one: "your pawn on e3" or
 * "put something in between" tell the move where only one is there. A pawn that promotes makes one move.
 */
export const leavesChoice = (fen: string, fits: (uci: string) => boolean): boolean => new Set(legalMoves(fen).filter(fits).map((uci) => uci.slice(0, 4))).size > 1;
