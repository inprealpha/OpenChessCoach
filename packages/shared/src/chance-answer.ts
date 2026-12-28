// The answer to a move tried in a second chance. The desktop works it out from its database, and a
// device away from the desktop from the copy it keeps, so both say the same.
import { gradeFromAnalyses, type GradedMove } from './analysis.ts';
import { legalMoves, outcomeOf, playLine, playUci } from './chess.ts';
import { loosePieces, readLine, VALUE, type LoosePiece } from './coach/explain.ts';
import type { Analysis } from './engine.ts';
import { isBadGrade, isSoundGrade, negateScore, standing, winningChances } from './grader.ts';
import { soundOptions } from './key-moments.ts';
import { goesAnyway } from './material-down.ts';
import type { FailedAnswer, LoggedTry, SecondChanceAnswer } from './protocol.ts';
import { failedBefore, isFirst, schedule, worksIn, type Try } from './second-chance.ts';
import { chanceIn, movePoints, pawnIn, whyFails, whyWorks, type Analyse, type LinePoint, type SoundPoint } from './second-chance-why.ts';

/** The Player's own mistake as the desktop's Engine graded it, with its line after the move. */
export interface KnownMistake extends GradedMove {
  replies: string[];
  /** Only for a sound move, played where many at the Player's rating go wrong. */
  held?: Held;
  /** From other people's games, for players of about this rating: the move is the best one, and `held` the trap when there is one. */
  level?: number;
  /** The Player's move in this Lesson, not in a game. */
  lesson?: string;
}

export interface Held {
  /** How often a player of the Player's rating makes a Mistake or Blunder here, by Maia-3 and the Engine. */
  danger: number;
  /** The wrong move they make most often. */
  trap: TriedMove;
}

/** A move tried, and the Engine's line after it. */
export interface TriedMove {
  move: GradedMove;
  replies: string[];
  /** What the Player played as the opponent's best answer to it. */
  expected?: SecondChanceAnswer['expected'];
}

/** The same position can hold two different mistakes, from two games: the one the Player repeats, else the newest. */
export function mistakeFor<T extends KnownMistake>(mistakes: readonly T[], uci: string | null): T {
  return mistakes.find((m) => m.uci === uci && !m.held) ?? mistakes[0]!;
}

/** The position's analysis, as the desktop's Engine left it with the mistake. */
const before = (m: KnownMistake): Analysis => ({ fen: m.fenBefore, depth: 0, lines: m.candidates.map(({ score, pv }) => ({ score, pv, depth: 0 })) });

/**
 * A move the desktop's Engine has already looked at: the game's own, the trap, or one of its candidates, whose
 * score is what its Move Grade comes from. Null for any other, which needs a search after it.
 */
export function alreadyGraded(mistake: KnownMistake, uci: string): TriedMove | null {
  if (uci === mistake.uci) return { move: mistake, replies: mistake.replies };
  if (uci === mistake.held?.trap.move.uci) return mistake.held.trap;
  const candidate = mistake.candidates.find((c) => c.uci === uci);
  if (!candidate) return null;
  const move = gradeFromAnalyses(mistake.ply, uci, before(mistake), undefined);
  const replies = candidate.pv.slice(1);
  // Without a line there is no reply to show.
  return replies.length || outcomeOf(move.fenAfter) ? { move, replies } : null;
}

/** Any other move, from an analysis of the position after it. */
export function gradeTried(mistake: KnownMistake, uci: string, after: Analysis): TriedMove {
  return { move: gradeFromAnalyses(mistake.ply, uci, before(mistake), after), replies: after.lines[0]?.pv ?? [] };
}

/**
 * The Player's own answer for the opponent, graded as a move of the opponent's: the Engine's choice among
 * equals is no reason to say no. Where their move works and this answer to it fails, what beats the answer
 * comes with it: often that is what their move achieved.
 */
