// A second reading of what the Coach wrote about a key moment, before the Player sees it: another call
// holds it against the Engine's facts and names words that are false. Code takes them out, and nothing
// is ever added.
import { outcomeOf, playSan, sanLine } from '@chess-coach/shared/chess';
import type { Brief } from '@chess-coach/shared/coach/brief';
import type { Analysis, Score } from '@chess-coach/shared/engine';
import type { FalseWords } from './port.ts';

/** The answer stands as it was written when the reading takes longer. */
export const SECOND_READING_MS = 25_000;
/** How many of the moves the text names are looked at. */
const MAX_LOOKS = 8;

function standsAt(score: Score, whiteToMove: boolean): string {
  const white = (n: number) => (n > 0 === whiteToMove ? 'White' : 'Black');
  if (score.mate !== undefined) return `checkmate in ${Math.abs(score.mate)} for ${white(score.mate)}`;
  const cp = score.cp ?? 0;
  return Math.abs(cp) < 30 ? 'level' : `${white(cp)} is ${(Math.abs(cp) / 100).toFixed(1)} pawns better`;
}

/**
 * The Engine's two best answers after the Player's move and after each move the text names, where the
 * brief has it. The writer slips on what comes back after a move it names, which its brief doesn't show.
 */
export async function answersTo(brief: Brief, text: string, analyse: (fen: string) => Promise<Analysis>): Promise<string> {
  const bare = (san: string) => san.replace(/[+#]$/, '');
  const moved = brief.move && playSan(brief.fen, brief.move.san);
  const lines = [
    ...brief.candidates.map((c) => ({ from: brief.fen, before: [] as string[], sans: [c.san, ...c.line.split(' ')] })),
    ...(moved ? (brief.replies ?? []).map((r) => ({ from: moved.fenAfter, before: [moved.san], sans: [r.san, ...r.line.split(' ')] })) : []),
  ];
  /** Where the text names a move: "d4" is one, "on d4" a square. */
  const named = (san: string) => text.search(new RegExp(`(?<![\\w-]|\\b(?:on|from|to) )${bare(san)}(?![\\w=-])`));
  const places = new Map<string, { path: string[]; at: number }>();
  if (moved) places.set(moved.fenAfter, { path: [moved.san], at: -1 });
  const seen = new Set<string>();
  for (const { from, before, sans } of lines) {
    let fen = from;
    for (const [i, san] of sans.entries()) {
      const played = playSan(fen, san);
      if (!played) break;
      fen = played.fenAfter;
      const at = named(san);
      if (at < 0 || seen.has(bare(san))) continue;
      seen.add(bare(san));
      if (!places.has(fen)) places.set(fen, { path: [...before, ...sans.slice(0, i + 1)], at });
    }
  }
  const first = [...places].sort(([, a], [, b]) => a.at - b.at).slice(0, MAX_LOOKS);
  const said = await Promise.all(first.map(async ([fen, { path }]) => {
    const over = outcomeOf(fen);
    if (over) return `After ${path.join(' ')}: ${over.winner ? 'checkmate' : 'the game is drawn'}`;
    const { lines: best } = await analyse(fen);
    return `After ${path.join(' ')}, the best answers: ${best.slice(0, 2).map((l) => `${sanLine(fen, l.pv.slice(0, 5)).join(' ')} (${standsAt(l.score, fen.split(' ')[1] === 'w')})`).join('; or ')}`;
  }));
  return said.join('\n');
}

/** The text without `out`, with its commas, full stops and capitals put right. */
function without(text: string, out: string): string {
  return text.replace(out, '')
    // Black's move "...h6", whose dots end no sentence.
    .replace(/\.{3}(?=\w)/g, '…')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/[,;:]+\s*([.!?])/g, '$1')
    .replace(/([.!?])(?:\s*[.,;:])+/g, '$1')
    .replace(/^[\s.,;:!?]+/, '')
    .trim()
    // A sentence may now start in its middle. "e5" and "exd4" are moves and stay small.
    .replace(/(^|[.!?] )([a-z])(?!x[a-h]|[1-8])/g, (_, before: string, first: string) => before + first.toUpperCase());
}

/** "Rb1 was better." and nothing else: a verdict with no reason teaches less than a reason with a slip in it. */
const bareVerdicts = (text: string): number => text.match(/(?:^|[.!?] )\S+ (?:was|is) (?:much |far |a lot )?(?:better|stronger|best)\.(?=\s|$)/g)?.length ?? 0;

/** Whether a text starts with the better move, as in "Qd8 was better: it keeps the queens on", so that nothing tells the Player what was wrong with theirs. */
const startsWithBetter = (text: string): boolean => /^[^.!?:,]{0,60}? (?:was|is) (?:much |far |a lot |even )?(?:better|stronger|best)\b/.test(text);

/** Whether the words taken out were all that `before` said about the Player's own move. */
export const lostTheReason = (before: string, after: string): boolean => startsWithBetter(after) && !startsWithBetter(before);

/** Takes the false words out. A cut that isn't in the text as written, leaves nothing, or leaves a verdict with no reason isn't made. */
export function takeOut(text: string, found: readonly FalseWords[]): { text: string; out: string[] } {
  let now = text;
  const out: string[] = [];
  for (const { out: words } of found) {
    if (!words.trim() || !now.includes(words)) continue;
    const next = without(now, words);
    if (!next || bareVerdicts(next) > bareVerdicts(now)) continue;
    now = next;
    out.push(words);
  }
  return { text: now, out };
}
