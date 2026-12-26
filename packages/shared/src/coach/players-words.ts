// What a Player means when they say why they chose a move, read off the board: the other moves their
// words name, and who attacks and guards the pieces and squares they name. The Coach checks the
// Player's words against these, never against its own reading of the board.
import { attacks, ray } from 'chessops/attacks';
import type { Chess } from 'chessops/chess';
import type { Role } from 'chessops/types';
import { charToRole, makeSquare, parseSquare } from 'chessops/util';
import { isCheck, legalMoves, otherSide, playSan, playUci, positionFromFen, questionMove, SAN_IN_TEXT, SIDE_NAMES, tidySan, turnOf, type Side } from '../chess.ts';
import { nullMoveFen } from '../threat.ts';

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

/** "his knight from getting to h5", "a bishop on h3", but not "my knight on f3". */
const THEIR_STEP = new RegExp(`(?<!\\bmy )(?<!\\bmy \\w+ )\\b${PIECE} (?:(?:from|get|gets|getting|come|comes|coming|go|goes|going|move|moves|moving|jump|jumps|jumping|land|lands|landing|in|over|down|up|back) )*(?:to|on|onto|into|at) ([a-h][1-8])\\b`, 'g');
/** "he was going to take my knight on f3". */
const THEIR_TAKE = new RegExp(`\\b(?:takes?|taking|captures?|capturing|grabs?|grabbing|wins?|winning) my ${PIECE}(?: on ([a-h][1-8]))?\\b`, 'g');
/** The words just before a bare square that make it the opponent's push: "stop", "afraid of", "wants to play". */
const THEIR_PUSH = /\b(?:stop(?:s|ped|ping)?|prevent(?:s|ed|ing)?|avoid(?:s|ed|ing)?|threat(?:ens?|ened|ening)|threat of|fear(?:s|ed|ing)?|(?:afraid|scared|worried|nervous) (?:of|about)|wants?|wanted|against|allow(?:s|ed|ing)?|let|plays?|played|playing|push|pushes|pushed|pushing|goes|going) +(?:(?:to|him|her|them|from|play|playing|push|pushing|go|going|with|the|a|his|her|their|black's|white's|pawn) +)*$/;
/** "If he takes": an answer to the Player's move, or to one they thought about, and not what they saw coming. */
const ANSWERS = /\b(?:(?:if|when|after|then)(?: (?:he|she|they|black|white|(?:the|my) opponent))?(?: (?:just|then|now|plays?|takes?|goes|answers?|replies|responds?|with|back))*|(?:if|when|after|once) i (?!do |don't|did|let|leave|left|wait|pass)[^.;]*)$/;
/** The words after a move that say it was seen coming: "I could see that Qb6 was coming". */
const SEEN_COMING = /^[+#!?]* (?:(?:is|was|would be|could be|looked|looks|seemed|seems) (?:coming|next|annoying|strong|scary|dangerous|a (?:big |real |serious )?(?:threat|problem))|coming\b)/;
/** Whose move it is by the last of these words before it: the Player's own (first group) or the opponent's. */
const WHOSE = (them: Side) => new RegExp(
  `\\b(?:(i|i'm|i'd|i'll|i've|me|we|us|my (?:plan|idea|aim|intention|threat)|(?:it|this|that|which|to) threatens?)|he|he's|he'd|he'll|she|she's|she'd|she'll|they|they're|they'd|they'll|(?:him|her|them) (?:to|from)|(?:his|her|their) (?:plan|idea|threat)|(?:his|her|their)$|opponent(?:'s)?|${them}(?:'s)?|stop(?:s|ped|ping)?|prevent(?:s|ed|ing)?|avoid(?:s|ed|ing)?|expect(?:s|ed|ing)?|fear(?:s|ed|ing)?|afraid|scared|worried|nervous|against|allow(?:s|ed|ing)?|let(?:ting)?)(?![\\w'])`, 'g');
/** Where a new thought starts, so that "he left his rook, and Nd4 wins" doesn't give the opponent the Player's Nd4. */
const NEW_THOUGHT = /[,:;]|\b(?:and|so|but|because|since|which|while)\b/;

const plain = (words: string): string => words.toLowerCase().replaceAll('\u2019', '\'').replace(/\s/g, ' ');

interface Named {
  at: number;
  end: number;
  uci: string;
}

/**
 * The opponent's moves in `words`, in order: each could be played in `fen` if the Player passed, and the words give it
 * to them. `uci` is the Player's own move.
 */
function theirMoves(fen: string, words: string, uci: string): Named[] {
  const passed = isCheck(fen) ? undefined : nullMoveFen(fen);
  if (!passed) return [];
  // "d6-d5" is d5, at the same place in the words.
  const spaced = words.replace(/\b[a-h][1-8]-(?=[a-h][1-8])/gi, '   ');
  const text = plain(spaced);
  const played = playUci(fen, uci);
  // Where a move could be the Player's own: now, or next after this one.
  const own = [fen, played && nullMoveFen(played.fenAfter)].filter((f) => f !== undefined);
  const found: Named[] = [];
  const add = (m: RegExpMatchArray, theirs: string | undefined, orMine: boolean) => {
    const before = text.slice(0, m.index).split(/[.;!?] /).at(-1)!.trimEnd();
    if (!theirs || ANSWERS.test(before)) return;
    const last = [...before.matchAll(WHOSE(otherSide(turnOf(fen))))].at(-1);
    const end = m.index! + m[0].length;
    const given = last ? !last[1] && !(orMine && NEW_THOUGHT.test(before.slice(last.index))) : false;
    if (given || (!orMine && SEEN_COMING.test(text.slice(end)))) found.push({ at: m.index!, end, uci: theirs });
  };
  for (const m of spaced.matchAll(SAN_IN_TEXT)) {
    const san = tidySan(m[1]!);
    if (/^[a-h][1-8]/.test(san) && !THEIR_PUSH.test(text.slice(0, m.index))) continue;
    const piece = charToRole(san[0]!);
    const read = (from: string) => questionMove(from, san)?.uci;
    // "Nd4" with two knights that reach d4 is no move, but could still be the Player's.
    add(m, read(passed), own.some((from) => read(from) || (/^[NBRQK]/.test(san) && movesTo(from, [san.slice(-2)], piece).length)));
  }
  for (const m of text.matchAll(THEIR_STEP)) {
    const moves = movesTo(passed, [m[2]!], m[1]);
    if (moves.length === 1) add(m, moves[0], own.some((from) => movesTo(from, [m[2]!], m[1]).length));
  }
  const { board } = positionFromFen(fen);
  for (const m of text.matchAll(THEIR_TAKE)) {
    const mine = [...board[turnOf(fen)].intersect(board[m[1] as Role])].map(makeSquare).filter((square) => !m[2] || square === m[2]);
    const takes = movesTo(passed, mine);
    if (new Set(takes.map((move) => move.slice(2, 4))).size === 1) add(m, takes[0], false);
  }
  return found.sort((a, b) => a.at - b.at);
}

/** The first of the opponent's moves that the Player says they saw coming, such as Bg4 in "I played h3 because he wanted Bg4", in UCI. */
export function moveFeared(fen: string, words: string, uci: string): string | undefined {
  return theirMoves(fen, words, uci)[0]?.uci;
}

/** The words without the opponent's moves, so that nobody reads "he wants to play Bg5" as the Player's own Bxg5. */
export function withoutTheirMoves(fen: string, words: string, uci: string): string {
  return theirMoves(fen, words, uci).reduceRight((rest, m) => rest.slice(0, m.at) + rest.slice(m.end), words);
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
