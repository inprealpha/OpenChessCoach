import { otherSide, positionFromFen, SIDE_NAMES, type PlayedMove, type Side } from '@chess-coach/shared/chess';
import { VALUE } from '@chess-coach/shared/coach/explain';

type Position = ReturnType<typeof positionFromFen>;
type Hit = { from: number; to: number };
type TraceKind = 'check' | 'pin' | 'fork' | 'line' | 'defense' | 'block' | 'pressure' | 'escape' | 'attack' | 'opening' | 'unpin' | 'rooks' | 'space' | 'center';

export interface MoveTrace {
  kind: TraceKind;
  text: string;
  squares: string[];
}

const index = (square: string) => square.charCodeAt(0) - 97 + 8 * (Number(square[1]) - 1);
const name = (sq: number) => 'abcdefgh'.charAt(sq % 8) + (1 + (sq >> 3));
const dest = (move: PlayedMove) => index(move.uci.slice(2, 4));
const backRank = (sq: number) => sq < 8 || sq >= 56;
const trace = (kind: TraceKind, text: string, ...squares: number[]): MoveTrace => ({ kind, text, squares: squares.map(name) });

// Use legal captures on the fixed board to filter out pinned attackers. No assertion
// about whether an attack will still be there a turn later, or whether it is sound.
function attacks(pos: Position, side: Side): Hit[] {
  const view = pos.clone();
  if (side !== pos.turn) view.epSquare = undefined;
  view.turn = side;
  const targets = view.board[otherSide(side)].diff(view.board.king);
  return [...view.allDests()].flatMap(([from, moves]) => [...moves.intersect(targets)].map(to => ({ from, to })));
}

// A geometric guard can be pinned, or a capture can open a new line of defense.
function recaptures(pos: Position, hit: Hit): number[] {
  const reply = pos.clone();
  reply.turn = pos.board.getColor(hit.from)!;
  const promotes = pos.board.pawn.has(hit.from) && backRank(hit.to);
  reply.play(promotes ? { ...hit, promotion: 'queen' } : hit);
  // Even a legal-looking recapture is unavailable once the last pawn falls
  // and neither player has mating material.
  if (reply.isInsufficientMaterial()) return [];
  return [...reply.kingAttackers(hit.to, reply.turn, reply.board.occupied)].filter(s => reply.dests(s).has(hit.to));
}

// Check only the recapture we would name. The mating move can land anywhere,
// including a promotion square. A generic "takes back" cannot specify a promotion.
function canSuggestRecapture(pos: Position, hit: Hit, defender: number): boolean {
  if (backRank(hit.to) && (pos.board.pawn.has(hit.from) || pos.board.pawn.has(defender))) return false;
  const after = pos.clone();
  after.turn = pos.board.getColor(hit.from)!;
  after.play(hit);
  after.play({ from: defender, to: hit.to });
  for (const [from, targets] of after.allDests()) {
    for (const to of targets) {
      const options = backRank(to) && after.board.pawn.has(from) ? ['queen', 'rook', 'bishop', 'knight'] as const : [undefined];
      for (const promotion of options) {
        const reply = after.clone();
        reply.play({ from, to, promotion });
        if (reply.isCheck() && reply.isCheckmate()) return false;
      }
    }
  }
  return true;
}

