// What the app says itself about a Lesson move that isn't the Lesson's: from the searches that graded
// it and a few of one line each, in the browser, with no Coach call.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playLine, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { isSoundGrade, negateScore } from '@chess-coach/shared/grader';
import { whyFails, type LinePoint } from '@chess-coach/shared/second-chance-why';
import { analyse } from './engine/engine.svelte.ts';
import { afterOtherMove, missedWords } from './lesson-clue.ts';

/** The Engine's line after a graded move, from its own reply on. */
const lineAfter = async (g: GradedMove): Promise<string[]> =>
  g.candidates.find((c) => c.uci === g.uci)?.pv.slice(1) ?? (await analyse(g.fenAfter).catch(() => undefined))?.lines[0]?.pv ?? [];

/** What is true and known at once about a move that fails, for while its reason is still coming. */
export async function firstWords(g: GradedMove): Promise<string> {
  const reply = playLine(g.fenAfter, await lineAfter(g))[0];
  return [missedWords(g), reply && `${SIDE_NAMES[turnOf(g.fenAfter)]}’s best reply is ${reply.san}.`].filter(Boolean).join(' ');
}

/** The Engine's line after a graded move, and what a few more searches find in it where the move is a poor one. */
export async function whatFollows(g: GradedMove): Promise<{ pv: string[]; further: LinePoint }> {
  const best = g.candidates[0];
  const pv = await lineAfter(g);
  const further = best && pv.length && !isSoundGrade(g.grade)
    ? await whyFails((fen, multiPv) => analyse(fen, undefined, multiPv), g.fenBefore, g.uci, { pv, score: negateScore(g.playedScore) }, best).catch(() => ({}))
    : {};
  return { pv, further };
}

export async function sayOfOtherMove(g: GradedMove, previous?: PlayedMove): Promise<string> {
  const { pv, further } = await whatFollows(g);
  return afterOtherMove(g, pv, further, previous);
}
