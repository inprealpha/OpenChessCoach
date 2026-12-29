// PGN parsing for imports. Every move is replayed with the move rules, so a game that
// parses is a game every screen can show.
import { makeFen } from 'chessops/fen';
import { parsePgn as parseGames, startingPosition, type PgnNodeData, type Game } from 'chessops/pgn';
import { clockOf } from './move-times.ts';
import { INITIAL_FEN, moveNumberOf, outcomeOf, playSan, positionKey, recordedGameStatus, standardPosition, turnOf, type Side } from './chess.ts';

export interface ParsedGame {
  headers: Record<string, string>;
  startFen: string;
  /** Mainline moves in UCI. */
  moves: string[];
  sans: string[];
  /** Seconds the player had left after each move, where the PGN says. */
  clocks: (number | undefined)[];
  result: string;
  /** False for a game whose result is still "*". */
  finished: boolean;
}

export class PgnImportError extends Error {}

/** 500 moves a side, nearly twice the longest serious game: grading a made-up one of 5,000 would keep the Engine busy for hours. */
const MAX_PLIES = 1000;

export function parsePgnGames(text: string): ParsedGame[] {
  const games = parseGames(text);
  return games.map(toParsed).filter((g): g is ParsedGame => g !== undefined);
}

/** Parses exactly one game, with errors written for the Player. */
export function parseSinglePgn(pasted: string): ParsedGame {
  if (!pasted.trim()) throw new PgnImportError('Paste a PGN first.');
  const text = asStandardPgn(pasted);
  const games = parseGames(text);
  if (games.length === 0) throw new PgnImportError('That doesn’t look like a PGN. A PGN lists moves like "1. e4 e5 2. Nf3".');
  if (games.length > 1) throw new PgnImportError(MULTIPLE);
  const game = games[0] as Game<PgnNodeData>;
  if (!game.moves.children.length) throw new PgnImportError('That PGN has no moves.');
  const count = checkMovetext(text);
  const parsed = toParsedStrict(game);
  if (parsed.moves.length !== count) throw new PgnImportError('The PGN’s moves are unclear. Check the comments and variations.');
  return parsed;
}

/**
 * Splits a paste into its games' own texts, in order, without checking them. A game starts at the
 * headers after another's moves, or at move 1 after another's result. A comment or variation left
 * open ends at a blank line and an Event header, so one broken game doesn't swallow the rest.
 */
export function splitPgn(text: string): string[] {
  const starts = [0];
  let comment = false;
  let depth = 0;
  let moves = false;
  let ended = false;
  let event = false;
  let afterBlank = false;
  const startGame = (at: number): void => {
    starts.push(at);
    comment = moves = ended = event = false;
    depth = 0;
  };
  for (const { 0: line, index } of text.matchAll(/[^\n]+|\n(?=\r?\n)/g)) {
    const blank = !line.trim();
    if (!blank && (comment || !line.startsWith('%'))) {
      let read = 0;
      for (let tag = TAG.exec(line); tag; tag = TAG.exec(line.slice(read))) {
        const open = comment || depth > 0;
        const newEvent = tag[1] === 'Event';
        if (open ? newEvent && afterBlank : moves || (newEvent && event)) startGame(index + read);
        else if (open) break;
        event ||= newEvent;
        read += tag[0].length;
      }
      for (const { 0: part, index: at } of line.slice(read).matchAll(/[{}();]|[^\s{}();]+/g)) {
        if (comment) {
          if (part === '}') comment = false;
        } else if (part === ';') break;
        else if (part === '{') comment = true;
        else if (part === '(') depth++;
        else if (part === ')') depth = Math.max(0, depth - 1);
        else if (!depth && part !== '}') {
          if (ended && /^1\.(?!\d)/.test(part)) startGame(index + read + at);
          moves = true;
          if (/^(?:\*|1[-–—]0|0[-–—]1|1\/2[-–—]1\/2|½[-–—]½)$/.test(part)) ended = true;
        }
      }
    }
    afterBlank = blank;
  }
  return starts.map((start, i) => text.slice(start, starts[i + 1]).trim());
}

