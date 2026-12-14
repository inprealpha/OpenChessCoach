// A short forced mate outranks a tempting story about a capture. The saved
// score establishes the threat. The board checks every example and reply.
import type { GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, otherSide, outcomeOfLine, playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { numberedMoves } from '@chess-coach/shared/engine-lines';

export function mateNote(moves: readonly GradedMove[], ply: number) {
  const at = moves[ply - 1];
  const best = at?.candidates[0];
  if (!at || !best || best.uci === at.uci) return;
  const mate = at.playedScore.mate;
  if (!mate || mate > 0) return;
  const opponent = SIDE_NAMES[otherSide(at.side)];
  const start = moves[0]!.fenBefore;
  const past = moves.slice(0, ply - 1);
  if (outcomeOfLine(start, [...past, at])) return;
  const saved = at.candidates.find((c) => c.uci === at.uci);
  const next = moves[ply];
  const reply = saved?.pv[0] === at.uci ? saved.pv.slice(1) :
    next?.fenBefore === at.fenAfter ? next.candidates[0]?.pv : undefined;
  const top = playUci(at.fenBefore, best.uci);
  if (!top) return;

  function playable(line: PlayedMove[]): boolean {
    const seen: PlayedMove[] = [...past];
    for (const m of line) {
      seen.push(m);
      if (outcomeOfLine(start, seen)) return false;
    }
    return true;
  }

  const short = `After ${at.san}, ${opponent} has mate in ${-mate}.`;
  let played = short;
  let better = (best.score.mate ?? 0) < 0 ? `Even after ${top.san}, ${opponent} still has a forced mate.` :
    `After ${top.san}, the Engine no longer sees that mate.`;
  if (reply && -mate <= 3) {
    const text = (l: { label: string }[]) => l.map(m => m.label).join(' ');
    const pv = reply.slice(0, -2 * mate - 1);
    const line = numberedMoves(at.fenAfter, pv);
    if (line.length === -2 * mate - 1 && line.at(-1)?.san.endsWith('#') && playable([at, ...line.slice(0, -1)])) {
      played = -mate === 1 ? `After ${at.san}, ${opponent} can mate with ${text(line)}.` :
        `After ${at.san}, ${opponent} has a forced mate. One line is ${text(line)}.`;
      // Try the same sequence after the alternative. Print a concrete
      // legal answer only when every move can still be played.
      const instead = numberedMoves(at.fenBefore, [top.uci, ...pv]);
      const last = instead.at(-1);
      if (last && instead.length === line.length + 1 && playable(instead) && !best.score.mate) {
        const n = legalMoves(last.fenAfter).length;
        better = `After ${text(instead)}, ${SIDE_NAMES[at.side]} has ${n} legal ${n === 1 ? 'reply' : 'replies'}.`;
      }
    }
  }
  return { short, played, better };
}
