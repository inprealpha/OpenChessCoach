// How much the app says is lost or won at one of other people's positions, and whether a deep line bears it out.
// No search is made here, so a test can ask it of every position that ships.
import { INITIAL_FEN, playLine, playUci, SIDE_NAMES, turnOf } from '@chess-coach/shared/chess';
import { alreadyGraded } from '@chess-coach/shared/chance-answer';
import { readLine, VALUE } from '@chess-coach/shared/coach/explain';
import { isSoundGrade } from '@chess-coach/shared/grader';
import { goneSince, quiet } from '@chess-coach/shared/material-down';
import { losesSomething } from '@chess-coach/shared/second-chance';
import { savedPoints, winsPawn } from '@chess-coach/shared/second-chance-why';
import { NewPositions, type NewPosition } from '../packages/backend/src/new-positions.ts';
import { whatItLoses } from '../packages/web/src/lib/what-it-loses.ts';
import { whyTryFails } from '../packages/web/src/lib/wrong-try.ts';
import { whyItFails } from '../packages/web/src/score/explain-move.ts';
import { whyRight } from '../packages/web/src/score/reasons.ts';

/** The best lines after a move, by the position and the move: one search, and a deeper one where that one doubts what is said. */
export type DeepLines = Record<string, string[]>;

export interface Said { key: string; fen: string; uci: string; text: string; /** By how many pawns' worth, below 0 for a gain. */ by: number }

const COUNT = { a: 1, the: 1, two: 2, three: 3, four: 4, five: 5 } as const;
const PIECE = '(?:a|the|two|three|four|five) (?:queen|rook|bishop|knight|pawn)s?(?: on [a-h][1-8])?';
const PIECES = `${PIECE}(?:(?:, | and )${PIECE})*`;
const AMOUNT = new RegExp(`(\\S+) (loses|has lost|wins) (${PIECES})(?: for (${PIECES}))?`, 'g');
const worth = (words = '') => [...words.matchAll(/\b(a|the|two|three|four|five) (queen|rook|bishop|knight|pawn)/g)].reduce((n, [, count, role]) => n + COUNT[count as keyof typeof COUNT] * VALUE[role as keyof typeof VALUE], 0);

/** Every amount the app names of a move that it has a line for: the usual mistake, the three to judge, the best one and others that work. */
export function amountsSaid(p: NewPosition): Said[] {
  const other = new NewPositions([p]).get(p.position);
  if (!other) return [];
  const { known, three } = other;
  const fen = playLine(INITIAL_FEN, p.game.split(' ')).at(-1)!.fenAfter;
  const name = SIDE_NAMES[turnOf(fen)];
  const out: Said[] = [];
  const add = (uci: string, san: string, text: string) => {
    for (const [words, who, verb, what, back] of text.matchAll(AMOUNT)) {
      // "threatening Bxd1, which wins a rook" is about another move.
      if (who !== name && !(who === san && verb === 'wins')) continue;
      out.push({ key: `${p.position} ${uci}`, fen, uci, text: words, by: (worth(what) - worth(back)) * (verb === 'wins' ? -1 : 1) });
    }
  };
  const trap = known.held?.trap;
  const best = known.candidates[0]!;
  const against = trap && { uci: trap.move.uci, replies: trap.replies };
  for (const m of (three ?? []).filter(losesSomething)) add(m.move.uci, m.move.san, whatItLoses(m));
  if (trap) {
    const { game } = savedPoints({ ...trap.move, candidates: known.candidates }, trap.replies);
    add(trap.move.uci, trap.move.san, whyItFails(trap.move, trap.replies, null, game, 'hidden', winsPawn(fen, best.pv, best.score) >= 0)?.why.join(' ') ?? '');
    add(trap.move.uci, trap.move.san, whyTryFails(trap.move, { replies: trap.replies, chance: null, further: game }).why.join(' '));
  }
  for (const c of known.candidates) {
    const tried = alreadyGraded(known, c.uci);
    if (!tried || !isSoundGrade(tried.move.grade)) continue;
    const further = c === best ? savedPoints(known, known.replies).best : {};
    add(c.uci, c.san, whyRight(fen, c.uci, tried.replies, tried.move.playedScore, further, against).why.join(' '));
  }
  return out;
}

/** The moments that are looked at: the first is often in the middle of what a move costs. */
const MOMENTS = 4;

/**
 * Whether more is said than what is gone, or won, at any of the first quiet moments of each line. Less is
 * no fault: "Black loses a bishop." is what goes first, and stays true when a rook follows.
 */
export function tooMuch({ fen, uci, by }: Said, lines: readonly string[]): boolean {
  const { fenAfter } = playUci(fen, uci)!;
  const side = turnOf(fen);
  return lines.every((line) => {
    // Nobody knows what follows the last move.
    const plies = readLine(fenAfter, line.split(' '));
    const still = quiet(plies).filter((m) => m !== plies.at(-1) && !m.san.endsWith('+')).slice(0, MOMENTS);
    const gone = still.map((m) => goneSince(side, fen, m.fenAfter).by * Math.sign(by));
    return gone.length > 0 && Math.max(...gone) < Math.abs(by);
  });
}