// A move the novelty mark "N" can follow without making it a different move: a piece move, castling,
// or a pawn move that doesn't promote ("e8N" is a promotion), with its check sign and annotation.
const NOVELTY = /(?<=(?:^|[\s.…(])(?:[NBRQK][a-h]?[1-8]?x?[a-h][1-8]|[O0]-[O0](?:-[O0])?|[a-h](?:x[a-h])?[2-7])[+#]?[!?]{0,2})(?:N|\s+N(?!\s+x?[a-h][1-8]))(?=[\s)]|$)/g;

/**
 * Rewrites what other sites and books print differently from PGN: "½-½" for a draw, and the novelty
 * mark "N" after a move ("4.Ba4N", "3.Bb5!N", "4. Ba4 N"). An "N" before a square ("2. N f3") is left
 * for the move check, as it may be a knight's move written with a space.
 */
function asStandardPgn(text: string): string {
  return text.replace(/½[-–—]½/g, '1/2-1/2').replace(NOVELTY, '');
}

// The PGN movetext tokens chessops reads (its own tokenizer's pattern), anchored so a token must be
// read whole. chessops skips any text that doesn't match, which turns "2. Ke9" into no move at all.
const PGN_TOKEN =
  /(?:[NBKRQ]?[a-h]?[1-8]?[-x]?[a-h][1-8](?:=?[nbrqkNBRQK])?|[pnbrqkPNBRQK]?@[a-h][1-8]|[O0o][-–—][O0o](?:[-–—][O0o])?)[+#]?|--|Z0|0000|@@@@|\$\d{1,4}|[?!]{1,2}|\*|1[-–—]0|0[-–—]1|1\/2[-–—]1\/2/y;
const SAN = /^(?:[NBKRQ]?[a-h]?[1-8]?[-x]?[a-h][1-8]|[pnbrqkPNBRQK]?@|[O0o][-–—]|--|Z0|0000|@@@@)/;

const RESULT = /^(?:\*|1-0|0-1|1\/2-1\/2)$/;
const TAG = /^\s*\[([A-Za-z0-9][A-Za-z0-9_+#=:-]*)\s+"((?:[^"\\]|\\"|\\\\)*)"\]/;
const MULTIPLE = 'That PGN holds more than one game. Paste one game at a time.';

// chessops recovers from broken comments and joins two games on consecutive lines. Check the
// original text as well as the parsed game. Scores in comments and variations do not end a game.
function checkMovetext(text: string): number {
  let comment = false;
  let depth = 0;
  let header: string | undefined;
  let inHeaders = true;
  const main: string[] = [];
  for (let line of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
    if (!comment && line.startsWith('%')) continue;
    while (inHeaders) {
      const tag = TAG.exec(line);
      if (!tag) {
        if (line.trim()) inHeaders = false;
        break;
      }
      if (tag[1] === 'Result') {
        if (header !== undefined) throw new PgnImportError('The PGN has two Result headers. Keep only one.');
        header = tag[2]!.replace(/[–—]/g, '-');
        if (!RESULT.test(header)) throw new PgnImportError('Check the Result header. Use 1-0, 0-1, 1/2-1/2 or *.');
      }
      line = line.slice(tag[0].length);
    }
    for (const part of line.split(/([{}();])/)) {
      if (comment) {
        if (part === '}') comment = false;
      } else if (part === ';') break;
      else if (part === '{') comment = true;
      else if (part === '}') throw new PgnImportError('The PGN has an extra } at the end of a comment.');
      else if (part === '(') depth++;
      else if (part === ')') {
        if (!depth) throw new PgnImportError('The PGN has an extra ) at the end of a variation.');
        depth--;
      } else if (!depth) main.push(part);
    }
  }
  if (comment) throw new PgnImportError('Close the unfinished PGN comment with } before importing.');
  if (depth) throw new PgnImportError('Close the unfinished PGN variation with ) before importing.');

  let result: string | undefined;
  let count = 0;
  let moveNo = 1;
  let white = true;
  for (const word of main.join(' ').split(/\s+/)) {
    // Some sites write Black's move number with a "…", and an en passant capture as "exf6e.p.".
    let rest = word.replace(/…/g, '...').replace(/(?<=[a-h][36])e\.p\.$/, '');
    const number = /^(\d+)(\.+)/.exec(rest);
    if (number) {
      if (result || (count >= 2 && Number(number[1]) === 1)) throw new PgnImportError(MULTIPLE);
      moveNo = Number(number[1]);
      white = (number[2] as string).length < 3;
      rest = rest.slice(number[0].length);
    }
    if (!rest || /^[^\p{L}\p{N}*]+$/u.test(rest) || rest === 'e.p.') continue;
    let read = 0;
    while (read < rest.length) {
      PGN_TOKEN.lastIndex = read;
      const m = PGN_TOKEN.exec(rest);
      if (!m) throw new PgnImportError(`Move ${moveNo}${white ? '.' : '...'} ${rest} is not a legal move.`);
      const token = m[0].replace(/[–—]/g, '-');
      if (RESULT.test(token)) {
        if (result) throw new PgnImportError(MULTIPLE);
        result = token;
      } else if (SAN.test(token)) {
        if (result) throw new PgnImportError(MULTIPLE);
        count++;
        if (!white) moveNo++;
        white = !white;
      }
      read = PGN_TOKEN.lastIndex;
    }
  }
  if (header && result && header !== result) throw new PgnImportError('The Result header and the result after the moves disagree. Check both before importing.');
  return count;
}

function toParsed(game: Game<PgnNodeData>): ParsedGame | undefined {
  try {
    return toParsedStrict(game);
  } catch {
    return undefined;
  }
}

function toParsedStrict(game: Game<PgnNodeData>): ParsedGame {
  const headers: Record<string, string> = {};
  for (const [k, v] of game.headers) headers[k] = v;
  const start = startingPosition(game.headers);
  const standard = start.isOk ? standardPosition(start.value.toSetup()) : undefined;
  if (!standard) throw new PgnImportError('The PGN’s starting position (FEN header) is not valid.');
  if ((headers.Variant ?? 'Standard').toLowerCase() !== 'standard' && headers.Variant !== 'From Position') {
    throw new PgnImportError(`Only standard chess can be imported, not ${headers.Variant}.`);
  }
  const startFen = headers.FEN ? makeFen(standard.toSetup()) : INITIAL_FEN;
  const moves: string[] = [];
  const sans: string[] = [];
  const clocks: (number | undefined)[] = [];
  let fen = startFen;
  const seen = new Map([[positionKey(fen), 1]]);
  let ended = recordedGameStatus(fen, 1) === 'ended';
  for (const node of game.moves.mainline()) {
    if (moves.length === MAX_PLIES) throw new PgnImportError('Games longer than 500 moves can’t be imported.');
    if (ended) throw new PgnImportError('The PGN continues after the game ended. Check the starting position and the last moves.');
    const played = playSan(fen, node.san);
    if (!played) {
      // Numbered from the position it was played in, so a game from a [FEN] counts from there.
      throw new PgnImportError(`Move ${moveNumberOf(fen)}${turnOf(fen) === 'white' ? '.' : '...'} ${node.san} is not legal in that position.`);
    }
    moves.push(played.uci);
    sans.push(played.san);
    clocks.push(clockOf(node));
    fen = played.fenAfter;
    const key = positionKey(fen);
    const occurrences = (seen.get(key) ?? 0) + 1;
    seen.set(key, occurrences);
    ended = recordedGameStatus(fen, occurrences) === 'ended';
  }
  const given = headers.Result ?? '*';
  // A claimable draw does not settle a game, and a resignation need not be a mate. For an
  // automatic ending the moves settle the result, with checkmate taking precedence at move 75.
  const winner = ended ? outcomeOf(fen)?.winner : undefined;
  const result = !ended ? given : winner === 'white' ? '1-0' : winner === 'black' ? '0-1' : '1/2-1/2';
  if (given !== '*' && given !== result) {
    throw new PgnImportError(`The final position gives ${result}, but the PGN says ${given}. Check the moves and correct the result.`);
  }
  return { headers, startFen, moves, sans, clocks, result, finished: result !== '*' };
}

/** A stable hash of the starting position and moves, used for the built-in sample. */
export function movesHash(startFen: string, moves: readonly string[]): string {
  const text = `${startFen}|${moves.join(' ')}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/** Which side a username played, if the headers say. */
export function sideOf(headers: Record<string, string>, username: string | undefined): Side | undefined {
  if (!username) return undefined;
  const u = username.toLowerCase();
  if (headers.White?.toLowerCase() === u) return 'white';
  if (headers.Black?.toLowerCase() === u) return 'black';
  return undefined;
}

/**
 * The day a game was played, from its PGN headers; undefined when they don't give one or give a
 * day that doesn't exist (such as 2020.02.30), which is shown as unknown like a missing date.
 */
export function headerDate(headers: Record<string, string>): string | undefined {
  const raw = headers.UTCDate ?? headers.Date;
  const m = raw?.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (!m) return undefined;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return undefined;
  const t = headers.UTCTime?.match(/^(\d{2}):(\d{2}):(\d{2})$/);
  const validTime = t && Number(t[1]) < 24 && Number(t[2]) < 60 && Number(t[3]) < 60;
  return `${m[1]}-${m[2]}-${m[3]}${validTime ? `T${headers.UTCTime}Z` : 'T00:00:00Z'}`;
}

/** Writes a minimal PGN for a game played in the app. */
export function makeSimplePgn(headers: Record<string, string>, sans: readonly string[], result: string): string {
  const head = Object.entries(headers)
    .map(([k, v]) => `[${k} "${v.replace(/"/g, "'")}"]`)
    .join('\n');
  const body: string[] = [];
  // A game from a set position (its FEN header) counts its moves from there.
  const [, turn, , , , number] = headers.FEN?.split(' ') ?? [];
  const first = (Number(number) || 1) * 2 - (turn === 'b' ? 1 : 2);
  sans.forEach((san, i) => {
    const ply = first + i;
    if (ply % 2 === 0) body.push(`${ply / 2 + 1}.`);
    else if (i === 0) body.push(`${(ply + 1) / 2}...`);
    body.push(san);
  });
  body.push(result);
  return `${head}\n\n${body.join(' ')}\n`;
}
