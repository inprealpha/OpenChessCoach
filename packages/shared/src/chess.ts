// Move rules for every client and the backend, built on chessops.
import { Chess } from 'chessops/chess';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import type { Setup } from 'chessops/setup';
import { SquareSet } from 'chessops/squareSet';
import { makeSquare, makeUci, opposite, parseSquare, parseUci } from 'chessops/util';
import { COLORS, type Color, type Role, type Square } from 'chessops/types';

export { INITIAL_FEN };
export type { Color };

export type Side = 'white' | 'black';

/** Each side's name as the Player reads it. */
export const SIDE_NAMES: Record<Side, string> = { white: 'White', black: 'Black' };

export function otherSide(side: Side): Side {
  return side === 'white' ? 'black' : 'white';
}

/** The move number a scoresheet gives the move played from `fen`; a game may start mid-way. */
export function moveNumberOf(fen: string): number {
  const n = Number(fen.split(' ')[5]);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** A move as a scoresheet writes it: "11. Bxf7+" for White, "11… Rxf7" for Black. */
export function moveLabel(fenBefore: string, san: string): string {
  return `${moveNumberOf(fenBefore)}${turnOf(fenBefore) === 'white' ? '.' : '…'} ${san}`;
}

export interface PlayedMove {
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
}

export function positionFromFen(fen: string): Chess {
  return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

export function isValidFen(fen: string): boolean {
  const setup = parseFen(fen);
  if (setup.isErr) return false;
  return Chess.fromSetup(setup.value).isOk;
}

/**
 * A pasted position as standard chess can have it, or undefined for one no game can reach. chessops
 * checks the kings, the back-rank pawns and the side not to move being in check; this adds the
 * material, at most 8 pawns a side and only the extra pieces their promotions can give, and keeps a
 * castling right only for a king on e1 or e8 and a rook in its corner, where chessops would allow
 * Chess960 castling.
 */
export function standardPosition(setup: Setup): Chess | undefined {
  for (const color of COLORS) {
    const count = (role: Role): number => setup.board.pieces(color, role).size();
    const promoted = Math.max(0, count('queen') - 1) + Math.max(0, count('rook') - 2) + Math.max(0, count('bishop') - 2) + Math.max(0, count('knight') - 2);
    if (setup.board[color].size() > 16 || count('pawn') + promoted > 8) return undefined;
  }
  let castlingRights = setup.castlingRights.intersect(SquareSet.corners());
  for (const color of COLORS) {
    if (setup.board.kingOf(color) !== parseSquare(color === 'white' ? 'e1' : 'e8')) castlingRights = castlingRights.diff(SquareSet.backrank(color));
  }
  const pos = Chess.fromSetup({ ...setup, castlingRights });
  return pos.isOk ? pos.value : undefined;
}

export function turnOf(fen: string): Side {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** Plays a UCI move. Returns undefined when the move is malformed or illegal. */
export function playUci(fen: string, uci: string): PlayedMove | undefined {
  const pos = positionFromFen(fen);
  const move = parseUci(normaliseCastlingUci(pos, uci));
  if (!move || !pos.isLegal(move)) return undefined;
  const san = makeSan(pos, move);
  const uciOut = kingMoveUci(pos, makeUci(move));
  pos.play(move);
  return { uci: uciOut, san, fenBefore: fen, fenAfter: makeFen(pos.toSetup()) };
}

/** Plays a SAN move. Returns undefined when the move is malformed or illegal. */
export function playSan(fen: string, san: string): PlayedMove | undefined {
  const pos = positionFromFen(fen);
  const move = parseSan(pos, san);
  if (!move) return undefined;
  return playUci(fen, makeUci(move));
}

// Moves in SAN as people write them, in capitals or not: castling (with O's or zeros), piece moves, pawn captures and pawn pushes.
export const SAN_IN_TEXT = /(?<![\w-])(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=?[QRBN])?|[a-h][1-8](?:=?[QRBN])?)(?=[+#!?]*(?![\w-]))/gi;
// The words that make a bare square a move: "Why not d4?", "play d4", "What about d4?", "they answer e5 and then I go c4", or nothing at all.
const PUSH_CUE = /(?:^|\b(?:not|why|what if|play|plays|played|playing|push|pushes|pushed|pushing|about|answers?|reply|replies|(?:reply|replies|answers?|respond|responds) with|go|goes|then|after))\s*$/i;

/** A move as somebody typed it, in SAN: "nf6" is Nf6, "o-o" O-O, "E4" e4. "bxc4" stays the pawn's move (see questionMove). */
export function tidySan(typed: string): string {
  if (/^[o0]/i.test(typed)) return typed.replace(/[o0]/gi, 'O');
  const san = typed.toLowerCase();
  const pawn = /^[a-h](?:[1-8]|x)/.test(san) && !/^Bx/.test(typed);
  return pawn ? san.replace(/[qrbn]$/, (piece) => piece.toUpperCase()) : san[0]!.toUpperCase() + san.slice(1);
}

/**
 * The moves `text` names, in order, in SAN. A pawn push such as "e5"
 * reads like a square ("my knight on e5"), so it counts only with `pushes`, and only when the
 * words just before it make it a move.
 */
export function sansIn(text: string, { pushes = false } = {}): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(SAN_IN_TEXT)) {
    const san = tidySan(m[1] as string);
    if (/^[a-h][1-8]/.test(san) && !(pushes && PUSH_CUE.test(text.slice(0, m.index)))) continue;
    out.push(san);
  }
  return out;
}

/**
 * The SAN reader tolerates a spurious x. In a question, Nxb5 may belong
 * later in the line. Grading Nb5 on this board would answer a different question.
 */
export function questionMove(fen: string, san: string): PlayedMove | undefined {
  // Typed in small letters, "bxf7" is also how people write the bishop's move.
  const move = playSan(fen, san.trim()) ?? (/^bx/.test(san) ? playSan(fen, `B${san.slice(1)}`) : undefined);
  return san.includes('x') && !move?.san.includes('x') ? undefined : move;
}

export function isLegalUci(fen: string, uci: string): boolean {
  return playUci(fen, uci) !== undefined;
}

export function uciToSan(fen: string, uci: string): string | undefined {
  return playUci(fen, uci)?.san;
}

/** Plays a sequence of UCI moves, stopping at the first illegal one. */
export function playLine(fen: string, ucis: readonly string[]): PlayedMove[] {
  const out: PlayedMove[] = [];
  let current = fen;
  for (const uci of ucis) {
    const played = playUci(current, uci);
    if (!played) break;
    out.push(played);
    current = played.fenAfter;
  }
  return out;
}

export function sanLine(fen: string, ucis: readonly string[]): string[] {
  return playLine(fen, ucis).map((m) => m.san);
}

/** Every legal move from a position, as UCI. */
export function legalMoves(fen: string): string[] {
  const pos = positionFromFen(fen);
  const out: string[] = [];
  for (const [from, targets] of pos.allDests()) {
    for (const to of targets) {
      const piece = pos.board.get(from);
      const promotes = piece?.role === 'pawn' && (squareRank(to) === 0 || squareRank(to) === 7);
      if (promotes) {
        for (const role of ['q', 'r', 'b', 'n']) out.push(`${makeSquare(from)}${makeSquare(to)}${role}`);
      } else {
        out.push(kingMoveUci(pos, `${makeSquare(from)}${makeSquare(to)}`));
      }
    }
  }
  return out;
}

/** Legal destination squares by origin square, for the board UI. */
export function legalDests(fen: string): Map<string, string[]> {
  const pos = positionFromFen(fen);
  const out = new Map<string, string[]>();
  for (const [from, targets] of pos.allDests()) {
    const list: string[] = [];
    for (const to of targets) list.push(kingMoveUci(pos, `${makeSquare(from)}${makeSquare(to)}`).slice(2, 4));
    if (list.length) out.set(makeSquare(from), list);
  }
  return out;
}

export interface BoardPiece {
  square: string;
  color: Side;
  role: Role;
}

export function piecesOf(fen: string): BoardPiece[] {
  const pos = positionFromFen(fen);
  const out: BoardPiece[] = [];
  for (const [sq, piece] of pos.board) {
    out.push({ square: makeSquare(sq), color: piece.color, role: piece.role });
  }
  return out;
}

/**
 * An ending in which the Engine's score counts something else than material. `queen or rook`: all that the side which
 * just moved has left with its king, against a lone king, a win unless the piece goes or it is stalemate. `pawns`: only
 * kings and pawns.
 */
export type Ending = 'queen or rook' | 'pawns';
export function endingOf(fenAfter: string): Ending | undefined {
  const pieces = piecesOf(fenAfter);
  if (pieces.every((p) => p.role === 'king' || p.role === 'pawn')) return 'pawns';
  return pieces.length === 3 && pieces.some((p) => p.color !== turnOf(fenAfter) && (p.role === 'queen' || p.role === 'rook')) ? 'queen or rook' : undefined;
}

export function isPromotion(fen: string, from: string, to: string): boolean {
  const pos = positionFromFen(fen);
  const sq = parseSquare(from);
  const target = parseSquare(to);
  if (sq === undefined || target === undefined) return false;
  const piece = pos.board.get(sq);
  return piece?.role === 'pawn' && (squareRank(target) === 0 || squareRank(target) === 7);
}

export type Outcome = { winner: Side | undefined; reason: 'checkmate' | 'stalemate' | 'insufficient' | 'draw' | 'repetition' } | undefined;

/** Our Engine Games accept a draw as soon as it can be claimed. For recorded games use recordedGameStatus. */
export function outcomeOf(fen: string): Outcome {
  const pos = positionFromFen(fen);
  if (pos.isCheckmate()) return { winner: otherSide(pos.turn), reason: 'checkmate' };
  if (pos.isStalemate()) return { winner: undefined, reason: 'stalemate' };
  if (pos.isInsufficientMaterial()) return { winner: undefined, reason: 'insufficient' };
  if (pos.halfmoves >= 100) return { winner: undefined, reason: 'draw' };
  return undefined;
}

/** Whether a side could still checkmate with what it has: if not, the other side's time running out is a draw. */
export const canCheckmate = (fen: string, side: Side): boolean => !positionFromFen(fen).hasInsufficientMaterial(side);

/** An imported game can continue when neither player claimed a draw. Skip
 * practice at the claim itself, but scan later moves until an automatic end.
 * The initial position counts as the first occurrence. */
export function recordedGameStatus(fen: string, occurrences: number): 'live' | 'claimable' | 'ended' {
  const pos = positionFromFen(fen);
  if (pos.isEnd() || pos.halfmoves >= 150 || occurrences >= 5) return 'ended';
  if (pos.halfmoves >= 100 || occurrences >= 3) return 'claimable';
  return 'live';
}

/** Include the start position, dropping unused en passant and castling rights as played FENs do. */
export function startPositionKey(startFen: string): string {
  return positionKey(makeFen(positionFromFen(startFen).toSetup()));
}

/** How a game played from `startFen` ends: the final position's outcome, or a draw once that position has occurred three times. */
export function outcomeOfLine(startFen: string, moves: readonly { fenAfter: string }[]): Outcome {
  // The start as the positions after it are written: an en passant square no pawn can use, or a
  // castling right with no rook, is left out, so the same position always has the same key.
  const last = moves.at(-1)?.fenAfter ?? startFen;
  const outcome = outcomeOf(last);
  if (outcome) return outcome;
  const key = positionKey(last);
  const times = Number(startPositionKey(startFen) === key) + moves.filter((m) => positionKey(m.fenAfter) === key).length;
  return times >= 3 ? { winner: undefined, reason: 'repetition' } : undefined;
}

export function isCheck(fen: string): boolean {
  return positionFromFen(fen).isCheck();
}

/**
 * Why a move the Player tried isn't legal, in the words a beginner needs, when the reason is about
 * their own king: the king would be in check on its new square, the king is in check and the move
 * doesn't get it out, the piece is pinned to the king, or it can't castle. Undefined for a legal move
 * and for any other reason, such as a piece that doesn't move that way.
 */
export function illegalReason(fen: string, from: string, to: string): string | undefined {
  const pos = positionFromFen(fen);
  const f = parseSquare(from);
  const t = parseSquare(to);
  if (f === undefined || t === undefined) return undefined;
  const piece = pos.board.get(f);
  const ctx = pos.ctx();
  if (!piece || piece.color !== pos.turn || ctx.king === undefined || pos.dests(f, ctx).has(t)) return undefined;
  if (piece.role === 'king' && f === (piece.color === 'white' ? 4 : 60) && f >> 3 === t >> 3 && Math.abs(t - f) > 1) return whyNoCastling(pos, f, t > f);
  // Where the piece could go if its king didn't matter: any other square breaks how the piece moves.
  if (!pos.dests(f, { ...ctx, king: undefined }).has(t)) return undefined;
  // By colour: a Player who looks for the opponent's answer moves the other side too.
  const side = SIDE_NAMES[piece.color];
  if (piece.role === 'king') return `${side}’s king can’t go to ${to}: it would be in check there.`;
  if (ctx.checkers.nonEmpty()) return `${side}’s king is in check, and that move doesn’t get it out of check.`;
  // Not in check, so the move uncovers an attack on the king: the piece behind it is the pinner.
  const pinner = pos.kingAttackers(ctx.king, opposite(pos.turn), pos.board.occupied.without(f).with(t)).without(t).first();
  const by = pinner === undefined ? undefined : pos.board.get(pinner);
  if (pinner === undefined || !by) return undefined;
  return `${side}’s ${piece.role} on ${from} is pinned to its king by the ${by.role} on ${makeSquare(pinner)}: moving it would put that king in check.`;
}

/** Why the king on `f`, its first square, can't castle: undefined without a rook of its own in that corner. */
function whyNoCastling(pos: Chess, f: number, kingside: boolean): string | undefined {
  const us = pos.turn;
  const side = SIDE_NAMES[us];
  const corner = kingside ? f + 3 : f - 4;
  const rook = pos.board.get(corner);
  if (rook?.role !== 'rook' || rook.color !== us) return undefined;
  if (pos.castles.rook[us][kingside ? 'h' : 'a'] === undefined) return `${side} can’t castle on this side any more: the king or that rook has moved.`;
  const named = (sq: number) => `${pos.board.get(sq)!.role} on ${makeSquare(sq)}`;
  const attacker = (sq: number) => pos.kingAttackers(sq, opposite(us), pos.board.occupied.without(f)).first();
  const checker = attacker(f);
  if (checker !== undefined) return `${side}’s king is in check from the ${named(checker)}, and it can’t castle out of check.`;
  const way = kingside ? [f + 1, f + 2] : [f - 1, f - 2, f - 3];
  const blocker = way.find((sq) => pos.board.occupied.has(sq));
  if (blocker !== undefined) return `${side} can’t castle yet: the ${named(blocker)} is in the way.`;
  const [through, end] = way as [number, number];
  const past = attacker(through);
  if (past !== undefined) return `${side}’s king can’t castle through check: the ${named(past)} attacks ${makeSquare(through)}.`;
  const there = attacker(end);
  return there === undefined ? undefined : `${side}’s king can’t castle into check: the ${named(there)} attacks ${makeSquare(end)}.`;
}

/** FEN without the move counters, used as a key for positions reached by any move order. */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

function squareRank(sq: Square): number {
  return sq >> 3;
}

/** chessops wants king-takes-rook castling; accept the e1g1 form engines and people use. */
function normaliseCastlingUci(pos: Chess, uci: string): string {
  const castles: Record<string, string> = { e1g1: 'e1h1', e1c1: 'e1a1', e8g8: 'e8h8', e8c8: 'e8a8' };
  const alt = castles[uci];
  if (!alt) return uci;
  const from = parseSquare(uci.slice(0, 2));
  if (from === undefined) return uci;
  const piece = pos.board.get(from);
  return piece?.role === 'king' ? alt : uci;
}

/** chessops writes castling as king-takes-rook; engines and the protocol use e1g1. */
function kingMoveUci(pos: Chess, uci: string): string {
  const map: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
  const alt = map[uci];
  if (!alt) return uci;
  const from = parseSquare(uci.slice(0, 2));
  return from !== undefined && pos.board.get(from)?.role === 'king' ? alt : uci;
}
