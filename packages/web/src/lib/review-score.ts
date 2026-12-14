// Presentation only. The two lines are the game's score and the variation already on the board.
// Replies come from the saved Review, never a fresh search or a guess about what a player would do.
import type { Candidate } from '@chess-coach/shared/analysis';
import { moveNumberOf, outcomeOfLine, playUci, SIDE_NAMES, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { readLine } from '@chess-coach/shared/coach/explain';

export interface Turn {
  number: number;
  white?: number;
  black?: number;
}

/** Turn numbers come from FEN. Imported studies may start on Black's move, or well after move one. */
export function scoreTurns(game: readonly PlayedMove[], ply: number, count: 3 | 5): Turn[] {
  const start = game[0]?.fenBefore;
  const at = game[ply - 1]?.fenBefore;
  const end = game.at(-1)?.fenBefore;
  if (!start || !at || !end) return [];
  const first = moveNumberOf(start);
  const last = moveNumberOf(end);
  const left = Math.max(first, Math.min(moveNumberOf(at) - Math.floor(count / 2), last - count + 1));
  const offset = turnOf(start) === 'white' ? 1 : 0;
  return Array.from({ length: Math.min(count, last - first + 1) }, (_, i) => {
    const number = left + i;
    const white = (number - first) * 2 + offset;
    return { number, white: white || undefined, black: white < game.length ? white + 1 : undefined };
  });
}

type Source = { fenBefore: string; candidates: readonly Pick<Candidate, 'uci' | 'pv'>[] };

/** Show a saved continuation only while the selected path is its exact prefix. The player may
 * step back, replace a later move, or play on after the saved line runs out. */
export function continuation(
  source: Source | undefined,
  history: readonly PlayedMove[],
  played: readonly PlayedMove[],
): PlayedMove[] {
  const first = played[0];
  if (!source || !first || source.fenBefore !== first.fenBefore) return [];
  const pv = source.candidates.find((c) => c.uci === first.uci)?.pv;
  if (!pv || !played.every((m, i) => m.uci === pv[i])) return [];
  const path = [...history, ...played];
  const start = path[0]!.fenBefore;
  const rest: PlayedMove[] = [];
  for (const uci of pv.slice(played.length, played.length + 5)) {
    if (outcomeOfLine(start, path)) break;
    const move = playUci(path.at(-1)!.fenAfter, uci);
    if (!move) break;
    path.push(move);
    rest.push(move);
  }
  return rest;
}

/** One plain-language caption for the selected Engine move, including en passant and promotion.
 * This describes the move itself. The Coach's full explanation stays with the moment. */
export function moveCaption(move: PlayedMove): string {
  const m = readLine(move.fenBefore, [move.uci])[0];
  if (!m) return move.san;
  const subject = SIDE_NAMES[m.side];
  if (m.san.endsWith('#')) return `${subject} can mate with ${m.san}.`;
  if (m.san.startsWith('O-O')) return `${subject} can castle ${m.san.startsWith('O-O-O') ? 'queenside' : 'kingside'}.`;
  if (m.promotion) return `${subject} can promote to a ${m.promotion} on ${m.to}.`;
  if (m.captured) return `${subject} can take the ${m.captured} on ${m.capturedAt}${m.capturedAt !== m.to ? ' en passant' : ''}.`;
  return `${subject} can move the ${m.role} to ${m.to}.`;
}

/** A short, conditional example is more useful beside the board than repeating the SAN.
 * Quote a recapture only when the saved line takes the piece that just captured. */
export function reviewCaption(best: PlayedMove, reply?: PlayedMove, answer?: PlayedMove): string {
  if (reply && answer) {
    const [first, second, third] = readLine(best.fenBefore, [best.uci, reply.uci, answer.uci]);
    if (first?.captured && !first.promotion && second?.captured && third?.capturedAt === second.to) {
      const response = second.side === 'black' ? '…' + second.san : second.san;
      const follow = third.side === 'black' ? '…' + third.san : third.san;
      return `Take the ${first.captured}. If ${response}, play ${follow}.`;
    }
  }
  return moveCaption(best);
}

/** Ask about taking back only if that exact recapture is in the saved line. */
function recapture(reply: PlayedMove, answer?: PlayedMove) {
  if (!answer || answer.fenBefore !== reply.fenAfter) return;
  const [move, response] = readLine(reply.fenBefore, [reply.uci, answer.uci]);
  if (move?.captured && response?.capturedAt === move.to) return response;
}

export function recaptureQuestion(reply: PlayedMove, answer?: PlayedMove): string | undefined {
  const take = recapture(reply, answer);
  if (take) return `Which piece could ${SIDE_NAMES[take.side]} use to take back?`;
}

export function replyCaption(reply: PlayedMove, answer?: PlayedMove): string {
  const caption = moveCaption(reply);
  const take = recapture(reply, answer);
  return take ? `${caption} ${SIDE_NAMES[take.side]} can take back with ${take.san}.` : caption;
}

/** Describe a capture race, without suggesting that the line is forced.
 * The game supplies the response, the selected alternative its own saved
 * reply and answer. Each arrives from the exact position shown. */
export function reviewTrade(
  played: PlayedMove, response: PlayedMove | undefined, best: PlayedMove, reply?: PlayedMove, answer?: PlayedMove,
  personal = true,
): { played: string; better: string } | undefined {
  const fen = played.fenBefore;
  if (best.fenBefore !== fen || best.uci === played.uci || response?.fenBefore !== played.fenAfter ||
    reply?.fenBefore !== best.fenAfter || answer?.fenBefore !== reply.fenAfter) return;
  const [move, lost] = readLine(fen, [played.uci, response.uci]);
  const [take, hit, retake] = readLine(fen, [best.uci, reply.uci, answer.uci]);
  if (!move || !lost?.captured || !take?.captured || !hit?.captured || !retake?.captured) return;
  if (lost.san.endsWith('#') || lost.to !== move.to || retake.to !== hit.to ||
    [move, lost, take, hit, retake].some((p) => p.promotion || (p.captured && p.capturedAt !== p.to))) return;

  const lead = move.san.endsWith('+') ? 'After the check, the' : 'The';
  const side = SIDE_NAMES[move.side];
  const owner = personal ? 'your' : side + '’s';
  const outcome = `${lead} ${lost.role} takes ${owner} ${lost.captured}.`;
  const notation = (m: typeof hit) => (m.side === 'black' ? '…' : '') + m.san;
  const start = `${personal ? 'Take' : side + ' can take'} the ${take.captured} on ${take.to} first.`;
  if (hit.to === take.to) {
    // Two successive recaptures. Name the piece just taken, with no
    // claim about the final balance after the line continues.
    return {
      played: outcome,
      better: `${start} If ${notation(hit)}, ${notation(retake)} takes the ${retake.captured}.`,
    };
  }

  // A pawn attacks the same piece across both positions only when
  // neither piece moved or was replaced in either sequence.
  const still = hit.role === 'pawn' && [move, lost, take].every((p) =>
    p.from !== hit.from && p.from !== hit.to && p.to !== hit.from && p.to !== hit.to);
  return {
    played: still ? outcome + ` The ${hit.from} pawn still attacks ${owner} ${hit.captured} on ${hit.to}.` : outcome,
    better: `${start} If ${SIDE_NAMES[hit.side]} takes the ${hit.captured} with ${notation(hit)}, ${notation(retake)} takes back.`,
  };
}
