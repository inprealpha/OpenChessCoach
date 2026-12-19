import { otherSide, outcomeOfLine, playSan, playUci, SIDE_NAMES, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import { moveTrace } from './move-trace.ts';
import type { MoveGrade } from '@chess-coach/shared/grader';
import type { PracticeAnswer, PracticeMove } from '@chess-coach/shared/protocol';

const sound = (grade: MoveGrade) => grade === 'Best' || grade === 'Good';

/** Talk about the decision, not the player's ability or the game's outcome. */
export function decision({ first, revised, reply, disagreement }: PracticeAnswer): string {
  if (disagreement) return 'The two searches disagree.';
  if ((revised ?? first).san.endsWith('#')) return `Checkmate with ${(revised ?? first).san}.`;
  if (!revised) {
    if (reply?.san.endsWith('#')) return `${reply.san} is checkmate.`;
    return reply ? `You stayed with ${first.san}.` : `You played ${first.san}.`;
  }
  if (sound(first.grade) && sound(revised.grade)) return 'Both moves earned Best or Good.';
  if (sound(first.grade)) return 'Your first move graded higher.';
  if (sound(revised.grade)) return 'The change helped.';
  return 'Compare both tries with the Engine.';
}

export interface Replay {
  id: 'first' | 'reply' | 'change' | 'counter' | 'engine' | 'game' | 'compare';
  label: string;
  /** From the decision up to this move. The label always refers to the last one. */
  moves: string[];
  grade?: MoveGrade;
  /** Optional Engine continuation, separate from the Player's prediction. */
  then: string[];
}

/** A choice puts one move back on the board. Keep the reply to the first
 * move distinct from any answer to a change. */
export function replays({ first, reply, revised, played }: PracticeAnswer): Replay[] {
  function row(id: Replay['id'], label: string, m: PracticeMove, prefix: string[] = []): Replay {
    return { id, label, moves: [...prefix, m.uci], grade: m.grade, then: m.line.slice(1) };
  }
  const out = [row('first', 'First move', first)];
  if (reply) out.push(row('reply', `As ${SIDE_NAMES[reply.side]}`, reply, [first.uci]));
  if (revised) out.push(row('change', 'New move', revised));
  const counter = reply?.candidates[0];
  if (counter && counter.uci !== reply?.uci) {
    out.push({ id: 'counter', label: `Reply to ${first.san}`, moves: [first.uci, counter.uci], grade: 'Best', then: counter.pv.slice(1) });
  }
  const best = first.candidates[0];
  if (best && first.uci !== best.uci && revised?.uci !== best.uci) {
    out.push({ id: 'engine', label: 'Engine', moves: [best.uci], grade: 'Best', then: best.pv.slice(1) });
  }
  out.push({ id: 'game', label: 'In the game', moves: played, then: [] });
  return out;
}

/** Keep the immediate consequence, stopping at a draw even if the Engine continues. */
export function preview(startFen: string, history: PlayedMove[], replay: Replay): PlayedMove[] {
  const line: PlayedMove[] = [];
  let fen = history.at(-1)?.fenAfter ?? startFen;
  for (const uci of [...replay.moves, ...replay.then.slice(0, 4)]) {
    if (outcomeOfLine(startFen, [...history, ...line])) break;
    const m = playUci(fen, uci);
    if (!m) break;
    line.push(m);
    fen = m.fenAfter;
  }
  return line;
}

interface Comparison {
  note: string;
  lines: Replay[];
}

/** Play exactly the same reply after each choice. Say what changes on the
 * board, even when SAN is identical. Nothing here estimates a new grade. */
function difference(a: LinePly, b: LinePly, x: LinePly, y: LinePly | undefined): string {
  const who = SIDE_NAMES[x.side];
  if (!y) return `After ${b.san}, ${who} can no longer play ${x.san} from ${x.from}.`;
  if (y.san.endsWith('#') && x.san.endsWith('#')) return `${who} can give checkmate after either move.`;
  if (y.san.endsWith('#')) return `After ${a.san}, ${x.san} is possible. After ${b.san}, the same move gives checkmate with ${y.san}.`;
  if (x.san.endsWith('#')) return `${x.san} is mate after ${a.san}. After ${b.san} the same move no longer mates.`;
  if (x.captured && y.captured && x.captured !== y.captured) {
    return `After ${a.san}, ${x.san} takes your ${x.captured}. After ${b.san}, the same move takes your ${y.captured}.`;
  }
  if (x.captured && !y.captured) return `After ${a.san}, ${x.san} takes your ${x.captured} on ${x.capturedAt}. After ${b.san} it takes nothing.`;
  if (x.captured && x.captured === y.captured && x.capturedAt === y.capturedAt && !!a.captured !== !!b.captured) {
    const take = a.captured ? a : b;
    return `${who} can take your ${x.captured} on ${x.capturedAt} either way. With ${take.san} you take the ${take.captured} on ${take.capturedAt} first.`;
  }
  if (x.san.endsWith('+') && !/[+#]$/.test(y.san)) return `${x.san} checks your king after ${a.san}. After ${b.san} it is no longer check.`;
  return '';
}

export function compare(answer: PracticeAnswer, history: PlayedMove[]): Comparison | undefined {
  const { first, reply, revised, disagreement } = answer;
  const counter = reply?.candidates[0];
  const them = SIDE_NAMES[otherSide(first.side)];
  const fen = first.fenBefore;
  const start = history[0]?.fenBefore ?? fen;
  const over = (m: PlayedMove) => outcomeOfLine(start, [...history, m]);
  if (disagreement && counter) {
    const found = (counter.score.mate ?? 0) > 0
      ? `After ${first.san}, the Engine found a forced mate for ${them} starting with ${counter.san}.`
      : `Searching after ${first.san} changed the Engine’s assessment. Try ${counter.san} for ${them}.`;
    return { note: found + ' This turn stays out of the counts.', lines: [] };
  }
  const last = revised ?? first;
  const end = over(last);
  if (end) return { note: end.winner ? `${SIDE_NAMES[end.winner]} wins.` : 'The position is a draw.', lines: [] };
  const better = first.candidates[0];
  const alt = revised ?? (better && better.uci !== first.uci ? playUci(fen, better.uci) : undefined);
  const fallback = (): Comparison | undefined => {
    const next = last.line[1];
    const m = next && readLine(last.fenAfter, [next])[0];
    if (!m) return undefined;
    const note = m.san.endsWith('#') ? `${them} can give mate with ${m.san}.`
      : m.captured ? `After ${last.san}, ${them} can take the ${m.captured} on ${m.capturedAt} with ${m.san}.`
      : `After ${last.san}, the Engine shows ${m.san} for ${them}.`;
    return { note, lines: [] };
  };
  if (!alt || over(alt)) return fallback();
  // A short mating line matters more than a change of material on another
  // square. Use the replay itself, so a drawn or truncated line cannot qualify.
  if ((first.playedScore.mate ?? 0) < 0) {
    const line = preview(start, history, replays(answer)[0]!);
    if (line.length === 4 && line[3]!.san.endsWith('#')) {
      const check = line[1]!;
      const repeat = playUci(alt.fenAfter, check.uci);
      const take = 'Kx' + check.uci.slice(2, 4);
      const defence = repeat && !playSan(check.fenAfter, take) && playSan(repeat.fenAfter, take);
      const mate = `After ${first.san}, ${them} can give checkmate with ${line.slice(1).map(m => m.san).join(' ')}.`;
      const change = defence ? ` After ${alt.san}, ${SIDE_NAMES[first.side]} can answer ${repeat.san} with ${defence.san}.` : '';
      return { note: mate + change, lines: [] };
    }
  }
  // Start with the actual worry. Also test the Engine reply to either
  // decision. A revision can introduce a danger of its own.
  const pairs = [[first, alt, reply?.uci], [first, alt, counter?.uci ?? first.line[1]], [alt, first, revised?.line[1]]] as const;
  let keep: Comparison | undefined;
  let contrast: Comparison | undefined;
  for (const [left, right, uci] of pairs) {
    if (!uci) continue;
    const [a, x] = readLine(fen, [left.uci, uci]);
    const [b, y] = readLine(fen, [right.uci, uci]);
    if (!a || !b || !x) continue;
    const line = (m: LinePly, r?: LinePly): Replay => ({
      id: 'compare', label: r ? `${m.san} ${r.san}` : m.san, moves: r ? [m.uci, r.uci] : [m.uci], then: [],
    });
    // Two pieces may take turns playing a move with the same notation.
    // Losing the rook on h8 does not rule out Re8 from a8.
    if (!y) {
      const substitute = playSan(b.fenAfter, x.san);
      const also = substitute && readLine(b.fenAfter, [substitute.uci])[0];
      if (also && also.from !== x.from) {
        contrast ??= {
          note: `After ${a.san}, ${them} can play ${x.san} from ${x.from}. After ${b.san}, ${also.san} comes from ${also.from}.`,
          lines: [line(a, x), line(b, also)],
        };
        continue;
      }
    }
    const lines = [line(a, x), line(b, y)];
    // A recapture needs a target. If the other move never put a piece
    // there, explain what that move does instead of crediting it with a stop.
    if (!y && x.captured && x.capturedAt === a.to && b.to !== a.to) {
      const idea = moveTrace(right);
      const trade = `After ${a.san}, ${x.san} takes your ${x.captured}${a.captured ? ' back' : ''} on ${a.to}.`;
      contrast ??= { note: idea ? `${trade} ${idea.text}` : trade, lines };
      continue;
    }
    const note = difference(a, b, x, y);
    if (note && (x.san.endsWith('#') || y?.san.endsWith('#'))) return { note, lines };
    if (note) contrast ??= { note, lines };
    if (revised && reply && uci === reply.uci && y) keep = { note: `You tried ${x.san} against ${a.san}. See what happens after ${b.san}.`, lines };
  }
  return contrast ?? keep ?? fallback();
}
