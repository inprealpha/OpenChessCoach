// These are decisions from different games. The two continuations are hypotheses.
// Only the history was played. Derive the answers locally, including *absence* of mate.
import {
  INITIAL_FEN, illegalReason, kingStepAttacker, legalMoves, moveLabel, outcomeOf, piecesOf, playLine, playUci, turnOf, type PlayedMove, type Side,
} from '@chess-coach/shared/chess';
import positions from './positions.json' with { type: 'json' };

export type Source = typeof positions[number];
export const openings = new Map(positions.map(p => [p.id, p]));
export const firstPosition = '0cdb67c7ad5a94e7';

export function credit(source: string): string {
  return source === 'lichess' ? 'Lichess rated games, January 2013 · CC0' : 'Mitchell J, Chess Game Dataset (Lichess) · CC0';
}

export const notation = (m: PlayedMove): string => moveLabel(m.fenBefore, m.san);
const withoutCheck = (san: string) => san.replace(/[+#]$/, '');

export type Branch = { take: PlayedMove } & (
  | { result: 'mate'; check: PlayedMove }
  | { result: 'escape'; check: PlayedMove; answer: PlayedMove }
  | { result: 'blocked'; blocker: string }
);

export interface Exercise {
  id: string;
  start: PlayedMove;
  side: Side;
  attack: string;
  first: Branch;
  second: Branch;
  alternative?: PlayedMove;
}

export function occupant(fen: string, square: string) {
  return piecesOf(fen).find(p => p.square === square);
}

/** The first occupied intermediate square on a sliding piece's route. */
function obstruction(fen: string, move: string) {
  const pieces = piecesOf(fen);
  const from = move.slice(0, 2);
  const role = pieces.find(p => p.square === from)?.role;
  const x = from.charCodeAt(0), y = Number(from[1]);
  const dx = move.charCodeAt(2) - x, dy = Number(move[3]) - y;
  const diagonal = Math.abs(dx) === Math.abs(dy);
  if (!(diagonal && (role === 'bishop' || role === 'queen')) &&
      !((!dx || !dy) && (role === 'rook' || role === 'queen'))) return;
  for (let i = 1; i < Math.max(Math.abs(dx), Math.abs(dy)); i++) {
    const sq = String.fromCharCode(x + i * Math.sign(dx)) + (y + i * Math.sign(dy));
    const piece = pieces.find(p => p.square === sq);
    if (piece) return piece;
  }
}

function requireMove(fen: string, uci: string) {
  const played = playUci(fen, uci);
  if (!played) throw new Error('Invalid practice move');
  return played;
}

function mates(fen: string) {
  return legalMoves(fen).filter(m => requireMove(fen, m).san.endsWith('#'));
}

function inspect(take: PlayedMove, attack: string): Branch {
  const fen = take.fenAfter;
  const wins = mates(fen);
  const check = playUci(fen, attack);
  if (wins.length) {
    if (!check || wins.length !== 1 || wins[0] !== attack) throw new Error('Unexpected mate');
    return { take, result: 'mate', check };
  }
  if (!check) {
    const block = obstruction(fen, attack);
    if (!block || block.color === turnOf(fen)) throw new Error('Missing blocker');
    return { take, result: 'blocked', blocker: block.square };
  }
  const answers = legalMoves(check.fenAfter);
  if (!check.san.endsWith('+') || answers.length !== 1) throw new Error('Ambiguous check');
  return { take, result: 'escape', check, answer: requireMove(check.fenAfter, answers[0]!) };
}

export function makeExercise(entry: Source): Exercise {
  const history = entry.moves.split(' ');
  const played = playLine(INITIAL_FEN, history);
  const start = played.at(-1);
  if (!start?.san.includes('x') || history.length !== played.length) throw new Error('Invalid practice game');
  const fen = start.fenAfter;
  const takes = legalMoves(fen).filter(m => m.slice(2) === start.uci.slice(2));
  if (takes.length !== 2 || !takes.includes(entry.consider)) throw new Error('Expected two recaptures');
  const first = inspect(requireMove(fen, entry.consider), entry.threat);
  const second = inspect(requireMove(fen, takes.find(m => m !== entry.consider)!), entry.threat);
  const alternative = entry.alternative ? requireMove(fen, entry.alternative) : undefined;
  if ((first.result === 'mate' && second.result === 'mate') !== !!alternative ||
      (alternative && mates(alternative.fenAfter).length)) throw new Error('Missing alternative');
  return { start, first, second, attack: entry.threat, alternative, id: entry.id, side: turnOf(fen) };
}

const cache = new Map<string, Exercise>();
export function exercise(id: string): Exercise {
  const entry = openings.get(id);
  if (!entry) throw new Error('Unknown practice position');
  if (!cache.has(id)) cache.set(id, makeExercise(entry));
  return cache.get(id)!;
}

/** In a question, a label can say where a move went but never give away checkmate. */
export function trialMove(m: PlayedMove): string {
  return withoutCheck(notation(m));
}

export function witness(line: Branch): string {
  if (line.result === 'blocked') return line.blocker;
  if (line.result === 'mate') return 'mate';
  return line.answer.uci;
}

export function reasonForTry(fen: string, move: string): string {
  const from = move.slice(0, 2), to = move.slice(2, 4);
  const piece = occupant(fen, from);
  if (!piece || piece.color !== turnOf(fen)) return 'Choose a piece of the side to move.';
  const played = playUci(fen, move);
  if (played) {
    if (outcomeOf(played.fenAfter)?.reason === 'checkmate') return played.san + ' is mate.';
    if (!played.san.includes('+')) return played.san + ' gives no check.';
    const answer = requireMove(played.fenAfter, legalMoves(played.fenAfter)[0]!);
    return 'After ' + played.san + ', ' + answer.san + ' answers the check.';
  }
  const block = obstruction(fen, move);
  if (block) return 'The ' + block.role + ' on ' + block.square + ' blocks the way to ' + to + '.';
  const target = occupant(fen, to);
  if (target?.color === piece.color) return 'Your ' + target.role + ' is still on ' + to + '.';
  const guard = piece.role === 'king' && kingStepAttacker(fen, to);
  if (guard) return 'The ' + guard.role + ' on ' + guard.square + ' covers ' + to + '.';
  return illegalReason(fen, from, to) ?? 'The ' + piece.role + ' on ' + from + ' can’t move to ' + to + '.';
}