export async function expecting(analyse: Analyse, { move, replies }: { move: Pick<GradedMove, 'ply' | 'fenAfter'> & Partial<Pick<GradedMove, 'grade'>>; replies: readonly string[] }, uci: string): Promise<TriedMove['expected']> {
  const played = playUci(move.fenAfter, uci);
  if (!played) return undefined;
  const { san, fenAfter } = played;
  const best = replies[0] && playUci(move.fenAfter, replies[0])?.san === san;
  if (best) return { uci: played.uci, san, grade: 'Best' };
  const before = await analyse(move.fenAfter);
  // A move the Engine lists there already has its score.
  const listed = before.lines.find((l) => l.pv[0] === played.uci);
  const after = outcomeOf(fenAfter) || listed ? undefined : await analyse(fenAfter);
  const graded = gradeFromAnalyses(move.ply + 1, uci, before, after);
  const expected = { uci: played.uci, san, grade: graded.grade };
  if (!move.grade || !isSoundGrade(move.grade) || !isBadGrade(graded.grade)) return expected;
  const against = after?.lines[0]?.pv ?? listed?.pv.slice(1) ?? [];
  const further = await whyFails(analyse, move.fenAfter, played.uci, { pv: against, score: negateScore(graded.playedScore) }, before.lines[0]!);
  return { ...expected, fails: { move: bare(graded), replies: against, further } };
}

/** What looks like at least this much, in pawns, to be won is a piece that a Player sees hanging. */
const LOOKS_WON = 2;

/**
 * The opponent's capture that comes to mind when one sees the best move, though it is a Mistake or Blunder: it
 * seems to win a piece. With what beats it; undefined where no capture looks that good, or it is one.
 */
export async function looksFree(analyse: Analyse, m: GradedMove): Promise<FailedAnswer | undefined> {
  const best = m.candidates[0];
  const [move] = best ? readLine(m.fenBefore, best.pv) : [];
  if (!best || !move || outcomeOf(move.fenAfter)) return undefined;
  const wins = ({ piece, attacker, defended }: LoosePiece) => VALUE[piece.role] - (defended ? VALUE[attacker.role] : 0) - (piece.square === move.to && move.captured ? VALUE[move.captured] : 0);
  const [free] = loosePieces(move.fenAfter).filter((l) => l.piece.side === m.side && l.piece.role !== 'pawn' && wins(l) >= LOOKS_WON).sort((a, b) => wins(b) - wins(a));
  if (!free) return undefined;
  const take = legalMoves(move.fenAfter).find((uci) => uci.startsWith(`${free.attacker.square}${free.piece.square}`));
  return take === undefined ? undefined : (await expecting(analyse, { move: { ply: m.ply, fenAfter: move.fenAfter, grade: 'Best' }, replies: best.pv.slice(1) }, take))?.fails;
}

/** Without the candidates, which would give the answer away. */
const bare = (m: GradedMove): GradedMove => {
  const { ply, side, uci, san, fenBefore, fenAfter, grade, winLoss, playedScore, repeats } = m;
  return { ply, side, uci, san, fenBefore, fenAfter, grade, winLoss, playedScore, candidates: [], ...(repeats ? { repeats } : {}) };
};

/**
 * How many of the replies come before the Player's next move is one that works in the position itself: a
 * chance they missed is often still there a move later, now and then for a piece that comes from elsewhere.
 */
function beforeAnswer(mistake: KnownMistake, { move, replies }: TriedMove): number | undefined {
  const works = worksIn(mistake);
  const at = playLine(move.fenAfter, replies).findIndex((p, i) => i % 2 === 1 && works(p));
  return at < 0 ? undefined : at;
}

/** The reasons beyond the first moves of each line: see `SecondChanceAnswer`. */
export interface Reasons {
  further: SoundPoint;
  /** Why the game's move fails or, where it was sound, why the trap does. */
  game: LinePoint;
  best: SoundPoint;
}

/** Other moves that work, named once a position is over. */
const ALSO_NAMED = 2;

export const NO_REASONS: Reasons = { further: {}, game: {}, best: {} };

