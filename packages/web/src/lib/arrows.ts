// The arrows on every board, one colour per meaning (docs/design/interface-guidelines.md, "Arrows
// and marks"). The brush names from the Coach describe intent. The screen's
// palette maps each meaning to its own colour and an accessible name.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, piecesOf, SIDE_NAMES, turnOf, type Side } from '@chess-coach/shared/chess';
import type { Arrow, Brush } from '@chess-coach/shared/coach/types';
import { numberedMoves } from '@chess-coach/shared/engine-lines';
import type { Analysis } from '@chess-coach/shared/engine';
import { nullMoveFen } from '@chess-coach/shared/threat';
import type { ShownThreat } from './threat.svelte.ts';

/** What an arrow means, which picks its colour on every board. */
export type ArrowKind = 'played' | 'best' | 'alt' | 'threat' | 'wrong' | 'reply' | 'judge' | 'loses' | 'attacks' | 'aims';

/** An arrow on the board: what it means and its accessible name. */
export interface BoardArrow {
  from: string;
  to: string;
  kind: ArrowKind;
  label: string;
}

/** How each kind of arrow looks, and its word in the legend under the board. */
export const ARROW_LOOK: Record<ArrowKind, { color: string; legend: string; dashed: boolean }> = {
  played: { color: 'var(--arrow-played)', legend: 'played', dashed: false },
  best: { color: 'var(--arrow-best)', legend: 'best', dashed: false },
  alt: { color: 'var(--arrow-alt)', legend: 'other good move', dashed: false },
  threat: { color: 'var(--arrow-threat)', legend: 'threat', dashed: true },
  wrong: { color: 'var(--arrow-threat)', legend: 'went wrong', dashed: false },
  judge: { color: 'var(--arrow-played)', legend: 'to judge', dashed: false },
  loses: { color: 'var(--arrow-threat)', legend: 'a mistake, you say', dashed: false },
  reply: { color: 'var(--arrow-reply)', legend: 'reply', dashed: false },
  aims: { color: 'var(--arrow-reply)', legend: 'threat', dashed: false },
  attacks: { color: 'var(--arrow-alt)', legend: 'attacks', dashed: false },
};

/** The legend's order: the move played first, as it is drawn on top. */
export const ARROW_KINDS: readonly ArrowKind[] = ['played', 'best', 'alt', 'threat', 'wrong', 'reply', 'judge', 'loses', 'attacks', 'aims'];

/**
 * What the Coach's brushes mean (prompts.ts): green the best move, blue another, red a move that
 * went wrong, yellow the opponent's reply. When the move that went wrong is the move played it is
 * drawn in ink, as every move played is.
 */
const BRUSH_KIND: Record<Brush, ArrowKind> = { green: 'best', blue: 'alt', red: 'wrong', yellow: 'reply' };

/**
 * The Coach's arrows on the board. The move that was played (`played`, in UCI) is ink whatever its
 * brush, so it reads the same as on every other board; the rest take their brush's meaning. `yellow` is what that
 * brush means there: a reply, or in a talk about the Player's own chess a threat.
 */
export function coachArrows(arrows: readonly Arrow[], played?: string, yellow: 'reply' | 'aims' = 'reply'): BoardArrow[] {
  return arrows.map((a) => {
    // A Review kept by v0.5.3 can hold a brush that isn't one of the four: it draws as another move.
    const kind = played && `${a.from}${a.to}` === played.slice(0, 4) ? 'played' : a.brush === 'yellow' ? yellow : (BRUSH_KIND[a.brush] ?? 'alt');
    return { from: a.from, to: a.to, kind, label: `Arrow ${a.from} to ${a.to} (${ARROW_LOOK[kind].legend})` };
  });
}

/**
 * The threat arrow, when Threat is on and the Engine found one: the opponent's best move if they
 * could move now, dashed.
 */
export function threatArrows(threat: ShownThreat | null | undefined): BoardArrow[] {
  if (!threat) return [];
  const from = threat.uci.slice(0, 2);
  const to = threat.uci.slice(2, 4);
  const action = threat.now ? 'can mate now with' : 'threatens';
  return [{ from, to, kind: 'threat', label: `Threat: ${SIDE_NAMES[threat.side]} ${action} ${threat.san} (${from} to ${to})` }];
}

/**
 * A Review's arrows for one graded move: the move played, in ink, and the Engine's best in vermilion;
 * one best-move arrow when they are the same move. Drawn only from what the Review already carries, so
 * they cost no Engine time.
 */