/** One concrete, changed relationship. Adjacent moves help pick a focus without revealing the continuation. */
export function moveTrace(played: PlayedMove, prior?: PlayedMove, next?: PlayedMove): MoveTrace | undefined {
  const after = positionFromFen(played.fenAfter);
  if (after.isEnd() || after.halfmoves >= 100) return;
  const before = positionFromFen(played.fenBefore);
  const from = index(played.uci), to = dest(played);
  const last = prior?.fenAfter === played.fenBefore ? dest(prior) : -1;
  const reply = next?.fenBefore === played.fenAfter ? index(next.uci) : -1;
  const us = before.turn, them = after.turn, board = after.board;
  const role = (s: number) => board.getRole(s)!;
  const piece = (s: number) => `${role(s)} on ${name(s)}`;
  const weight = (s: number) => VALUE[role(s)];
  const king = board.kingOf(us)!;
  const pinnedNow = (s: number) => after.kingAttackers(king, them, board.occupied.without(s)).nonEmpty();
  const our = attacks(after, us);
  const unseen = (h: Hit) => !before.kingAttackers(h.to, us, before.board.occupied).has(h.from === to ? from : h.from);
  const fresh = our.filter(unseen);
  const opened = (attacker: number, target: number) => attacker !== to && before.board[us].has(attacker)
    && !after.kingAttackers(target, us, board.occupied.with(from)).has(attacker);
  const rank = (h: Hit) => weight(h.to) + (h.to === last ? 2 : 0) + (h.to === reply ? 2 : 0);
  fresh.sort((a, b) => rank(b) - rank(a));
  const ctx = after.ctx();
  const [check, second] = ctx.checkers;
  if (check !== undefined) {
    if (second !== undefined) return trace('check', `Both the ${piece(check)} and the ${piece(second)} give check.`, check, second);
    const extra = fresh.find(h => h.from === check && weight(h.to) >= 3);
    if (extra) return trace('fork', `The ${piece(check)} gives check and attacks the ${piece(extra.to)}.`, check, extra.to);
    if (opened(check, ctx.king!)) return trace('line', `Leaving ${name(from)} opens the ${name(check)} ${role(check)}’s line to the king.`, check, from, ctx.king!);
    const escapes = after.dests(ctx.king!, ctx);
    if (escapes.isEmpty()) {
      const canTake = [...after.allDests(ctx).values()].some(moves => moves.has(check) || (after.epSquare !== undefined && moves.has(after.epSquare)));
      if (!canTake) return trace('check', `The king has no escape square. The check from ${name(check)} has to be blocked.`, check, ctx.king!);
    } else if ([...after.allDests(ctx)].every(([s, moves]) => s === ctx.king || moves.isEmpty())) {
      const only = escapes.singleSquare();
      if (only !== undefined) return trace('check', `The king has just one way out of check, on ${name(only)}.`, check, ctx.king!, only);
    }
    return;
  }

  const oldCtx = before.ctx();
  const checker = oldCtx.checkers.singleSquare();
  if (checker === to && role(to) !== 'king' && before.board.getRole(from) === role(to)) {
    const taken = before.board.getRole(to)!;
    return trace('escape', `The ${role(to)} takes the checking ${taken} on ${name(to)}. ${SIDE_NAMES[us]}’s king stays on ${name(king)}.`, to, king);
  }
  if (checker !== undefined && role(to) !== 'king' && board[them].has(checker)) {
    if (after.kingAttackers(oldCtx.king!, them, board.occupied.without(to)).has(checker)) {
      const counter = our.some(h => h.from === to && h.to === checker);
      if (counter) return trace('block', `The ${piece(to)} blocks the check and attacks the ${piece(checker)}.`, to, checker, oldCtx.king!);
      return trace('block', `The ${piece(to)} blocks the check. The ${piece(checker)} now pins it.`, to, checker, oldCtx.king!);
    }
  }
  for (const h of our) {
    if (before.board[us].has(h.from) && oldCtx.blockers.has(h.from) && !pinnedNow(h.from) && !before.dests(h.from, oldCtx).has(h.to)
      && !unseen(h) && oldCtx.checkers.isEmpty() && weight(h.to) >= 3) {
      return trace('unpin', `The ${name(h.from)} ${role(h.from)} is free of the pin and attacks the ${piece(h.to)}.`, h.from, h.to);
    }
  }
  for (const pinned of ctx.blockers.intersect(board[them])) {
    const pin = after.kingAttackers(ctx.king!, us, board.occupied.without(pinned)).first();
    if (pin === undefined || (role(pinned) === 'pawn' && pin % 8 === pinned % 8)) continue;
    if (before.kingAttackers(ctx.king!, us, before.board.occupied.without(pinned)).has(pin === to ? from : pin)) continue;
    return trace('pin', `The ${piece(pin)} pins the ${piece(pinned)} to the king on ${name(ctx.king!)}.`, pin, pinned, ctx.king!);
  }
  for (const hit of fresh) {
    const target = hit.to;
    if (opened(hit.from, target) && weight(target) >= 3) {
      return trace('line', `The ${piece(hit.from)} now attacks the ${piece(target)} through ${name(from)}.`, hit.from, from, target);
    }
    const other = fresh.find(h => h.from === hit.from && h.to !== target && (weight(h.to) >= 3 || role(hit.from) === 'pawn'));
    if (other && weight(target) >= 3) return trace('fork', `The ${piece(hit.from)} attacks both the ${piece(target)} and the ${piece(other.to)}.`, hit.from, target, other.to);
  }

  const against = oldCtx.checkers.isEmpty() ? attacks(before, them) : [];
  const stayed = against.filter(h => h.to !== from && h.from !== to && board[them].has(h.from) && board[us].has(h.to));
  const focus = (h: Hit) => weight(h.to) + (h.from === last ? 6 : 0) + (h.from === reply ? 2 : 0);
  for (const h of stayed.sort((a, b) => focus(b) - focus(a))) {
    if (after.dests(h.from, ctx).has(h.to)) {
      const defenders = recaptures(after, h);
      if (!defenders.length) continue;
      const old = recaptures(before, h);
      const added = defenders.find(s => !old.includes(s === to ? from : s));
      if (added !== undefined && (!old.length || h.from === last)) {
        if (!canSuggestRecapture(after, h, added)) return;
        return trace('defense', `If the ${piece(h.from)} takes the ${name(h.to)} ${role(h.to)}, the ${piece(added)} can take back.`, h.from, h.to, added);
      }
    } else if (!after.kingAttackers(h.to, them, board.occupied).has(h.from)
      && after.kingAttackers(h.to, them, board.occupied.without(to)).has(h.from)) {
      if (our.some(a => a.from === to && a.to === h.from)) {
        return trace('block', `The ${name(to)} ${role(to)} attacks the ${piece(h.from)} and cuts its line to ${name(h.to)}.`, to, h.from, h.to);
      }
      return trace('block', `The ${piece(to)} cuts off the ${name(h.from)} ${role(h.from)}’s line to the ${piece(h.to)}.`, h.from, to, h.to);
    }
  }

  for (const h of fresh) {
    const partner = our.find(a => a.to === h.to && a.from !== h.from && !fresh.includes(a)
      && before.dests(a.from === to ? from : a.from, oldCtx).has(a.to));
    if (partner && (weight(h.to) > 1 || weight(h.from) <= 3 || recaptures(after, h).length === 1)) {
      return trace('pressure', `The ${piece(h.from)} joins the ${piece(partner.from)} in attacking ${name(h.to)}.`, h.from, partner.from, h.to);
    }
    const defended = our.find(a => a.to !== h.to && after.kingAttackers(a.to, them, board.occupied).has(h.to) && recaptures(after, a).includes(h.to));
    if (defended && weight(h.to) > 1 && canSuggestRecapture(after, defended, h.to)) {
      return trace('attack', `The ${piece(h.from)} attacks the ${piece(h.to)}, which guards ${name(defended.to)}.`, h.from, h.to, defended.to);
    }
  }
  const escaped = against.find(h => h.from === last && h.to === from && board[them].has(last));
  if (escaped && before.board.getRole(from) === role(to) && !after.kingAttackers(to, them, board.occupied).has(last)) {
    const keeps = our.find(h => h.from === to && before.dests(from, oldCtx).has(h.to));
    if (keeps?.to === last) return trace('escape', `On ${name(to)} the ${role(to)} escapes the ${name(last)} ${role(last)} and still attacks it.`, to, last);
    if (keeps) return trace('escape', `On ${name(to)} the ${role(to)} escapes the ${name(last)} ${role(last)} and still attacks ${name(keeps.to)}.`, to, last, keeps.to);
  }
  for (const h of fresh) {
    if (h.from !== to || role(to) === 'king') continue;
    const guards = after.kingAttackers(h.to, them, board.occupied);
    const legal = recaptures(after, h);
    if (guards.isEmpty() && !legal.length) {
      return trace('attack', `The ${piece(to)} attacks the undefended ${piece(h.to)}.`, to, h.to);
    }
    const guard = legal.find(s => guards.has(s));
    if (guard === undefined) continue;
    const kingAlone = role(h.to) === 'pawn' && guards.singleSquare() === ctx.king && legal.length === 1;
    if (!kingAlone && weight(h.to) <= weight(to) && h.to !== last && h.to !== reply) continue;
    if (!canSuggestRecapture(after, h, guard)) return;
    if (kingAlone) {
      return trace('attack', `The ${piece(to)} attacks the pawn on ${name(h.to)}. Only ${SIDE_NAMES[them]}’s king defends ${name(h.to)}.`, to, h.to, guard);
    }
    return trace('attack', `The ${piece(to)} attacks the ${piece(h.to)}. The ${piece(guard)} defends it.`, to, h.to, guard);
  }

  const [one, two, third] = board.pieces(us, 'rook');
  if (one !== undefined && two !== undefined && third === undefined && before.board.pieces(us, 'rook').size() === 2) {
    const old = before.board.pieces(us, 'rook');
    if (after.kingAttackers(one, us, board.occupied).has(two) && !before.kingAttackers(old.first()!, us, before.board.occupied).has(old.last()!)) {
      return trace('rooks', `The rooks on ${name(one)} and ${name(two)} now have a clear line to each other.`, one, two);
    }
  }
  const center = ['d4', 'e4', 'd5', 'e5'].map(index).filter(s => after.kingAttackers(s, us, board.occupied).has(to));
  if (role(to) === 'knight' && center.length === 2 && !pinnedNow(to) && center.some(s => !before.kingAttackers(s, us, before.board.occupied).has(from))) {
    const pawn = center.find(s => board.pieces(us, 'pawn').has(s));
    const empty = center.find(s => !board.has(s));
    if (pawn !== undefined && empty !== undefined && [...after.kingAttackers(pawn, them, board.occupied)].every(s => {
      if (!after.dests(s, ctx).has(pawn)) return true;
      const hit = { from: s, to: pawn };
      return recaptures(after, hit).includes(to) && canSuggestRecapture(after, hit, to);
    })) {
      return trace('center', `The ${name(to)} knight guards the pawn on ${name(pawn)} and covers ${name(empty)}.`, to, pawn, empty);
    }
    if (center.every(s => !board.has(s))) return trace('center', `The knight on ${name(to)} now covers both ${name(center[0]!)} and ${name(center[1]!)}.`, to, ...center);
  }
  if (role(to) === 'pawn' && (from >> 3) === (us === 'white' ? 1 : 6)) {
    if (!center.length && (king >> 3) === (us === 'white' ? 0 : 7) && Math.abs((king % 8) - from % 8) <= 1 && after.kingAttackers(from, them, board.occupied.without(king)).isEmpty()) {
      return trace('space', `The king on ${name(king)} has a new escape square on ${name(from)}.`, king, from);
    }
    const bishop = [...board.pieces(us, 'bishop')].find(s => (s >> 3) === (us === 'white' ? 0 : 7) && Math.abs((s % 8) - from % 8) === 1);
    const square = center.find(s => !board.has(s));
    if (bishop !== undefined && square !== undefined && !pinnedNow(to) && !pinnedNow(bishop)) {
      return trace('opening', `The ${name(to)} pawn covers ${name(square)} and opens the ${name(bishop)} bishop’s diagonal.`, to, square, bishop);
    }
  }
}
