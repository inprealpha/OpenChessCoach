// One controlled comparison. Every row ends BEFORE a possible capture.
// We only ask which move is legal. Grading belongs to the Engine.
import { legalMoves, moveLabel, piecesOf, playLine, playUci, SIDE_NAMES, turnOf, type BoardPiece, type PlayedMove } from '@chess-coach/shared/chess';
import { live, type WhyFirst } from './why-first.ts';

const to = (p: PlayedMove) => p.uci.slice(2, 4);
const from = (p: PlayedMove) => p.uci.slice(0, 2);
const occupant = (fen: string, square: string) => piecesOf(fen).find((piece) => piece.square === square);
const taken = (p: PlayedMove) => occupant(p.fenBefore, to(p));
const of = (p: PlayedMove) => occupant(p.fenBefore, from(p));
const who = (p: BoardPiece) => SIDE_NAMES[p.color];

export type Order = 'First' | 'After' | 'What if';
export interface Trial {
  order: Order;
  setup: PlayedMove[];
  path: PlayedMove[];
  position: PlayedMove;
  question: string;
  answer?: PlayedMove;
}

function samePiece(a?: BoardPiece, b?: BoardPiece): boolean {
  return a?.color === b?.color && a?.role === b?.role;
}

/** Can a different, already ranked reply to the *same* move remove the capture?
 * Replay every later move with the same actors and victims. Never carry SAN,
 * assessments, or the game's history across the fork. */
function instead(p: WhyFirst, alternatives: string[]): PlayedMove[] | undefined {
  if (p.kind !== 'new-capture') return;
  const [first, reply] = p.wait;
  for (const uci of alternatives) {
    if (uci === reply.uci || uci.length !== 4) continue;
    const other = playUci(first.fenAfter, uci);
    if (!other || other.san.startsWith('O-') || (other.san.includes('x') && !taken(other))) continue;
    // Don't compare a new occupant on a square the later sequence uses.
    const moved = [from(other), to(other)];
    if (p.now.some((m) => moved.includes(from(m)) || moved.includes(to(m)))) continue;
    const row = playLine(other.fenAfter, p.now.map((m) => m.uci));
    if (row.length !== p.now.length || row.some((m, i) =>
      !samePiece(of(m), of(p.now[i]!)) || !samePiece(taken(m), taken(p.now[i]!)))) continue;
    const last = row.at(-1)!;
    const moves = legalMoves(last.fenAfter);
    const path = [first, other, ...row];
    if (moves.length && !moves.some((m) => m.slice(2, 4) === p.target.square) && live(p.history, path)) return path;
  }
}

export function trials(p: WhyFirst, alternatives: string[]): Trial[] {
  const lost = p.kind === 'no-recapture';
  const earlier = lost ? p.now.slice(0, -1) : p.now;
  const later = lost ? p.later : p.later.slice(0, -1);
  const extra = instead(p, alternatives);
  function trial(order: Order, path: PlayedMove[], answer?: PlayedMove): Trial {
    const position = path.at(-1)!;
    const square = to(position);
    const target = occupant(position.fenAfter, square)!;
    const side = SIDE_NAMES[turnOf(position.fenAfter)];
    const setup = order === 'First' ? [] : path.slice(0, 2);
    const mover = SIDE_NAMES[turnOf(path[0]!.fenBefore)];
    const scene = order === 'First' ? `${mover} played ${path[0]!.san} first.` :
      order === 'After' ? `Here ${setup[0]!.san} ${setup[1]!.san} came first.` :
      `This time the reply was ${setup[1]!.san}.`;
    const ask = lost ? `Can ${side} take back on ${square}?` : `Can ${side} take the ${target.role} on ${square}?`;
    return { order, setup, path, position, question: `${scene} ${ask}`, answer };
  }
  const rows = [
    trial('First', earlier, lost ? p.now.at(-1)! : undefined),
    trial('After', [...p.wait, ...later], lost ? undefined : p.capture),
  ];
  if (extra) rows.push(trial('What if', extra));
  return rows;
}

// If the rook, bishop or queen's ray was blocked, name the first
// intervening piece on this board. Don't infer why a player moved.
function blocked(p: WhyFirst, board: string): string {
  if (p.kind !== 'new-capture' || !['rook', 'bishop', 'queen'].includes(p.attacker.role)) return '';
  const origin = to(p.wait[1]) === p.attacker.square ? from(p.wait[1]) : p.attacker.square;
  const piece = occupant(board, origin);
  if (!piece || !samePiece(piece, p.attacker)) return '';
  const x = (s: string) => s.charCodeAt(0);
  const y = (s: string) => Number(s[1]);
  const dx = x(p.target.square) - x(origin);
  const dy = y(p.target.square) - y(origin);
  const straight = dx === 0 || dy === 0;
  if (straight ? piece.role === 'bishop' : piece.role === 'rook' || Math.abs(dx) !== Math.abs(dy)) return '';
  for (let i = 1; i < Math.max(Math.abs(dx), Math.abs(dy)); i++) {
    const square = String.fromCharCode(x(origin) + i * Math.sign(dx)) + (y(origin) + i * Math.sign(dy));
    const stop = occupant(board, square);
    if (stop) return `The ${stop.role} on ${square} blocks the ${piece.role} on ${origin}.`;
  }
  return '';
}

