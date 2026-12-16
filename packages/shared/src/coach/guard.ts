// The Coach move guard (ADR 0002): before a Coach reply reaches any client, every move and
// arrow is checked against the Engine's candidates in that call's brief, and the answers the
// desktop's Engine gave the Coach's questions in that call (ADR 0010), or, for a Review's overview,
// against the graded moves of the game its brief lists. Anything else is stripped. A Hint names no
// move at all, in its words either (`namedMove`).
import { legalMoves, otherSide, piecesOf, playSan, playUci, positionFromFen, positionKey, sansIn } from '../chess.ts';
import { threatFen, type Brief } from './brief.ts';
import type { EngineMove } from './engine-tool.ts';
import { moveFacts, openingControl } from './explain.ts';
import type { Arrow, CoachRawReply } from './types.ts';

const SQUARE = /^[a-h][1-8]$/;
const MAX_ARROWS = 4;
const MAX_HIGHLIGHTS = 4;
const MAX_NOTE = 140;

export interface GuardResult {
  /** The reply's words: a Hint's that name a move become `HINT_FALLBACK`. */
  text: string;
  moves: string[];
  arrows: Arrow[];
  highlights: string[];
  note: string | null;
  /** Human-readable reasons for everything removed. */
  stripped: string[];
}

/**
 * The moves a Review overview's brief lists: the key moments, the Engine's better move at each and
 * the standout moves. The desktop took each from the game its Engine graded, legal where it was
 * played or would have been.
 */
export function gameMoves(brief: Brief): Set<string> {
  const out = new Set<string>();
  for (const m of [...(brief.game?.moments ?? []), ...(brief.game?.standouts ?? [])]) {
    out.add(m.uci);
    if (m.betterUci) out.add(m.betterUci);
  }
  return out;
}

/** The moves the Engine produced for this brief, each legal in the position it belongs to. */
export function allowedMoves(brief: Brief): Set<string> {
  const allowed = new Set<string>();
  // A Review's overview names moves from all over the game, not from one position.
  if (brief.game) return gameMoves(brief);
  // The tempting moves are Engine output too: the Engine graded each one in `fen` (ADR 0011).
  for (const c of [...brief.candidates, ...(brief.tempting ?? [])]) if (playUci(brief.fen, c.uci)) allowed.add(c.uci);
  // The opponent's threat, legal where it would be played: after the move, or in `fen` after a pass.
  const from = brief.threat ? threatFen(brief) : undefined;
  if (brief.threat && from && playUci(from, brief.threat.uci)) allowed.add(brief.threat.uci);
  if (brief.move) {
    const played = playUci(brief.fen, brief.move.uci);
    if (played) {
      allowed.add(played.uci);
      for (const r of brief.replies ?? []) if (playUci(played.fenAfter, r.uci)) allowed.add(r.uci);
    }
  }
  return allowed;
}

/**
 * The moves of the Engine's line after a move the Player asked about, or after a tempting move the
 * Engine didn't list, each legal where the line plays it. The Coach may name them, but never draw
 * them: the board shows the position before the line, where they aren't played.
 */
export function askedLineMoves(brief: Brief): Set<string> {
  const out = new Set<string>();
  for (const c of [...brief.candidates.filter((x) => x.asked), ...(brief.tempting ?? [])]) {
    let played = playUci(brief.fen, c.uci);
    for (const san of c.line.split(' ').filter(Boolean)) {
      played = played && playSan(played.fenAfter, san);
      if (!played) break;
      out.add(played.uci);
    }
  }
  return out;
}

/**
 * The moves the Engine's answers to the Coach's questions gave it, split as the brief's are: those
 * played on the board the Player sees (the brief's position, or after the move) may be drawn, and
 * the rest, deeper in a line, only named. Only the backend's own tool fills `answered`, never a
 * client (ADR 0007), and a line the Coach asked about is its question, not an answer: its moves
 * aren't in it.
 */
export function answeredMoves(brief: Brief, answered: readonly EngineMove[]): { drawn: Set<string>; named: Set<string> } {
  const shown = new Set([positionKey(brief.fen)]);
  const afterMove = brief.move && playUci(brief.fen, brief.move.uci);
  if (afterMove) shown.add(positionKey(afterMove.fenAfter));
  const drawn = new Set<string>();
  const named = new Set<string>();
  for (const { fen, uci } of answered) {
    const played = playUci(fen, uci);
    if (!played) continue;
    (shown.has(positionKey(fen)) ? drawn : named).add(played.uci);
  }
  return { drawn, named };
}

