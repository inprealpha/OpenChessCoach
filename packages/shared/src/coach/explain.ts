// The explainability layer between the Engine and the Coach. A raw Engine line shows best play
// from both sides and hides the why: what a move takes or attacks, what it leaves to be taken, and
// what its line wins or loses. This reads those facts off the board and the Engine's own lines, so
// the Coach explains them instead of working them out from a string of moves.
// Every fact is the board as it stands or what happens in an Engine line, and one that could be
// beside the point (a piece that can be taken, an attack) is kept only when the line takes that
// piece: a wrong or idle fact is worse than none, because the Coach repeats it. Each fact names its
// pieces and squares, so it can be drawn as well as said.
import { attacks, between, kingAttacks, ray } from 'chessops/attacks';
import { SquareSet } from 'chessops/squareSet';
import type { Role } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMoves, moveNumberOf, otherSide, playUci, positionFromFen, SIDE_NAMES, type Side } from '../chess.ts';
import type { Score } from '../engine.ts';
import { isForcing, nullMoveFen } from '../threat.ts';

type Position = ReturnType<typeof positionFromFen>;

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };
/** The longest forcing sequence counted in a line, in plies. */
const COUNTED_PLIES = 10;
/** How soon a line must take a piece to confirm it can be taken, in plies. */
const CONFIRM_PLIES = 6;
/** How far past the counted moves the line is counted again, to check the count stands, in plies. */
const SETTLE_PLIES = 10;
/** Material swings smaller than this, in pawns, are left unsaid: a pawn here or there is where Engine lines are least reliable. */
const MIN_GAIN = 2;
/** How far, in pawns, the Engine's score must lean the count's way, beyond the material already on the board. */
const AGREEMENT = 1.5;
const PROMOTIONS: Record<string, Role> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
const HOME: Record<string, Role> = { b1: 'knight', g1: 'knight', c1: 'bishop', f1: 'bishop', b8: 'knight', g8: 'knight', c8: 'bishop', f8: 'bishop' };
const NUMBERS = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

/** A piece and the square it stands on. */
export interface PieceAt {
  side: Side;
  role: Role;
  square: string;
}

/** One move of an Engine line, as the board shows it. */
export interface LinePly {
  uci: string;
  san: string;
  side: Side;
  role: Role;
  from: string;
  to: string;
  captured?: Role;
  /** Where the taken piece stood: `to`, except en passant. */
  capturedAt?: string;
  promotion?: Role;
  fenAfter: string;
}

/** Plays a line of UCI moves from `fen`, stopping at the first illegal one. */
export function readLine(fen: string, ucis: readonly string[]): LinePly[] {
  const out: LinePly[] = [];
  let current = fen;
  for (const uci of ucis) {
    const played = playUci(current, uci);
    if (!played) break;
    const board = positionFromFen(current).board;
    const from = parseSquare(played.uci.slice(0, 2)) as number;
    const to = parseSquare(played.uci.slice(2, 4)) as number;
    const mover = board.get(from);
    if (!mover) break;
    const target = board.get(to);
    // En passant: a pawn moving sideways onto an empty square takes a pawn.
    const enPassant = mover.role === 'pawn' && !target && from % 8 !== to % 8;
    const captured = target && target.color !== mover.color ? target.role : enPassant ? 'pawn' : undefined;
    const promotion = PROMOTIONS[played.uci[4] ?? ''];
    out.push({
      uci: played.uci,
      san: played.san,
      side: mover.color,
      role: mover.role,
      from: makeSquare(from),
      to: makeSquare(to),
      ...(captured ? { captured, capturedAt: makeSquare(enPassant ? (from & ~7) | (to & 7) : to) } : {}),
      ...(promotion ? { promotion } : {}),
      fenAfter: played.fenAfter,
    });
    current = played.fenAfter;
  }
  return out;
}

const forcing = (p: LinePly) => isForcing(p.san);

/**
 * The plies of a line whose material counts: its first move and the forcing sequence right after
 * it (captures, promotions, checks and answers to a check), up to the first quiet move. Further on,
 * the Engine's line is a guess at best play. A count that stops in the middle of an exchange leaves
 * that whole exchange out.
 */
