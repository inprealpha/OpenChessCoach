// A different reply to the same move is an opportunity to test an idea.
// No Engine scores are transferred. The position and its history decide
// whether the experiment is possible, and what can be said on each board.
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMoves, outcomeOfLine, playUci, positionFromFen, type PlayedMove } from './chess.ts';
import { readLine, type LinePly } from './coach/explain.ts';
import { nullMoveFen } from './threat.ts';

function canTake(fen: string, from: string, to: string): boolean {
  const passed = nullMoveFen(fen);
  return !!passed && legalMoves(passed).some((m) => m.startsWith(from + to));
}

/** Count every legal capture after each reply. A move can uncover an attack
 * from a different piece, even when the moving piece doesn't attack. */
export function replyQuestion(first: PlayedMove, replies: readonly { uci: string }[]): string | undefined {
  const [move] = readLine(first.fenBefore, [first.uci]);
  if (!move || move.fenAfter !== first.fenAfter || move.role === 'king' || move.promotion) return;
  const answers = replies.map((r) => readLine(move.fenAfter, [r.uci])[0]);
  if (answers.length !== 2 || answers.some((m) => !m || m.capturedAt === move.to || /[+#]$/.test(m.san))) return;
  const attacks = answers.filter((m) => {
    const passed = m && nullMoveFen(m.fenAfter);
    return passed && legalMoves(passed).some((u) => u.slice(2, 4) === move.to);
  });
  if (attacks.length === 1) return `Which reply attacks the ${move.role} on ${move.to}?`;
}

/** A pin to the king by this very piece. Removing only the pinned piece
 * must open a new attack by the mover on the same king. */
function pin(m: LinePly): string | undefined {
  const pos = positionFromFen(m.fenAfter);
  const king = pos.board.kingOf(pos.turn);
  const source = parseSquare(m.to);
  if (king === undefined || source === undefined || pos.isCheck()) return;
  for (const sq of pos.board[pos.turn]) {
    if (sq === king || !pos.kingAttackers(king, m.side, pos.board.occupied.without(sq)).has(source)) continue;
    const target = pos.board.get(sq);
    if (target) return `the ${target.role} on ${makeSquare(sq)} to the king on ${makeSquare(king)}`;
  }
}

function mateInOne(fen: string): string | undefined {
  for (const uci of legalMoves(fen)) {
    const reply = playUci(fen, uci);
    if (reply?.san.endsWith('#')) return reply.san;
  }
}

/** A second, still sound reply can teach something even when two searches
 * agree about the first choice. Look only at what the *same* continuation
 * now does. History is checked separately before a Player can replay it. */
export function changesContinuation(fen: string, saved: readonly string[], other: string): boolean {
  const [reply, choice] = saved;
  if (!reply || !choice || other === reply) return false;
  const [a, left] = readLine(fen, [reply, choice]);
  const [b, right] = readLine(fen, [other, choice]);
  if (!a || !b || !left || outcomeOfLine(fen, [a]) || outcomeOfLine(fen, [a, left]) || outcomeOfLine(fen, [b])) return false;
  if (!right || left.captured !== right.captured || left.capturedAt !== right.capturedAt ||
      /[+#]$/.test(left.san) !== /[+#]$/.test(right.san)) return true;
  return !outcomeOfLine(fen, [b, right]) && !!mateInOne(right.fenAfter) && !mateInOne(left.fenAfter);
}

export type Replay =
  | { kind: 'changed'; reason: string }
  | { kind: 'same'; alternate: LinePly; answer: LinePly; note: string; detail: string };

function changed(reason: string): Replay {
  return { kind: 'changed', reason };
}

/** prefix includes the move both replies answer. Only the exact two
 * continuations are compared. No hypothetical moves beyond a draw. */
export function compareReply(
  startFen: string, prefix: readonly PlayedMove[], reply: PlayedMove, choice: PlayedMove, other: string,
): Replay | undefined {
  const fen = prefix.at(-1)?.fenAfter ?? startFen;
  if (reply.fenBefore !== fen || choice.fenBefore !== reply.fenAfter || reply.uci === other || outcomeOfLine(startFen, prefix)) return;
  const [a, left] = readLine(fen, [reply.uci, choice.uci]);
  const [b, right] = readLine(fen, [other, choice.uci]);
  if (!a || !b || !left || a.fenAfter !== reply.fenAfter || left.fenAfter !== choice.fenAfter) return;
  const ends = (...moves: LinePly[]) => outcomeOfLine(startFen, [...prefix, ...moves]);
  if (ends(a) || ends(a, left)) return;
  if (ends(b)) return changed(`${b.san} ends the game. There’s no next move to compare.`);
  if (b.capturedAt === left.from) return changed(`${b.san} takes the ${left.role} on ${left.from} before it can move to ${left.to}.`);
  if (!right) return changed(`After ${b.san}, the ${left.role} on ${left.from} can’t move to ${left.to}. What would you play instead?`);
  if (left.captured !== right.captured || left.capturedAt !== right.capturedAt) {
    return changed(`After ${b.san}, ${right.captured ? 'the capture is a ' + right.captured + ' on ' + right.capturedAt : left.to + ' is empty'}. It’s a different move.`);
  }
  if (left.side !== right.side || left.role !== right.role || left.promotion !== right.promotion ||
      left.san.startsWith('O-') !== right.san.startsWith('O-')) return;
  if (ends(b, right)) return changed(`After ${b.san}, ${right.san} would end the game.`);
  if (left.san.endsWith('+') !== right.san.endsWith('+')) {
    return changed(`After ${b.san}, ${right.san} ${right.san.endsWith('+') ? 'gives check' : 'no longer gives check'}.`);
  }

  const mate = mateInOne(left.fenAfter);
  const pinHere = pin(left);
  const shared = pinHere && pinHere === pin(right) && !left.promotion
    ? `On both boards the ${left.role} on ${left.to} pins ${pinHere}.` : '';
  const attack = !left.promotion && !a.promotion && !a.san.startsWith('O-') &&
    canTake(left.fenAfter, left.to, a.to) && !canTake(right.fenAfter, right.to, a.to);
  const note = mate ? `After ${a.san} and ${left.san}, there’s mate in one. Can you find it?`
    : attack ? `The ${left.role} on ${left.to} attacks the ${a.role} on ${a.to}. Would you play ${right.san} after ${b.san} too?`
    : `Would you still play ${right.san} after ${b.san}? Look at what changed.`;
  const detail = [mate ? `${mate} is checkmate here.` : '', shared].filter(Boolean).join(' ');
  return { kind: 'same', alternate: b, answer: right, note, detail };
}
