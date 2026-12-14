import type { GameSoFar, GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, outcomeOfLine, piecesOf, playLine, playUci, type BoardPiece, type PlayedMove } from '@chess-coach/shared/chess';

/** Every position the timing exercise asks the Player to continue must still
 * be live. The same board can be a draw in only one of the two histories. */
export function live(history: GameSoFar, line: readonly PlayedMove[]): boolean {
  const moves = [...history.moves];
  for (const m of line) {
    moves.push(m);
    if (outcomeOfLine(history.startFen, moves)) return false;
  }
  return true;
}

export interface WhyFirst {
  history: GameSoFar;
  kind: 'new-capture' | 'no-recapture';
  /** The immediate continuation, always a prefix of the original top candidate. */
  now: PlayedMove[];
  /** The played move, then the best saved reply (or the played reply when explicitly requested). */
  wait: [PlayedMove, PlayedMove];
  /** Starts AFTER wait. The last move is the capture to inspect. This branch is a conditional. */
  later: PlayedMove[];
  capture: PlayedMove;
  target: BoardPiece;
  attacker: BoardPiece;
  /** All legal immediate captures back on that square in the later branch, in UCI. */
  retakes: string[];
  replyPlayed: boolean;
  replyBest: boolean;
  /** Evidence for the later setup. No claim that the final capture is forced or best. */
  support: 'direct' | 'graded' | 'reply-pv' | 'move-pv' | 'conditional';
}

export interface WhyFirstOptions {
  reply?: 'best' | 'played';
  /** Permit a legal replay of the earlier reply when no later saved line corroborates it. */
  allowConditional?: boolean;
}

const value = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 99 };
const from = (u: string) => u.slice(0, 2);
const to = (u: string) => u.slice(2, 4);
const at = (fen: string, square: string) => piecesOf(fen).find(p => p.square === square);
const takes = (fen: string, square: string) => legalMoves(fen).filter(u => to(u) === square);
const victim = (m: PlayedMove) => m.san.includes('x') ? at(m.fenBefore, to(m.uci)) : undefined;
function cost(m: PlayedMove): number {
  const piece = victim(m);
  return piece ? value[piece.role] : 0;
}

// Source and destination identify the changed pieces only for ordinary moves.
function ordinary(m: PlayedMove): boolean {
  return m.uci.length === 4 && !m.san.startsWith('O-') && (!m.san.includes('x') || !!victim(m));
}

function matesInOne(fen: string): boolean {
  return legalMoves(fen).some(u => playUci(fen, u)?.san.endsWith('#'));
}

/**
 * Look for an exact timing contrast at a 1-based ply. No engine, grading, mutation, or network.
 * Only compare a shared move if its mover and victim are identical before and after the wait.
 * The two played plies are not evidence that the player intended the hypothetical continuation.
 */
