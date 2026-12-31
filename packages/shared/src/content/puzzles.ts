// Bundled Puzzles: a subset of the CC0 Lichess puzzle database, filtered to the Lesson
// catalogue's openings and Themes and to beginner-to-club ratings.
import { playUci } from '../chess.ts';
import type { Idea } from '../ideas.ts';
import type { PlayerLevel, PlayerProfile } from '../protocol.ts';
import { convert } from '../rating-scale.ts';

export interface PuzzleData {
  id: string;
  /** Position before the opponent's move that sets up the Puzzle. */
  fen: string;
  /** UCI moves: the opponent's set-up move, then alternately the Player's answer and the opponent's reply. */
  moves: string[];
  rating: number;
  themes: string[];
  /** Lesson id this Puzzle belongs to. */
  lessonId: string;
  openingTags: string[];
  gameUrl: string;
  /** The named idea its first move wins by, worked out by data-prep: for every Puzzle at once that takes too long on a phone. */
  idea?: Idea;
  /** A knight fork or a free piece that tempts here and isn't the answer, and the reply that shows why. */
  fails?: [tempts: string, reply: string];
}

export interface PuzzleFile {
  source: string;
  puzzles: PuzzleData[];
}

export const LEVEL_PUZZLE_RATING: Record<PlayerLevel, number> = { beginner: 900, casual: 1300, club: 1700 };

/**
 * What people who play blitz on Lichess at the first number are usually rated in its Puzzles: 1,594 of them with 100 Puzzles
 * or more, December 2026. A Puzzle's rating is of that second kind. Picked by the rating in games, or by chess.com's, nine
 * of the first ten were solved at once.
 */
const USUAL_IN_PUZZLES = [[800, 1245], [1000, 1470], [1200, 1595], [1400, 1705], [1600, 1855], [1800, 1995], [1900, 2040]] as const;
/** So far below what they are rated in Puzzles, about seven in ten are solved at once. */
const EASIER = 150;
/**
 * How far people of one rating in games lie apart in Puzzles: 224 points among those 1,594, more for whoever never does any,
 * and for a new account, whose rating is a guess. With 40 points a Puzzle instead, like an Elo rating, a new account of
 * 1500 that plays like 1000 solved 3 of its first ten.
 */
const SPREAD = 300;

const solves = (player: number, puzzle: number) => 1 / (1 + 10 ** ((puzzle - player) / 400));

/** How hard the next Puzzle should be: for the strength at which the Player's rating and how each Puzzle went are likeliest together, whatever the order. */
export function puzzleTarget(profile: Pick<PlayerProfile, 'level' | 'rating' | 'lichessRating'> | null | undefined, done: readonly { rating: number; solved: boolean }[]): number {
  const usual = profile?.rating ? convert(USUAL_IN_PUZZLES, profile.lichessRating) : LEVEL_PUZZLE_RATING[profile?.level ?? 'beginner'] + EASIER;
  const stronger = (own: number) => (usual - own) / SPREAD ** 2 + (Math.LN10 / 400) * done.reduce((sum, { rating, solved }) => sum + Number(solved) - solves(own, rating), 0) > 0;
  let [low, high] = [usual - 2000, usual + 2000];
  while (high - low > 1) {
    const own = (low + high) / 2;
    if (stronger(own)) low = own;
    else high = own;
  }
  return Math.round(high) - EASIER;
}

/** Puzzles nearest the Player's level first, skipping ones already done. */
export function pickPuzzles(
  puzzles: readonly PuzzleData[],
  target: number,
  options: { exclude?: ReadonlySet<string>; count?: number } = {},
): PuzzleData[] {
  return puzzles
    .filter((p) => !options.exclude?.has(p.id))
    .sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target) || a.id.localeCompare(b.id))
    .slice(0, options.count ?? 10);
}

/** What a Lesson's Puzzles must match: one of its opening tags, or one of its Lichess themes. */
export interface PuzzleMatch {
  tags: readonly string[];
  themes: readonly string[];
}

/** The Puzzle data check: every move legal, every Puzzle matching its Lesson's openings or themes. */
export function validatePuzzles(file: PuzzleFile, catalogue: Record<string, PuzzleMatch>): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const p of file.puzzles) {
    if (seen.has(p.id)) problems.push(`Puzzle ${p.id} appears twice`);
    seen.add(p.id);
    const match = catalogue[p.lessonId];
    if (!match) {
      problems.push(`Puzzle ${p.id}: Lesson ${p.lessonId} is not in the catalogue`);
      continue;
    }
    if (!p.openingTags.some((t) => tagMatches(t, match.tags)) && !p.themes.some((t) => match.themes.includes(t))) {
      problems.push(`Puzzle ${p.id}: none of its opening tags (${p.openingTags.join(', ')}) or themes belongs to ${p.lessonId}`);
    }
    if (p.moves.length < 2) problems.push(`Puzzle ${p.id}: needs a set-up move and at least one answer`);
    let fen = p.fen;
    for (const [i, uci] of p.moves.entries()) {
      const played = playUci(fen, uci);
      if (!played) {
        problems.push(`Puzzle ${p.id}: move ${i + 1} (${uci}) is not legal`);
        break;
      }
      fen = played.fenAfter;
    }
  }
  return problems;
}

/** A Lichess opening tag belongs to a family when it is the family or one of its variations. */
export function tagMatches(tag: string, families: readonly string[]): boolean {
  return families.some((f) => tag === f || tag.startsWith(`${f}_`));
}