/** Finds the reasons with a few one-line searches; those of the solution only once the position is over. */
export async function reasonsFor(analyse: Analyse, mistake: KnownMistake, tried: TriedMove | null): Promise<Reasons> {
  const { fenBefore } = mistake;
  const best = mistake.candidates[0]!;
  const fails = ({ move, replies }: TriedMove) => whyFails(analyse, fenBefore, move.uci, { pv: replies, score: negateScore(move.playedScore) }, best);
  const works = ({ move, replies }: TriedMove) => whyWorks(analyse, fenBefore, { pv: [move.uci, ...replies], score: move.playedScore });
  const sound = !!tried && isSoundGrade(tried.move.grade);
  const further = !tried ? {} : await (sound ? works : fails)(tried);
  if (tried && !sound) return { ...NO_REASONS, further };
  // Where the Player's move was sound, the one to explain is the one that goes wrong for others.
  const wrong = mistake.held?.trap ?? { move: mistake, replies: mistake.replies };
  // Nothing goes wrong here for others.
  if (wrong.move.uci === best.uci) return { ...NO_REASONS, further, best: await whyWorks(analyse, fenBefore, best) };
  const { game, best: solution } = await movePoints(analyse, { ...wrong.move, candidates: mistake.candidates }, wrong.replies);
  return { further, game, best: solution };
}

/**
 * What the Player is told after a try at `at` (null: they asked to be shown), and the try to log.
 * `tries` are the earlier ones, oldest first; `explained` is what the Coach wrote in the game's Review.
 */
export function answerTo(mistake: KnownMistake, tried: TriedMove | null, tries: readonly LoggedTry[], at: number, why: Reasons, explained?: string): { answer: SecondChanceAnswer; logged: Try } {
  const sound = !!tried && isSoundGrade(tried.move.grade);
  const logged: Try = { at, first: isFirst(tries, at), sound, shown: !tried };
  const { held } = mistake;
  const plan = schedule([...tries, logged], !!held || !!mistake.lesson);
  const chance = chanceIn(mistake);
  const failed = tried && !sound ? failedBefore(tries, tried.move.uci, at) : undefined;
  const open = tried && !sound ? beforeAnswer(mistake, tried) : undefined;
  const anyway = tried && !sound ? goesAnyway(mistake.side, mistake.fenBefore, [tried.move.uci, ...tried.replies], mistake.candidates[0]!.pv) : undefined;
  // A threat that comes later in the line is told with every move before it, the answer included.
  const told = open !== undefined && (why.further.threat?.at ?? 0) > open;
  return {
    logged,
    answer: {
      move: tried && bare(tried.move),
      replies: tried?.replies ?? [],
      ...(open === undefined ? {} : { open }),
      sound,
      repeated: mistake.level === undefined && tried?.move.uci === mistake.uci,
      ...(failed ? { before: failed } : {}),
      ...(tried?.expected ? { expected: tried.expected } : {}),
      chance,
      ...(tried && !sound && !chance && pawnIn(mistake) ? { pawn: true as const } : {}),
      ...(anyway ? { goesAnyway: anyway } : {}),
      further: told ? { ...why.further, threat: undefined } : why.further,
      solution: sound || !tried
        ? {
            game: { move: bare(mistake), replies: mistake.replies, further: held ? {} : why.game },
            ...(held ? { held: { danger: held.danger, trap: { ...held.trap, further: why.game } } } : {}),
            ...(explained ? { explained } : {}),
            best: mistake.candidates[0]!.pv,
            bestScore: mistake.candidates[0]!.score,
            bestFurther: why.best,
            // Where all is lost, a move that gives up another piece costs hardly any chances: that isn't "fine".
            alsoSound: standing(winningChances(mistake.candidates[0]!.score)) === 'losing' ? [] : soundOptions(mistake).map((o) => o.uci).filter((uci) => uci !== mistake.candidates[0]!.uci && uci !== tried?.move.uci).slice(0, ALSO_NAMED),
            // Other people's are asked once.
            done: plan.done || mistake.level !== undefined,
          }
        : null,
    },
  };
}
