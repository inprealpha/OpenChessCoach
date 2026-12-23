// Imported Games and Engine Games, stored side by side in one table.
import { randomUUID } from 'node:crypto';
import { INITIAL_FEN, isValidFen, playLine, type Side } from '@chess-coach/shared/chess';
import { makeSimplePgn, movesHash, parseSinglePgn, PgnImportError, sideOf, splitPgn, withPgnResult, type ParsedGame } from '@chess-coach/shared/pgn';
import { nextOpponent, OPPONENT_RATINGS, opponentName, scoreFor, type NextOpponent } from '@chess-coach/shared/opponent';
import type { EngineGameRecord, GameChange, GameDetail, GameSource, GameSummary, PgnResolution, PgnsImported, ResponseBody } from '@chess-coach/shared/protocol';
import { SAMPLE_GAME_PGN, SAMPLE_GAME_SIDE } from '@chess-coach/shared/sample-game';
import { type Clock, iso } from './clock.ts';
import { all, one, transaction, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { pgnHeaders } from './game-pitch.ts';
import { differentPlayersOrDate, siteIdentity } from './imports/identity.ts';
import { saveLooks } from './looks.ts';
import { openingName } from './openings.ts';
import { getProfile } from './profile.ts';

interface GameRow {
  id: number;
  kind: string;
  source: GameSource;
  source_id: string;
  pgn: string;
  start_fen: string;
  moves: string;
  white: string;
  black: string;
  player_side: Side;
  result: string;
  opening: string;
  played_at: string;
  date_known: number;
  has_review: number;
}

const SELECT = `SELECT g.*, (SELECT COUNT(*) FROM reviews r WHERE r.game_id = g.id) AS has_review FROM games g`;

/** Engine Games saved before the levels were named say "Engine (level 2)": they read with the name. */
const NUMBERED_ENGINE = /^Engine \(level (\d+)\)$/;

function toSummary(r: GameRow): GameSummary {
  const named = (player: string): string => {
    const level = r.source === 'engine' ? NUMBERED_ENGINE.exec(player)?.[1] : undefined;
    return level ? ENGINE_NAME(Number(level)) : player;
  };
  const white = named(r.white);
  const black = named(r.black);
  return {
    id: r.id,
    source: r.source,
    sourceId: r.source_id,
    white,
    black,
    playerSide: r.player_side,
    opponent: r.player_side === 'white' ? black : white,
    result: r.result,
    opening: r.opening,
    date: r.date_known ? r.played_at : null,
    hasReview: r.has_review > 0,
  };
}

/** Games newest first: `limit` of them after skipping `offset`, or all of them without a limit. */
export function listGames(db: Db, offset = 0, limit = -1): GameSummary[] {
  return all<GameRow>(db, `${SELECT} ORDER BY g.played_at DESC, g.id DESC LIMIT ? OFFSET ?`, limit, offset).map(toSummary);
}

export function countGames(db: Db): number {
  return one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM games')?.n ?? 0;
}

/** Together with the total, the last allocated id detects inserts, deletes, and a deletion
 * followed by an insertion, even when neither affects the first game. Dates never move. */
export function listRevision(db: Db): number {
  return one<{ seq: number }>(db, "SELECT seq FROM sqlite_sequence WHERE name = 'games'")?.seq ?? 0;
}

function gameRow(db: Db, id: number): GameRow {
  const row = one<GameRow>(db, `${SELECT} WHERE g.id = ?`, id);
  if (!row) throw new AppError('not-found', 'That game is not in your game list.');
  return row;
}

export function getGame(db: Db, id: number, includeNotes = false): GameDetail {
  const game = toDetail(gameRow(db, id));
  if (includeNotes) game.reviewNotes = reviewNotes(db, id);
  return game;
}

function reviewNotes(db: Db, id: number): NonNullable<GameDetail['reviewNotes']> {
  return all(db, 'SELECT n.id, n.text FROM review_notes r JOIN coach_notes n ON n.id = r.note_id WHERE r.game_id = ? ORDER BY n.id', id);
}

/** Notes go with their Review unless kept. The browser sends its choices (even an empty
 * list) so an unseen note from another device asks again. Legacy notes stay independent. */
export function settleReviewNotes(db: Db, id: number, choices: GameChange['notes']): void {
  for (const note of reviewNotes(db, id)) {
    const choice = Array.isArray(choices) ? choices.find((c) => c?.id === note.id) : undefined;
    if (choices !== undefined && typeof choice?.keep !== 'boolean') throw new AppError('needs-confirm', 'Choose which Coach notes to keep before changing this game.');
    if (!choice?.keep) db.prepare('DELETE FROM coach_notes WHERE id = ?').run(note.id);
  }
  db.prepare('DELETE FROM review_notes WHERE game_id = ?').run(id);
}

function toDetail(row: GameRow): GameDetail {
  return { ...toSummary(row), pgn: row.pgn, moves: row.moves ? row.moves.split(' ') : [], startFen: row.start_fen };
}

/** A game in the game list, or undefined when there is none with this id. */
export function findGame(db: Db, id: number): GameDetail | undefined {
  const row = Number.isInteger(id) ? one<GameRow>(db, `${SELECT} WHERE g.id = ?`, id) : undefined;
  return row ? toDetail(row) : undefined;
}

function findBySource(db: Db, source: GameSource, sourceId: string): GameSummary | undefined {
  const row = one<GameRow>(db, `${SELECT} WHERE g.source = ? AND g.source_id = ?`, source, sourceId);
  return row ? toSummary(row) : undefined;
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

interface InsertGame {
  kind: 'imported' | 'engine';
  source: GameSource;
  sourceId: string;
  pgn: string;
  game: ParsedGame;
  playerSide: Side;
  /** When the game was played, or undefined when that isn't known. */
  playedAt: string | undefined;
}

/** Inserts a game unless one with the same source id exists. */
function insertGame(db: Db, clock: Clock, g: InsertGame): { game: GameSummary; duplicate: boolean } {
  const existing = findBySource(db, g.source, g.sourceId);
  if (existing) return { game: existing, duplicate: true };
  return { game: getGame(db, insertRow(db, clock, g)), duplicate: false };
}

/** A player's name from a PGN header; a PGN writes "?" for a name it doesn't know. */
function knownName(name: string | undefined): string | undefined {
  return name?.trim() && name.trim() !== '?' ? name : undefined;
}

/** Saves a game that isn't in the list yet, and gives its id. */
function insertRow(db: Db, clock: Clock, g: InsertGame): number {
  const opening = openingName(g.game.moves, g.game.startFen, g.game.headers.Opening);
  const info = db
    .prepare(
      `INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, date_known, imported_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      g.kind,
      g.source,
      g.sourceId,
      g.pgn,
      g.game.startFen,
      g.game.moves.join(' '),
      knownName(g.game.headers.White) ?? 'White',
      knownName(g.game.headers.Black) ?? 'Black',
      g.playerSide,
      g.game.result,
      opening,
      // A game with no known date sorts by when it was imported, and shows no date.
      g.playedAt ?? iso(clock),
      g.playedAt ? 1 : 0,
      iso(clock),
    );
  return Number(info.lastInsertRowid);
}

// The same moves can be played twice. Check known site IDs first, then matching
// names and dates. Ask before saving a separate game or correcting a result.
function matchingGame(db: Db, game: ParsedGame, playerSide: Side | undefined): ResponseBody<'games.importPgn'> | undefined {
  const key = siteIdentity(game.headers, 'pgn', '');
  const rows = all<GameRow>(db, `${SELECT}
    WHERE g.source IN ('pgn','lichess','chesscom') AND g.start_fen = ? AND g.moves = ? ORDER BY g.id`,
    game.startFen, game.moves.join(' '));
  const possible = rows.flatMap((row) => {
    const headers = pgnHeaders(row.pgn);
    const other = siteIdentity(headers, row.source, row.source_id);
    if (key && other && key !== other) return [];
    const compatible = !differentPlayersOrDate(headers, game.headers) && (!playerSide || row.player_side === playerSide);
    return [{ row, linked: key && key === other, compatible }];
  });
  const linked = possible.find((m) => m.linked);
  const samePlayers = possible.filter((m) => m.compatible);
  const matches = samePlayers.filter((m) => m.row.result === game.result);
  const match = linked ?? matches[0] ?? samePlayers[0] ?? possible[0];
  if (!match) return;
  const summary = toSummary(match.row);
  if ((linked && summary.result === game.result) || (!linked && matches.length === 1)) {
    return { game: summary, duplicate: true };
  }
  const canCorrect = summary.result !== game.result && match.compatible && (linked !== undefined || samePlayers.length === 1);
  return {
    game: summary,
    duplicate: true,
    conflict: {
      result: game.result,
      canCorrect,
      canSeparate: !linked,
      ...(canCorrect ? { reviewNotes: reviewNotes(db, summary.id) } : {}),
    },
  };
}

/** Update only the result. Keep the original tags and annotations and verify the exact
 * starting position and moves still agree with the grades already saved. */
export function correctResult(db: Db, gameId: number, result: string): GameSummary {
  const row = gameRow(db, gameId);
  try {
    const pgn = withPgnResult(row.pgn, result);
    const game = parseSinglePgn(pgn);
    if (game.result !== result || game.startFen !== row.start_fen || game.moves.join(' ') !== row.moves) throw new PgnImportError();
    db.prepare('UPDATE games SET pgn = ?, result = ? WHERE id = ?').run(pgn, result, gameId);
  } catch (err) {
    if (!(err instanceof PgnImportError)) throw err;
    throw new AppError('invalid-pgn', 'The original PGN could not be corrected safely. The game is unchanged.');
  }
  return toSummary(gameRow(db, gameId));
}

/** Reads one finished game, with errors written for the Player. */
function readFinished(pgn: string): ParsedGame {
  if (pgn.length > 200_000) throw new AppError('invalid-pgn', 'That PGN is too long for one game.');
  let game: ParsedGame;
  try {
    game = parseSinglePgn(pgn);
  } catch (err) {
    if (err instanceof PgnImportError) throw new AppError('invalid-pgn', err.message);
    throw new AppError('invalid-pgn', 'That PGN could not be read. Check that it was copied in full.');
  }
  if (!game.finished) {
    throw new AppError(
      'invalid-pgn',
      'That game has no result. Add it after the last move (1-0, 0-1 or 1/2-1/2), then import it again. Only finished games can be imported.',
    );
  }
  return game;
}

export function importPgn(db: Db, clock: Clock, pgn: string, playerSide: Side | undefined, resolution?: PgnResolution): ResponseBody<'games.importPgn'> {
  const game = readFinished(pgn);
  if (playerSide !== undefined && playerSide !== 'white' && playerSide !== 'black') throw new AppError('bad-request', 'Pick White or Black.');
  const match = matchingGame(db, game, playerSide);
  if (resolution && (!match || resolution.gameId !== match.game.id || resolution.previousResult !== match.game.result)) {
    throw new AppError('needs-confirm', 'The saved game changed. Check the PGN and import it again.');
  }
  if (match && !(match.conflict?.canSeparate && resolution?.action === 'separate')) return match;
  const side = playerSide ?? playersSide(playerNames(db), game.headers);
  if (!side) throw new AppError('needs-side', 'Which side did you play in this game?');
  return insertPasted(db, clock, pgn, game, side);
}

/** How many games are read or saved before other requests get their turn. */
const PASTED_AT_ONCE = 20;

/**
 * Imports the finished games of a PGN that holds several, each as if pasted alone. Nothing is
 * imported while the Player still has to say which names are theirs. Pasting it again is safe: a
 * game already saved counts as a duplicate, and one that needs a decision is left to the Player.
 */
export async function importPgns(db: Db, clock: Clock, pgn: string, names: string[] | undefined, progress: (done: number, total: number) => void): Promise<ResponseBody<'games.importPgns'>> {
  const pgns = splitPgn(pgn);
  const known = playerNames(db);
  const done: PgnsImported = { imported: 0, duplicates: 0, notYours: 0, left: [] };
  const leave = (index: number, headers: Record<string, string>, reason: string): void => {
    done.left.push({ index, white: knownName(headers.White) ?? 'White', black: knownName(headers.Black) ?? 'Black', reason });
  };
  const readable: { index: number; pgn: string; game: ParsedGame; side: Side | undefined }[] = [];
  for (const [index, one] of pgns.entries()) {
    // A long PGN takes seconds to read, and the desktop serves every other request meanwhile.
    if (index % PASTED_AT_ONCE === 0) await breathe();
    try {
      const game = readFinished(one);
      readable.push({ index, pgn: one, game, side: (names && playersSide(names, game.headers)) ?? playersSide(known, game.headers) });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      leave(index, pgnHeaders(one), err.message);
    }
  }
  const unknown = readable.filter((g) => !g.side && !matchingGame(db, g.game, undefined));
  if (!names && unknown.length) {
    const asked = namesIn(unknown.map((g) => g.game.headers));
    if (asked.length) return { ask: { names: asked, known: readable.length - unknown.length } };
  }
  for (const [i, { index, pgn: one, game, side }] of readable.entries()) {
    if (i % PASTED_AT_ONCE === 0) {
      progress(i, readable.length);
      await breathe();
    }
    const match = matchingGame(db, game, undefined);
    if (match?.conflict) leave(index, game.headers, 'A saved game has the same moves but other details. Import this one on its own to compare them.');
    else if (match) done.duplicates++;
    else if (side) {
      insertPasted(db, clock, one, game, side);
      done.imported++;
    } else if ([...known, ...(names ?? [])].some((name) => sideOf(game.headers, name))) leave(index, game.headers, 'Both players have a name of yours. Import this one on its own to pick your side.');
    else if (namesIn([game.headers]).length) done.notYours++;
    else leave(index, game.headers, 'It doesn’t name the players. Import this one on its own to pick your side.');
  }
  done.left.sort((a, b) => a.index - b.index);
  return done;
}

const breathe = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** The players named in these games, most often named first: the Player is in most of their own. */
function namesIn(games: Record<string, string>[]): string[] {
  const counts = new Map<string, { name: string; games: number }>();
  for (const headers of games) {
    for (const name of new Set([headers.White, headers.Black])) {
      if (!name || !knownName(name)) continue;
      const seen = counts.get(name.toLowerCase()) ?? { name, games: 0 };
      seen.games++;
      counts.set(name.toLowerCase(), seen);
    }
  }
  return [...counts.values()].sort((a, b) => b.games - a.games).map((c) => c.name);
}

function insertPasted(db: Db, clock: Clock, pgn: string, game: ParsedGame, playerSide: Side): { game: GameSummary; duplicate: boolean } {
  return insertGame(db, clock, {
    kind: 'imported',
    source: 'pgn',
    sourceId: randomUUID(),
    pgn,
    game,
    playerSide,
    playedAt: headerDate(game.headers),
  });
}

/** The names the app knows the Player by: the Player Profile's username and those their games were fetched for. */
function playerNames(db: Db): string[] {
  const names = [getProfile(db).ratingSource?.username, ...all<{ username: string }>(db, 'SELECT DISTINCT username FROM site_imports').map((r) => r.username)];
  return names.filter((name) => name !== undefined);
}

/**
 * The Player's side in a game whose headers name them. A game between two of their names (a
 * friend's games fetched too) is the Player's to say.
 */
function playersSide(names: readonly string[], headers: Record<string, string>): Side | undefined {
  const sides = new Set(names.map((name) => sideOf(headers, name)).filter((side) => side !== undefined));
  return sides.size === 1 ? [...sides][0] : undefined;
}

/** Sets the Player's side in an Imported Game; an Engine Game's side is always known. */
export function setPlayerSide(db: Db, id: number, side: Side): GameSummary {
  const game = gameRow(db, id);
  if (game.source === 'engine') throw new AppError('bad-request', 'The side you played in an Engine Game can’t be changed.');
  if (game.player_side !== side) {
    // The other side's mistakes aren't the Player's: look through the game again for the new side.
    db.prepare('DELETE FROM second_chances WHERE game_id = ?').run(id);
    db.prepare('DELETE FROM game_scans WHERE game_id = ?').run(id);
    db.prepare('DELETE FROM game_turns WHERE game_id = ?').run(id);
  }
  db.prepare('UPDATE games SET player_side = ? WHERE id = ?').run(side, id);
  return toSummary(gameRow(db, id));
}

/**
 * Deletes a game and its Review. Remember the id for site imports and Engine Games:
 * a delayed offline retry must not bring back a game the Player has deleted.
 */
export function deleteGame(db: Db, id: number): void {
  const { source, source_id, pgn } = gameRow(db, id);
  if (source === 'lichess' || source === 'chesscom' || source === 'engine') db.prepare('INSERT OR IGNORE INTO deleted_games (source, source_id) VALUES (?, ?)').run(source, source_id);
  if (source === 'chesscom') {
    // Monthly archives may refer to the same game by URL or UUID on a later fetch.
    const key = siteIdentity(pgnHeaders(pgn), source, source_id);
    if (key) db.prepare('INSERT OR IGNORE INTO deleted_games (source, source_id) VALUES (?, ?)').run(source, key);
  }
  db.prepare('DELETE FROM games WHERE id = ?').run(id);
}

/** Imports the sample game as its own source, so its Review never counts in the Player Profile; a second import finds it. */
export function importSample(db: Db, clock: Clock): { game: GameSummary; duplicate: boolean } {
  const game = parseSinglePgn(SAMPLE_GAME_PGN);
  return insertGame(db, clock, {
    kind: 'imported',
    source: 'sample',
    sourceId: movesHash(game.startFen, game.moves),
    pgn: SAMPLE_GAME_PGN,
    game,
    playerSide: SAMPLE_GAME_SIDE,
    playedAt: headerDate(game.headers),
  });
}

/** Imports one game fetched by username and gives its id, unless it is already in the list or the Player deleted it. */
export function importSiteGame(
  db: Db,
  clock: Clock,
  source: 'lichess' | 'chesscom',
  sourceId: string,
  game: ParsedGame,
  username: string,
  pgn: string,
): { id: number } | 'duplicate' | 'deleted' {
  // A whole history can be thousands of games. Check the indexed source id first,
  // then only look at a paste or alternate chess.com URL with the exact same line.
  if (one(db, 'SELECT 1 FROM games WHERE source = ? AND source_id = ?', source, sourceId)) return 'duplicate';
  if (one(db, 'SELECT 1 FROM deleted_games WHERE source = ? AND source_id = ?', source, sourceId)) return 'deleted';
  const key = siteIdentity(game.headers, source, sourceId);
  if (key) {
    if (source === 'chesscom' && one(db, 'SELECT 1 FROM deleted_games WHERE source = ? AND source_id = ?', source, key)) return 'deleted';
    const rows = all<Pick<GameRow, 'id' | 'source' | 'source_id' | 'pgn' | 'result'>>(db, `
      SELECT id, source, source_id, pgn, result FROM games
      WHERE source IN ('pgn', ?) AND moves = ? AND start_fen = ?`, source === 'chesscom' ? source : 'pgn', game.moves.join(' '), game.startFen);
    for (const row of rows) {
      const headers = pgnHeaders(row.pgn);
      if (siteIdentity(headers, row.source, row.source_id) !== key) continue;
      // A paste alone is never proof for opening history. A matching fetch is.
      // Keep the id, annotations, chosen side, grades and any saved Review.
      if (row.source === 'pgn' && row.result === game.result && !differentPlayersOrDate(headers, game.headers)
          && headers.White === game.headers.White && headers.Black === game.headers.Black) {
        db.prepare('UPDATE games SET source = ?, source_id = ? WHERE id = ?').run(source, sourceId, row.id);
      }
      return 'duplicate';
    }
  }
  const side = sideOf(game.headers, username) ?? 'white';
  return {
    id: insertRow(db, clock, {
      kind: 'imported',
      source,
      sourceId,
      pgn,
      game,
      playerSide: side,
      playedAt: headerDate(game.headers) ?? iso(clock),
    }),
  };
}

/** How an import by username is stored: neither site tells two players apart by case. */
function usernameKey(username: string): string {
  return username.trim().toLowerCase();
}

/**
 * The time (ms, as the site orders games) up to which every finished game of this username is
 * imported; 0 when it was never imported, so the next import fetches the whole history.
 */
export function importedThrough(db: Db, site: 'lichess' | 'chesscom', username: string): number {
  return one<{ imported_through: number }>(db, 'SELECT imported_through FROM site_imports WHERE site = ? AND username = ?', site, usernameKey(username))?.imported_through ?? 0;
}

/** Moves the point an import by username has reached forward, never back. */
export function setImportedThrough(db: Db, site: 'lichess' | 'chesscom', username: string, through: number): void {
  db.prepare(
    `INSERT INTO site_imports (site, username, imported_through) VALUES (?, ?, ?)
     ON CONFLICT(site, username) DO UPDATE SET imported_through = MAX(imported_through, excluded.imported_through)`,
  ).run(site, usernameKey(username), through);
}

/** Lichess games of this username that were still being played at the last import. */
export function playingGames(db: Db, site: 'lichess' | 'chesscom', username: string): string[] {
  return all<{ game_id: string }>(db, 'SELECT game_id FROM site_import_playing WHERE site = ? AND username = ? ORDER BY game_id', site, usernameKey(username)).map((r) => r.game_id);
}

/** Notes that a game is still being played, to ask for it again next time, or that it no longer is. */
export function setPlaying(db: Db, site: 'lichess' | 'chesscom', username: string, gameId: string, playing: boolean): void {
  if (playing) db.prepare('INSERT OR IGNORE INTO site_import_playing (site, username, game_id) VALUES (?, ?, ?)').run(site, usernameKey(username), gameId);
  else db.prepare('DELETE FROM site_import_playing WHERE site = ? AND username = ? AND game_id = ?').run(site, usernameKey(username), gameId);
}

export const ENGINE_NAME = (strength: number) => `Engine (${opponentName(strength) ?? `level ${strength}`})`;

export function saveEngineGame(db: Db, clock: Clock, record: EngineGameRecord): { game: GameSummary; duplicate: boolean } {
  if (!/^[\w-]{6,64}$/.test(record.clientId)) throw new AppError('bad-request', 'Engine Game id is not valid.');
  if (one(db, "SELECT 1 FROM deleted_games WHERE source = 'engine' AND source_id = ?", record.clientId)) {
    throw new AppError('not-found', 'This Engine Game was deleted.');
  }
  if (!['1-0', '0-1', '1/2-1/2'].includes(record.result)) {
    throw new AppError('bad-request', 'Only finished Engine Games are saved.');
  }
  const start = record.startFen ?? INITIAL_FEN;
  if (typeof start !== 'string' || !isValidFen(start)) throw new AppError('bad-request', 'The position that Engine Game started from is not valid.');
  const played = playLine(start, record.moves);
  if (played.length !== record.moves.length) throw new AppError('bad-request', `Move ${played.length + 1} of that Engine Game is not legal.`);
  const engine = ENGINE_NAME(record.strength);
  // A retry can have a different timestamp on an older device. Its chess record
  // must still agree before we hand out a link to that game's Review.
  const existing = findBySource(db, 'engine', record.clientId);
  if (existing) {
    const row = gameRow(db, existing.id);
    if (row.start_fen !== start || row.moves !== played.map((m) => m.uci).join(' ') || existing.opponent !== engine ||
        existing.playerSide !== record.playerSide || existing.result !== record.result ||
        pgnHeaders(row.pgn).Termination !== record.termination) {
      throw new AppError('game-conflict', 'Another game was saved with this id. Keep this one separately.');
    }
    return { game: existing, duplicate: true };
  }
  const white = record.playerSide === 'white' ? 'You' : engine;
  const black = record.playerSide === 'black' ? 'You' : engine;
  const date = record.finishedAt.slice(0, 10).replace(/-/g, '.');
  const headers = {
    Event: 'Engine Game',
    Site: 'OpenChessCoach',
    Date: date,
    White: white,
    Black: black,
    Result: record.result,
    Termination: record.termination,
    ...(start === INITIAL_FEN ? {} : { SetUp: '1', FEN: start }),
  };
  const pgn = makeSimplePgn(headers, played.map((m) => m.san), record.result);
  return transaction(db, () => {
    const inserted = insertGame(db, clock, {
      kind: 'engine',
      source: 'engine',
      sourceId: record.clientId,
      pgn,
      game: { headers, startFen: start, moves: played.map((m) => m.uci), sans: played.map((m) => m.san), result: record.result, finished: true },
      playerSide: record.playerSide,
      playedAt: record.finishedAt,
    });
    saveLooks(db, clock, inserted.game.id, record.looks);
    return inserted;
  });
}

/**
 * The opponent the Player's finished Engine Games lead to, with or without Live Coaching: the aim is
 * an even game for the way they play. Playing on from a position of their own game isn't one.
 */
export function opponentAfterGames(db: Db): NextOpponent | null {
  const strengths = new Map(OPPONENT_RATINGS.map((r) => [ENGINE_NAME(r), r]));
  const rows = all<Pick<GameRow, 'white' | 'black' | 'player_side' | 'result'>>(
    db, "SELECT white, black, player_side, result FROM games WHERE source = 'engine' AND start_fen = ? ORDER BY played_at, id", INITIAL_FEN);
  return rows.reduce<NextOpponent | null>((now, g) => {
    const strength = strengths.get(g.player_side === 'white' ? g.black : g.white);
    return strength ? nextOpponent(now, { strength, score: scoreFor(g.player_side, g.result) }) : now;
  }, null);
}
