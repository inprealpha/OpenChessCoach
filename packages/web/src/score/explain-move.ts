// What a Review says about a move that wasn't sound, with no Coach call: why it fails, and what the
// better move does.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
import { isSoundGrade, winningChances } from '@chess-coach/shared/grader';
import type { AnsweredMove, SecondChanceAnswer } from '@chess-coach/shared/protocol';
import { pawnIn, repliesTo, savedPoints, type LinePoint, type MovePoints } from '@chess-coach/shared/second-chance-why';
import { whyTryFails } from '../lib/wrong-try.ts';
import { chanceMissed, LONGEST_MATE, whyRight, whyWrong, type Reasons } from './reasons.ts';

const IN_THE_LINE = 'In the Engine’s line, ';

/** A move of a Review that wasn't sound, explained with no Coach call. */
export interface Explained {
  /** Why it fails; empty when nothing true can be said about it (docs/research/reasons-or-nothing.md). */
  fails: string;
  /** What the better move does; empty when the board shows nothing worth saying. */
  works: string;
}

/**
 * Why the move at `ply` (1-based) of a graded game fails, and what the best move does. `points` are the
 * desktop's searches; without them, what the saved lines show. Undefined for a sound move.
 */
export function explainMove(moves: readonly GradedMove[], ply: number, points?: MovePoints): Explained | undefined {
  const m = moves[ply - 1];
  const best = m?.candidates[0];
  if (!m || !best || best.uci === m.uci || isSoundGrade(m.grade)) return undefined;
  const replies = points?.replies ?? repliesTo(moves, ply);
  const { game, best: sound } = points ?? savedPoints(m, replies);
  const chance = chanceMissed(m);
  const { why: fails, now } = whyItFails(m, replies, chance, game, 'named');
  if (fails.length && fails[0] === longMate(m, replies)) return { fails: fails[0]!, works: '' };
  // The grade and the chances stand beside it: only what is missing on the board is new.
  const why = fails.length && / down\b/.test(now) ? [...fails, now] : fails;
  const does = whyRight(m.fenBefore, best.uci, best.pv.slice(1), best.score, sound, { uci: m.uci, replies }).why;
  return { fails: why.join(' '), works: notTwice(m, replies, why, does).join(' ') };
}

/** Why the wrong move most players make fails; empty where nothing shows it, and then the Review doesn't bring it up. */
export function whyTrapFails({ move, replies }: AnsweredMove, further: LinePoint): string {
  return whyItFails(move, replies, chanceMissed(move), further, 'named').why.join(' ');
}

/**
 * Why a Mistake or a Blunder fails, once the better move is out. A long mate comes first, unless material
 * goes as well. Where `whyWrong` has nothing, or only "In the Engine's line …", in the words of a wrong
 * try: what the reply takes, or the pawn that goes.
 */
export function whyItFails(m: GradedMove, replies: readonly string[], chance: SecondChanceAnswer['chance'], further: LinePoint, answer: 'hidden' | 'named' | 'shown', pawn = pawnIn(m)): Reasons {
  const said = whyWrong(m, replies, chance, further, answer);
  const mate = longMate(m, replies);
  if (mate && !saysMore(m, said.why)) return { ...said, why: [mate] };
  if (said.why.some((s) => !s.startsWith(IN_THE_LINE))) return said;
  const tried = whyTryFails(m, { replies: [...replies], chance, ...(!chance && pawn ? { pawn: true as const } : {}), further });
  const down = / down\b/.test(tried.now);
  const cost = tried.cost && !tried.why.includes(tried.cost) ? [tried.cost] : [];
  // A chance missed has been said better above.
  if (chance && tried.why[0]?.startsWith(`${m.san} misses `)) return said;
  // A trade without a cost and what was gone already say nothing about a mistake.
  if (!tried.why.length || (!cost.length && !down && tried.why.some((s) => / takes back\.$|^After the trade, /.test(s)))) return said;
  return { ...tried, why: [...tried.why, ...cost], now: cost.length && down ? said.now : tried.now };
}

/** Whether `why` says more than that a long mate was missed or allowed: material that goes, or anything at all where the missed mate left the Player worse off as well. */
function saysMore(m: GradedMove, why: readonly string[]): boolean {
  const seen = why.filter((s) => !s.startsWith(IN_THE_LINE));
  const holds = m.playedScore.mate !== undefined || winningChances(m.playedScore) > -0.18;
  return holds ? seen.some((s) => / loses |^\S+ misses /.test(s)) : seen.length > 0;
}

/** A mate too long to follow (`LONGEST_MATE`), missed or allowed: that it is there is the point, and its first move is all there is to say. */
function longMate(m: GradedMove, replies: readonly string[]): string | undefined {
  const best = m.candidates[0];
  const [missed, allowed] = [best?.score.mate ?? 0, m.playedScore.mate ?? 0];
  if (missed > LONGEST_MATE && allowed <= 0) return `${m.san} misses a forced checkmate that starts with ${best!.san}.`;
  const reply = replies[0] && playUci(m.fenAfter, replies[0]);
  return reply && allowed < -LONGEST_MATE && missed >= 0 ? `${m.san} allows a forced checkmate that starts with ${reply.san}.` : undefined;
}

/** What the better move `does`, without what `why` the move fails has said already. */
function notTwice(m: GradedMove, replies: readonly string[], why: readonly string[], does: readonly string[]): readonly string[] {
  if (!why.length) return does;
  // "Nd2 misses Qb3, which wins a bishop": what is left is how.
  if (why.length === 1 && why[0]!.startsWith(`${m.san} misses `)) return does.filter((s) => !tellsTheGain(s, m.side));
  // "Black loses a rook": stopping the reply is enough, what it would win is known.
  const reply = replies[0] && playUci(m.fenAfter, replies[0])?.san;
  return does.map((s) => {
    const [start, would] = s.split(`threat of ${reply}, which would`);
    return would === undefined ? s : `${start}threat of ${reply}.`;
  });
}

/** Whether a sentence of `whyRight` says only what `side` wins: by a piece taken, a line's outcome or mate. */
function tellsTheGain(words: string, side: Side): boolean {
  return words.startsWith(IN_THE_LINE) || words.startsWith(`${SIDE_NAMES[side]} `) || words.endsWith(' is checkmate.') || /^\S+ takes [^,]* on [a-h][1-8](, and nothing can take back)?\.$/.test(words);
}
