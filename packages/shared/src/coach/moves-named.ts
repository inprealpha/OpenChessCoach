// The moves that a text names with their number, such as "31… Bf3": those of a real game, or made up.
import { moveNumberOf, SAN_IN_TEXT, tidySan, turnOf, type PlayedMove, type Side } from '../chess.ts';

const NUMBERED = new RegExp(String.raw`(?<![\d.])(\d{1,3})\s?(\.{3}|…|\.)\s?${SAN_IN_TEXT.source.replace(String.raw`(?<![\w-])`, '')}[+#!?]*`, 'g');

export interface NamedMove {
  text: string;
  ply: number;
  san: string;
}

export const movesNamed = (text: string): NamedMove[] => [...text.matchAll(NUMBERED)].map(([all, n, dots, san]) => ({ text: all, ply: 2 * Number(n) - Number(dots === '.'), san: tidySan(san!) }));
export const names = (text: string, { ply, san }: NamedMove): boolean => movesNamed(text).some((m) => m.ply === ply && m.san === san);

/** How people name one without its dot: "Nd4 on move 6", "move 6, Nd4". */
const SAID = new RegExp(String.raw`${SAN_IN_TEXT.source}[+#!?]*,? (?:on|at|in) move (\d{1,3})\b|\bmove (\d{1,3}),? ${SAN_IN_TEXT.source}`, 'gi');
const withNumbers = (question: string): string => question.replace(SAID, (_, san: string | undefined, after: string, before: string, other: string) => `${after ?? before}. ${san ?? other}`);

/** "What should I play instead at move 10?" "I always move 2 pawns" names none, and "my 1st move here" is mostly the first of their tries, or of the line on the board. */
const BY_NUMBER = /\bmove (\d{1,3})\b(?! (?:pawns?|pieces?|squares?|times)\b)|\b([4-9]|\d{2,3})(?:st|nd|rd|th) move\b/gi;

/**
 * The move of the game that somebody asks about by its number: its place in `moves`. With its name, right or wrong side's dots
 * alike; a number alone is `side`'s own. None when they name several, or one that wasn't played: that is mostly from a line on the board.
 */
export function moveAskedAbout(moves: readonly Pick<PlayedMove, 'san' | 'fenBefore'>[], question: string, side: Side): number | undefined {
  const numbered = withNumbers(question);
  const at = (n: number, of: Side) => moves.findIndex((m) => moveNumberOf(m.fenBefore) === n && turnOf(m.fenBefore) === of);
  const named = movesNamed(numbered);
  const asked = named.length
    ? named.flatMap(({ ply, san }) => {
        const sides: Side[] = ply % 2 ? ['white', 'black'] : ['black', 'white'];
        return sides.map((of) => at(Math.ceil(ply / 2), of)).find((i) => i >= 0 && tidySan(moves[i]!.san).replace(/[+#]$/, '') === san) ?? [];
      })
    : [...numbered.matchAll(BY_NUMBER)].map(([, a, b]) => at(Number(a ?? b), side));
  return new Set(asked).size === 1 && asked[0]! >= 0 ? asked[0] : undefined;
}

/**
 * The moves in an answer about the Player's games that nothing the Coach was given has. Without a number there, a move is
 * the Engine's better one, and may be given the number of the move it is better than. In 93 answers of Haiku and Opus on
 * four players' games none of 201 moves was from nowhere; a small model put a move of one game into another, five moves later.
 * The first two moves of each side name an opening, not a game: "against 1. e4" had whole answers about openings withheld,
 * and "type 1. e4 e5 2. Nf3" the way to bring in a game from paper.
 */
export function movesFromNowhere(answer: string, given: string): NamedMove[] {
  const unnumbered = new Set([...given.replace(NUMBERED, ' ').matchAll(SAN_IN_TEXT)].map((m) => tidySan(m[1]!)));
  return movesNamed(answer).filter((m) => m.ply > 4 && !unnumbered.has(m.san) && !names(given, m));
}
