// The Coach move guard: before a Coach reply reaches any client, every arrow is checked
// against the Engine's candidates in that call's brief, and the answers the desktop's Engine gave
// the Coach's questions in that call. Anything else is stripped. Words that give away a move the
// Player may still find are dropped. How often that happens: docs/research/kept-back-words.md.
import { piecesOf, playSan, playUci, positionKey } from '../chess.ts';
import { namedIn } from '../kept-back.ts';
import { threatFen, type Brief } from './brief.ts';
import type { EngineMove } from './engine-tool.ts';
import { nullMoveFen } from '../threat.ts';
import type { Arrow, CoachRawReply } from './types.ts';

const SQUARE = /^[a-h][1-8]$/;
const MAX_ARROWS = 4;
const MAX_HIGHLIGHTS = 4;

export interface GuardResult {
  /** The reply's words, or none when they gave a move away, called the wrong one best or named a piece that isn't there. */
  text: string;
  arrows: Arrow[];
  highlights: string[];
  /** Human-readable reasons for everything removed. */
  stripped: string[];
}

/** The moves the Engine produced for this brief, each legal in the position it belongs to. */
export function allowedMoves(brief: Brief): Set<string> {
  const allowed = new Set<string>();
  for (const c of brief.candidates) if (playUci(brief.fen, c.uci)) allowed.add(c.uci);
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
 * The moves the Engine's answers to the Coach's questions gave it that are played on the board the
 * Player sees: the brief's position, or after the move. Only those may be drawn. Only the backend's
 * own tool fills `answered`, never a client, and a line the Coach asked about is its
 * question, not an answer: its moves aren't in it.
 */
export function answeredMoves(brief: Brief, answered: readonly EngineMove[]): Set<string> {
  const shown = new Set([positionKey(brief.fen)]);
  const afterMove = brief.move && playUci(brief.fen, brief.move.uci);
  if (afterMove) shown.add(positionKey(afterMove.fenAfter));
  const out = new Set<string>();
  for (const { fen, uci } of answered) {
    const played = shown.has(positionKey(fen)) && playUci(fen, uci);
    if (played) out.add(played.uci);
  }
  return out;
}

/** "Best move: Bxc3" and "The best move was Bxc3", at the start of a sentence: elsewhere it can be about a later position. */
const CALLED_BEST = /(?:^|[.!?\n]\s*)\**(?:The best move\**\s*(?:is|was)|Best move\s*\**\s*:)\s*\**\s*(?:\d+\.+\s*)?((?:[KQRBN][a-h]?[1-8]?x?|[a-h]x)?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)(?![\w-])/g;

/** A move that the words call best though the Engine didn't list it for the side to move: a small model wrote the opponent's reply there. An answer to a question can speak of any position. */
function wronglyBest({ question, move, candidates }: Brief, text: string): string | undefined {
  if (question || !candidates.length) return undefined;
  const plain = (san: string) => san.replace(/[+#x]/g, '');
  const listed = [...candidates, ...(move ? [move] : [])].map((c) => plain(c.san));
  return [...text.matchAll(CALLED_BEST)].map((m) => m[1]!).find((san) => !listed.includes(plain(san)));
}

const ROLE = '(pawn|knight|bishop|rook|queen|king)';
/** "your e6 bishop" and "the bishop on e6". */
const PIECE_NAMED = [new RegExp(`\\b(?<square>[a-h][1-8])[ -]${ROLE.replace('(', '(?<role>')}\\b`, 'g'), new RegExp(`\\b${ROLE.replace('(', '(?<role>')} on (?<square>[a-h][1-8])\\b`, 'g')];

/** The positions the words can speak of: the brief's own and those of the Engine's lines in it. */
function positionsTold({ fen, move, candidates, replies = [], threat }: Brief, from: string | undefined): string[] {
  const along = (start: string, uci: string, line: string): string[] => {
    const out: string[] = [];
    let at = playUci(start, uci);
    for (const san of ['', ...line.split(' ')]) {
      if (san) at = at && playSan(at.fenAfter, san);
      if (at) out.push(at.fenAfter);
    }
    return out;
  };
  const after = move && playUci(fen, move.uci)?.fenAfter;
  return [
    fen,
    ...(after ? [after] : []),
    ...candidates.flatMap((c) => along(fen, c.uci, c.line)),
    ...(after ? replies.flatMap((r) => along(after, r.uci, r.line)) : []),
    ...(threat && from ? along(from, threat.uci, threat.line) : []),
  ];
}

/**
 * "White's pawn can take your e6 bishop", with a pawn on e6: a piece that the words put where another one stands, and that
 * never comes there in the Engine's lines. An empty square, or one just taken on, may be about a move further on or before.
 * An answer to a question can speak of any position.
 */
function wrongPiece(brief: Brief, text: string): string | undefined {
  if (brief.question || brief.game) return undefined;
  const named = PIECE_NAMED.flatMap((how) => [...text.matchAll(how)].map((m) => ({ square: m.groups!.square!, role: m.groups!.role! })));
  if (!named.length) return undefined;
  const here = new Map(piecesOf(brief.fen).map((p) => [p.square as string, p.role as string]));
  const doubtful = named.filter(({ square, role }) => here.has(square) && here.get(square) !== role && !brief.recentMoves.includes(`x${square}`));
  if (!doubtful.length) return undefined;
  const seen = new Set(positionsTold(brief, threatFen(brief)).flatMap((fen) => piecesOf(fen).map((p) => `${p.role} on ${p.square}`)));
  return doubtful.map(({ square, role }) => `${role} on ${square}`).find((piece) => !seen.has(piece));
}

/** `kept` are the moves the Player may still find (`keptBack`). */
export function guardReply(brief: Brief, raw: CoachRawReply, answered: readonly EngineMove[] = [], kept: readonly string[] = []): GuardResult {
  const allowed = allowedMoves(brief);
  for (const uci of answeredMoves(brief, answered)) allowed.add(uci);
  // On the board of a talk, yellow points at what the side that isn't to move threatens: it needs no Engine to be there.
  const passed = brief.job === 'about-player' && brief.candidates.length ? nullMoveFen(brief.fen) : undefined;
  const threatens = ({ uci, brush }: { uci: string; brush: string }) => brush === 'yellow' && !!passed && !!playUci(passed, uci);
  const stripped: string[] = [];

  const arrows: Arrow[] = [];
  for (const a of raw.arrows) {
    // An overview has no board of its own to draw on: its moves are played all over the game.
    if (brief.game) {
      stripped.push(`arrow ${a.uci}: an overview draws no arrows`);
      continue;
    }
    if (!allowed.has(a.uci) && !threatens(a)) {
      stripped.push(`arrow ${a.uci} is not in the Engine's output`);
      continue;
    }
    if (arrows.length >= MAX_ARROWS) continue;
    // Green and blue promise "best" and "other good move". The Engine, not the Coach, decides.
    let brush = a.brush;
    if (brush === 'green' || brush === 'blue') {
      const grade = brief.move?.uci === a.uci
        ? brief.move.grade
        : [...brief.candidates, ...(brief.replies ?? [])].find((c) => c.uci === a.uci)?.grade;
      if (grade) brush = grade === 'Best' ? 'green' : grade === 'Good' ? 'blue' : 'red';
    }
    arrows.push({ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4), brush });
  }

  // An arrow already marks the square it ends on.
  const highlights = brief.game
    ? []
    : [...new Set(raw.highlights)].filter((s) => SQUARE.test(s) && !arrows.some((a) => a.to === s)).slice(0, MAX_HIGHLIGHTS);

  // An unlisted arrow is stripped above and the words stay: most often they follow the
  // Engine's own line. Words are dropped when they give away what the Player may still find.
  // The Coach may tell a move of the opponent's that has the same name, and where a move went: after Ke5, "e5" isn't the pawn's.
  const told = [brief.move, ...(brief.replies ?? []), brief.threat].map((m) => m && `${m.san}, ${m.uci.slice(2, 4)}`).join(', ');
  const leak = namedIn(raw.text, kept.filter((san) => !namedIn(told, [san])));
  if (leak) stripped.push(`text gives ${leak} away, which the Player may still find`);
  const wrong = wronglyBest(brief, raw.text);
  if (wrong) stripped.push(`text calls ${wrong} the best move, which the Engine didn't list`);
  const nowhere = wrongPiece(brief, raw.text);
  if (nowhere) stripped.push(`text names a ${nowhere}, where another piece stands`);
  // The app has words of its own to put there.
  return { text: leak || wrong || nowhere ? '' : raw.text, arrows, highlights, stripped };
}