export function reviewArrows(move: GradedMove | undefined): BoardArrow[] {
  if (!move) return [];
  const best = move.candidates[0];
  const from = move.uci.slice(0, 2);
  const to = move.uci.slice(2, 4);
  if (!best || best.uci === move.uci) {
    const label = `Move played: ${move.san}, ${move.grade}${best ? ', the Engine’s best' : ''}`;
    return [{ from, to, kind: best ? 'best' : 'played', label }];
  }
  return [
    { from, to, kind: 'played', label: `Move played: ${move.san}, ${move.grade}` },
    { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), kind: 'best', label: `Engine’s best: ${best.san}` },
  ];
}

/**
 * The Board's Engine's-best arrow: the first move of the Engine's best line in `fen`, named
 * with its move number ("Engine’s best: 14. Nxd5"). None until the Engine has a line for `fen`.
 */
export function bestLineArrow(fen: string, analysis: Pick<Analysis, 'fen' | 'lines'> | null | undefined): BoardArrow[] {
  const uci = analysis?.fen === fen ? analysis.lines[0]?.pv[0] : undefined;
  const move = uci ? numberedMoves(fen, [uci])[0] : undefined;
  if (!uci || !move) return [];
  return [{ from: uci.slice(0, 2), to: uci.slice(2, 4), kind: 'best', label: `Engine’s best: ${move.label}` }];
}

/**
 * The opponent's best reply to a Blunder, during the pause after it. Not a threat: where the move only
 * missed a chance, the reply threatens nothing.
 */
export function punishingArrow(uci: string | undefined, san: string | undefined, side: Side): BoardArrow[] {
  if (!uci || !san) return [];
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  return [{ from, to, kind: 'reply', label: `Reply: ${SIDE_NAMES[side]} answers ${san} (${from} to ${to})` }];
}

/** From a piece to what it attacks, such as the two arrows of a fork. */
export const attackArrows = (attacks: readonly { from: string; to: string }[]): BoardArrow[] =>
  attacks.map(({ from, to }) => ({ from, to, kind: 'attacks', label: `Attack: ${from} to ${to}` }));

/**
 * The arrows in the order the board draws them: the move played last, so no other arrow hides it.
 */
export function drawOrder(arrows: readonly BoardArrow[]): BoardArrow[] {
  return [...arrows.filter((a) => a.kind !== 'played'), ...arrows.filter((a) => a.kind === 'played')];
}

const at = (sq: string): [number, number] => [sq.charCodeAt(0), sq.charCodeAt(1)];

/**
 * Whether `other` runs over the whole of `arrow`, along the same line: a rook's longer move over its
 * shorter one, or the same squares the other way round.
 */
export function hides(other: Pick<BoardArrow, 'from' | 'to'>, arrow: Pick<BoardArrow, 'from' | 'to'>): boolean {
  if (other.from === arrow.from && other.to === arrow.to) return false;
  const [[x1, y1], [x2, y2]] = [at(other.from), at(other.to)];
  return [arrow.from, arrow.to].map(at).every(([x, y]) =>
    (x2 - x1) * (y - y1) === (y2 - y1) * (x - x1) && x >= Math.min(x1, x2) && x <= Math.max(x1, x2) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2));
}

/** The legend under a board: the kinds of arrow on it now, in the legend's order. */
export function legendOf(arrows: readonly BoardArrow[]): ArrowKind[] {
  const on = new Set(arrows.map((a) => a.kind));
  return ARROW_KINDS.filter((k) => on.has(k));
}

/**
 * A Lesson's Coach arrows: the move on the board (`played`) and the opponent's moves, never another
 * move for the Player, who plays `player`. Even the Engine's top choice may be the answer to the
 * Lesson's next decision. Only the arrows: the Coach's words may still name other moves.
 */
export function lessonArrows<A extends { from: string; to: string }>(arrows: readonly A[], fen: string, played: string | undefined, player: Side): A[] {
  const theirs = new Set(piecesOf(fen).filter((p) => p.color !== player).map((p) => p.square));
  return arrows.filter((a) => `${a.from}${a.to}` === played?.slice(0, 4) || theirs.has(a.from));
}

/**
 * A Lesson's Coach highlights, filtered like its arrows (`lessonArrows`): the squares of the move on
 * the board stay, and no square any move of the Player's could go to, which may be where the Lesson's
 * next move goes. When the Player can't be given the move (the opponent is in check), only the move's
 * own squares stay.
 */
export function lessonHighlights(squares: readonly string[], fen: string, played: string | undefined, player: Side): string[] {
  const own = new Set(played ? [played.slice(0, 2), played.slice(2, 4)] : []);
  const playerToMove = turnOf(fen) === player ? fen : nullMoveFen(fen);
  if (!playerToMove) return squares.filter((sq) => own.has(sq));
  const reached = new Set(legalMoves(playerToMove).map((uci) => uci.slice(2, 4)));
  return squares.filter((sq) => own.has(sq) || !reached.has(sq));
}
