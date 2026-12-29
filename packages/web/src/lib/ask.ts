// What the Ask box says before the Player types: the move a Why Question would ask about, as a
// scoresheet writes it ("Ask why about 11. Bxf7+"), so the Player knows what the Coach will explain.
import { moveLabel } from '@chess-coach/shared/chess';

/**
 * The Ask box's placeholder for a question about `move`, or about the position when there is none.
 * `short` is for a phone, where the box sits between the step buttons and a 16 px "Ask why about
 * 30. fxe8=Q#" is wider than the box at 390 px: "Why 30. fxe8=Q#?" says the same and fits.
 */
export function askAbout(move: { fenBefore: string; san: string } | undefined, short = false): string {
  if (!move) return short ? 'Your question' : 'Ask about this position';
  const label = moveLabel(move.fenBefore, move.san);
  return short ? `Why ${label}?` : `Ask why about ${label}`;
}

/** The same under a game's summary, and what an empty box asks there. */
export const ABOUT_GAME = 'Ask about this game';
export const LEARN_FROM_IT = 'What should I learn from this game?';

/**
 * The Ask box's placeholder on the Player's own Mistake or Blunder: the start of a sentence for them
 * to finish. Why they chose the move is the one thing the Engine can't tell the Coach, and told it,
 * the Coach answers that thought (`JOBS.why`). Any other question still works.
 */
export function askThought(move: { fenBefore: string; san: string }, short = false): string {
  return short ? 'I played it because…' : `I played ${moveLabel(move.fenBefore, move.san)} because…`;
}

/** The same where they are asked how they looked for their move. */
export const askLooked = 'I looked at…';

/** The same where they said whether a move is a mistake, and were wrong. */
export const askJudged = (san: string, marked: boolean, short = false): string => `${short ? 'It looked' : `${san} looked`} ${marked ? 'bad' : 'fine'} because…`;

/** Whether the Player's words name a move, with or without its check: "why not Qc1?" names Qc1+. */
export function namesMove(words: string, san: string): boolean {
  const bare = san.replace(/[+#]$/, '');
  return words.split(/[^\w=-]+/).includes(bare);
}