function counted(plies: readonly LinePly[]): readonly LinePly[] {
  let end = Math.min(1, plies.length);
  while (end < Math.min(plies.length, COUNTED_PLIES) && (forcing(plies[end] as LinePly) || /[+#]$/.test(plies[end - 1]?.san ?? ''))) end++;
  // If the taker or a newly promoted piece is taken next (the count's limit cut the exchange)
  // or can be taken (the line ends there), leave the whole unfinished exchange out.
  const last = plies[end - 1];
  const next = plies[end];
  const unfinished = (last?.captured || last?.promotion) && (next ? next.capturedAt === last.to : loosePieces(last.fenAfter).some((l) => l.piece.square === last.to));
  if (unfinished) {
    while (end > 0 && (plies[end - 1]?.captured || plies[end - 1]?.promotion)) end--;
  }
  return plies.slice(0, end);
}

/** What a line leads to for one side, counted in material over the forcing sequence after its first move (see `counted`). */
export interface LineOutcome {
  side: Side;
  /** What each side takes, with equal values cancelled (a knight for a bishop is a trade). */
  gains: Role[];
  losses: Role[];
  /** Promoted pieces still on the board at the end of the count. */
  promotions?: PieceAt[];
  /** Material gained by `side`, in pawns: Infinity for a mate by `side`, -Infinity against it. */
  gain: number;
  /** False when counting further into the line changes the count by a piece's worth or more, unless a loss only grows. */
  settled: boolean;
  /** Not settled because a win only grows. Enough for what a move missed (`missedWin`), not for a threat, which it would find everywhere. */
  grows?: true;
  /** The moves the outcome is read from, so it is plain when it happens. */
  line: string[];
  /**
   * A mate in `in` moves of the mating side, in the line or beyond it as the score shows. For a mate
   * the line shows with every reply forced, so its end is the only one: the mated king's own pieces
   * that block it in, and the pieces that protect the one giving mate when it stands next to the king.
   */
  mate?: { by: Side; in: number; boxedBy?: PieceAt[]; giver?: PieceAt; also?: PieceAt; guardedBy?: PieceAt[]; discovery?: Discovery };
  /** A line ending in a stalemate, named for the side left without a legal move. */
  stalemate?: Side;
}

/**
 * What a line leads to for `side`: the material each side takes, or a mate. `score` is the Engine's
 * score at the line's start from `side`'s point of view, for a mate the line is too short to show.
 */
export function lineOutcome(side: Side, plies: readonly LinePly[], score?: Score): LineOutcome {
  const base = { side, gains: [], losses: [], settled: true, line: [] };
  const last = plies.at(-1);
  if (last?.san.endsWith('#')) {
    const mate = { by: last.side, in: plies.filter((p) => p.side === last.side).length };
    // With a choice of replies on the way, the mating position is one of several: its details are not said.
    const forced = plies.every((p, i) => i === 0 || p.side === last.side || legalMoves((plies[i - 1] as LinePly).fenAfter).length === 1);
    const [giver, also] = checkersOf(last.fenAfter);
    const details = forced && giver ? {
      boxedBy: ownNeighbours(last.fenAfter, otherSide(last.side)),
      giver,
      ...(also ? { also } : {}),
      guardedBy: guardsNextToKing(last.fenAfter, giver),
      ...discoveryOf(last, giver, also),
    } : {};
    return { ...base, line: plies.map((p) => p.san), mate: { ...mate, ...details }, gain: last.side === side ? Infinity : -Infinity };
  }
  if (last && plies.length <= COUNTED_PLIES && positionFromFen(last.fenAfter).isStalemate()) {
    return { ...base, line: plies.map((p) => p.san), stalemate: otherSide(last.side), gain: 0 };
  }
  if (score?.mate !== undefined && score.mate !== 0) {
    const by = score.mate > 0 ? side : otherSide(side);
    return { ...base, mate: { by, in: Math.abs(score.mate) }, gain: by === side ? Infinity : -Infinity };
  }
  const line = counted(plies);
  const now = tally(side, line);
  // A count the next moves undo (a knight trapped in the corner where it took a rook) is not the end
  // of it. Counted again up to the last quiet moment a little further on, the line can only silence
  // the count, never make one: deep in a line the Engine's moves are a guess.
  let end = line.length;
  for (let e = line.length + 2; e <= Math.min(plies.length, line.length + SETTLE_PLIES); e++) {
    if (!forcing(plies[e - 2] as LinePly) && !forcing(plies[e - 1] as LinePly)) end = e;
  }
  // A loss that only grows from there is not undone: when a bishop goes after the queen, the queen went.
  const change = tally(side, plies.slice(0, end)).gain - now.gain;
  const worse = now.gain <= -MIN_GAIN && change < 0;
  const settled = worse || Math.abs(change) < MIN_GAIN;
  return { ...base, ...now, line: line.map((p) => p.san), settled, ...(!settled && now.gain >= MIN_GAIN && change > 0 ? { grows: true } : {}) };
}

/** What `side` comes out with over all of `plies`, however quiet the moves between the captures. */
export function materialOver(side: Side, plies: readonly LinePly[]): LineOutcome {
  return { side, ...tally(side, plies), settled: true, line: plies.map((p) => p.san) };
}

/** What each side takes in `line`, keeping a pawn's change in value separate from captures. */
function tally(side: Side, line: readonly LinePly[]): Pick<LineOutcome, 'gains' | 'losses' | 'promotions' | 'gain'> {
  const gains: Role[] = [];
  const losses: Role[] = [];
  const promoted = new Map<string, PieceAt>();
  for (const p of line) {
    if (p.captured) {
      // A pawn that promotes and is taken in this line cost its side the original pawn.
      const taken = promoted.delete(p.capturedAt ?? p.to) ? 'pawn' : p.captured;
      (p.side === side ? gains : losses).push(taken);
    }
    const role = p.promotion ?? promoted.get(p.from)?.role;
    if (role) {
      promoted.delete(p.from);
      promoted.set(p.to, { side: p.side, role, square: p.to });
    }
  }
  // Cancel like pieces first. Trading a bishop for the first knight in
  // the list may hide a bishop taken later and misname the extra piece.
  for (const exact of [true, false]) {
    for (const g of [...gains]) {
      const i = losses.findIndex((l) => exact ? l === g : VALUE[l] === VALUE[g]);
      if (i >= 0) {
        losses.splice(i, 1);
        gains.splice(gains.indexOf(g), 1);
      }
    }
  }
  let gain = worth(gains) - worth(losses);
  for (const p of promoted.values()) gain += (p.side === side ? 1 : -1) * (VALUE[p.role] - VALUE.pawn);
  return { gains, losses, gain, ...(promoted.size ? { promotions: [...promoted.values()] } : {}) };
}

/**
 * Whether a line's outcome is worth telling the Coach: a mate, or at least a piece's worth of
 * material that stands and that the Engine's score agrees with. `fen` is where the line
 * starts and `score` the Engine's score of it, from `o.side`'s point of view. Scores grow slower than
 * material, so the score need only lean the same way beyond the material already on the board.
 */
export function worthSaying(o: LineOutcome, fen: string, score: Score): boolean {
  if (o.mate) return score.mate !== undefined && score.mate !== 0 && score.mate > 0 === (o.mate.by === o.side);
  if (o.stalemate) return score.cp !== undefined && Math.abs(score.cp) <= 1;
  if (Math.abs(o.gain) < MIN_GAIN || !o.settled) return false;
  if (score.mate !== undefined) return o.gain > 0 === score.mate > 0;
  const lean = Math.max(-12, Math.min(12, score.cp / 100)) - materialBalance(fen, o.side);
  return Math.sign(lean) === Math.sign(o.gain) && Math.abs(lean) >= Math.max(AGREEMENT, 0.4 * Math.abs(o.gain));
}

/** Whether a line that was passed up won something: as `worthSaying`, and also where more goes further on. */
export const missedWin = (o: LineOutcome, fen: string, score: Score): boolean => o.gain > 0 && worthSaying(o.grows ? { ...o, settled: true } : o, fen, score);

/** `side`'s material minus the other side's, in pawns. */
export function materialBalance(fen: string, side: Side, value = VALUE): number {
  let total = 0;
  for (const [, piece] of positionFromFen(fen).board) total += piece.color === side ? value[piece.role] : -value[piece.role];
  return total;
}

/** "White wins a knight", "Black gives up a rook for a knight", "White mates in 2 (…)". */
export function describeOutcome(o: LineOutcome, withMoves = true): string {
  // The moves it happens over, so a loss a few moves on isn't read as the move's own; left out where
  // no move may be named, as after a move that isn't the Lesson's.
  const over = withMoves && o.line.length > 1 ? ` (${o.line.join(' ')})` : '';
  if (o.stalemate) return `the line ends in stalemate${over}. ${SIDE_NAMES[o.stalemate]} has no legal move and is not in check`;
  if (o.mate) {
    const { by, boxedBy = [], giver, guardedBy = [], discovery } = o.mate;
    // A mate in one is one event, the move itself or the very next one, never a capture and then a mate.
    const parts = [`${o.mate.in > 1 ? `${SIDE_NAMES[by]} mates in ${o.mate.in}` : by === o.side ? 'it is checkmate' : `${SIDE_NAMES[by]}'s next move is checkmate`}${over}`];
    if (discovery) parts.push(describeDiscovery(discovery));
    if (boxedBy.length) parts.push(`at the end, ${SIDE_NAMES[otherSide(by)]}'s own ${pieceList(boxedBy)} ${boxedBy.length > 1 ? 'block' : 'blocks'} its king in`);
    if (giver && guardedBy.length) parts.push(`the ${giver.role} giving mate on ${giver.square} is protected by ${list(guardedBy.map(named))}`);
    return parts.join('; ');
  }
  const name = SIDE_NAMES[o.side];
  const { gains, losses } = o;
  const parts: string[] = [];
  if (gains.length && losses.length) {
    parts.push(worth(gains) >= worth(losses) ? `${name} wins ${pieces(gains)} for ${pieces(losses)}` : `${name} gives up ${pieces(losses)} for ${pieces(gains)}`);
  } else if (gains.length) parts.push(`${name} wins ${pieces(gains)}`);
  else if (losses.length) parts.push(`${name} loses ${pieces(losses)}`);
  let subject = parts.length ? o.side : undefined;
  for (const p of o.promotions ?? []) {
    parts.push(`${p.side === subject ? '' : SIDE_NAMES[p.side] + ' '}promotes a pawn to a ${p.role}`);
    subject = p.side;
  }
  return `${list(parts) || 'material stays level'}${over}`;
}

/** A piece that the other side could take now and come out ahead: nothing defends it, or a cheaper piece attacks it. */
export interface LoosePiece {
  piece: PieceAt;
  /** The cheapest piece that can take it. */
  attacker: PieceAt;
  /** A legal recapture after this specific attacker takes, when the capture can be played. */
  defended: boolean;
  /** One piece that covers the square but cannot legally recapture there. */
  guard?: PieceAt;
  /** Nothing defended it before the move this one answers either, so that move didn't take a guard away. */
  neverDefended?: true;
}

/** Every piece in `fen` that the other side could take now and come out ahead, counting only legal captures. */
export function loosePieces(fen: string): LoosePiece[] {
  const pos = positionFromFen(fen);
  const passed = nullMoveFen(fen);
  // Captures are legal or not for the side that would make them; with the side to move in check
  // there is no position where the other side moves, and every attack counts.
  const capturer = (side: Side) => (side === pos.turn ? pos : passed ? positionFromFen(passed) : undefined);
  const out: LoosePiece[] = [];
  for (const [sq, piece] of pos.board) {
    if (piece.role === 'king') continue;
    const enemy = otherSide(piece.color);
    const mover = capturer(enemy);
    const takers = mover ? legalTakers(mover, sq) : [...pos.kingAttackers(sq, enemy, pos.board.occupied)];
    const cheapest = takers.sort((a, b) => rank(pos.board.get(a)?.role) - rank(pos.board.get(b)?.role))[0];
    const role = cheapest === undefined ? undefined : pos.board.get(cheapest)?.role;
    if (cheapest === undefined || !role) continue;
    // Defended means it can be taken back, legally: not by a pinned piece, nor by a king the taker is protected against.
    const defended = mover ? legalTakers(played(mover, cheapest, sq), sq).length > 0 : pos.kingAttackers(sq, piece.color, pos.board.occupied).nonEmpty();
    if (role === 'king' ? defended : defended && VALUE[role] >= VALUE[piece.role]) continue;
    const loose: LoosePiece = {
      piece: { side: piece.color, role: piece.role, square: makeSquare(sq) },
      attacker: { side: enemy, role, square: makeSquare(cheapest) },
      defended,
    };
    // A king can guard f2 but be unable to take back there. A pinned defender
    // can count geometrically too. Only say so where the capture was tested.
    if (mover && !defended) {
      const from = pos.kingAttackers(sq, piece.color, pos.board.occupied).first();
      const guard = from === undefined ? undefined : pos.board.get(from);
      if (guard && from !== undefined) loose.guard = { side: guard.color, role: guard.role, square: makeSquare(from) };
    }
    out.push(loose);
  }
  return out;
}

/** What taking a piece comes to, in pawns: its value, less the taker's where that can be taken back. */
const priceOf = (l: LoosePiece): number => VALUE[l.piece.role] - (l.defended ? VALUE[l.attacker.role] : 0);

/** Whether the other side can simply take a rook or the queen of `side` in `fen`: more than a minor piece, whatever takes back. */
export const canLoseRookOrQueen = (fen: string, side: Side): boolean => loosePieces(fen).some((l) => l.piece.side === side && priceOf(l) >= VALUE.rook);

/**
 * Why the piece on `square`, whose side is to move, can't get away from what attacks it: it is pinned to its king, or it is
 * lost wherever it goes, for at least two pawns more than it takes there. Undefined for a piece that can, and for a pawn.
 */
export function held(fen: string, square: string): 'pinned' | 'trapped' | undefined {
  const pos = positionFromFen(fen);
  const from = parseSquare(square) as number;
  // In check, it is the check that keeps the piece where it is.
  if (pos.isCheck() || pos.board.get(from)?.color !== pos.turn) return undefined;
  const costs = (at: string, side: Side, after: string): number => {
    const loose = loosePieces(after).find((l) => l.piece.square === at && l.piece.side === side);
    return loose ? priceOf(loose) : 0;
  };
  if (pos.board.get(from)?.role === 'pawn' || costs(square, pos.turn, fen) < MIN_GAIN) return undefined;
  const goes = legalMoves(fen).filter((u) => u.startsWith(square)).flatMap((u) => readLine(fen, [u]));
  if (goes.some((p) => p.san.endsWith('#') || costs(p.to, p.side, p.fenAfter) - (p.captured ? VALUE[p.captured] : 0) < MIN_GAIN)) return undefined;
  return pos.ctx().blockers.has(from) ? 'pinned' : 'trapped';
}

/** The squares of the pieces of the side to move in `pos` that can legally take on `square`. */
function legalTakers(pos: Position, square: number): number[] {
  return [...pos.kingAttackers(square, pos.turn, pos.board.occupied)].filter((from) => pos.isLegal(capture(pos, from, square)));
}

/** `pos` after the piece on `from` takes on `square`. */
function played(pos: Position, from: number, square: number): Position {
  const next = pos.clone();
  next.play(capture(pos, from, square));
  return next;
}

/** A move onto `to`, promoting to a queen if it is a pawn reaching the last rank. */
function capture(pos: Position, from: number, to: number) {
  const promotes = pos.board.get(from)?.role === 'pawn' && (to >> 3 === 0 || to >> 3 === 7);
  return { from, to, ...(promotes ? { promotion: 'queen' as const } : {}) };
}

/** Whether `line` takes the piece standing on `square` at its start, there, within `limit` plies, before it moves. */
function takenThere(line: readonly LinePly[], square: string, limit: number): boolean {
  for (const p of line.slice(0, limit)) {
    if (p.capturedAt === square) return true;
    if (p.from === square) return false;
  }
  return false;
}

/** The squares where the piece standing on `square` at the line's start takes something, following it as it moves, until it is taken. */
function takesOn(line: readonly LinePly[], square: string, limit: number): string[] {
  let at = square;
  const out: string[] = [];
  for (const p of line.slice(0, limit)) {
    if (p.from === at) {
      if (p.capturedAt) out.push(p.capturedAt);
      at = p.to;
    } else if (p.capturedAt === at) break;
  }
  return out;
}

/** One fact about a move, naming the pieces and squares involved. */
export type MoveFact =
  /**
   * `trade` says what the capture comes to when the line takes back: a capture alone reads as a piece
   * won. `retakes` is what the taken piece had itself just taken on that square.
   */
  | { kind: 'takes'; piece: PieceAt; enPassantTo?: string; trade?: Trade; retakes?: Role }
  | { kind: 'castles'; wing: 'king' | 'queen' }
  | { kind: 'promotes'; role: Role }
  | { kind: 'check' | 'checkmate'; discovery?: Discovery }
  | { kind: 'develops'; piece: PieceAt }
  | { kind: 'only-move' }
  /**
   * The mover was in check from `checker` (and `also`, in a double check), and the move gets out of
   * it: by blocking the check, moving the king, or taking the checker with another piece.
   */
  | { kind: 'answers-check'; how: 'blocks' | 'king' | 'takes'; checker: PieceAt; also?: PieceAt }
  /** The moved piece attacks two or more pieces at once (the king counting, when it gives check) and goes on to take one. */
  | { kind: 'double-attack'; by: PieceAt; targets: PieceAt[] }
  /** Pieces that can be taken now and couldn't before, by the moved piece or one it uncovered, which the line takes. */
  | { kind: 'attacks'; targets: LoosePiece[] }
  /**
   * One of the mover's pieces that can be taken after the move, and the line takes; `moved` when it
   * is the moved piece, `wasLoose` when it could be taken before too, `already` when that was by the
   * same piece and for the same reason, so the move didn't cause it, and `unguarded` when the moved
   * piece guarded it before the move and no longer does: the cause, not only the result.
   */
  | { kind: 'leaves'; loose: LoosePiece; moved: boolean; wasLoose: boolean; unguarded?: true; already?: true }
  /** The moved piece can be taken where it lands, though the line doesn't: only for a move the Coach recommends (see `landsOpen`). */
  | { kind: 'lands-open'; loose: LoosePiece }
  /** A check along a line with `behind` beyond the king on it, which the checking piece goes on to take. */
  | { kind: 'skewer'; king: PieceAt; behind: PieceAt }
  /** The moved piece guarded `square` and no longer does, and the reply goes there and uses it. */
  | { kind: 'stops-guarding'; square: string; next: PieceAt }
  /** A checking reply was possible before, but the pawn that could block it just advanced too far. */
  | { kind: 'lost-block'; from: string; to: string; block: string; checker: PieceAt }
  /** Pieces that attack the moved piece but can't take it, because `by` pins them to their own king. */
  | { kind: 'pinned-attackers'; pins: { piece: PieceAt; by: PieceAt }[] }
  | { kind: 'gives-up-castling'; wings: ('king' | 'queen')[] }
  /** The king's move leaves these of its own pieces no squares to go to. */
  | { kind: 'blocks'; pieces: PieceAt[] };

/** What a capture comes to when the line answers it with another. */
export interface Trade {
  /** The piece that takes back on the same square next, and what it takes there: the piece that just captured. */
  back?: { by: PieceAt; taken: Role };
  /** Both sides take equal value over the forcing moves, and the line a little further on agrees. */
  even: boolean;
}

/** The move `fen` came from, and the position it was played in. */
export interface Previous {
  fen: string;
  uci: string;
}

/**
 * What a move does on the board. `line` is the Engine's line after the move, starting with the
 * reply: a piece that can be taken is mentioned only when that line soon takes it where it stands.
 * `previous` is the move this one answers: a trade it began is counted from there.
 */
export function moveFacts(fen: string, uci: string, line: readonly string[], previous?: Previous): MoveFact[] {
  const [move] = readLine(fen, [uci]);
  if (!move) return [];
  const after = move.fenAfter;
  const rest = readLine(after, line);
  const taken = (square: string) => takenThere(rest, square, CONFIRM_PLIES);
  const loose = { before: loosePieces(fen), after: loosePieces(after).map((l) => (previous && l.piece.side !== move.side && !guarded(previous.fen, l.piece) ? { ...l, neverDefended: true as const } : l)) };
  const own = ownFacts(fen, move).map((f) => (f.kind === 'takes' ? { ...f, ...tradeOf(move, rest, previous) } : f));
  return [...own, ...attackFacts(fen, move, rest, loose, taken), ...exposureFacts(fen, move, rest, loose, taken)];
}

/** What a capture comes to with the line after it, counted from the capture it answers, if it answers one. */
function tradeOf(move: LinePly, rest: readonly LinePly[], previous?: Previous): { trade?: Trade; retakes?: Role } {
  const before = previous ? readLine(previous.fen, [previous.uci]).filter((p) => p.captured) : [];
  const retakes = before[0]?.captured && before[0].to === move.capturedAt ? { retakes: before[0].captured } : {};
  const line = [...before, move, ...rest];
  const o = lineOutcome(move.side, line);
  const answered = line.slice(0, o.line.length).some((p) => p.captured && p.side !== move.side);
  const reply = rest[0];
  const back = reply?.capturedAt === move.to ? { back: { by: { side: reply.side, role: reply.role, square: reply.from }, taken: move.promotion ?? move.role } } : {};
  const even = answered && o.settled && !o.mate && !o.promotions && o.gain === 0;
  return back.back || even ? { ...retakes, trade: { ...back, even } } : retakes;
}

/** The pieces that can be taken before the move and after it. */
interface Loose {
  before: LoosePiece[];
  after: LoosePiece[];
}

/**
 * Whether the piece a move puts on a square can be taken there at a profit, by the board alone. The
 * line that declines it has a better move, not a safe piece to look at, so a Coach that recommends
 * the move must not call the piece safe. Not for a capture, whose trade the line shows.
 */
export function landsOpen(fen: string, uci: string): Extract<MoveFact, { kind: 'lands-open' }> | undefined {
  const [move] = readLine(fen, [uci]);
  if (!move || move.captured) return undefined;
  const loose = loosePieces(move.fenAfter).find((l) => l.piece.square === move.to);
  return loose && { kind: 'lands-open', loose };
}

/** What the move itself is: the only move, a capture, castling, a promotion, a check, development, a king walk. */
function ownFacts(fen: string, move: LinePly): MoveFact[] {
  const facts: MoveFact[] = [];
  if (legalMoves(fen).length === 1) facts.push({ kind: 'only-move' });
  // A move made in check is first of all the answer to it: that is what the Player needs to hear
  // before anything else the move does, and why "develops" would point the wrong way.
  const [checker, also] = checkersOf(fen);
  if (checker) {
    const how = move.role === 'king' ? 'king' : move.capturedAt === checker.square ? 'takes' : 'blocks';
    facts.push({ kind: 'answers-check', how, checker, ...(also ? { also } : {}) });
  }
  if (move.san.startsWith('O-O')) facts.push({ kind: 'castles', wing: move.san.startsWith('O-O-O') ? 'queen' : 'king' });
  else if (move.captured && move.capturedAt) {
    const piece = { side: otherSide(move.side), role: move.captured, square: move.capturedAt };
    facts.push({ kind: 'takes', piece, ...(move.capturedAt !== move.to ? { enPassantTo: move.to } : {}) });
  }
  if (move.promotion) facts.push({ kind: 'promotes', role: move.promotion });
  if (/[+#]$/.test(move.san)) {
    const [first, second] = checkersOf(move.fenAfter);
    facts.push({ kind: move.san.endsWith('#') ? 'checkmate' : 'check', ...(first && discoveryOf(move, first, second)) });
  }
  if (!checker && HOME[move.from] === move.role && move.from[1] === (move.side === 'white' ? '1' : '8')) facts.push({ kind: 'develops', piece: { side: move.side, role: move.role, square: move.to } });
  // A king walk is what costs castling worth a word, and what can box in its own pieces; a king
  // forced out of check had no choice.
  if (move.role === 'king' && !move.san.startsWith('O-O') && !checker) {
    const castling = castlingLost(fen, move.fenAfter, move.side);
    if (castling.length) facts.push({ kind: 'gives-up-castling', wings: castling });
    const blocked = blockedByKing(fen, move);
    if (blocked.length) facts.push({ kind: 'blocks', pieces: blocked });
  }
  return facts;
}

/** What the move attacks: a double attack or a skewer the moved piece goes on to win, or pieces it uncovered an attack on. */
function attackFacts(fen: string, move: LinePly, rest: readonly LinePly[], { before, after }: Loose, taken: (square: string) => boolean): MoveFact[] {
  const board = positionFromFen(fen).board;
  // Pieces that can be taken now and couldn't before, unless by the same piece that already attacked
  // them: then the move only took away a defender, and that is not an attack it made.
  const attacked = after.filter((l) => {
    if (l.piece.side === move.side || before.some((b) => b.piece.square === l.piece.square && b.piece.role === l.piece.role)) return false;
    if (l.attacker.square === move.to) return true;
    const from = parseSquare(l.attacker.square) as number;
    const old = board.get(from);
    return !(old?.role === l.attacker.role && attacks(old, from, board.occupied).has(parseSquare(l.piece.square) as number));
  });
  const facts: MoveFact[] = [];
  const ownTakes = takesOn(rest, move.to, CONFIRM_PLIES);
  const check = /[+#]$/.test(move.san);
  if (attacked.some((l) => taken(l.piece.square))) {
    const king = check ? checkedKing(move) : undefined;
    const byMoved = attacked.filter((l) => l.attacker.square === move.to);
    const double = byMoved.length + (king ? 1 : 0) > 1 && byMoved.some((l) => ownTakes.includes(l.piece.square));
    if (double) facts.push({ kind: 'double-attack', by: { side: move.side, role: move.promotion ?? move.role, square: move.to }, targets: [...(king ? [king] : []), ...byMoved.map((l) => l.piece)] });
    const others = (double ? attacked.filter((l) => l.attacker.square !== move.to) : attacked).filter((l) => taken(l.piece.square));
    if (others.length) facts.push({ kind: 'attacks', targets: others });
  }
  const behind = check ? behindKing(move) : undefined;
  if (behind && ownTakes.includes(behind.behind.square)) facts.push({ kind: 'skewer', ...behind });
  return facts;
}

/** What the move exposes: its own pieces left to be taken, a square it stops guarding, and a pin that saves it. */
function exposureFacts(fen: string, move: LinePly, rest: readonly LinePly[], loose: Loose, taken: (square: string) => boolean): MoveFact[] {
  const after = move.fenAfter;
  const before = loose.before;
  const facts: MoveFact[] = [];
  for (const l of loose.after.filter((x) => x.piece.side === move.side && taken(x.piece.square))) {
    const moved = l.piece.square === move.to;
    // Taking a piece worth as much or more is a trade, even when the taker can be taken back.
    if (moved && move.captured && VALUE[move.captured] >= VALUE[move.role]) continue;
    const square = moved ? move.from : l.piece.square;
    const was = before.find((b) => b.piece.square === square && b.piece.side === move.side && b.piece.role === l.piece.role);
    const wasLoose = was !== undefined;
    const already = !moved && was?.attacker.square === l.attacker.square && was.defended === l.defended;
    // The moved piece was what kept it safe: it guarded the piece before the move and doesn't after.
    const at = parseSquare(l.piece.square) as number;
    const unguarded = !moved && !wasLoose && guards(fen, move.from).has(at) && !guards(after, move.to).has(at);
    facts.push({ kind: 'leaves', loose: l, moved, wasLoose, ...(unguarded ? { unguarded: true as const } : {}), ...(already ? { already: true as const } : {}) });
  }
  // A square the moved piece guarded and no longer does, which the reply goes to and uses: it takes
  // or checks there, or takes from there later in the line. Not when a king steps in, nor when
  // another piece still guards it, nor when the reply just takes a piece already said to be left.
  const reply = rest[0];
  if (move.role === 'pawn' && reply?.san.endsWith('#')) {
    const lost = lostBlock(fen, move, reply);
    if (lost) facts.push(lost);
  }
  if (reply && reply.role !== 'king' && reply.to !== move.to && !facts.some((f) => f.kind === 'leaves' && f.loose.piece.square === reply.to)) {
    const uses = forcing(reply) || takesOn(rest.slice(1), reply.to, CONFIRM_PLIES).length > 0;
    const square = parseSquare(reply.to) as number;
    const lost = guards(fen, move.from).has(square) && !guards(after, move.to).has(square);
    if (uses && lost && legalTakers(positionFromFen(reply.fenAfter), square).length === 0) {
      facts.push({ kind: 'stops-guarding', square: reply.to, next: { side: reply.side, role: reply.role, square: reply.to } });
    }
  }
  // Only when nothing else can take it either, and the line doesn't: otherwise the pin is beside the point.
  const to = parseSquare(move.to) as number;
  const pinned = pinnedAttackers(move);
  if (pinned.length && legalTakers(positionFromFen(after), to).length === 0 && !taken(move.to)) facts.push({ kind: 'pinned-attackers', pins: pinned });
  return facts;
}

/** Compare the exact same check after a pass. Require a legal interposition by the very pawn that moved. */
function lostBlock(fen: string, move: LinePly, reply: LinePly): MoveFact | undefined {
  const pass = nullMoveFen(fen);
  const check = pass && playUci(pass, reply.uci);
  if (!check || !check.san.endsWith('+')) return;
  const [checker, second] = checkersOf(check.fenAfter);
  const [now, also] = checkersOf(reply.fenAfter);
  const king = positionFromFen(fen).board.kingOf(move.side);
  if (!checker || !now || also || second || checker.square !== now.square || checker.role !== now.role || king === undefined) return;
  const line = between(parseSquare(checker.square)!, king);
  const block = legalMoves(check.fenAfter).find((u) => u.startsWith(move.from) && line.has(parseSquare(u.slice(2, 4))!));
  if (block) return { kind: 'lost-block', from: move.from, to: move.to, block: block.slice(2, 4), checker };
}

/** A concrete reason for a quiet opening pawn move. Check the actual diagonal before naming the bishop. */
export function openingControl(fen: string, uci: string): string | undefined {
  if (!/^[de][27][de][45]$/.test(uci) || moveNumberOf(fen) > 8) return;
  const [move] = readLine(fen, [uci]);
  if (move?.role !== 'pawn' || forcing(move)) return;
  const squares = [...guards(move.fenAfter, move.to)].map(makeSquare);
  const { board } = positionFromFen(move.fenAfter);
  const origin = parseSquare(move.from)!;
  const bishop = [...board.pieces(move.side, 'bishop')].find((sq) => {
    const at = makeSquare(sq);
    return guards(fen, at).has(origin) && guards(move.fenAfter, at).has(origin);
  });
  const diagonal = bishop === undefined ? '' : ` and opens a diagonal for the bishop on ${makeSquare(bishop)}`;
  return `controls ${list(squares)}${diagonal}`;
}

/** Several facts about one move, each in plain words. Taking the piece that gives check is one capture, even en passant: it is said once. */
export function describeFacts(facts: readonly MoveFact[]): string[] {
  const takesChecker = facts.some((f) => f.kind === 'answers-check' && f.how === 'takes') && facts.some((f) => f.kind === 'takes');
  return facts.flatMap((f) => {
    if (takesChecker && f.kind === 'answers-check') return [];
    return takesChecker && f.kind === 'takes' ? `answers the check as it ${describeFact(f)}` : describeFact(f);
  });
}

/** A move fact in plain words, as the brief gives it to the Coach. Every piece but the moved one is named with its side. */
export function describeFact(f: MoveFact): string {
  switch (f.kind) {
    case 'takes': {
      const takes = `${f.retakes ? 'takes back' : 'takes'} ${named(f.piece)}${f.enPassantTo ? ` en passant, landing on ${f.enPassantTo}` : ''}`;
      const after = f.retakes ? `, which had just taken a ${f.retakes} there` : '';
      const { back, even } = f.trade ?? { even: false };
      const returned = back ? `, and ${named(back.by)} takes back the ${back.taken}` : '';
      return `${takes}${after}${returned}${even ? (back ? ': an even trade' : ', as part of an even trade') : ''}`;
    }
    case 'castles':
      return f.wing === 'king' ? 'castles' : 'castles on the queen side';
    case 'promotes':
      return `promotes to a ${f.role}`;
    case 'check':
    case 'checkmate':
      return `gives ${f.kind}${f.discovery ? `. ${describeDiscovery(f.discovery)}` : ''}`;
    case 'develops':
      return `brings the ${f.piece.role} out from its starting square`;
    case 'only-move':
      return 'is the only legal move';
    case 'answers-check':
      if (f.how === 'blocks') return `blocks the check from ${named(f.checker)}`;
      if (f.how === 'king') return `moves the king out of the ${f.also ? 'double ' : ''}check from ${list([f.checker, ...(f.also ? [f.also] : [])].map(named))}`;
      return `gets out of check by taking ${named(f.checker)}, the piece giving it`;
    case 'double-attack':
      return `attacks ${NUMBERS[f.targets.length] ?? f.targets.length} pieces at once: ${list(f.targets.map(named))}`;
    case 'attacks':
      return f.targets.map((t) => `now ${named(t.attacker)} attacks ${named(t.piece)}${defence(t, ', which nothing defends')}`).join('; ');
    case 'leaves': {
      const { piece, attacker } = f.loose;
      // Whether taking it pays is the line's result to say: a piece can be offered on purpose.
      const takes = `where ${named(attacker)} can take it${defence(f.loose, ' and nothing defends it')}`;
      if (f.unguarded) return `stops guarding ${named(piece)}, ${takes.replace(/^where/, 'leaving it where')}`;
      // It could be taken before too: the move didn't cause that, it only did nothing about it.
      if (f.already) return `does nothing about ${named(attacker)}, which could already take ${named(piece)}${defence(f.loose, ' with nothing defending it')}`;
      if (!f.moved) return `leaves ${named(piece)} ${takes}`;
      return f.wasLoose ? `moves the attacked ${piece.role} to ${piece.square}, ${takes}` : `puts the ${piece.role} on ${piece.square}, ${takes}`;
    }
    case 'lands-open':
      return `lands on ${f.loose.piece.square}, where ${named(f.loose.attacker)} can take it${defence(f.loose, ' and nothing takes back')}`;
    case 'skewer':
      return `once ${named(f.king)} steps out of the check, ${named(f.behind)} behind it on the same line can be taken`;
    case 'stops-guarding':
      return `stops guarding ${f.square}, the square ${SIDE_NAMES[f.next.side]}'s ${f.next.role} goes to next`;
    case 'lost-block':
      return `removes the block on ${f.block}. ${SIDE_NAMES[f.checker.side]}'s ${f.checker.role} could already check from ${f.checker.square}. The pawn on ${f.from} could block on ${f.block}, but from ${f.to} it cannot go back`;
    case 'pinned-attackers':
      return `can't be taken by ${list(f.pins.map((p) => `${named(p.piece)}, which ${named(p.by)} pins to its own king`))}`;
    case 'gives-up-castling':
      return f.wings.length > 1 ? 'gives up the right to castle' : `gives up castling on the ${f.wings[0]} side`;
    case 'blocks':
      return `blocks ${list(f.pieces.map(named))}, leaving ${f.pieces.length > 1 ? 'them' : 'it'} no squares to go to`;
  }
}

function defence(loose: LoosePiece, unguarded: string): string {
  // A cheaper piece attacks it: a guard would not help, so a missing one is not the reason.
  if (loose.defended || loose.neverDefended || rank(loose.attacker.role) < rank(loose.piece.role)) return '';
  return loose.guard ? `. ${named(loose.guard)} guards ${loose.piece.square} but could not take back after that capture` : unguarded;
}

/** For a check by a long-range moved piece, the king and the first piece of its side beyond the king on the same line. */
function behindKing(move: LinePly): { king: PieceAt; behind: PieceAt } | undefined {
  const king = ['bishop', 'rook', 'queen'].includes(move.role) ? checkedKing(move) : undefined;
  if (!king) return undefined;
  const { board } = positionFromFen(move.fenAfter);
  const to = parseSquare(move.to) as number;
  const k = parseSquare(king.square) as number;
  const piece = { color: move.side, role: move.role };
  // The squares the checking piece would reach through the king, on the line from it to the king.
  const through = attacks(piece, to, board.occupied.without(k)).diff(attacks(piece, to, board.occupied)).intersect(ray(to, k));
  for (const sq of through) {
    const p = board.get(sq);
    if (p?.color === king.side) return { king, behind: { side: p.color, role: p.role, square: makeSquare(sq) } };
  }
  return undefined;
}

/** Pieces that can't take the moved piece because they're pinned to their king, and what pins them. */
function pinnedAttackers(move: LinePly): { piece: PieceAt; by: PieceAt }[] {
  const pos = positionFromFen(move.fenAfter);
  const to = parseSquare(move.to) as number;
  const { king, blockers, checkers } = pos.ctx();
  const out: { piece: PieceAt; by: PieceAt }[] = [];
  // A played move's FEN keeps an en passant square only if someone can take there. In
  // that case a pin is beside the point, just as when another piece can take normally.
  if (king === undefined || pos.epSquare !== undefined) return out;
  const start = parseSquare(move.from) as number;
  const passed = move.role === 'pawn' && Math.abs(to - start) === 16 ? (start + to) / 2 : undefined;
  for (const from of blockers.intersect(pos.board[pos.turn])) {
    const piece = pos.board.get(from);
    if (!piece) continue;
    // A pin only stops captures off its line. En passant lands on the square passed over.
    const offLine = attacks(piece, from, pos.board.occupied).diff(ray(from, king));
    const enPassant = piece.role === 'pawn' && passed !== undefined && offLine.has(passed);
    if (!offLine.has(to) && !enPassant) continue;
    // The pinner is the attacker uncovered by moving the blocker. An existing check can come from elsewhere.
    for (const s of pos.kingAttackers(king, move.side, pos.board.occupied.without(from)).diff(checkers)) {
      const p = pos.board.get(s);
      if (p) out.push({ piece: { side: piece.color, role: piece.role, square: makeSquare(from) }, by: { side: p.color, role: p.role, square: makeSquare(s) } });
    }
  }
  return out;
}

/** The mover's bishops, rooks and queen that had squares to go to and have none now that its king stands in their way. */
function blockedByKing(fen: string, move: LinePly): PieceAt[] {
  const before = positionFromFen(fen).board;
  const now = positionFromFen(move.fenAfter).board;
  const to = parseSquare(move.to) as number;
  const out: PieceAt[] = [];
  for (const [sq, piece] of now) {
    if (piece.color !== move.side || !['bishop', 'rook', 'queen'].includes(piece.role) || before.get(sq)?.role !== piece.role) continue;
    const reach = attacks(piece, sq, before.occupied).diff(before[move.side]);
    if (reach.has(to) && attacks(piece, sq, now.occupied).diff(now[move.side]).isEmpty()) out.push({ side: piece.color, role: piece.role, square: makeSquare(sq) });
  }
  return out;
}

/** A piece that checks from a different square than the move's destination, including castling. */
interface Discovery {
  checker: PieceAt;
  also?: PieceAt;
  moved: PieceAt;
  cleared?: string;
  guardedBy: PieceAt[];
}

/** Whether `move` goes through `square`, or gives check through it: it couldn't while something stood there. */
export function goesThrough(move: LinePly, square: string): boolean {
  const over = parseSquare(square)!;
  const to = parseSquare(move.to)!;
  const king = positionFromFen(move.fenAfter).board.kingOf(otherSide(move.side));
  return between(parseSquare(move.from)!, to).has(over) || (/[+#]$/.test(move.san) && king !== undefined && between(to, king).has(over));
}

function discoveryOf(move: LinePly, first: PieceAt, second?: PieceAt): { discovery?: Discovery } {
  if (first.square === move.to && !second) return {};
  const checker = first.square === move.to ? second! : first;
  const moved = { side: move.side, role: move.promotion ?? move.role, square: move.to };
  const king = positionFromFen(move.fenAfter).board.kingOf(otherSide(move.side));
  const clears = king !== undefined && between(parseSquare(checker.square)!, king).has(parseSquare(move.from)!);
  return { discovery: {
    checker, moved,
    ...(second ? { also: first === checker ? second : first } : {}),
    ...(clears ? { cleared: move.from } : {}),
    guardedBy: second ? [] : guardsNextToKing(move.fenAfter, moved),
  } };
}

function describeDiscovery({ checker, also, moved, cleared, guardedBy }: Discovery): string {
  const line = also ? `${named(checker)} and ${named(also)} give double check`
    : cleared ? `Moving off ${cleared} opens the line for ${named(checker)} to give check`
      : `${named(checker)} gives check`;
  return guardedBy.length ? `${line}. The ${moved.role} on ${moved.square} is protected by ${list(guardedBy.map(named))}` : line;
}

/** The pieces covering a square next to the other king that would prevent a king capture. */
function guardsNextToKing(fen: string, giver: PieceAt): PieceAt[] {
  const pos = positionFromFen(fen);
  const sq = parseSquare(giver.square) as number;
  const king = pos.board.kingOf(otherSide(giver.side));
  if (king === undefined || !kingAttacks(king).has(sq)) return [];
  return [...pos.kingAttackers(sq, giver.side, pos.board.occupied)].map((from) => ({ side: giver.side, role: pos.board.get(from)?.role as Role, square: makeSquare(from) }));
}

/** The pieces of `side` next to its king that take away its square: the other side would not cover it if they were gone. */
function ownNeighbours(fen: string, side: Side): PieceAt[] {
  const pos = positionFromFen(fen);
  const king = pos.board.kingOf(side);
  if (king === undefined) return [];
  const out: PieceAt[] = [];
  for (const sq of kingAttacks(king)) {
    const piece = pos.board.get(sq);
    if (piece?.color === side && pos.kingAttackers(sq, otherSide(side), pos.board.occupied.without(king).without(sq)).isEmpty()) out.push({ side, role: piece.role, square: makeSquare(sq) });
  }
  return out;
}

/** The pieces giving check to the side to move in `fen`: none, one, or two in a double check. */
function checkersOf(fen: string): PieceAt[] {
  const pos = positionFromFen(fen);
  const out: PieceAt[] = [];
  for (const sq of pos.ctx().checkers) {
    const piece = pos.board.get(sq);
    if (piece) out.push({ side: piece.color, role: piece.role, square: makeSquare(sq) });
  }
  return out;
}

/** The king the moved piece itself gives check to, if it does (not a check it uncovered). */
function checkedKing(move: LinePly): PieceAt | undefined {
  const king = positionFromFen(move.fenAfter).board.kingOf(otherSide(move.side));
  if (king === undefined || !guards(move.fenAfter, move.to).has(king)) return undefined;
  return { side: otherSide(move.side), role: 'king', square: makeSquare(king) };
}

/** The squares the piece on `square` attacks in `fen`. */
function guards(fen: string, square: string): SquareSet {
  const { board } = positionFromFen(fen);
  const sq = parseSquare(square) as number;
  const piece = board.get(sq);
  return piece ? attacks(piece, sq, board.occupied) : SquareSet.empty();
}

/** The squares the piece on `square` attacks in `fen`, by name. */
export function attackedBy(fen: string, square: string): string[] {
  return [...guards(fen, square)].map(makeSquare);
}

/** The pieces that guard the one on `square`, or with `side`, that side's pieces that can take on it; a pinned one is left out where that side is to move. */
export function guardsOf(fen: string, square: string, side?: Side): PieceAt[] {
  const pos = positionFromFen(fen);
  const sq = parseSquare(square) as number;
  const of = side ?? pos.board.get(sq)?.color;
  if (!of) return [];
  const from = of === pos.turn && side ? legalTakers(pos, sq) : [...pos.kingAttackers(sq, of, pos.board.occupied)];
  return from.map((f) => ({ side: of, role: pos.board.get(f)?.role as Role, square: makeSquare(f) }));
}

/** A piece of the side to move that attacks `square` and can't take there, as that would open its own king. */
export function pinnedGuard(fen: string, square: string): PieceAt | undefined {
  const pos = positionFromFen(fen);
  const sq = parseSquare(square) as number;
  const pinned = [...pos.kingAttackers(sq, pos.turn, pos.board.occupied)].find((f) => pos.board.get(f)?.role !== 'king' && !pos.dests(f).has(sq));
  return pinned === undefined ? undefined : { side: pos.turn, role: pos.board.get(pinned)!.role, square: makeSquare(pinned) };
}

/** Whether a piece of its own side covers `piece` in `fen`; true when it wasn't standing there yet. */
function guarded(fen: string, piece: PieceAt): boolean {
  const { board } = positionFromFen(fen);
  const sq = parseSquare(piece.square) as number;
  const was = board.get(sq);
  if (was?.color !== piece.side || was.role !== piece.role) return true;
  return positionFromFen(fen).kingAttackers(sq, piece.side, board.occupied).nonEmpty();
}

/** The wings the move costs the mover castling on, which it still had. */
function castlingLost(fen: string, after: string, side: Side): ('king' | 'queen')[] {
  const rights = (f: string) => (f.split(' ')[2] ?? '-').split('').filter((c) => (side === 'white' ? /[KQ]/ : /[kq]/).test(c)).map((c) => (/[Kk]/.test(c) ? 'king' : 'queen') as 'king' | 'queen');
  const has = rights(after);
  return rights(fen).filter((w) => !has.includes(w));
}

/** "Black's knight on d4". */
function named(p: PieceAt): string {
  return `${SIDE_NAMES[p.side]}'s ${p.role} on ${p.square}`;
}

function rank(role: Role | undefined): number {
  return role === undefined || role === 'king' ? 100 : VALUE[role];
}

/** What pieces are worth together, in pawns. */
export function worth(roles: readonly Role[]): number {
  return roles.reduce((total, r) => total + VALUE[r], 0);
}

/** "pawns on f7, g7 and h7 and a rook on f8". */
function pieceList(group: readonly PieceAt[]): string {
  const squares = new Map<Role, string[]>();
  for (const p of group) squares.set(p.role, [...(squares.get(p.role) ?? []), p.square]);
  return list([...squares].map(([role, at]) => `${role}${at.length > 1 ? 's' : ''} on ${list(at)}`));
}

/** "a knight and two pawns". */
export function pieces(roles: readonly Role[]): string {
  const order: Role[] = ['queen', 'rook', 'bishop', 'knight', 'pawn'];
  return list(
    order
      .map((role) => ({ role, n: roles.filter((r) => r === role).length }))
      .filter((p) => p.n)
      .map((p) => (p.n === 1 ? `a ${p.role}` : `${NUMBERS[p.n] ?? p.n} ${p.role}s`)),
  );
}

/** "a, b and c". */
export function list(items: readonly string[]): string {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? '');
}

/** A piece the long-range piece on `square` attacks, with a dearer one or the king right behind it on the same line. */
export function pinnedBy(fen: string, square: string): { piece: PieceAt; behind: PieceAt } | undefined {
  const { board } = positionFromFen(fen);
  const from = parseSquare(square) as number;
  const by = board.get(from);
  if (!by || !['bishop', 'rook', 'queen'].includes(by.role)) return undefined;
  const reach = attacks(by, from, board.occupied);
  for (const sq of reach.intersect(board[otherSide(by.color)])) {
    const piece = board.get(sq)!;
    for (const far of attacks(by, from, board.occupied.without(sq)).diff(reach).intersect(ray(from, sq)).intersect(board[piece.color])) {
      const behind = board.get(far)!;
      if (piece.role === 'pawn' || piece.role === 'king' || rank(behind.role) <= rank(piece.role) || rank(behind.role) <= rank(by.role)) continue;
      return { piece: { side: piece.color, role: piece.role, square: makeSquare(sq) }, behind: { side: behind.color, role: behind.role, square: makeSquare(far) } };
    }
  }
  return undefined;
}
