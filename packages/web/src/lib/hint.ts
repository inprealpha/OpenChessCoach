// A Hint: what on the board the Engine's move is about, and never the move. Read off the board, the
// Engine's line and what `whyWorks` finds in it, so it needs no Coach and shows at once.
import { isCheck, legalMoves, otherSide, piecesOf, playUci, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
import { attackedBy, guardsOf, VALUE, lineOutcome, loosePieces, moveFacts, readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import { leavesChoice } from '@chess-coach/shared/kept-back';
import type { SoundPoint } from '@chess-coach/shared/second-chance-why';
import { nullMoveFen } from '@chess-coach/shared/threat';

/** A mate the Player can be told to look for: longer ones are the Engine's. */
const MATE_IN = 5;

/** Where a closer look would leave one move: the only check, or the only capture. */
const ANYTHING = 'Look at every check, capture and threat, for both sides.';
const CHECK = /[+#]$/, CAPTURE = /x/, CHECK_THAT_TAKES = /x.*[+#]$/;
/** Whether the Player still has to choose once a Hint says "a check" or "take something". */
const several = (fen: string, kind: RegExp): boolean => leavesChoice(fen, (uci) => kind.test(playUci(fen, uci)!.san));

/** `line` is the Engine's line from `fen`, starting with the move the Hint is about. */
export function hintFor(fen: string, line: readonly string[], score?: Score, further: SoundPoint = {}): string {
  const plies = readLine(fen, line);
  const [move] = plies;
  const clue = !move ? ANYTHING : inCheck(fen, move) ?? mates(fen, plies, score) ?? takes(fen, move, plies, score) ?? checks(fen, plies, line, further) ?? about(fen, move, line, further) ?? better(fen, move);
  return `Hint · ${clue}`;
}

function inCheck(fen: string, move: LinePly): string | undefined {
  if (!isCheck(fen)) return undefined;
  const moves = legalMoves(fen);
  if (moves.length === 1) return 'You’re in check, and only one move gets you out of it.';
  if (move.role === 'king' && moves.every((uci) => uci.startsWith(move.from))) return 'You’re in check, and only your king can move. Which square is best for it?';
  const king = piecesOf(fen).find((p) => p.role === 'king' && p.color === move.side)!;
  const wayOf = (uci: string) => uci.startsWith(king.square) ? 'move the king' : playUci(fen, uci)!.san.includes('x') ? 'take the piece that gives it' : 'put something in between';
  const way = wayOf(move.uci);
  if (!leavesChoice(fen, (uci) => wayOf(uci) === way)) return `You’re in check. You can ${[...new Set(moves.map(wayOf))].sort().join(', ').replace(/, (?!.*, )/, ' or ')}. Which works best here?`;
  return { 'move the king': 'You’re in check. Step out of it with the king: which square is best for it?', 'take the piece that gives it': 'You’re in check. Can you take the piece that gives it?', 'put something in between': 'You’re in check. Put something in between: which piece is worth moving there?' }[way];
}

/** Whether `uci` mates within `n` moves whatever the answer, with a check each time after it. A line that ends in mate can hold a poor answer. */
function forcesMate(fen: string, uci: string, n: number): boolean {
  const { san, fenAfter } = playUci(fen, uci)!;
  if (san.endsWith('#')) return true;
  const answers = n > 1 ? legalMoves(fenAfter) : [];
  return answers.length > 0 && answers.every((answer) => {
    const next = playUci(fenAfter, answer)!.fenAfter;
    return legalMoves(next).some((check) => isCheck(playUci(next, check)!.fenAfter) && forcesMate(next, check, n - 1));
  });
}

function mates(fen: string, plies: readonly LinePly[], score: Score | undefined): string | undefined {
  const move = plies[0]!;
  // A Puzzle's or a Lesson's own line has no score.
  const mate = score ? (score.mate ?? 0) : plies.at(-1)!.san.endsWith('#') && plies.at(-1)!.side === move.side ? (plies.length + 1) / 2 : 0;
  if (mate <= 0 || mate > MATE_IN || (!score && !forcesMate(fen, move.uci, mate))) return undefined;
  // The same words for a quiet move as for the only check, so that they don't tell which it is.
  if (!CHECK.test(move.san) || !several(fen, CHECK)) return `You can force checkmate. Where can ${SIDE_NAMES[otherSide(move.side)]}’s king go now, and where after your move?`;
  return mate === 1 ? 'Look for a check that leaves the king no escape.' : 'You can force checkmate. Look at your checks.';
}

/** The mate that follows if the other side takes back what took, each way it can: "Qh2#". '' where it isn't the same move each time; undefined where a way of taking back is safe, or there is none. */
export function mateIfTakenBack({ to, fenAfter }: Pick<LinePly, 'to' | 'fenAfter'>): string | undefined {
  const mates = legalMoves(fenAfter).filter((uci) => uci.slice(2, 4) === to).map((back) => {
    const { fenAfter: then } = playUci(fenAfter, back)!;
    return legalMoves(then).map((uci) => playUci(then, uci)!.san).filter((san) => san.endsWith('#'));
  });
  if (!mates.length || mates.some((m) => !m.length)) return undefined;
  return mates[0]!.find((san) => mates.every((m) => m.includes(san))) ?? '';
}

function takes(fen: string, move: LinePly, plies: readonly LinePly[], score: Score | undefined): string | undefined {
  if (!move.captured) return undefined;
  const them = SIDE_NAMES[otherSide(move.side)];
  if (CHECK.test(move.san)) return several(fen, CHECK_THAT_TAKES) ? 'Look at your checks. More than one of them takes something. Which is best?' : undefined;
  const kind = move.captured === 'pawn' ? 'pawns' : 'pieces';
  const loose = loosePieces(fen).filter((l) => l.piece.side !== move.side && (l.piece.role === 'pawn') === (move.captured === 'pawn'));
  const taken = loose.find((l) => l.piece.square === move.capturedAt);
  const free = loose.filter((l) => !l.defended && !guardsOf(fen, l.piece.square).length);
  if (free.includes(taken!)) return `Which of ${them}’s ${kind} are unguarded?${free.length > 1 ? ` What could ${them} do after you take each one?` : ''}`;
  if (!several(fen, CAPTURE)) return ANYTHING;
  if (taken?.defended) return move.role !== 'king' && VALUE[move.role] < VALUE[move.captured] ? `One of ${them}’s ${kind} can be taken by something worth less. Which one?` : `One of ${them}’s ${kind} can be taken in more than one way. Which one, and which way is best?`;
  return lineOutcome(move.side, plies, score).gain > 0
    ? `One of ${them}’s ${kind} looks guarded, and you can take it all the same. Which one?`
    : VALUE[move.role] > VALUE[move.captured] ? `You can take one of ${them}’s ${kind} with something worth more. What could you do after ${them} takes back?`
    : mateIfTakenBack(move) !== undefined ? `You can take one of ${them}’s ${kind}, and to take back would allow checkmate. Which one?`
    : `You can trade off one of ${them}’s ${kind}. Which one bothers you most?`;
}

function checks(fen: string, [move, , next]: readonly LinePly[], line: readonly string[], further: SoundPoint): string | undefined {
  if (!move?.san.endsWith('+')) return undefined;
  const facts = moveFacts(fen, move.uci, line.slice(1)).map((f) => f.kind);
  const two = facts.includes('double-attack') || facts.includes('attacks');
  const them = SIDE_NAMES[otherSide(move.side)];
  const behind = !two && facts.includes('skewer') && `What could you take if ${them}’s king stepped aside?`;
  if (!several(fen, CHECK)) return behind || (two ? 'Can you make two threats with one move?' : ANYTHING);
  return `Look at your checks. ${behind || (two ? 'One of them attacks something else as well.' : next?.from === move.to && next.captured ? 'One of them goes on to take something.' : further.wins ? 'One of them wins something a few moves on.'
    : `How can ${them} answer them?`)}`;
}

/** What the move does to a piece: it saves one, attacks one, meets a threat, or starts to win something. */
function about(fen: string, move: LinePly, line: readonly string[], further: SoundPoint): string | undefined {
  const them = SIDE_NAMES[otherSide(move.side)];
  const facts = moveFacts(fen, move.uci, line.slice(1));
  if (facts.some((f) => f.kind === 'double-attack')) return `One move attacks two of ${them}’s pieces at once. Which two?`;
  const open = loosePieces(fen).filter((l) => l.piece.side === move.side && l.piece.role !== 'pawn');
  const still = loosePieces(move.fenAfter).filter((l) => l.piece.side === move.side);
  // The best answer can be to let it be taken and take back.
  if (open.some((l) => !still.some((s) => s.piece.square === (l.piece.square === move.from ? move.to : l.piece.square)))) return `${them} can take one of your pieces. Which one, and what can you do about it?`;
  const attacked = facts.flatMap((f) => (f.kind === 'attacks' ? f.targets : [])).find((l) => l.piece.side !== move.side)?.piece;
  const passed = further.threat && nullMoveFen(move.fenAfter);
  const [threat] = passed ? readLine(passed, further.threat!.pv) : [];
  const target = attacked ?? (threat?.captured ? { role: threat.captured, square: threat.capturedAt! } : undefined);
  if (target && standsOn(fen, target.square, target.role)) return `Look at ${them}’s ${target.role} on ${target.square}. How can you go after it?`;
  if (threat) return `You can make a threat that ${them} has to answer. What could you threaten?`;
  const pass = further.stops && nullMoveFen(fen);
  const [danger] = pass ? readLine(pass, further.stops!.pv) : [];
  if (danger) return danger.captured ? `${them} wants to take your ${danger.captured} on ${danger.capturedAt}. How can you meet that?` : `${them} threatens something. What would ${them} play if you did nothing?`;
  const won = further.wins && readLine(fen, line).slice(further.wins.from, further.wins.to).find((p) => p.side === move.side && p.captured && standsOn(fen, p.capturedAt!, p.captured));
  if (won) return `${them}’s ${won.captured} on ${won.capturedAt} can be won in a few moves. How do you start?`;
  return undefined;
}

const standsOn = (fen: string, square: string, role: string): boolean => piecesOf(fen).some((p) => p.square === square && p.role === role);

/** A move that wins and saves nothing: the pawn, file or piece it is about. */
function better(fen: string, move: LinePly): string {
  const them = SIDE_NAMES[otherSide(move.side)];
  if (move.san.startsWith('O-O')) return 'Is your king where it should be?';
  const own = pressed(fen, move);
  const support = own && `${them} is aiming at your ${own.role} on ${own.square}. How can you guard it or get in the way?`;
  const reach = attackedBy(move.fenAfter, move.to);
  const theirs = piecesOf(fen).filter((p) => p.color !== move.side && p.role !== 'king' && reach.includes(p.square)).sort((a, b) => VALUE[b.role] - VALUE[a.role]);
  if (move.role === 'pawn') {
    if (theirs[0]) return `Look at ${them}’s ${theirs[0].role} on ${theirs[0].square}. Can one of your pawns challenge it?`;
    if (support) return support;
    const [files, where] = [['abc', 'on the queen’s side'], ['de', 'in the centre'], ['fgh', 'on the king’s side']].find(([f]) => f!.includes(move.to[0]!))!;
    const there = piecesOf(fen).filter((p) => p.color === move.side && p.role === 'pawn' && files!.includes(p.square[0]!));
    if (!leavesChoice(fen, (uci) => there.some((p) => uci.startsWith(p.square)))) return wider(fen, move);
    return there.length > 1 ? `Look at your pawns ${where}. Which one is worth moving?` : `Look at your pawn on ${move.from}. What can it do?`;
  }
  if (support) return support;
  // With hardly a pawn left, every file is open.
  const open = [...'abcdefgh'].filter((file) => !piecesOf(fen).some((p) => p.role === 'pawn' && p.square[0] === file));
  if (move.role === 'rook' && move.from[0] !== move.to[0] && open.length <= 4 && open.includes(move.to[0]!)) return 'Look for a file with no pawns on it. Who is using it?';
  const before = attackedBy(fen, move.from);
  // A piece that stands guarded and is worth no more is under no pressure.
  const hit = theirs.find((p) => !before.includes(p.square) && (VALUE[p.role] > VALUE[move.role] || !guardsOf(move.fenAfter, p.square).length));
  if (hit) return `Look at ${them}’s ${hit.role} on ${hit.square}. How can you put pressure on it?`;
  if (!leavesChoice(fen, (uci) => uci.startsWith(move.from))) return wider(fen, move);
  if (move.role === 'king') return 'Look at your king. Where would it stand better?';
  return `Look at your ${move.role}${piecesOf(fen).filter((p) => p.color === move.side && p.role === move.role).length > 1 ? ` on ${move.from}` : ''}. Where could it do more?`;
}

/** Where naming the piece would tell its only move: what the position is about. */
function wider(fen: string, move: LinePly): string {
  const them = SIDE_NAMES[otherSide(move.side)];
  const all = piecesOf(fen);
  const passed = (side: Side) => all.filter((p) => p.role === 'pawn' && p.color === side && !all.some((q) => q.role === 'pawn' && q.color !== side
    && Math.abs(q.square.charCodeAt(0) - p.square.charCodeAt(0)) < 2 && (side === 'white' ? q.square[1]! > p.square[1]! : q.square[1]! < p.square[1]!)));
  if (move.role === 'pawn' && passed(move.side).some((p) => p.square === move.from)) {
    return passed(otherSide(move.side)).length ? 'Both sides have a passed pawn. How many moves does each need to promote?' : `You have a passed pawn. How can ${them} try to stop it?`;
  }
  return `Compare the moves you’re thinking of. What would ${them} answer to each?`;
}

/** A piece or pawn of the Player's with as many attackers as guards, until this move adds a guard or shuts an attacker out. */
function pressed(fen: string, move: LinePly): { role: string; square: string } | undefined {
  const eyes = (at: string, square: string, side: Side) => piecesOf(at).filter((p) => p.color === side && (side === move.side || p.role !== 'king') && attackedBy(at, p.square).includes(square)).length;
  const them = otherSide(move.side);
  return piecesOf(fen)
    .filter((p) => p.color === move.side && p.role !== 'king' && p.square !== move.from)
    .filter(({ square }) => {
      const on = eyes(fen, square, them), by = eyes(fen, square, move.side);
      return on > 0 && on >= by && (eyes(move.fenAfter, square, move.side) > by || eyes(move.fenAfter, square, them) < on);
    })
    .sort((a, b) => VALUE[b.role] - VALUE[a.role])[0];
}
