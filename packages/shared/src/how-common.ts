// How many players at the Player's level go wrong in a position, in words. The estimate is the share of
// the moves players of that rating are likely to make there (Maia-3) that the Engine grades a Mistake
// or a Blunder. What it is worth was measured on real games (docs/research/how-common-is-a-mistake.md).

/** Moves players of the Player's rating make less often than this don't count towards the estimate. */
export const RARE_MOVE = 0.03;

/** Among players who reached a position where one of them went wrong, the others did this often. */
const amongOthers = (estimate: number) => 0.05 + 0.85 * estimate;

/** Under this estimate fewer than about half go wrong, and it isn't said: that few do would only sting. */
export const COMMON = 0.47;

/** Of the players at the Player's level, the ones who go wrong where the Player did too; undefined when that isn't common. */
export function wentWrongToo(estimate: number): string | undefined {
  if (estimate < COMMON) return undefined;
  const inTen = Math.round(amongOthers(estimate) * 10);
  return `${inTen <= 5 ? 'About half the' : inTen >= 8 ? 'At least 8 in 10' : `About ${inTen} in 10`} players at your level go wrong here too.`;
}

/** With where the number is from, for a screen with room for it: strong players doubted it every time. '' where nothing is said. */
export const sourced = (said: string | undefined): string => (said ? said.replace(/\.$/, ', as estimated from Lichess games.') : '');

/** From this estimate on, about half of the others went wrong where the Player held. */
export const HARD_TO_HOLD = 0.5;

/** Under this share it is no longer a third. */
const A_THIRD = 0.35;

/**
 * The same where the Player held. That they did is itself a sign that the position is easier than the
 * estimate: from HARD_TO_HOLD on, about half of the others went wrong, however high it was.
 */
export function goWrongWhereHeld(estimate: number): string {
  const share = estimate >= HARD_TO_HOLD ? 'About half the' : estimate >= A_THIRD ? 'About a third of the' : 'Some';
  return `${share} players at your level go wrong here`;
}

/**
 * Of players of `level`, the ones who go wrong in somebody else's position. Nobody is known to have held
 * there, so the words above say too little: from 0.65 on, 7 to 9 in 10 went wrong. From 0.42 to 0.65 it was
 * between a third and two thirds, too wide for a number.
 */
export function goWrongElsewhere(estimate: number, level: number): string {
  const share = estimate >= 0.65 ? 'More than half the' : estimate >= 0.42 ? 'Many' : 'Some';
  return `${share} players rated about ${level} go wrong here`;
}