export function answer(p: WhyFirst, trial: Trial, tried?: PlayedMove): string {
  const square = to(trial.position);
  const side = SIDE_NAMES[turnOf(trial.position.fenAfter)];
  if (!trial.answer) {
    const why = blocked(p, trial.position.fenAfter);
    if (tried) {
      return `Before ${tried.san}, no ${side} piece could take on ${square}. ${why.replace(' blocks ', ' blocked ')}`.trim();
    }
    const check = trial.position.san.endsWith('+') ? ` ${trial.position.san} gives check.` : '';
    return `No ${side} piece can take on ${square}. ${why}${check}`.trim();
  }
  if (tried && to(tried) !== square) return `You played ${tried.san}. Reset the position and try taking on ${square}.`;
  const move = tried ?? trial.answer;
  const actor = of(move)!;
  const retake = move === p.capture || (move.uci === p.capture.uci && move.fenBefore === p.capture.fenBefore)
    ? p.retakes[0] && playUci(move.fenAfter, p.retakes[0]) : undefined;
  const victim = taken(move)!;
  if (tried) {
    const fact = `${side}’s ${actor.role} took ${who(victim)}’s ${victim.role} on ${square}.`;
    // The board stops here. A legal reply is only an example, and a
    // promotion would change the material beyond this exchange.
    return retake && retake.uci.length === 4
      ? `${fact} If ${who(victim)} plays ${retake.san}, it’s a ${victim.role} for a ${actor.role}.`
      : fact;
  }
  const message = `${side}’s ${actor.role} on ${actor.square} can take the ${victim.role} on ${square}.`;
  return retake ? message + ` ${SIDE_NAMES[turnOf(move.fenAfter)]} can take back with ${retake.san}.` : message;
}

/** A short explanation for a common case, derived only when the same
 * attacked minor piece really can be taken in both orders. */
export function trade(p: WhyFirst, personal = true) {
  const [capture, reply, retake] = p.now;
  if (p.kind !== 'new-capture' || !capture || !reply || !retake) return;
  const a = taken(capture), b = taken(reply), c = taken(retake);
  if (!a || !b || c?.role !== 'pawn' || !['knight', 'bishop'].includes(a.role) || !['knight', 'bishop'].includes(b.role)) return;
  const hit = of(reply)!;
  const after = p.wait[1].fenAfter;
  // It is still our turn after the wait. The same pawn must be on
  // its diagonal to the same piece, not yet able to make a move.
  if (hit.role !== 'pawn' || to(reply) !== to(retake) || of(retake)?.role !== p.target.role) return;
  if ([capture.fenBefore, after].some((fen) => [b, hit].some(({ square, role, color }) => {
    const piece = occupant(fen, square);
    return piece?.role !== role || piece.color !== color;
  }))) return;
  const first = p.wait[0], second = p.wait[1];
  const counter = taken(second);
  const give = taken(first);
  const owner = personal ? 'your' : who(b) + '’s';
  const threat = `${personal ? 'Your' : owner} ${b.role} is under attack.`;
  const advice = `Take the ${a.role} first`;
  const played = !p.replyPlayed ? `If ${who(of(second)!)} replies ${second.san}, ` : give && counter && to(first) === to(second)
    ? `${first.san.endsWith('+') ? 'After the check, the' : 'The'} ${of(second)!.role} takes ${owner} ${counter.role}. `
    : `After ${first.san} ${second.san}, `;
  return {
    played: played + `${played.endsWith(', ') ? 'the' : 'The'} ${hit.role} on ${hit.square} still attacks ${owner} ${b.role} on ${b.square}.`,
    better: `${personal ? 'Take' : who(b) + ' can take'} the ${a.role} on ${a.square} first. If ${who(a)} takes the ${b.role} with ${moveLabel(reply.fenBefore, reply.san)}, ${moveLabel(retake.fenBefore, retake.san)} takes back.`,
    short: `${threat} ${advice} to get a piece in return.`,
    threat, advice,
    branch: `${who(a)} can still take ${owner} ${b.role}. After the recapture, can they take ${owner} ${p.target.role}?`,
  };
}
