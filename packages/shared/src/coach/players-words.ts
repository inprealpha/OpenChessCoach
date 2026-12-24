// What a Player means when they say why they chose a move, read off the board: the other moves their
// words name, and who attacks and guards the pieces and squares they name. The Coach checks the
// Player's words against these, never against its own reading of the board (ADR 0009).
import { attacks, ray } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import type { Role } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { legalMoves, otherSide, playSan, playUci, positionFromFen, SIDE_NAMES, turnOf, type Side } from '../chess.ts';

const ROLES: readonly Role[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const PIECE = '(pawn|knight|bishop|rook|queen|king)';
const FILLER = '(?:(?:just|simply|then|back|on|to|at|the|a|my|his|her|their|that|this|white|black|white\'s|black\'s|with|w) )*';
/** "nxd5", "Rb8+", "exd8q", "0-0". */
const SAN = /(?<![\w-])(o-o-o|o-o|0-0-0|0-0|[kqrbn][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=?[qrbn])?)(?=[+#!?]*(?![\w-]))/g;
/** "play d5", "push b8": a square is a pawn's move only after a word that makes it one. */
const PUSH = /\b(?:play|push|playing|pushing) (?:the pawn to |my pawn to |pawn to )?([a-h][1-8])(?! with)\b/g;
/** "take the rook on c3 with my bishop", "bishop just takes f6", "king takes". */
const TAKE = new RegExp(`(?:\\b${PIECE} (?:(?:on|from) [a-h][1-8] )?(?:just |simply |then )?)?\\b(?:takes?|taking|grabs?|grabbing|captures?|capturing) ${FILLER}(?:${PIECE}\\b ?)?(?:(?:on|at) )?([a-h][1-8])?(?: again| now| back| first)?(?: ?(?:with|by|using) ${FILLER}(?:[a-h][1-8] )?${PIECE})?`, 'g');
/** "queen a4", "move the rook to f6". */
const STEP = new RegExp(`\\b${PIECE} (?:(?:on|from) [a-h][1-8] )?(?:just |right )?(?:goes? |moves? )?(?:just |over |up |down )?(?:to )?([a-h][1-8])\\b`, 'g');

/** The legal moves, cheapest piece first, of `role` when it is named, to one of `squares`. */
function movesTo(fen: string, squares: readonly string[], role?: string): string[] {
  const { board } = positionFromFen(fen);
  const of = (uci: string) => board.get(parseSquare(uci.slice(0, 2))!)!.role;
  return legalMoves(fen)
    .filter((uci) => squares.includes(uci.slice(2, 4)) && (!role || of(uci) === role) && (uci.length === 4 || uci.endsWith('q')))
    .sort((a, b) => ROLES.indexOf(of(a)) - ROLES.indexOf(of(b)));
}

/**
 * The moves in `fen` that `words` name, in SAN however it is typed or in plain words ("why can't I
 * just take the rook with my bishop?"), except the one they played, at most `max`, in UCI. A Player asks about the move they
 * wonder about far more often in words than in SAN. Words that fit no legal move give none.
 */
export function movesInWords(fen: string, words: string, played?: string, max = 2): string[] {
  const text = words.toLowerCase().replaceAll('\u2019', '\'').replace(/\s+/g, ' ');
  const { board } = positionFromFen(fen);
  const found: { at: number; uci: string }[] = [];
  const add = (at: number, uci: string | undefined) => { if (uci && uci !== played && !found.some((f) => f.uci === uci)) found.push({ at, uci }); };
  for (const m of text.matchAll(SAN)) {
    const san = m[1]!.replaceAll('0', 'o');
    // A pawn's capture is written like a bishop's, "bxc6": the pawn's when it is legal.
    add(m.index, (san.startsWith('o') ? playSan(fen, san.toUpperCase()) : playSan(fen, san.replace(/=?([qrbn])$/, (_, r: string) => `=${r.toUpperCase()}`)) ?? playSan(fen, san[0]!.toUpperCase() + san.slice(1)))?.uci);
  }
  for (const m of text.matchAll(PUSH)) add(m.index, movesTo(fen, [m[1]!], 'pawn')[0]);
  for (const m of text.matchAll(TAKE)) {
    const [, before, target, square, after] = m;
    // "hxg6 takes my knight" is the other side's move.
    if (/\bmy (?:pawn|knight|bishop|rook|queen|king)\b/.test(m[0]!.split(/ (?:with|by|using) /)[0]!)) continue;
    const theirs = [...board[otherSide(turnOf(fen))]];
    const squares = square ? [square] : target ? theirs.filter((sq) => board.get(sq)!.role === target).map(makeSquare) : [];
    const takes = movesTo(fen, squares, after ?? before).filter((uci) => board.get(parseSquare(uci.slice(2, 4))!));
    // "Take the pawn" with two pawns to take names neither.
    if (new Set(takes.map((uci) => uci.slice(2, 4))).size === 1) add(m.index, takes[0]);
  }
  for (const m of text.matchAll(STEP)) {
    const moves = movesTo(fen, [m[2]!], m[1]);
    if (moves.length === 1) add(m.index, moves[0]);
  }
  return found.sort((a, b) => a.at - b.at).slice(0, max).map((f) => f.uci);
}

/** The most squares looked up: a Player's sentence seldom needs more, and the brief has a budget. */
const MAX_SQUARES = 5;

const list = (parts: readonly string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** The pieces of `side` that reach `square`, with why one of them can't use it: a pin, or a king that would step into check. */
function reach(pos: Chess, side: Side, square: number): string[] {
  const own = pos.clone();
  own.turn = side;
  const { blockers, king } = own.ctx();
  const others = pos.kingAttackers(square, otherSide(side), pos.board.occupied);
  return [...pos.kingAttackers(square, side, pos.board.occupied)].map((from) => {
    const role = pos.board.get(from)!.role;
    const pinned = king !== undefined && blockers.has(from) && !ray(from, king).has(square);
    // A king takes only what nothing guards, and takes back only when nothing else attacks.
    const barred = role === 'king' && (pos.board.get(square)?.color === side ? others.size() > 1 : others.nonEmpty());
    return `the ${role} on ${makeSquare(from)}${pinned ? ' (pinned to its king)' : barred ? ' (which would step into check there)' : ''}`;
  });
}

/** What stands on `square` and who reaches it. */
function about(pos: Chess, square: number): string {
  const piece = pos.board.get(square);
  if (!piece) {
    const by = (['white', 'black'] as const).map((side) => `${SIDE_NAMES[side]} covers it with ${list(reach(pos, side, square)) || 'nothing'}`);
    return `empty; ${by.join('; ')}`;
  }
  const them = otherSide(piece.color);
  const attackers = list(reach(pos, them, square)) || 'nothing';
  return `${SIDE_NAMES[piece.color]}'s ${piece.role}, attacked by ${attackers}, guarded by ${list(reach(pos, piece.color, square)) || 'nothing'}`;
}

/** The board after the move `uci` as far as `words` name it: what the moved piece attacks, then each square and piece named. */
export function boardFacts(fen: string, uci: string, words: string): string[] {
  const played = playUci(fen, uci);
  if (!played) return [];
  const [before, after] = [positionFromFen(fen), positionFromFen(played.fenAfter)];
  const [side, them] = [turnOf(fen), otherSide(turnOf(fen))];
  const to = parseSquare(uci.slice(2, 4))!;
  const moved = after.board.get(to);
  const out: string[] = [];
  if (moved) {
    const hits = [...attacks(moved, to, after.board.occupied).intersect(after.board[them])].map((sq) => `the ${after.board.get(sq)!.role} on ${makeSquare(sq)}`);
    const guards = list(reach(after, side, to)) || 'nothing';
    const covered = [...attacks(moved, to, after.board.occupied).intersect(after.board[side])].map((sq) => `the ${after.board.get(sq)!.role} on ${makeSquare(sq)}`);
    const takers = list(reach(after, them, to)) || 'nothing';
    out.push(`the ${moved.role} now on ${makeSquare(to)} attacks ${list(hits) || `nothing of ${SIDE_NAMES[them]}'s`}, guards ${list(covered) || 'nothing'}, is attacked by ${takers} and guarded by ${guards}; the move ${after.isCheck() ? 'gives check' : 'does not give check'}`);
  }
  const text = words.toLowerCase();
  const squares = [...text.matchAll(/(?<![a-z0-9][a-h]|[0-9])([a-h][1-8])(?![0-9])/g)].map((m) => parseSquare(m[1]!)!);
  // A piece named without its square, "the rook": the ones there are, unless that is a crowd.
  const pieces = ROLES.slice(1).filter((role) => new RegExp(`\\b${role}s?\\b`).test(text)).flatMap((role) => {
    const all = [...after.board[role]];
    return all.length > 2 ? [] : all;
  });
  const named = [...new Set([...squares, ...pieces])].filter((sq) => sq !== to);
  for (const sq of named.slice(0, MAX_SQUARES)) {
    const [then, now] = [about(before, sq), about(after, sq)];
    const king = after.board.kingOf(them) === sq ? `; it can go to ${list([...after.dests(sq)].map(makeSquare)) || 'no square'}` : '';
    out.push(`${makeSquare(sq)}: ${now}${king}${then === now ? '' : ` (before the move: ${then})`}`);
  }
  return out;
}
