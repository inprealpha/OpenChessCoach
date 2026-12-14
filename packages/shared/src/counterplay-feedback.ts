// Compare the user's two branches after grading. The same capture can remain
// possible after a good repair, or the same piece can be taken on a new square.
import { between } from 'chessops/attacks';
import { parseSquare } from 'chessops/util';
import { isCheck, legalMoves, piecesOf, playUci } from './chess.ts';
import { readLine, type LinePly } from './coach/explain.ts';
import { attempt, type Counterplay } from './counterplay.ts';
import { allowsRecapture, tradeContrast } from './counterplay-contrast.ts';
import { captures, gain, swing } from './counterplay-review.ts';
import { advance, cancelled, CHECK_NODES, REPAIR_MARGIN, searches, type CounterplaySource, type Position } from './counterplay-search.ts';
import { gradeMove, isSoundGrade } from './grader.ts';

export interface CounterplayFeedback {
  caption: string;
  /** The same piece after Q + plan and Q + repair. For mate, the player's king. */
  planSquare: string;
  repairSquare: string;
  /** Zero to two UCI plies starting immediately after Q + repair. */
  continuation: string[];
}

type Squares = Pick<CounterplayFeedback, 'planSquare' | 'repairSquare'>;
type Pending = Squares & { repair: string; take: LinePly; after: Position };

/** The Engine rejected the setup and supplied a counter. If the two pieces
 * can take each other, compare with a defended attack on that same piece.
 * Test legal recaptures on both boards, including pins and checks. */
export function pawnAttackContrast(card: Counterplay, first: string, reply: string, counter: string) {
  function attack(push: string, take: string) {
    const [pawn, plan, hit] = readLine(card.fen, [push, card.plan, take]);
    if (!pawn || pawn.role !== 'pawn' || pawn.captured || pawn.promotion ||
        !plan || plan.captured || !hit || hit.from !== pawn.to || hit.promotion ||
        !hit.captured || hit.captured === 'pawn' || hit.to === plan.to) return;
    const [answer] = readLine(pawn.fenAfter, [hit.to + pawn.to]);
    if (!answer || answer.role !== hit.captured || answer.captured !== 'pawn') return;
    return { hit, answer, guards: captures(answer.fenAfter, pawn.to) };
  }

  const tried = attack(first, reply);
  if (!tried || tried.answer.uci !== counter || tried.guards.length) return;
  const other = attack(card.stop, card.reply);
  if (!other || other.hit.to !== tried.hit.to || !other.guards.length) return;
  return { piece: tried.answer.role, guard: other.guards[0]!.role, from: other.guards[0]!.from };
}

// Map a piece back through the plan and forward through the repair. Castling
// moves two pieces, and a position can have several rooks of the same color.
function track(move: LinePly, square: string, reverse: boolean): string {
  if (square === (reverse ? move.to : move.from)) return reverse ? move.from : move.to;
  if (move.san.startsWith('O-O')) {
    const long = move.to[0] === 'c';
    const from = (long ? 'a' : 'h') + move.from[1];
    const to = (long ? 'd' : 'f') + move.from[1];
    if (square === (reverse ? to : from)) return reverse ? from : to;
  }
  return square;
}

function mate(fen: string) {
  return legalMoves(fen).find(u => playUci(fen, u)?.san.endsWith('#'));
}

