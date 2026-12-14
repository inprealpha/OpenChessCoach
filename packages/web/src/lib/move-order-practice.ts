// The two lines to replay and the words that explain the difference. Read the pieces from
// the positions themselves. In particular an identical move can have different notation.
import { playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';
import { isInterruption, type MoveOrder } from '@chess-coach/shared/move-order';

export type Plan = 'played' | 'swapped';

function piece(move: PlayedMove) {
  return readLine(move.fenBefore, [move.uci])[0]!;
}

export function firstMove(order: MoveOrder, plan: Plan): string {
  const first = piece(order[plan][0]);
  const other = piece(order[plan][2]);
  const name = first.role[0]!.toUpperCase() + first.role.slice(1);
  return first.role === other.role ? `${name} on ${first.from} first` : `${name} first`;
}

/** If the first move took the attacker or moved the victim, the same trip may be illegal,
 * or it may now go to an empty square. Never assume what the reply does based on its SAN. */
export function replyLater(order: MoveOrder): PlayedMove | undefined {
  return 'laterReply' in order.contrast
    ? order.contrast.laterReply
    : playUci(order.played[2].fenAfter, order.reply.uci);
}

export function replayMoves(order: MoveOrder, plan: Plan, interrupt: boolean): PlayedMove[] {
  if (!interrupt) return order[plan];
  if (plan === 'swapped') return [order.swapped[0], order.reply];
  const reply = replyLater(order);
  if (!reply) return order.played;
  return [...order.played, reply, ...('answer' in order.contrast ? [order.contrast.answer] : [])];
}

/** A different legal try. Only the early board has an Engine shortlist for the opponent. */
export function feedback(order: MoveOrder, plan: Plan, attempt: PlayedMove): string {
  const side = SIDE_NAMES[order.side];
  if (plan === 'played') return `The Engine likes this first move for ${side}. Try switching the order to see what it prevents.`;
  if (attempt.uci === order.swapped[1].uci) return `That lets ${side} finish the plan with ${order.swapped[2].san}. Can you interrupt instead?`;
  const option = order.replies.find((m) => m.uci === attempt.uci);
  if (!option) return 'That’s legal. It wasn’t among the replies the Engine checked here. Try another idea.';
  if (isInterruption(order, option)) return 'That also gives your opponent trouble. Look for another reply that works before the second move.';
  return `The Engine sees a stronger reply here. What can you do before ${side} plays again?`;
}

export function interruption(order: MoveOrder): string {
  const { contrast } = order;
  const reply = piece(order.reply);
  const first = piece(order.played[0]);
  const side = SIDE_NAMES[order.side];
  if (contrast.kind === 'escaped') return `Your ${contrast.piece} gets away from ${contrast.square} before ${side} can take it.`;
  if (contrast.kind === 'moved') return `You take the ${contrast.piece} on ${contrast.square} before it can move to ${first.to}.`;
  const result = contrast.kind === 'mate' ? 'Checkmate!' : reply.captured
    ? `You take the ${reply.captured}.` : `Your pawn becomes a ${reply.promotion}.`;
  return `${result} From ${first.from}, the ${first.role} can’t take your ${reply.promotion ?? reply.role} on ${reply.to}.`;
}

export function difference(order: MoveOrder, answered: boolean): string {
  const { contrast } = order;
  if (contrast.kind === 'escaped') return `The first move took your ${contrast.piece} on ${contrast.square}. It’s gone before it can escape.`;
  if (contrast.kind === 'moved') {
    const first = piece(order.played[0]);
    return `The ${contrast.piece} has already moved to ${first.to}. You can’t take it on ${contrast.square} now.`;
  }
  const defender = piece(order.played[0]);
  const reply = piece(order.reply);
  const verb = answered ? 'took' : 'can take';
  return `From ${defender.to}, the ${defender.promotion ?? defender.role} ${verb} your ${reply.promotion ?? reply.role} on ${reply.to}.`;
}
