// The answer to a move tried in a second chance. The desktop works it out from its database, and a
// device away from the desktop from the copy it keeps, so both say the same (ADR 0016).
import { gradeFromAnalyses, type GradedMove } from './analysis.ts';
import { outcomeOf } from './chess.ts';
import { lineOutcome, readLine, worthSaying } from './coach/explain.ts';
import type { Analysis } from './engine.ts';
import { isSoundGrade } from './grader.ts';
import { betterOptions } from './key-moments.ts';
import type { SecondChanceAnswer } from './protocol.ts';
import { daysUntil, isFirst, schedule, type Try } from './second-chance.ts';

/** The Player's own mistake as the desktop's Engine graded it, with its line after the move. */
export interface KnownMistake extends GradedMove {
  replies: string[];
}

/** A move tried, and the Engine's line after it. */
export interface TriedMove {
  move: GradedMove;
  replies: string[];
}

/** The same position can hold two different mistakes, from two games: the one the Player repeats, else the newest. */
export function mistakeFor<T extends KnownMistake>(mistakes: readonly T[], uci: string | null): T {
  return mistakes.find((m) => m.uci === uci) ?? mistakes[0]!;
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
  if (outcome.gain <= 0 || !worthSaying(outcome, m.fenBefore, best.score)) return null;
  return outcome.mate ? 'mate' : 'material';
}

/** Without the candidates, which would give the answer away. */
const bare = (m: GradedMove): GradedMove => {
  const { ply, side, uci, san, fenBefore, fenAfter, grade, winLoss, playedScore } = m;
  return { ply, side, uci, san, fenBefore, fenAfter, grade, winLoss, playedScore, candidates: [] };
};

/**
 * What the Player is told after a try at `at` (null: they asked to be shown), and the try to log.
 * `tries` are the earlier ones, oldest first; `explained` is what the Coach wrote in the game's Review.
 */
export function answerTo(mistake: KnownMistake, tried: TriedMove | null, tries: readonly Try[], at: number, explained?: string): { answer: SecondChanceAnswer; logged: Try } {
  const sound = !!tried && isSoundGrade(tried.move.grade);
  const logged: Try = { at, first: isFirst(tries, at), sound, shown: !tried };
  const plan = schedule([...tries, logged]);
  return {
    logged,
    answer: {
      move: tried && bare(tried.move),
      replies: tried?.replies ?? [],
      sound,
      repeated: tried?.move.uci === mistake.uci,
      chance: chanceIn(mistake),
      solution: sound || !tried
        ? {
            game: { move: bare(mistake), replies: mistake.replies },
            ...(explained ? { explained } : {}),
            best: mistake.candidates[0]!.pv,
            bestScore: mistake.candidates[0]!.score,
            alsoSound: betterOptions(mistake).slice(1).map((o) => o.uci),
            fixed: plan.fixed,
            backIn: plan.due === null ? null : daysUntil(plan.due, at),
          }
        : null,
    },
  };
}