/**
 * What a Hint says instead of words that name a move: the brief asked for the idea alone, and the
 * guard can't cut the move out of a sentence and keep it true.
 */
export const HINT_FALLBACK = 'Look at every check, capture and threat in this position, for both sides, before you choose your move.';

/** How a move may be written: its SAN with or without x, = and + or #, the piece and square alone, or its UCI. */
function spellings(san: string, uci: string): { exact: string[]; anyCase: string[] } {
  const base = san.replace(/[+#!?]+$/, '');
  const exact = new Set([base, base.replace('x', ''), base.replace('=', ''), base.replace('x', '').replace('=', '')]);
  // A piece move without the letter or number that tells two pieces apart: Rd1 for Rdd1.
  const piece = /^([KQRBN])[a-h]?[1-8]?(x?)([a-h][1-8])$/.exec(base);
  if (piece) for (const x of ['', 'x']) exact.add(`${piece[1]}${x}${piece[3]}`);
  if (base.startsWith('O-O')) exact.add(base.replace(/O/g, '0'));
  return { exact: [...exact], anyCase: [uci, `${uci.slice(0, 2)}-${uci.slice(2)}`] };
}

/** Figurines read as SAN's letters: ♗xc6 is Bxc6, and a pawn's ♙e4 is e4. */
const FIGURINES: Record<string, string> = { '♔': 'K', '♚': 'K', '♕': 'Q', '♛': 'Q', '♖': 'R', '♜': 'R', '♗': 'B', '♝': 'B', '♘': 'N', '♞': 'N', '♙': '', '♟': '' };
const PIECE_WORDS: Record<string, RegExp> = {
  king: /\bkings?\b/i,
  queen: /\bqueens?\b/i,
  rook: /\brooks?\b/i,
  bishop: /\bbishops?\b/i,
  knight: /\bknights?\b/i,
  // "the c-pawn" too.
  pawn: /\bpawns?\b/i,
};
const SAN_PIECES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
const CAPTURE_WORDS = /\b(take|takes|taking|took|taken|capture|captures|capturing|captured|grab|grabs|grabbing|snap|snaps|snapping)\b/i;
const CASTLE_WORDS = /\bcastl(e|es|ed|ing)\b/i;

/**
 * The first move `text` names in `fen`, or undefined. A Hint keeps the move back, however it is written:
 * - **Notation**: as `spellings` writes it, figurines included. A pawn's move to a square is written as
 *   the square alone ("e5"), so that counts only for the Engine's own moves (`engineMoves`).
 * - **Words**: a sentence that names a piece and a square that piece can legally move to here ("the
 *   knight goes to f5", "the bishop can take on c6"), or a capture word, the piece it would take and
 *   the square it stands on ("take the knight on c6"), or castling ("castle") when it is legal.
 *
 * What it leaves to the prompt, because the words carry no square: "the piece on the long diagonal",
 * "a quiet king move". What it flags although it may only say where a piece stands: a sentence that
 * names a piece and a square another piece of that kind could move to ("the bishop on c6" when one of
 * the Player's bishops could take on c6). The Hint then says the general one, which gives nothing away.
 * A square that only the piece named stands on ("watch your bishop on c6") is no move of it, so passes.
 */
export function namedMove(text: string, fen: string, engineMoves: ReadonlySet<string>): string | undefined {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\=-]/g, '\\$&');
  const plain = text.replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, (f) => FIGURINES[f] ?? f);
  const sentences = plain.split(/(?<=[.!?;:])\s+/);
  const board = new Map(piecesOf(fen).map((p) => [p.square, p.role]));
  for (const uci of legalMoves(fen)) {
    const played = playUci(fen, uci);
    if (!played) continue;
    const { exact, anyCase } = spellings(played.san, played.uci);
    const words = exact.filter((s) => !SQUARE.test(s) || engineMoves.has(played.uci));
    const written =
      words.some((s) => new RegExp(`(?<![A-Za-z0-9])${escape(s)}(?![A-Za-z0-9])`).test(plain)) ||
      anyCase.some((s) => new RegExp(`(?<![A-Za-z0-9])${escape(s)}(?![A-Za-z0-9])`, 'i').test(plain));
    if (written) return played.san;
    if (played.san.startsWith('O-O')) {
      if (CASTLE_WORDS.test(plain)) return played.san;
      continue;
    }
    const to = played.uci.slice(2, 4);
    const mover = SAN_PIECES[played.san[0] ?? ''] ?? 'pawn';
    const taken = board.get(to);
    const said = sentences.some(
      (s) =>
        new RegExp(`(?<![A-Za-z0-9])${to}(?![A-Za-z0-9])`).test(s) &&
        (PIECE_WORDS[mover]!.test(s) || (taken !== undefined && CAPTURE_WORDS.test(s) && PIECE_WORDS[taken]!.test(s))),
    );
    if (said) return played.san;
  }
  return undefined;
}