function compare(card: Counterplay, q: string, r: string, y: string): CounterplayFeedback | Pending | undefined {
  const line = attempt(card, q);
  if ('status' in line || y === card.plan) return;
  const result = advance(line.plan, r);
  const fixed = advance(line.first, y);
  if (!result || !fixed || fixed.end) return;
  const plan = readLine(line.first.fen, [card.plan])[0]!;
  const hit = readLine(line.plan.fen, [r])[0]!;
  const repair = readLine(line.first.fen, [y])[0]!;
  if (result.end?.reason === 'checkmate') {
    if (mate(fixed.fen)) return;
    const king = (fen: string) => piecesOf(fen).find(p => p.color === card.side && p.role === 'king')!.square;
    return {
      caption: `${repair.san} leaves no mate in one.`, planSquare: king(line.plan.fen), repairSquare: king(fixed.fen), continuation: [],
    };
  }
  // An engine-approved proof need not have a short material explanation.
  if (result.end || !hit.captured || hit.captured === 'pawn' || hit.promotion || plan.promotion || repair.promotion) return;
  const role = hit.captured;
  const planSquare = hit.to;
  const origin = track(plan, planSquare, true);
  const repairSquare = track(repair, origin, false);
  const present = (fen: string, at: string) => piecesOf(fen).some(p => p.square === at && p.color === card.side && p.role === role);
  if (!present(line.first.fen, origin) || !present(fixed.fen, repairSquare)) return;
  if (swing(plan, hit) < 2) {
    if (plan.captured || origin !== planSquare || origin !== repairSquare || repair.san.startsWith('O-O')) return;
    return tradeContrast(line.plan, result, fixed, hit, repair);
  }
  const show = (caption: string, ...continuation: string[]): CounterplayFeedback => ({ caption, planSquare, repairSquare, continuation });
  const tries = captures(fixed.fen, repairSquare);
  if (!tries.length) {
    if (isCheck(fixed.fen)) return show(`${repair.san} gives check. Your ${role} on ${repairSquare} cannot be taken this turn.`);
    if (repair.capturedAt === hit.from) return show(`${repair.san} takes the ${hit.role} that captured your ${role} in the first line.`);
    if (planSquare === repairSquare && track(repair, plan.from, false) === plan.from &&
        between(parseSquare(hit.from)!, parseSquare(hit.to)!).has(parseSquare(plan.from)!)) {
      return show(`${repair.san} leaves your ${plan.role} on ${plan.from}, blocking the ${hit.role} on ${hit.from} from reaching ${repairSquare}.`);
    }
    if (repairSquare === origin) return show(`${repair.san} leaves your ${role} on ${repairSquare}. It cannot be taken on the next move.`);
    return show(`After ${plan.san}, ${hit.san} takes your ${role}. After ${repair.san}, no move takes it.`);
  }
  // Taking the attacker can leave two other captures. State the common
  // fact only when both allow a reply, without recommending either one.
  if (tries.length === 2 && repair.from === planSquare && repair.capturedAt === hit.from &&
      hit.from === q.slice(2, 4) && !captures(result.fen, hit.to).length && tries.every(m => allowsRecapture(fixed, m))) {
    return show(`${repair.san} takes the ${hit.role} that could play ${hit.san} after ${plan.san}. Both captures on ${repairSquare} allow a recapture.`);
  }
  if (tries.length !== 1) return;
  const take = tries[0]!;
  const after = advance(fixed, take.uci);
  if (!after || after.end || take.promotion) return;
  const winner = mate(after.fen);
  if (winner) {
    const san = playUci(after.fen, winner)!.san;
    return show(`After ${repair.san}, if they play ${take.san}, ${san} is checkmate.`, take.uci, winner);
  }
  if (repair.captured && gain(repair) >= gain(take)) {
    return show(`${repair.san} takes a ${repair.captured} first. If they play ${take.san}, they take your ${role} in return.`, take.uci);
  }
  return { planSquare, repairSquare, repair: repair.san, take, after };
}

/** Use only after both the submitted proof Q, R and repair Y passed for this card. No Engine calls. */
export function counterplayFeedback(card: Counterplay, q: string, r: string, y: string): CounterplayFeedback | undefined {
  const fact = compare(card, q, r, y);
  return fact && 'caption' in fact ? fact : undefined;
}

/** Optional second pass with the grading session. A legal recapture can be
 * a Blunder. Offer one conditional answer only if both searches support it. */
export async function checkedCounterplayFeedback(
  card: Counterplay, q: string, r: string, y: string, source: CounterplaySource, signal?: AbortSignal,
): Promise<CounterplayFeedback | undefined> {
  cancelled(signal);
  const fact = compare(card, q, r, y);
  if (!fact || 'caption' in fact) return fact;
  const { planSquare, repairSquare, repair, take, after } = fact;
  const search = searches(source, signal);
  const best = await search(after, CHECK_NODES);
  cancelled(signal);
  if (!best) return;
  const reply = advance(after, best.uci);
  if (!reply || reply.end) return;
  const answer = readLine(after.fen, [best.uci])[0]!;
  const promotes = answer.promotion === 'queen' && answer.captured;
  if ((answer.capturedAt !== take.to && !promotes) || gain(answer) < gain(take)) return;
  const forced = await search(after, CHECK_NODES, best.uci);
  cancelled(signal);
  if (!forced || forced.uci !== best.uci || best.cp - forced.cp > REPAIR_MARGIN) return;
  const { grade } = gradeMove({ best: best.score, played: forced.score, isTopMove: false, givesMate: false });
  if (!isSoundGrade(grade)) return;
  const end = promotes ? `play ${answer.san}, taking the ${answer.captured} and promoting.` : `take the ${take.role} with ${answer.san}.`;
  return { caption: `After ${repair}, if they play ${take.san}, you can ${end}`, planSquare, repairSquare, continuation: [take.uci, answer.uci] };
}
