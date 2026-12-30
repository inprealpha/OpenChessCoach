// Ratings on Lichess's blitz scale, which Maia-3 learned and everything here is counted in, and the
// numbers a Player on chess.com knows. "800 on Lichess, about as strong as you" was read by people rated
// 450 on chess.com as an opponent far too strong for them.
import type { RatingSite } from './protocol.ts';

type Table = readonly (readonly [number, number])[];

/**
 * chess.com rapid and blitz against Lichess blitz, from ChessGoals' rating comparison (updated July
 * 2026, https://chessgoals.com/rating-comparison/): its two tables keyed on chess.com blitz, with
 * chess.com rapid (N=10,156) and Lichess blitz (N=1,935), joined on that key, every other row. The
 * comparison ends where the first row from it stands (rapid 815, blitz 500). The rows below that were
 * measured: the level at which Maia-3 finds those players' own moves likeliest
 * (docs/research/low-ratings.md).
 */
export const CHESSCOM_RAPID_TO_LICHESS_BLITZ: Table = [
  [150, 580], [300, 660], [400, 675],
  [815, 1090], [995, 1225], [1170, 1360], [1340, 1490], [1500, 1620], [1655, 1755], [1800, 1885],
  [1935, 2015], [2055, 2145], [2165, 2275], [2260, 2410], [2340, 2540], [2430, 2745],
];
export const CHESSCOM_BLITZ_TO_LICHESS_BLITZ: Table = [
  [150, 640], [300, 770],
  [500, 1090], [700, 1225], [900, 1360], [1100, 1490], [1300, 1620], [1500, 1755], [1700, 1885],
  [1900, 2015], [2100, 2145], [2300, 2275], [2500, 2410], [2700, 2540], [3000, 2745],
];

/** Straight lines between a table's rows, and the nearest row's difference beyond its ends. */
export function convert(table: Table, rating: number): number {
  const first = table[0]!;
  const last = table[table.length - 1]!;
  if (rating <= first[0]) return Math.round(rating + first[1] - first[0]);
  if (rating >= last[0]) return Math.round(rating + last[1] - last[0]);
  const upper = table.findIndex(([from]) => from >= rating);
  const [x0, y0] = table[upper - 1]!;
  const [x1, y1] = table[upper]!;
  return Math.round(y0 + ((rating - x0) * (y1 - y0)) / (x1 - x0));
}

/** Whose numbers a Player reads ratings in: those of the site they play on, or Lichess's. */
export type RatingScale = 'lichess' | 'chess_rapid' | 'chess_blitz';

/** The scale of a linked account. chess.com's rapid stands for its other pools, which nothing converts. */
export function scaleOf(account: { site: RatingSite; pool?: string | null | undefined } | null | undefined): RatingScale {
  return account?.site !== 'chesscom' ? 'lichess' : account.pool === 'chess_blitz' ? 'chess_blitz' : 'chess_rapid';
}

/** The lowest rating there is on chess.com. */
const LOWEST = 100;

/** "about 550" or "under 100": a rating on Lichess's blitz scale as it reads on `scale`. Converted, it is known to 50 at best. */
export function ratingOn(scale: RatingScale, rating: number): string {
  if (scale === 'lichess') return `about ${rating}`;
  const table = scale === 'chess_blitz' ? CHESSCOM_BLITZ_TO_LICHESS_BLITZ : CHESSCOM_RAPID_TO_LICHESS_BLITZ;
  const there = Math.round(convert(table.map(([from, to]) => [to, from] as const), rating) / 50) * 50;
  return there < LOWEST ? `under ${LOWEST}` : `about ${there}`;
}

/** Where a rating on `scale` counts, for the end of a sentence. */
export const SCALE_NAME: Record<RatingScale, string> = { lichess: 'on Lichess', chess_rapid: 'in rapid on chess.com', chess_blitz: 'in blitz on chess.com' };
