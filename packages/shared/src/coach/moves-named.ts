// The moves that a text names with their number, such as "31… Bf3": those of a real game, or made up.
import { SAN_IN_TEXT, tidySan } from '../chess.ts';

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

/** The move of the game that somebody names with its number, right or wrong side's dots alike: its place in `sans`. None when they name several, or none that was played. */
export function moveAskedAbout(sans: readonly string[], question: string): number | undefined {
  const asked = movesNamed(withNumbers(question)).flatMap(({ ply, san }) => [ply, ply + (ply % 2 ? 1 : -1)].find((p) => sans[p - 1] !== undefined && tidySan(sans[p - 1]!).replace(/[+#]$/, '') === san) ?? []);
  return new Set(asked).size === 1 ? asked[0]! - 1 : undefined;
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
