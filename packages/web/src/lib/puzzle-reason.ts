// Why a move that isn't the Puzzle's fails, said while the Player may still try again: from the searches
// that graded it and a few of one line each, with no Coach call. It names neither the Puzzle's move nor
// what that move would win. Measured on Maia-3's wrong moves: docs/research/wrong-puzzle-moves.md.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { piecesOf, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
import { pieces, readLine, VALUE } from '@chess-coach/shared/coach/explain';
import { isSoundGrade, standing, winningChances } from '@chess-coach/shared/grader';
import type { LinePoint } from '@chess-coach/shared/second-chance-why';
import { bestReply, whatItAllows } from '../score/reasons.ts';

type Role = keyof typeof VALUE;
const ROLES: readonly Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];

/** What `side` is short of once the captures and checks of the line are over: "a rook down for a bishop". Less than two pawns' worth goes unsaid. */
function down(side: Side, fen: string, replies: readonly string[]): string | undefined {
  const plies = readLine(fen, replies);
  // Not while a piece is still to be taken back, or a check to be answered.
  const rest = plies.findIndex((p, i) => !p.captured && !p.san.endsWith('+') && !plies[i + 1]?.captured);
  const at = plies[rest];
  if (!at) return undefined;
  const short: Role[] = [];
  const over: Role[] = [];
  for (const role of ROLES) {
    const all = piecesOf(at.fenAfter).filter((p) => p.role === role);
    const less = all.length - 2 * all.filter((p) => p.color === side).length;
    (less > 0 ? short : over).push(...Array<Role>(Math.abs(less)).fill(role));
  }
  // A bishop against a knight is an even trade.
  for (const [a, b] of [['bishop', 'knight'], ['knight', 'bishop']] as const) {
    while (short.includes(a) && over.includes(b)) {
      short.splice(short.indexOf(a), 1);
      over.splice(over.indexOf(b), 1);
    }
  }
  const worth = (roles: readonly Role[]) => roles.reduce((n, r) => n + VALUE[r], 0);
  if (worth(short) - worth(over) < 2) return undefined;
  return `${pieces(short)} down${over.length ? ` for ${pieces(over)}` : ''}`;
}

/**
 * What the wrong move loses or allows; where it only misses the chance, the reply that shows it and
 * where that leaves the Player. `solution` is the Puzzle's own move, which the Engine may not have listed.
 */
export function whyNotThePuzzleMove(g: GradedMove, replies: readonly string[], further: LinePoint, solution: string): string {
  if (isSoundGrade(g.grade)) return 'It is a sound move, but this Puzzle is after another one.';
  const side = SIDE_NAMES[g.side];
  // The moves in brackets go: the Player's own next one is often still the Puzzle's. So does what comes a
  // few moves on, where the reply says enough: four lines don't fit under the board of a small phone.
  const said = whatItAllows(g, replies, further)?.replace(/ \([^()]*\)/g, '').replace(/ In the Engine’s line, .*$/, '');
  const bare = (words: string) => words.replace(/[+#]/g, '');
  const allows = said && !bare(said).replace(/ on [a-h][1-8]\b/g, '').split(/[\s,.…]+/).includes(bare(solution)) ? said : undefined;
  const reply = bestReply(g, replies);
  if (allows) return allows.startsWith(`${side} loses`) && reply ? `${reply} ${allows}` : allows;
  const left = standing(winningChances(g.playedScore));
  const after = left === 'level' ? 'the game is only level' : left === 'better' || left === 'winning' ? `${side} is still ${left}, but there is a stronger move` : [`${side} is ${left}`, down(g.side, g.fenAfter, replies)].filter(Boolean).join(', ');
  return reply ? `${reply} After it ${after}.` : '';
}
