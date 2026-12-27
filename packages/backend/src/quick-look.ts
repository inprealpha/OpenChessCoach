// What the Engine's quick look at a game (turns.ts) saw go wrong in it, by kind, for telling the Coach about games without a Review.
import { moveLabel, playLine } from '@chess-coach/shared/chess';
import { GRADE_THRESHOLDS, standing } from '@chess-coach/shared/grader';
import type { Did, Idea } from '@chess-coach/shared/ideas';
import { ABOUT, WON, type Left, type Turn } from '@chess-coach/shared/traits';
import type { AppContext } from './handlers/index.ts';
import type { OwnGame } from './player-picture.ts';
import { keptTurns, leftBehind } from './turns.ts';

export const MISTAKE_KINDS = ['any', 'left a piece', 'missed a free piece', 'missed a mate', 'missed a fork', 'allowed a mate', 'allowed a fork', 'in the first ten moves'] as const;
export type MistakeKind = (typeof MISTAKE_KINDS)[number];

/** One of the Player's moves that the quick look says something about. */
interface Seen {
  ply: number;
  loss: number;
  left?: Turn['left'];
  ideas: { idea: Idea; did: Did }[];
}

export interface QuickLook {
  /** The Player was winning at some point, before it was over. */
  hadWon: boolean;
  /** How they stood when it ended, in hundredths of a pawn. */
  ended?: number;
  /** Whether they were losing when this move began. */
  losingAt: (move: number) => boolean;
  seen: Seen[];
}

/** Every game the Engine has looked through this way. */
export function quickLooks({ db }: AppContext): Map<number, QuickLook> {
  return new Map([...keptTurns(db)].map(([id, { turns, ideas, ended }]) => {
    // A quick mate also counts in a decided position, which has no turn.
    const plies = new Set([...turns, ...ideas].map((t) => t.ply));
    const seen = [...plies].map((ply) => {
      const { loss = 0, left } = turns.find((t) => t.ply === ply) ?? {};
      return { ply, loss, left, ideas: ideas.filter((i) => i.ply === ply) };
    });
    return [id, { ...(ended === undefined ? {} : { ended }), hadWon: turns.some((t) => t.before >= WON), losingAt: (move) => losingAt(turns, move), seen }];
  }));
}

/** A decided position has no turn, so before one the last turn says which way it went. */
function losingAt(turns: readonly Turn[], move: number): boolean {
  const next = turns.find((t) => t.ply >= 2 * move - 1);
  const last = turns.findLast((t) => t.ply < 2 * move - 1);
  if (next && next.ply <= 2 * move) return standing(next.before) === 'losing';
  return !!last && last.before - last.loss < 0;
}

const FORKS: readonly Idea[] = ['knight-fork', 'fork'];
const did = (what: Did, ideas: readonly Idea[]) => (s: Seen) => s.ideas.some((i) => i.did === what && ideas.includes(i.idea));
const isMistake = (s: Seen) => s.loss >= GRADE_THRESHOLDS.Mistake;
const WAS: Record<MistakeKind, (s: Seen) => boolean> = {
  any: isMistake,
  'left a piece': (s) => !!s.left,
  'missed a free piece': did('missed', ['free-piece']),
  'missed a mate': did('missed', ['mate']),
  'missed a fork': did('missed', FORKS),
  'allowed a mate': did('allowed', ['mate']),
  'allowed a fork': did('allowed', FORKS),
  'in the first ten moves': (s) => isMistake(s) && ABOUT['opening-moves'](s),
};

/** The Player's worst move of this kind in a game. */
export const worstOf = (kind: MistakeKind, { seen }: QuickLook): Seen | undefined => seen.filter(WAS[kind]).sort((a, b) => b.loss - a.loss)[0];

const NAMES: Record<Idea, string> = {
  'knight-fork': 'a knight fork', fork: 'a fork', skewer: 'a skewer', 'discovered-attack': 'a discovered attack', mate: 'a mate in one or two', 'free-piece': 'a free piece',
};

const HOW: Record<Left, string> = { already: 'it could be taken before the move too', moved: 'it moved there', uncovered: 'it was safe before the move' };
/** What can be taken after a move. By name: told only that "something" was left, the Coach took it for the piece that moved. */
function leftSays(move: Parameters<typeof leftBehind>[0]): string {
  const left = leftBehind(move);
  return left ? `left the ${left.piece.role} on ${left.piece.square} to be taken (${HOW[left.how]})` : 'left something to be taken';
}

/** Such as "14. Nf3?? allowed a fork, left the bishop on c4 to be taken". */
export function quickLookSays(game: OwnGame, look: QuickLook, kind: MistakeKind = 'any'): string {
  const s = worstOf(kind, look);
  if (!s) return 'No mistake that mattered.';
  const move = playLine(game.start_fen, game.moves.split(' ').slice(0, s.ply)).at(-1)!;
  const sign = s.loss >= GRADE_THRESHOLDS.Blunder ? '??' : isMistake(s) ? '?' : '';
  const what = [...s.ideas.filter((i) => i.did !== 'took' && !(s.left && i.did === 'allowed' && i.idea === 'free-piece')).map((i) => `${i.did} ${NAMES[i.idea]}`), ...(s.left ? [leftSays({ ...move, side: game.player_side })] : [])];
  return `${moveLabel(move.fenBefore, `${move.san}${sign}`)} ${what.join(', ')}`.trim();
}
