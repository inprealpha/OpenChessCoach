// Compare one legal reply on both branches. The saved lines suggest what to
// test. Only the board decides whether a capture or a recapture is possible.
import type { GameSoFar } from '@chess-coach/shared/analysis';
import { legalMoves, outcomeOfLine, SIDE_NAMES } from '@chess-coach/shared/chess';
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

export function replyNote(choices: readonly Pick<Option, 'moves' | 'played' | 'best'>[], game: GameSoFar, personal = true): Note | undefined {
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
  const us = SIDE_NAMES[a.side], them = SIDE_NAMES[reply.side];
  const ours = personal ? 'your' : us + '’s';
  const theirs = personal ? 'their' : them + '’s';
  const who = personal ? 'you' : us;
  const after = `After ${a.san}, ${reply.san}`;

  if (same && ordinary(same) && live(b, same) && same.captured === reply.captured && a.to !== reply.to && b.to !== reply.to) {
    // A legal recapture can lose immediately. Use the exact reply and
    // answer from the saved line, even if another piece can also take.
    if (next?.uci === same.uci && later?.capturedAt === same.to && ordinary(later) && !at(reply).length) {
      if (reply.captured) return {
        short: `${b.san} lets ${who} take back if the ${reply.from} ${reply.role} takes on ${reply.to}.`,
        played: `${after} takes ${ours} ${reply.captured}. ${personal ? 'You' : us} can’t take back on ${reply.to}.`,
        better: later.from === b.to
          ? `If ${them} plays ${same.san}, ${ours} ${b.role} on ${b.to} can take back.`
          : `After ${b.san}, ${same.san} would allow ${later.san}.`,
      };
      if (later.from === b.to) return {
        short: `${b.san} covers ${reply.to} if ${theirs} ${reply.role} moves there from ${reply.from}.`,
        played: `${after} puts ${theirs} ${reply.role} on ${reply.to}, where ${who} can’t take it.`,
        better: `If that ${reply.role} goes to ${reply.to}, ${ours} ${b.role} on ${b.to} can take it.`,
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
        ? `${b.san} blocks ${theirs} ${reply.role}’s path to ${ours} ${reply.captured} on ${from}.`
        : `After ${a.san}, ${them} can take ${ours} ${reply.captured} on ${reply.to}. ${b.san} avoids that.`,
      played: `${after} takes ${ours} ${reply.captured}. ${personal ? 'You' : us} can’t take back.`,
      better: `After ${b.san}, ${them} can’t take ${ours} ${reply.captured} on ${to} right away.`,
    };
  }

  if (!next || !later || !ordinary(next) || !ordinary(later) || !live(b, next) || !live(b, next, later)) return;
  if (a.from === b.from || later.from === b.to || !uses(later, b.from)) return;
  return {
    short: `${b.san} clears ${b.from} for ${ours} ${later.role} on ${later.from}.`,
    played: `After ${a.san}, ${ours} ${b.role} still occupies ${b.from}.`,
    better: `If ${them} answers ${b.san} with ${next.san}, ${who} can continue with ${later.san}.`,
  };
}
