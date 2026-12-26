// A Hint: what on the board the Engine's move is about, and never the move. Read off the board, the
// Engine's line and what `whyWorks` finds in it, so it needs no Coach and shows at once.
import { legalMoves, otherSide, piecesOf, SIDE_NAMES, type Side } from '@chess-coach/shared/chess';
import { attackedBy, guardsOf, VALUE, lineOutcome, loosePieces, moveFacts, readLine, type LinePly } from '@chess-coach/shared/coach/explain';
import type { Score } from '@chess-coach/shared/engine';
import type { SoundPoint } from '@chess-coach/shared/second-chance-why';
import { nullMoveFen } from '@chess-coach/shared/threat';

/** A mate the Player can be told to look for: longer ones are the Engine's. */
const MATE_IN = 5;

/** `line` is the Engine's line from `fen`, starting with the move the Hint is about. */
export function hintFor(fen: string, line: readonly string[], score?: Score, further: SoundPoint = {}): string {
  const plies = readLine(fen, line);
  const [move] = plies;
  const clue = !move ? 'Look at every check, capture and threat, for both sides.' : inCheck(fen, move, line) ?? mates(plies, score) ?? takes(fen, move, plies, score) ?? checks(fen, plies, line, further) ?? about(fen, move, line, further) ?? better(fen, move);
  return `Hint · ${clue}`;
}

function inCheck(fen: string, move: LinePly, line: readonly string[]): string | undefined {
  const answer = moveFacts(fen, move.uci, line.slice(1)).find((f) => f.kind === 'answers-check');
  if (!answer) return undefined;
  const moves = legalMoves(fen);
  if (moves.length === 1) return 'You’re in check, and only one move gets you out of it.';
  if (move.role === 'king' && moves.every((uci) => uci.startsWith(move.from))) return 'You’re in check, and only your king can move. Which square is best for it?';
  if (answer.how === 'takes') return 'You’re in check. Can you take the piece that gives it?';
  return answer.how === 'king' ? 'You’re in check. Step out of it with the king: which square is best for it?' : 'You’re in check. Put something in between: which piece is worth moving there?';
}

function mates(plies: readonly LinePly[], score: Score | undefined): string | undefined {
  const move = plies[0]!;
  if (move.san.endsWith('#')) return 'Look for a check that leaves the king no escape.';
  // A Puzzle's or a Lesson's own line has no score, and may end in mate.
  const mate = score ? (score.mate ?? 0) : plies.at(-1)!.san.endsWith('#') && plies.at(-1)!.side === move.side ? (plies.length + 1) / 2 : 0;
  if (mate <= 0 || mate > MATE_IN) return undefined;
  return move.san.endsWith('+') ? 'You can force checkmate. Look at your checks.' : move.captured ? 'You can force checkmate, and the first move takes something.' : 'You can force checkmate, and the first move isn’t a check. Which of your pieces isn’t helping yet?';
}

function takes(fen: string, move: LinePly, plies: readonly LinePly[], score: Score | undefined): string | undefined {
  if (!move.captured) return undefined;
  const them = SIDE_NAMES[otherSide(move.side)];
  if (move.san.endsWith('+')) return 'Look at your checks. One of them takes something too.';
  const kind = move.captured === 'pawn' ? 'pawns' : 'pieces';
  const loose = loosePieces(fen).find((l) => l.piece.square === move.capturedAt);
  // Pinned or not, a piece that seems to stand guard is what the Player sees.
  if (loose && !guardsOf(fen, move.capturedAt!, otherSide(move.side)).length && !guardsOf(fen, move.capturedAt!).length) return `Nothing guards one of ${them}’s ${kind}. Which one?`;
  if (loose?.defended) return `One of ${them}’s ${kind} can be taken by something worth less. Which one?`;
  return lineOutcome(move.side, plies, score).gain > 0
    ? `One of ${them}’s ${kind} looks guarded, and you can take it all the same. Which one?`
    : `You can trade off one of ${them}’s ${kind}. Which one bothers you most?`;
}

function checks(fen: string, [move, , next]: readonly LinePly[], line: readonly string[], further: SoundPoint): string | undefined {
  if (!move?.san.endsWith('+')) return undefined;
  const more = moveFacts(fen, move.uci, line.slice(1)).some((f) => f.kind === 'double-attack' || f.kind === 'attacks' || f.kind === 'skewer');
  return `Look at your checks. ${more ? 'One of them attacks something else as well.' : next?.from === move.to && next.captured ? 'One of them goes on to take something.' : further.wins ? 'One of them wins something a few moves on.' : 'One of them gains time.'}`;
}

/** What the move does to a piece: it saves one, attacks one, meets a threat, or starts to win something. */
function about(fen: string, move: LinePly, line: readonly string[], further: SoundPoint): string | undefined {
  const them = SIDE_NAMES[otherSide(move.side)];
  const facts = moveFacts(fen, move.uci, line.slice(1));
  if (facts.some((f) => f.kind === 'double-attack')) return `One move attacks two of ${them}’s pieces at once. Which two?`;
  const open = loosePieces(fen).filter((l) => l.piece.side === move.side && l.piece.role !== 'pawn');
  const still = loosePieces(move.fenAfter).filter((l) => l.piece.side === move.side);
  if (open.some((l) => l.piece.square === move.from) && !still.some((l) => l.piece.square === move.to)) return `${them} can take one of your pieces. Which one, and where is it safe?`;
  if (open.some((l) => l.piece.square !== move.from && !still.some((s) => s.piece.square === l.piece.square))) return `${them} can take one of your pieces. Which one, and how can you keep it?`;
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
  const support = own && `${them} is aiming at your ${own.role} on ${own.square}. How can you support it?`;
  const reach = attackedBy(move.fenAfter, move.to);
  const theirs = piecesOf(fen).filter((p) => p.color !== move.side && p.role !== 'king' && reach.includes(p.square)).sort((a, b) => VALUE[b.role] - VALUE[a.role]);
  if (move.role === 'pawn') {
    if (theirs[0]) return `Look at ${them}’s ${theirs[0].role} on ${theirs[0].square}. Can one of your pawns challenge it?`;
    if (support) return support;
    const [files, where] = [['abc', 'on the queen’s side'], ['de', 'in the centre'], ['fgh', 'on the king’s side']].find(([f]) => f!.includes(move.to[0]!))!;
    const there = piecesOf(fen).filter((p) => p.color === move.side && p.role === 'pawn' && files!.includes(p.square[0]!));
    return there.length > 1 ? `Look at your pawns ${where}. Which one is worth moving?` : `Look at your pawn on ${move.from}. What can it do?`;
  }
  if (support) return support;
  if (move.role === 'rook' && move.from[0] !== move.to[0] && !piecesOf(fen).some((p) => p.role === 'pawn' && p.square[0] === move.to[0])) return 'Which file has no pawns on it, and who is using it?';
  const before = attackedBy(fen, move.from);
  // A piece that stands guarded and is worth no more is under no pressure.
  const hit = theirs.find((p) => !before.includes(p.square) && (VALUE[p.role] > VALUE[move.role] || !guardsOf(move.fenAfter, p.square).length));
  if (hit) return `Look at ${them}’s ${hit.role} on ${hit.square}. How can you put pressure on it?`;
  if (move.role === 'king') return 'Look at your king. Where would it stand better?';
  return `Look at your ${move.role}${piecesOf(fen).filter((p) => p.color === move.side && p.role === move.role).length > 1 ? ` on ${move.from}` : ''}. Where could it do more?`;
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
