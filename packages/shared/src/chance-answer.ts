// The answer to a move tried in a second chance. The desktop works it out from its database, and a
// device away from the desktop from the copy it keeps, so both say the same (ADR 0016).
import { gradeFromAnalyses, type GradedMove } from './analysis.ts';
import { outcomeOf } from './chess.ts';
import { lineOutcome, readLine, worthSaying } from './coach/explain.ts';
import type { Analysis } from './engine.ts';
import { isSoundGrade, negateScore } from './grader.ts';
import { betterOptions } from './key-moments.ts';
import type { SecondChanceAnswer } from './protocol.ts';
import { daysUntil, isFirst, schedule, type Try } from './second-chance.ts';
import { whyFails, whyWorks, winsLater, type Analyse, type LinePoint, type SoundPoint } from './second-chance-why.ts';

/** The Player's own mistake as the desktop's Engine graded it, with its line after the move. */
export interface KnownMistake extends GradedMove {
  replies: string[];
  /** Only for a sound move, played where many at the Player's rating go wrong (ADR 0018). */
  held?: Held;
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
}

/** The same position can hold two different mistakes, from two games: the one the Player repeats, else the newest. */
export function mistakeFor<T extends KnownMistake>(mistakes: readonly T[], uci: string | null): T {
  return mistakes.find((m) => m.uci === uci && !m.held) ?? mistakes[0]!;
}

/** The position's analysis, as the desktop's Engine left it with the mistake. */
const before = (m: KnownMistake): Analysis => ({ fen: m.fenBefore, depth: 0, lines: m.candidates.map(({ score, pv }) => ({ score, pv, depth: 0 })) });

/**
 * A move the desktop's Engine has already looked at: the game's own, or one of its candidates, whose
 * score is what its Move Grade comes from. Null for any other, which needs a search after it.
 */
export function alreadyGraded(mistake: KnownMistake, uci: string): TriedMove | null {
  if (uci === mistake.uci) return { move: mistake, replies: mistake.replies };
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

/** What the best move in the position wins, by the Engine's line. */
function chanceIn(m: GradedMove): SecondChanceAnswer['chance'] {
  const best = m.candidates[0]!;
  const outcome = lineOutcome(m.side, readLine(m.fenBefore, best.pv), best.score);
  if (outcome.gain <= 0 || !worthSaying(outcome, m.fenBefore, best.score)) return winsLater(m.fenBefore, best) ? 'material' : null;
  return outcome.mate ? 'mate' : 'material';
}

/** Without the candidates, which would give the answer away. */
const bare = (m: GradedMove): GradedMove => {
  const { ply, side, uci, san, fenBefore, fenAfter, grade, winLoss, playedScore } = m;
  return { ply, side, uci, san, fenBefore, fenAfter, grade, winLoss, playedScore, candidates: [] };
};

/** The reasons beyond the first moves of each line: see `SecondChanceAnswer`. */
export interface Reasons {
  further: SoundPoint;
  /** Why the game's move fails or, where it was sound, why the trap does. */
  game: LinePoint;
  best: SoundPoint;
}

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
  return { further, game: await fails(mistake.held?.trap ?? { move: mistake, replies: mistake.replies }), best: await whyWorks(analyse, fenBefore, best) };
}

/**
 * What the Player is told after a try at `at` (null: they asked to be shown), and the try to log.
 * `tries` are the earlier ones, oldest first; `explained` is what the Coach wrote in the game's Review.
 */
export function answerTo(mistake: KnownMistake, tried: TriedMove | null, tries: readonly Try[], at: number, why: Reasons, explained?: string): { answer: SecondChanceAnswer; logged: Try } {
  const sound = !!tried && isSoundGrade(tried.move.grade);
  const logged: Try = { at, first: isFirst(tries, at), sound, shown: !tried };
  const { held } = mistake;
  const plan = schedule([...tries, logged], !!held);
  return {
    logged,
    answer: {
      move: tried && bare(tried.move),
      replies: tried?.replies ?? [],
      sound,
      repeated: tried?.move.uci === mistake.uci,
      chance: chanceIn(mistake),
      further: why.further,
      solution: sound || !tried
        ? {
            game: { move: bare(mistake), replies: mistake.replies, further: held ? {} : why.game },
            ...(held ? { held: { danger: held.danger, trap: { ...held.trap, further: why.game } } } : {}),
            ...(explained ? { explained } : {}),
            best: mistake.candidates[0]!.pv,
            bestScore: mistake.candidates[0]!.score,
            bestFurther: why.best,
            alsoSound: betterOptions(mistake).slice(1).map((o) => o.uci),
            fixed: plan.fixed,
            backIn: plan.due === null ? null : daysUntil(plan.due, at),
          }
        : null,
    },
  };
}
