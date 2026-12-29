// The Puzzles that turn on one named idea, so that a Player can practise knight forks or free pieces and nothing
// else, and what that idea was, said and drawn once the Puzzle is over. Both have some that fail: the knight attacks two
// pieces and is simply taken, or the piece is free and taking it loses more elsewhere.
import { legalMoves, otherSide, piecesOf, playUci, SIDE_NAMES, turnOf } from '../chess.ts';
import { attackedBy, guardsOf, materialBalance, moveFacts, VALUE, type PieceAt } from '../coach/explain.ts';
import { ideaOf, type Idea } from '../ideas.ts';
import type { ListedIdea } from '../player-picture.ts';
import type { PuzzleData } from './puzzles.ts';

/**
 * The ideas with a set of Puzzles of their own beside the Lesson's that teaches them: knight forks, as people ask for them
 * by name, and free pieces. `someFail` is said once those that fail are mixed in.
 */
export const ALONE = {
  'free-piece': { id: 'free-pieces', name: 'Free pieces', lessonId: 'attack-and-defend', someFail: 'Some of these pieces aren’t free, so check before you take one.' },
  'knight-fork': { id: 'knight-forks', name: 'Knight forks', lessonId: 'forks', someFail: 'Some of these forks fail, so check before you play one.' },
} as const;
export type AloneIdea = keyof typeof ALONE;

/** Where each idea is practised: a set of its own, or a Lesson's Puzzles. */
export const IDEA_PUZZLES: Record<ListedIdea | AloneIdea, string> = { 'free-piece': ALONE['free-piece'].id, 'knight-fork': ALONE['knight-fork'].id, fork: 'forks', skewer: 'skewers', 'discovered-attack': 'discovered-attacks' };

/** The idea the Puzzle's first move wins by. The database has no scores, but each of its Puzzles is won or saved by its line. */
export function puzzleIdea({ fen, moves, themes }: Pick<PuzzleData, 'fen' | 'moves' | 'themes'>): Idea | null {
  const [setup, ...solution] = moves;
  const start = playUci(fen, setup!)?.fenAfter;
  if (!start) return null;
  const mate = themes.find((t) => /^mateIn\d$/.test(t));
  const idea = ideaOf(start, solution, mate ? { mate: Number(mate.at(-1)) } : { cp: 100 * materialBalance(start, turnOf(start)) + 600 });
  // Taking back isn't finding a free piece, and one that can be taken back isn't free.
  return idea === 'free-piece' && (setup!.slice(2, 4) === solution[0]!.slice(2, 4) || !takesFree(start, solution[0]!)) ? null : idea;
}

/** Whether `uci` takes a piece, no mere pawn, that can't be taken back. */
export function takesFree(fen: string, uci: string): boolean {
  const to = uci.slice(2, 4);
  const taken = piecesOf(fen).find((p) => p.square === to);
  return !!taken && taken.role !== 'pawn' && !legalMoves(playUci(fen, uci)!.fenAfter).some((u) => u.slice(2, 4) === to);
}

/** A Puzzle as the data files keep it. */
export function withIdea({ idea: _old, ...p }: PuzzleData): PuzzleData {
  const idea = puzzleIdea(p);
  return idea ? { ...p, idea } : p;
}

/** What the Puzzle's first move did, as a sentence, and the attacks to draw on the board after that move. */
export interface IdeaShown {
  idea: keyof typeof IDEA_PUZZLES;
  says: string;
  attacks: { from: string; to: string }[];
}

/** A pawn beside two pieces isn't what makes a fork. */
const worthNaming = (targets: PieceAt[]) => (targets.filter((t) => t.role !== 'pawn').length > 1 ? targets.filter((t) => t.role !== 'pawn') : targets);
const pieceOn = (fen: string, square: string): PieceAt => {
  const { color, role } = piecesOf(fen).find((p) => p.square === square)!;
  return { side: color, role, square };
};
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
  if (idea === 'free-piece') return { idea, says: `A free piece: ${san} takes ${theirs} ${named(pieceOn(start, to))}, and nothing can take back.`, attacks: [] };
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

/** The idea that tempts in this Puzzle and fails: a knight fork takes no piece. */
export function failingIdea({ fen, moves, fails }: Pick<PuzzleData, 'fen' | 'moves' | 'fails'>): AloneIdea | null {
  return fails ? (takesFree(playUci(fen, moves[0]!)!.fenAfter, fails[0]) ? 'free-piece' : 'knight-fork') : null;
}

/** Why what tempts in this Puzzle isn't the answer. It names nothing of the answer, so it can be said while the Player still looks for it. */
export function whyItFails(p: Pick<PuzzleData, 'fen' | 'moves' | 'fails'>): string | null {
  if (!p.fails) return null;
  const [fork, taken] = p.fails;
  const start = playUci(p.fen, p.moves[0]!)!.fenAfter;
  const { san, fenAfter } = playUci(start, fork)!;
  if (failingIdea(p) === 'free-piece') {
    const reply = playUci(fenAfter, taken)!.san;
    const lost = reply.endsWith('#') ? 'is checkmate' : `takes ${SIDE_NAMES[turnOf(start)]}’s ${named(pieceOn(fenAfter, taken.slice(2, 4)))}`;
    return `Not a free piece: ${san} takes the ${named(pieceOn(start, fork.slice(2, 4)))}, but ${reply} ${lost}.`;
  }
  // The two that matter most: a third makes the sentence too long for a phone.
  const targets = forkedFrom(fenAfter, fork.slice(2, 4)).slice(0, 2);
  return `A knight fork that fails: ${san} attacks ${SIDE_NAMES[turnOf(fenAfter)]}’s ${list(targets.map(named))} at once, but ${playUci(fenAfter, taken)!.san} takes the knight.`;
}
