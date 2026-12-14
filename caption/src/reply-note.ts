// Compare one legal reply on both branches. The saved lines suggest what to
// test. Only the board decides whether a capture or a recapture is possible.
import type { GameSoFar } from '@chess-coach/shared/analysis';
import { legalMoves, outcomeOfLine } from '@chess-coach/shared/chess';
import { readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import type { Option } from './score.ts';
import type { Note } from './caption.ts';

function ordinary(m: LinePly): boolean {
  return !m.promotion && !m.san.startsWith('O-O') && (!m.captured || m.capturedAt === m.to) && m.fenAfter.split(' ')[3] === '-';
}

function uses(move: LinePly, square: string): boolean {
  if (move.to === square) return true;
  const x = move.from.charCodeAt(0) - square.charCodeAt(0), y = Number(move.from[1]) - Number(square[1]);
  const u = move.to.charCodeAt(0) - square.charCodeAt(0), v = Number(move.to[1]) - Number(square[1]);
  return x * v === y * u && x * u + y * v < 0;
}

export function replyNote(choices: readonly Pick<Option, 'moves' | 'played' | 'best'>[], game: GameSoFar): Note | undefined {
  const actual = choices.find((c) => c.played)?.moves;
  const best = choices.find((c) => c.best)?.moves;
  const fen = game.moves.at(-1)?.fenAfter ?? game.startFen;
  if (actual?.[0]?.fenBefore !== fen || best?.[0]?.fenBefore !== fen || actual[0].uci === best[0].uci) return;
  const [a, reply] = readLine(fen, actual.slice(0, 2).map((m) => m.uci));
  const [b, next, later] = readLine(fen, best.slice(0, 3).map((m) => m.uci));
  const live = (...line: LinePly[]) => !outcomeOfLine(game.startFen, [...game.moves, ...line]);
  if (!a || !reply || !b || ![a, reply, b].every(ordinary) || !live() || !live(a) || !live(a, reply) || !live(b)) return;
  const [same] = readLine(b.fenAfter, [reply.uci]);
  const at = (m: LinePly, square = m.to) => legalMoves(m.fenAfter).filter((u) => u.slice(2, 4) === square);
  const after = `After ${a.san}, ${reply.san}`;

  if (same && ordinary(same) && live(b, same) && same.captured === reply.captured && a.to !== reply.to && b.to !== reply.to) {
    const takes = at(same).filter((u) => u.length === 4);
    if (reply.captured && !at(reply).length && takes.length) {
      return {
        short: `${b.san} lets you take back if the ${reply.from} ${reply.role} takes on ${reply.to}.`,
        played: `${after} takes your ${reply.captured}. You can’t take back on ${reply.to}.`,
        better: takes.some((u) => u.startsWith(b.to))
          ? `If they take on ${reply.to} with that ${reply.role}, your ${b.role} on ${b.to} can take back.`
          : `After ${b.san}, the same capture on ${reply.to} would allow an immediate recapture.`,
      };
    }
    if (!reply.captured && reply.role !== 'king' && !at(reply).length && takes.some((u) => u.startsWith(b.to))) {
      return {
        short: `${b.san} covers ${reply.to} if their ${reply.role} moves there from ${reply.from}.`,
        played: `${after} puts their ${reply.role} on ${reply.to}, where you can’t take it.`,
        better: `If that ${reply.role} goes to ${reply.to}, your ${b.role} on ${b.to} can take it.`,
      };
    }
    if (reply.san.endsWith('+') && !/[+#]$/.test(same.san)) {
      return {
        short: `${after} gives check. ${b.san} avoids that check.`,
        played: `${after} gives check.`,
        better: `After ${b.san}, the same move from ${reply.from} to ${reply.to} gives no check.`,
      };
    }
  }

  const from = a.to === reply.to ? a.from : reply.to;
  const to = b.from === from ? b.to : from;
  if (reply.captured && !a.captured && !at(reply).length && !at(b, to).length) {
    const blocks = from === reply.to && to === from && uses(reply, b.to);
    return {
      short: blocks
        ? `${b.san} blocks their ${reply.role}’s path to your ${reply.captured} on ${from}.`
        : `After ${a.san}, they can take your ${reply.captured} on ${reply.to}. ${b.san} avoids that.`,
      played: `${after} takes your ${reply.captured}. You can’t take back.`,
      better: `After ${b.san}, they can’t take your ${reply.captured} on ${to} right away.`,
    };
  }

  if (!next || !later || !ordinary(next) || !ordinary(later) || !live(b, next) || !live(b, next, later)) return;
  if (a.from === b.from || later.from === b.to || !uses(later, b.from)) return;
  return {
    short: `${b.san} clears ${b.from} for your ${later.role} on ${later.from}.`,
    played: `After ${a.san}, your ${b.role} still occupies ${b.from}.`,
    better: `If they answer ${b.san} with ${next.san}, you can continue with ${later.san}.`,
  };
}
