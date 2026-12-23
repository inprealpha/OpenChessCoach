// What the app says itself about a Lesson move that isn't the Lesson's: from the searches that graded
// it and a few of one line each, in the browser, with no Coach call.
import type { GradedMove } from '@chess-coach/shared/analysis';
import type { PlayedMove } from '@chess-coach/shared/chess';
import { isSoundGrade, negateScore } from '@chess-coach/shared/grader';
import { whyFails } from '@chess-coach/shared/second-chance-why';
import { analyse } from './engine/engine.svelte.ts';
import { afterOtherMove } from './lesson-clue.ts';

export async function sayOfOtherMove(g: GradedMove, previous?: PlayedMove): Promise<string> {
  const best = g.candidates[0];
  const pv = g.candidates.find((c) => c.uci === g.uci)?.pv.slice(1) ?? (await analyse(g.fenAfter).catch(() => undefined))?.lines[0]?.pv ?? [];
  const further = best && pv.length && !isSoundGrade(g.grade)
    ? await whyFails((fen, multiPv) => analyse(fen, undefined, multiPv), g.fenBefore, g.uci, { pv, score: negateScore(g.playedScore) }, best).catch(() => ({}))
    : {};
  return afterOtherMove(g, pv, further, previous);
}
