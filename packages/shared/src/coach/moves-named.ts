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

/** The move of the game that somebody names with its number, right or wrong side's dots alike: its place in `sans`. None when they name several, or none that was played. */
export function moveAskedAbout(sans: readonly string[], question: string): number | undefined {
  const asked = movesNamed(question).flatMap(({ ply, san }) => [ply, ply + (ply % 2 ? 1 : -1)].find((p) => sans[p - 1] !== undefined && tidySan(sans[p - 1]!).replace(/[+#]$/, '') === san) ?? []);
  return new Set(asked).size === 1 ? asked[0]! - 1 : undefined;
}

/**
 * The moves in an answer about the Player's games that nothing the Coach was given has. Without a number there, a move is
 * the Engine's better one, and may be given the number of the move it is better than. In 93 answers of Haiku and Opus on
 * four players' games none of 201 moves was from nowhere; a small model put a move of one game into another, five moves later.
 * The first move of each side names an opening, not a game: "against 1. e4" had whole answers about openings withheld.
 */
export function movesFromNowhere(answer: string, given: string): NamedMove[] {
  const unnumbered = new Set([...given.replace(NUMBERED, ' ').matchAll(SAN_IN_TEXT)].map((m) => tidySan(m[1]!)));
  return movesNamed(answer).filter((m) => m.ply > 2 && !unnumbered.has(m.san) && !names(given, m));
}
