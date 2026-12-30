// What the Engine's quick look at a game (turns.ts) saw go wrong in it, by kind, for telling the Coach about games without a Review.
import { moveLabel, playLine, playUci } from '@chess-coach/shared/chess';
import { GRADE_THRESHOLDS, standing } from '@chess-coach/shared/grader';
import type { Did, Idea } from '@chess-coach/shared/ideas';
import { ABOUT, leftOver, WON, type Left, type LeftOver, type Turn } from '@chess-coach/shared/traits';
import type { AppContext } from './handlers/index.ts';
import type { OwnGame } from './player-picture.ts';
import { keptTurns, leftBehind } from './turns.ts';

export const MISTAKE_KINDS = ['any', 'left a piece', 'missed a free piece', 'missed a mate', 'missed a fork', 'allowed a mate', 'allowed a fork', 'in the first ten moves'] as const;
export type MistakeKind = (typeof MISTAKE_KINDS)[number];

/** One of the Player's moves that the quick look says something about. */
interface Seen {
  ply: number;
  /** Their winning chances before it, from -1 to 1. */
  before: number;
  loss: number;
  left?: Turn['left'];
  /** What the Engine answers to a mistake. */
  reply?: Turn['reply'];
  ideas: { idea: Idea; did: Did }[];
}

export interface QuickLook {
  /** The Player was winning at some point, before it was over. */
  hadWon: boolean;
  /** How they stood when it ended, in hundredths of a pawn. */
  ended?: number;
  /** Whether they were losing when this move began. */
  losingAt: (move: number) => boolean;
  /** Their Winning Chances after so many plies, 0 to 1, or which way it was decided. */
  stoodAfter: (plies: number) => number | 'won' | 'lost';
  seen: Seen[];
  /** What was left to be taken while the game was open, as How you play counts it. */
  left: LeftOver;
}

/** Every game the Engine has looked through this way. */
export function quickLooks({ db }: AppContext): Map<number, QuickLook> {
  return new Map([...keptTurns(db)].map(([id, { turns, ideas, ended }]) => {
    // A quick mate also counts in a decided position, which has no turn.
    const plies = new Set([...turns, ...ideas].map((t) => t.ply));
    const seen = [...plies].map((ply) => {
      const { before = 0, loss = 0, left, reply } = turns.find((t) => t.ply === ply) ?? {};
      return { ply, before, loss, left, reply, ideas: ideas.filter((i) => i.ply === ply) };
    });
    return [id, { ...(ended === undefined ? {} : { ended }), hadWon: turns.some((t) => t.before >= WON), losingAt: (move) => losingAt(turns, move), stoodAfter: (plies) => stoodAfter(turns, plies), seen, left: leftOver(turns) }];
  }));
}

/** A decided position has no turn, so before one the last turn says which way it went. */
function losingAt(turns: readonly Turn[], move: number): boolean {
  const next = turns.find((t) => t.ply >= 2 * move - 1);
  const last = turns.findLast((t) => t.ply < 2 * move - 1);
  if (next && next.ply <= 2 * move) return standing(next.before) === 'losing';
  return !!last && last.before - last.loss < 0;
}

function stoodAfter(turns: readonly Turn[], plies: number): number | 'won' | 'lost' {
  const next = turns.find((t) => t.ply > plies);
  if (next && next.ply <= plies + 2) return (1 + next.before) / 2;
  const last = turns.findLast((t) => t.ply <= plies);
  return last && last.before - last.loss > 0 ? 'won' : 'lost';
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

/** The Player's worst moves of this kind in a game, the worst first. */
const worstOf = (kind: MistakeKind, { seen }: QuickLook): Seen[] => seen.filter(WAS[kind]).sort((a, b) => b.loss - a.loss);
export const hasOf = (kind: MistakeKind, look: QuickLook): boolean => look.seen.some(WAS[kind]);

const NAMES: Record<Idea, string> = {
  'knight-fork': 'a knight fork', fork: 'a fork', skewer: 'a skewer', 'discovered-attack': 'a discovered attack', mate: 'a mate in one or two', 'free-piece': 'a free piece',
};

const HOW: Record<Left, string> = { already: 'it could be taken before the move too', moved: 'it moved there', uncovered: 'it was safe before the move' };
/** What can be taken after a move. By name: told only that "something" was left, the Coach took it for the piece that moved. */
function leftSays(move: Parameters<typeof leftBehind>[0]): string {
  const left = leftBehind(move);
  return left ? `left the ${left.piece.role} on ${left.piece.square} to be taken (${HOW[left.how]})` : 'left something to be taken';
}

/**
 * " (the opponent answered 11… b5, not 11… Bxg4)": what they did about a mistake, where it wasn't the Engine's answer. Told only
 * of the mistake, the Coach said that it lost a piece that was never taken, and the game with it.
 * '' where they did find it, or took on the same square with something else.
 */
export function letOff({ start_fen, moves }: Pick<OwnGame, 'start_fen' | 'moves'>, ply: number, reply: string | undefined): string {
  const then = moves.split(' ')[ply];
  if (!reply || !then || then.slice(2, 4) === reply.slice(2, 4)) return '';
  const { fenBefore, san } = playLine(start_fen, moves.split(' ').slice(0, ply + 1)).at(-1)!;
  const best = playUci(fenBefore, reply);
  return best ? ` (the opponent answered ${moveLabel(fenBefore, san)}, not ${moveLabel(fenBefore, best.san)})` : '';
}

/** Which of the Player's mistakes the Coach isn't told, by game and ply. */
export type KeptBack = (gameId: number, ply: number) => boolean;
/** In place of a mistake kept back: what the Coach doesn't know, it can't give away. */
export const KEPT_BACK = 'A mistake they haven’t tried again yet: Second chances may ask about it, so its move isn’t told here.';

/** The `most` worst of a kind, such as "14. Nf3?? allowed a fork, left the bishop on c4 to be taken". */
export function quickLookSays(game: OwnGame, look: QuickLook, kind: MistakeKind = 'any', most = 1, keptBack?: KeptBack): string {
  const worst = worstOf(kind, look).slice(0, most).sort((a, b) => a.ply - b.ply);
  return worst.map((s) => (keptBack?.(game.id, s.ply) ? KEPT_BACK : seenSays(game, s))).join(' | ') || 'No mistake that mattered.';
}

function seenSays(game: OwnGame, s: Seen): string {
  const move = playLine(game.start_fen, game.moves.split(' ').slice(0, s.ply)).at(-1)!;
  const sign = s.loss >= GRADE_THRESHOLDS.Blunder ? '??' : isMistake(s) ? '?' : '';
  const what = [...s.ideas.filter((i) => i.did !== 'took' && !(s.left && i.did === 'allowed' && i.idea === 'free-piece')).map((i) => `${i.did} ${NAMES[i.idea]}`), ...(s.left ? [leftSays({ ...move, side: game.player_side })] : [])];
  const allowed = s.left || s.ideas.some((i) => i.did === 'allowed');
  return `${moveLabel(move.fenBefore, `${move.san}${sign}`)} ${what.join(', ')}`.trim() + (allowed ? letOff(game, s.ply, s.reply) : '');
}