// Check explicit piece locations and direct recommendations. A square alone
// is ambiguous, and a hypothetical line can refer to a later position.
function conflicts(brief: Brief, text: string, allowed: Set<string>): boolean {
  if (brief.game) return false;
  const after = brief.move && playUci(brief.fen, brief.move.uci)?.fenAfter;
  const boards = after ? [brief.fen, after] : [brief.fen];
  for (const sentence of text.split(/[.!?]/)) {
    if (/\b(if|after|would|could|then)\b/i.test(sentence)) continue;
    const word = /^\s*(?:play|try|push|the best move is)\s+([\w=-]+)/i.exec(sentence)?.[1];
    if (word && (sansIn(word, { pushes: true }).length || /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(word))) {
      if (!boards.some((fen) => allowed.has((playUci(fen, word) ?? playSan(fen, word))?.uci ?? ''))) return true;
    }
    // Check occupancy in a single-position Hint or question. A Review or
    // reply line can accurately describe pieces that moved later.
    if (!brief.hideMoves && (brief.job !== 'why' || brief.replies?.length)) continue;
    for (const [, side, role, at] of sentence.toLowerCase().matchAll(/\b(?:(black|white)(?:['’]s)? )?(king|queen|rook|bishop|knight|pawn) (?:on|at) ([a-h][1-8])\b/g)) {
      if (!boards.some((fen) => piecesOf(fen).some((p) => p.role === role && p.square === at && (!side || side === p.color)))) return true;
    }
  }
  return false;
}

/** When the Coach invents a move, don't keep its recommendation in words or in a profile note. */
function verifiedText(brief: Brief): string {
  const best = brief.candidates[0];
  const move = brief.move ?? best;
  const moment = brief.game?.moments[0] ?? brief.game?.standouts[0];
  if (moment) return `${moment.move} was graded ${moment.grade}.${moment.better ? ` The Engine preferred ${moment.better}.` : ''}`;
  if (!move) return 'Look for checks, captures and threats for both sides.';
  if (brief.move?.draw) return `${move.san} is graded ${move.grade}. ${brief.move.draw}`;
  const reason = openingControl(brief.fen, move.uci);
  if (reason && !move.result) return `The pawn on ${move.san} ${reason}. ${move.san} is graded ${move.grade}.`;
  const what = move.does ?? `is graded ${move.grade}`;
  const reply = brief.replies?.[0];
  if (reply?.san.endsWith('#')) return `${move.san} ${what}. ${reply.san} is checkmate.`;
  const result = move.result && !move.san.endsWith('#') ? ` In the Engine’s line, ${move.result}.` : '';
  const alternative = best && best.uci !== move.uci ? ` The Engine preferred ${best.san}.` : '';
  return `${move.san} ${what}.${result}${alternative}`.replace(/; (.)/g, (_, c: string) => `. ${c.toUpperCase()}`);
}

export function guardReply(brief: Brief, raw: CoachRawReply, answered: readonly EngineMove[] = []): GuardResult {
  const allowed = brief.hideMoves ? new Set<string>() : allowedMoves(brief);
  const named = brief.hideMoves ? new Set<string>() : askedLineMoves(brief);
  if (!brief.hideMoves) {
    const fromAnswers = answeredMoves(brief, answered);
    for (const uci of fromAnswers.drawn) allowed.add(uci);
    for (const uci of fromAnswers.named) named.add(uci);
  }
  const stripped: string[] = [];

  const moves: string[] = [];
  for (const uci of raw.moves) {
    if (allowed.has(uci) || named.has(uci)) {
      if (!moves.includes(uci)) moves.push(uci);
    } else stripped.push(`move ${uci} is not in the Engine's output`);
  }

  const arrows: Arrow[] = [];
  for (const a of raw.arrows) {
    // An overview has no board of its own to draw on: its moves are played all over the game.
    if (brief.game) {
      stripped.push(`arrow ${a.uci}: an overview draws no arrows`);
      continue;
    }
    if (!allowed.has(a.uci)) {
      stripped.push(`arrow ${a.uci} is not in the Engine's output`);
      continue;
    }
    if (arrows.length >= MAX_ARROWS) continue;
    // Green and blue promise "best" and "other good move". The Engine, not the Coach, decides.
    let brush = a.brush;
    if (brush === 'green' || brush === 'blue') {
      const grade = brief.move?.uci === a.uci
        ? brief.move.grade
        : [...brief.candidates, ...(brief.tempting ?? []), ...(brief.replies ?? [])].find((c) => c.uci === a.uci)?.grade;
      if (grade) brush = grade === 'Best' ? 'green' : grade === 'Good' ? 'blue' : 'red';
    }
    arrows.push({ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4), brush });
  }

  const highlights = brief.hideMoves || brief.game
    ? []
    : [...new Set(raw.highlights.filter((s) => SQUARE.test(s)))].slice(0, MAX_HIGHLIGHTS);

  let note: string | null = null;
  if (raw.note && brief.allowNote) {
    const line = raw.note.replace(/\s+/g, ' ').trim();
    if (line) note = line.length > MAX_NOTE ? `${line.slice(0, MAX_NOTE - 1)}…` : line;
  }
  // A Hint's words name no move either: one that does is not passed on (ADR 0002).
  let text = raw.text;
  // A deeper Engine move may be named but not drawn. Dropping an arrow
  // for such a move needn't discard a correct explanation.
  // Hints deliberately draw nothing, even for the Engine's actual move.
  // Check their words separately so a hidden arrow doesn't erase a useful clue.
  let replace = !brief.hideMoves && (raw.moves.some((uci) => !allowed.has(uci) && !named.has(uci))
    || raw.arrows.some(({ uci }) => !allowed.has(uci) && !named.has(uci)));
  if (brief.hideMoves) {
    const engineMoves = new Set([...brief.candidates, ...(brief.tempting ?? [])].map((c) => c.uci));
    const leak = namedMove(text, brief.fen, engineMoves);
    if (leak) {
      stripped.push(`text names ${leak}, which a Hint keeps back`);
      replace = true;
    } else if (/\b(?:check)?mate (?:on|at) [a-h][1-8]\b/i.test(text)) {
      replace = true; // A Hint keeps the mating square back too.
    } else if (/\b(will|soon|about to|threatens to)\b.{0,30}\battack\b.{0,15}\bqueen\b/i.test(text)) {
      const pos = positionFromFen(brief.fen);
      // A queen already under attack might still have a winning move.
      const enemy = otherSide(pos.turn);
      replace ||= [...pos.board.pieces(pos.turn, 'queen')].some((sq) => pos.kingAttackers(sq, enemy, pos.board.occupied).nonEmpty());
    }
  } else if (brief.move && brief.lesson?.isLessonMove !== false) {
    const { san, uci, draw } = brief.move;
    const reply = brief.replies?.[0];
    // For a discovered mate or a check turned into mate by losing a block,
    // the board settles exactly what happened. Use those facts directly.
    if (san.endsWith('#') || reply?.san.endsWith('#')) {
      replace ||= moveFacts(brief.fen, uci, reply ? [reply.uci] : []).some((f) =>
        f.kind === 'lost-block' || (f.kind === 'checkmate' && f.discovery));
    }
    if (draw && !text.includes(draw)) replace = true;
    if (brief.move.result?.includes('stalemate') && !/stalemate/i.test(text)) replace = true;
    const opening = brief.job === 'why' && openingControl(brief.fen, uci);
    if (opening) {
      if (/\b(only|must|illegal)\b.{0,50}\b(your|white.s|black.s|the game.s) (very )?first\b/i.test(text)) replace = true;
      const first = text.split(/[.!?]/)[0]!.toLowerCase();
      const concrete = opening.match(/\b(?:[a-h][1-8]|bishop)\b/g)?.some((s) => first.includes(s));
      if (brief.level === 'beginner' && !concrete) text = `The pawn on ${san} ${opening}. ${text}`;
    }
  }
  if (replace || conflicts(brief, text, new Set([...allowed, ...named]))) {
    if (!stripped.length) stripped.push('replaced text with verified board facts');
    text = brief.hideMoves ? HINT_FALLBACK : verifiedText(brief);
    note = null;
  }
  return { text, moves, arrows, highlights, note, stripped };
}