export function whyFirst(
  moves: readonly GradedMove[], ply: number, options: WhyFirstOptions = {},
): WhyFirst | undefined {
  const i = moves.findIndex(m => m.ply === ply);
  const m = moves[i], reply = moves[i + 1], next = moves[i + 2];
  const best = m?.candidates[0], replyBest = reply?.candidates[0]?.uci;
  if (!m || !best || best.uci === m.uci || best.pv[0] !== best.uci || !replyBest || reply?.ply !== ply + 1) return;
  const y = options.reply === 'played' ? reply.uci : replyBest;
  const [xMove, yMove] = playLine(m.fenBefore, [m.uci, y]);
  if (!xMove || !yMove || xMove.fenAfter !== m.fenAfter || xMove.fenAfter !== reply.fenBefore) return;
  if (!ordinary(xMove) || !ordinary(yMove)) return;
  const wait: [PlayedMove, PlayedMove] = [xMove, yMove];
  const changed = new Set(wait.flatMap(p => [from(p.uci), to(p.uci)]));
  const same = (p: PlayedMove) => ordinary(p) && !changed.has(from(p.uci)) && !changed.has(to(p.uci));
  const now = playLine(m.fenBefore, best.pv.slice(0, 3));
  const c = now[0];
  if (!c || !same(c)) return;
  const replyPlayed = y === reply.uci;
  if (replyPlayed && yMove.fenAfter !== reply.fenAfter) return;
  const board = yMove.fenAfter;
  const lateC = playUci(board, c.uci);
  if (!lateC || !ordinary(lateC)) return;
  const graded = replyPlayed && next?.ply === ply + 2 && next.fenBefore === board ? next.candidates : [];
  const history = { startFen: moves[0]!.fenBefore, moves: moves.slice(0, i) };
  if (outcomeOfLine(history.startFen, history.moves)) return;
  const base = { history, wait, replyPlayed, replyBest: y === replyBest };

  // A legal capture alone is a weak story. Reject a trivial exchange or mate in one.
  // These guards certify no strategic evaluation.
  function contrast(
    early: PlayedMove[], late: PlayedMove[], support: WhyFirst['support'],
  ): WhyFirst | undefined {
    const a = early.at(-1)!, b = late.at(-1)!;
    const square = to(a.uci), target = at(b.fenAfter, square);
    if (!target || value[target.role] < 3 || takes(a.fenAfter, square).length) return;
    const captures = takes(b.fenAfter, square).flatMap(u => {
      const attacker = at(b.fenAfter, from(u));
      if (!attacker || u.length !== 4 || value[attacker.role] >= value[target.role]) return [];
      const capture = playUci(b.fenAfter, u);
      if (!capture) return [];
      const retakes = takes(capture.fenAfter, square);
      const margin = value[target.role] - cost(b) - (retakes.length ? value[attacker.role] : 0);
      if (margin < 2 || matesInOne(capture.fenAfter)) return [];
      return [{ capture, attacker, retakes, margin }];
    });
    const pick = captures.sort((a, b) => b.margin - a.margin || value[a.attacker.role] - value[b.attacker.role]
      || b.capture.uci.localeCompare(a.capture.uci))[0];
    if (!pick) return;
    const { capture, attacker, retakes } = pick;
    return { ...base, kind: 'new-capture', now: early, later: [...late, capture], capture, attacker, target, retakes, support };
  }

  const recapture = (): WhyFirst | undefined => {
    const e = now[1], d = now[2];
    if (!e || !d || !same(e) || !ordinary(d) || !victim(e) || !victim(d) || to(e.uci) !== to(d.uci)) return;
    const lateE = playUci(lateC.fenAfter, e.uci);
    if (!lateE || !ordinary(lateE)) return;
    const lines: [WhyFirst['support'], string[] | undefined][] = [
      ['graded', graded.find(a => a.uci === best.uci)?.pv],
      ['reply-pv', reply.candidates.find(a => a.uci === y)?.pv.slice(1)],
      ['move-pv', m.candidates.find(a => a.uci === m.uci && a.pv[1] === y)?.pv.slice(2)],
    ];
    const matching = lines.filter(([, pv]) => pv?.[0] === best.uci && pv[1] === e.uci);
    const support = matching[0]?.[0] ?? 'conditional';
    if (support === 'conditional' && !options.allowConditional) return;
    const retakes = takes(lateE.fenAfter, to(e.uci));
    if (!retakes.length) {
      const target = victim(lateE), attacker = at(lateE.fenBefore, from(lateE.uci));
      if (!target || !attacker || value[target.role] < 3 || value[target.role] - cost(lateC) < 2 || matesInOne(lateE.fenAfter)) return;
      return { ...base, kind: 'no-recapture', now, later: [lateC, lateE], capture: lateE, target, attacker, retakes, support };
    }
    if (!same(d) || matching.some(([, pv]) => pv?.[2] === d.uci)) return;
    const lateD = playUci(lateE.fenAfter, d.uci);
    if (lateD && ordinary(lateD)) return contrast(now, [lateC, lateE, lateD], support);
  };

  const longer = recapture();
  const valid = (p: WhyFirst | undefined) => p && live(history, p.now) && live(history, [...p.wait, ...p.later]) ? p : undefined;
  const supported = valid(longer);
  if (supported && supported.support !== 'conditional') return supported;
  const direct = graded[0]?.uci === c.uci ? undefined : contrast([c], [lateC], 'direct');
  return valid(direct) ?? supported;
}
