// The Puzzles that turn on one named idea, so that a Player can practise knight forks and nothing else, and
// what that idea was, said and drawn once the Puzzle is over. Among the knight forks are some that fail: the knight
// attacks two pieces and is simply taken.
import { otherSide, piecesOf, playUci, SIDE_NAMES, turnOf } from '../chess.ts';
import { attackedBy, guardsOf, materialBalance, moveFacts, VALUE, type PieceAt } from '../coach/explain.ts';
import { ideaOf, type Idea } from '../ideas.ts';
import type { ListedIdea } from '../player-picture.ts';
import type { PuzzleData } from './puzzles.ts';

/** Knight forks are one kind of what the Lesson on forks teaches, and the kind people ask for by name: they have Puzzles of their own, with that Lesson. */
export const KNIGHT_FORKS = { id: 'knight-forks', name: 'Knight forks', lessonId: 'forks' } as const;

/** Where each idea is practised: a Lesson's Puzzles, or the knight forks. */
export const IDEA_PUZZLES: Record<ListedIdea, string> = { 'knight-fork': KNIGHT_FORKS.id, fork: 'forks', skewer: 'skewers', 'discovered-attack': 'discovered-attacks' };

/** The idea the Puzzle's first move wins by. The database has no scores, but each of its Puzzles is won or saved by its line. */
export function puzzleIdea({ fen, moves, themes }: Pick<PuzzleData, 'fen' | 'moves' | 'themes'>): Idea | null {
  const [setup, ...solution] = moves;
  const start = playUci(fen, setup!)?.fenAfter;
  if (!start) return null;
  const mate = themes.find((t) => /^mateIn\d$/.test(t));
  return ideaOf(start, solution, mate ? { mate: Number(mate.at(-1)) } : { cp: 100 * materialBalance(start, turnOf(start)) + 600 });
}

/** A Puzzle as the data files keep it. */
export function withIdea(p: PuzzleData): PuzzleData {
  const idea = puzzleIdea(p);
  return idea ? { ...p, idea } : p;
}

/** What the Puzzle's first move did, as a sentence, and the attacks to draw on the board after that move. */
export interface IdeaShown {
  idea: ListedIdea;
  says: string;
  attacks: { from: string; to: string }[];
}

/** A pawn beside two pieces isn't what makes a fork. */
const worthNaming = (targets: PieceAt[]) => (targets.filter((t) => t.role !== 'pawn').length > 1 ? targets.filter((t) => t.role !== 'pawn') : targets);
const named = (p: PieceAt) => `${p.role} on ${p.square}`;
const list = (names: string[]) => names.join(', ').replace(/, (?!.*, )/, ' and ');

export function ideaShown(p: PuzzleData): IdeaShown | null {
  const { idea } = p;
  const [setup, first, ...rest] = p.moves;
  const start = playUci(p.fen, setup!)!.fenAfter;
  const { san } = playUci(start, first!)!;
  const side = turnOf(start);
  const theirs = `${SIDE_NAMES[otherSide(side)]}’s`;
  const to = first!.slice(2, 4);
  const facts = moveFacts(start, first!, rest);
  for (const f of facts) {
    if (f.kind === 'double-attack' && (idea === 'knight-fork' || idea === 'fork')) {
      const targets = worthNaming(f.targets);
      return { idea, says: `${idea === 'fork' ? 'A fork' : 'A knight fork'}: ${san} attacks ${theirs} ${list(targets.map(named))} at once.`, attacks: targets.map((t) => ({ from: to, to: t.square })) };
    }
    if (f.kind === 'skewer' && idea === 'skewer') {
      return { idea, says: `A skewer: ${san} checks the king, and ${theirs} ${named(f.behind)} stands behind it on the same line.`, attacks: [{ from: to, to: f.behind.square }] };
    }
    if (f.kind === 'attacks' && idea === 'discovered-attack') {
      const opened = f.targets.filter((t) => t.attacker.square !== to);
      const [one] = opened;
      if (one) return { idea, says: `A discovered attack: ${san} opens the way for ${SIDE_NAMES[side]}’s ${named(one.attacker)} to attack ${theirs} ${named(one.piece)}.`, attacks: [{ from: one.attacker.square, to: one.piece.square }] };
    }
  }
  return null;
}

const worthOf = ({ role }: PieceAt) => (role === 'king' ? Infinity : VALUE[role]);

/** What the knight that went to `square` attacks there that is worth a fork: the king, a queen, a rook, or a bishop or knight that nothing guards. */
export function forkedFrom(fen: string, square: string): PieceAt[] {
  const reached = new Set(attackedBy(fen, square));
  return piecesOf(fen)
    .filter((p) => p.color === turnOf(fen) && reached.has(p.square))
    .map((p) => ({ side: p.color, role: p.role, square: p.square }))
    .filter((p) => p.role !== 'pawn' && (!['bishop', 'knight'].includes(p.role) || !guardsOf(fen, p.square).length))
    .sort((a, b) => worthOf(b) - worthOf(a));
}

/** Why the knight fork that tempts in this Puzzle isn't the answer. It names nothing of the answer, so it can be said while the Player still looks for it. */
export function failedFork(p: Pick<PuzzleData, 'fen' | 'moves' | 'fails'>): string | null {
  if (!p.fails) return null;
  const [fork, taken] = p.fails;
  const { san, fenAfter } = playUci(playUci(p.fen, p.moves[0]!)!.fenAfter, fork)!;
  // The two that matter most: a third makes the sentence too long for a phone.
  const targets = forkedFrom(fenAfter, fork.slice(2, 4)).slice(0, 2);
  return `A knight fork that fails: ${san} attacks ${SIDE_NAMES[turnOf(fenAfter)]}’s ${list(targets.map(named))} at once, but ${playUci(fenAfter, taken)!.san} takes the knight.`;
}
