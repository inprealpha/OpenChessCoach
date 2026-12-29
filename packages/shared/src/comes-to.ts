// What a mistake comes to by the end of the lines, for one that nothing on the board explains: material that goes
// or could have been won, however small, and stays so. Said only where it is about as much as the move cost: White
// may well lose a pawn after a move that lost the game, but then the pawn isn't why.
// On 79 mistakes it had never seen, a language model that looked for the reason itself found 63 of these sentences to be
// it, 15 true but beside the point and 1 wrong. Without the checks on where the piece stood and on the best move it was 10 in 100 wrong.
import type { GradedMove } from './analysis.ts';
import { otherSide, SIDE_NAMES, type Side } from './chess.ts';
import { pieces, readLine, type LinePly } from './coach/explain.ts';
import type { Score } from './engine.ts';
import { numberedMoves } from './engine-lines.ts';
import { isBadGrade } from './grader.ts';
import { behind, goneSince, quiet } from './material-down.ts';

/** How far into a line the capture may come: further on, much else has happened. */
const LATEST = { loses: 7, misses: 5 } as const;
/** Quiet moments the material must stay gone for. */
const STAYS = 3;
/** How many centipawns a move may cost beyond the material, and still be a mistake because of it. */
const BEYOND = 150;
/** From this many pawns' worth on, the material is why, whatever the score says. */
const PIECE = 3;
/** Another move this close to the best one, in centipawns, would have done as well. */
const AS_GOOD = 60;
/** The plies of a line that are read. */
const READ = 15;

const cpOf = ({ cp, mate }: Score): number => cp ?? (mate! > 0 ? 2000 : -2000);

/** Material that goes in a line, and doesn't come back: the moves up to the capture, what is gone once those are over, and the least from there on. */
interface Gone {
  line: readonly LinePly[];
  short: ReturnType<typeof goneSince>;
  least: number;
}

/** The plies before a pawn promotes: what is counted after it looks like a queen lost. */
const beforePromotion = (line: readonly LinePly[]): readonly LinePly[] => {
  const at = line.findIndex((p) => p.promotion);
  return line.slice(0, Math.min(READ, at < 0 ? READ : at));
};

/** What `side` has less of than in `fen`, at each moment of a line when nothing is to be taken back. */
function gone(side: Side, fen: string, moves: readonly string[]) {
  const line = beforePromotion(readLine(fen, moves));
  return { line, moments: quiet(line).map((p) => ({ at: line.indexOf(p), gone: goneSince(side, fen, p.fenAfter) })) };
}

/** What goes for good in a line, once it goes. */
function goesForGood(side: Side, fen: string, moves: readonly string[]): Gone | undefined {
  const { line, moments } = gone(side, fen, moves);
  const on = moments.slice(moments.findLastIndex((x) => x.gone.by < 1) + 1);
  if (on.length < STAYS) return undefined;
  const least = on.reduce((a, b) => (b.gone.by < a.gone.by ? b : a));
  const taken = line.slice(0, least.at + 1).findLastIndex((p) => p.side !== side && p.captured === least.gone.short[0]);
  const seen = moments.find((x) => x.at >= taken);
  // More than a pawn of it comes back later: neither count would be right.
  return taken < 0 || !seen || seen.gone.by - least.gone.by > 1 ? undefined : { line: line.slice(0, taken + 1), short: seen.gone, least: least.gone.by };
}

/** How many pawns' worth `side` is short of at the end of a line. */
const atTheEnd = (side: Side, fen: string, moves: readonly string[]): number => gone(side, fen, moves).moments.at(-1)?.gone.by ?? 0;

/** Why a move fails by what its line, or the best one, comes to. `moves` lead from the position before the move to the capture. */
interface ComesTo {
  does: 'loses' | 'misses';
  moves: string[];
  words: string;
}

/** What the saved lines come to. Not to be said before `whatItComesTo` has checked it. */
function comesTo(m: GradedMove, replies: readonly string[]): ComesTo | undefined {
  const [best, ...others] = m.candidates;
  // An Inaccuracy that loses a pawn has something for it.
  if (!best || !replies.length || !isBadGrade(m.grade)) return undefined;
  const them = otherSide(m.side);
  const own = [m.uci, ...replies];
  const cost = cpOf(best.score) - cpOf(m.playedScore);
  const short = atTheEnd(m.side, m.fenBefore, own);
  if (short - atTheEnd(m.side, m.fenBefore, best.pv) < 1) return undefined;
  const explains = ({ least }: Gone) => least >= PIECE || cost <= 100 * least + BEYOND;
  const named = ({ short: { short: lost, over } }: Gone) => `${pieces(lost)}${over.length ? ` for ${pieces(over)}` : ''}`;
  const shown = (g: Gone, from: number) => ` (${numberedMoves(from ? g.line[from - 1]!.fenAfter : m.fenBefore, g.line.slice(from).map((p) => p.uci)).map((x) => x.label).join(' ')})`;

  const lost = goesForGood(m.side, m.fenBefore, own);
  if (lost) {
    const at = lost.line.length - 1;
    if (!at || at > LATEST.loses || !explains(lost)) return undefined;
    // A piece that only goes there in the line, or that the best move loses as well, isn't lost by this move.
    const { capturedAt, captured } = lost.line[at]!;
    if (lost.line.some((p, i) => i > 0 && p.side === m.side && p.to === capturedAt)) return undefined;
    if (readLine(m.fenBefore, best.pv).some((p) => p.side === them && p.captured === captured && p.capturedAt === capturedAt)) return undefined;
    return { does: 'loses', moves: lost.line.map((p) => p.uci), words: `${SIDE_NAMES[m.side]} loses ${named(lost)}${shown(lost, 1)}.` };
  }
  const won = goesForGood(them, m.fenBefore, best.pv);
  if (!won || short <= -1 || !explains(won) || won.line.length - 1 > LATEST.misses) return undefined;
  // Where a move that wins nothing would have done as well, this chance isn't what the move let go.
  if (others.some((c) => c.uci !== m.uci && cpOf(best.score) - cpOf(c.score) < AS_GOOD && !goesForGood(them, m.fenBefore, c.pv))) return undefined;
  // Nor where the move took something itself.
  if (readLine(m.fenBefore, [m.uci])[0]?.captured) return undefined;
  const wins = behind(m.side, m.fenBefore) >= won.least ? 'wins back' : 'wins';
  return { does: 'misses', moves: won.line.map((p) => p.uci), words: `${m.san} misses ${best.san}, which ${wins} ${named(won)}${won.line.length > 1 ? shown(won, 0) : ''}.` };
}

/** What a mistake comes to, once a search from where the material goes finds that it stays gone. */
export async function whatItComesTo(analyse: (fen: string, multiPv?: number) => Promise<{ lines: { pv: string[] }[] }>, m: GradedMove, replies: readonly string[]): Promise<string | undefined> {
  const found = comesTo(m, replies);
  if (!found) return undefined;
  const pv = (await analyse(readLine(m.fenBefore, found.moves).at(-1)!.fenAfter, 1)).lines[0]?.pv ?? [];
  const loser = found.does === 'loses' ? m.side : otherSide(m.side);
  const after = gone(loser, m.fenBefore, [...found.moves, ...pv]).moments.filter((x) => x.at >= found.moves.length - 1);
  return after.length && after.every((x) => x.gone.by >= 1) ? found.words : undefined;
}
