// Imported Games and Engine Games, stored side by side in one table.
import { randomUUID } from 'node:crypto';
import { INITIAL_FEN, playLine, type Side } from '@chess-coach/shared/chess';
import { makeSimplePgn, movesHash, parseSinglePgn, PgnImportError, sideOf, withPgnResult, type ParsedGame } from '@chess-coach/shared/pgn';
import { ENGINE_LEVEL_NAMES, type EngineGameRecord, type GameChange, type GameDetail, type GameSource, type GameSummary, type OpeningGame, type PgnResolution, type ResponseBody } from '@chess-coach/shared/protocol';
import { SAMPLE_GAME_PGN, SAMPLE_GAME_SIDE } from '@chess-coach/shared/sample-game';
import { type Clock, iso } from './clock.ts';
import { all, one, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { pgnHeaders } from './game-pitch.ts';
import { CHESSCOM_GAME, differentPlayersOrDate, siteIdentity } from './imports/identity.ts';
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
  has_practice: number;
}

const SELECT = `SELECT g.*, (SELECT COUNT(*) FROM reviews r WHERE r.game_id = g.id) AS has_review,
  EXISTS(SELECT 1 FROM practice_turns p WHERE p.game_id = g.id) AS has_practice FROM games g`;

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
    ...(r.has_practice ? { hasPractice: true } : {}),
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

type OpeningRow = Pick<GameRow, 'id' | 'player_side' | 'date_known' | 'moves' | 'source_id'> & { head: string };

const OPENING_LIST_LIMIT = 2000;
const OPENING_GAME_LIMIT = 150;

/** Import order can't settle which answer came last when a day straddles the limit. */
function uncertainDates(included: string | null, excluded: string | null): boolean {
  return !included || !excluded || excluded >= included;
}

/** Only the linked account on the recorded side can supply the Player's opening choices. */
export function openingHistory(db: Db): ResponseBody<'games.openingHistory'> {
  const account = one<{ site: string | null; username: string | null }>(
    db, 'SELECT rating_site AS site, rating_username AS username FROM profile WHERE id = 1',
  );
  if (!account?.username || (account.site !== 'lichess' && account.site !== 'chesscom')) return { linked: false, games: [] };

  // Keep the indexed window first even if a whole archive belongs to somebody else. CROSS JOIN
  // makes SQLite look up these ids instead of sorting every game from the site. A UCI move with
  // promotion and its space takes six characters. Read only a bounded prefix for the headers too.
  const recent = db.prepare(`
    WITH recent AS (SELECT id, played_at FROM games ORDER BY played_at DESC, id DESC LIMIT ?)
    SELECT g.id, g.player_side, g.date_known, g.source_id, substr(g.moves, 1, 60) AS moves, substr(g.pgn, 1, 2048) AS head
    FROM recent r CROSS JOIN games g ON g.id = r.id
    WHERE g.kind = 'imported' AND g.source = ? AND g.start_fen = ? AND g.result IN ('1-0', '0-1', '1/2-1/2')
      AND CASE g.player_side WHEN 'white' THEN g.white WHEN 'black' THEN g.black END = ? COLLATE NOCASE
    ORDER BY r.played_at DESC, r.id DESC`);
  const games: OpeningGame[] = [];
  const links = new Set<string>();
  for (const record of recent.iterate(OPENING_LIST_LIMIT, account.site, INITIAL_FEN, account.username)) {
    const row = record as OpeningRow;
    const moves = row.moves.split(' ', 10);
    if (moves.length < (row.player_side === 'white' ? 3 : 4)) continue;
    // The list substitutes "White"/"Black" for missing names and the import time for missing
    // dates (even with date_known set on old site imports). Neither is evidence from the game.
    const headers = pgnHeaders(row.head);
    if (sideOf(headers, account.username) !== row.player_side || headers.White?.toLowerCase() === headers.Black?.toLowerCase()) continue;
    const date = row.date_known ? headerDate(headers)?.slice(0, 10) ?? null : null;
    // (source, source_id) is unique, but chess.com can supply a UUID on one import and only
    // a URL on another. Identical moves, even on the same day, can be two different games.
    if (account.site === 'chesscom') {
      const link = (CHESSCOM_GAME.exec(row.source_id) ?? CHESSCOM_GAME.exec(headers.Link ?? ''))?.[1]?.toLowerCase();
      if (link && links.has(link)) continue;
      if (link) links.add(link);
    }
    // Look one eligible game ahead, after deduplication. Exactly 150 games is not a cutoff.
    if (games.length === OPENING_GAME_LIMIT) {
      return { linked: true, games, cutoff: { limit: 'games', uncertain: uncertainDates(games.at(-1)!.date, date) } };
    }
    games.push({ id: row.id, playerSide: row.player_side, date, moves });
  }

  // The list itself can run out first, even with just a few games from this account.
  // Skip by the games_newest index. Read just two bounded prefixes to check those dates.
  const boundary = all<Pick<GameRow, 'date_known' | 'source' | 'played_at'> & { head: string }>(db,
    'SELECT date_known, source, played_at, substr(pgn, 1, 2048) AS head FROM games ORDER BY played_at DESC, id DESC LIMIT 2 OFFSET ?',
    OPENING_LIST_LIMIT - 1);
  if (boundary.length === 2) {
    const days = boundary.map(row => {
      if (!row.date_known) return null;
      if (row.source === 'lichess' || row.source === 'chesscom') return headerDate(pgnHeaders(row.head))?.slice(0, 10) ?? null;
      return row.played_at.slice(0, 10);
    });
    return { linked: true, games, cutoff: { limit: 'list', uncertain: uncertainDates(days[0]!, days[1]!) } };
  }
  return { linked: true, games };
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

export function importPgn(db: Db, clock: Clock, pgn: string, playerSide: Side | undefined, resolution?: PgnResolution): ResponseBody<'games.importPgn'> {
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
  if (playerSide !== undefined && playerSide !== 'white' && playerSide !== 'black') throw new AppError('bad-request', 'Pick White or Black.');
  const match = matchingGame(db, game, playerSide);
  if (resolution && (!match || resolution.gameId !== match.game.id || resolution.previousResult !== match.game.result)) {
    throw new AppError('needs-confirm', 'The saved game changed. Check the PGN and import it again.');
  }
  if (match && !(match.conflict?.canSeparate && resolution?.action === 'separate')) return match;
  const side = playerSide ?? playersSide(db, game.headers);
  if (!side) throw new AppError('needs-side', 'Which side did you play in this game?');
  return insertGame(db, clock, {
    kind: 'imported',
    source: 'pgn',
    sourceId: randomUUID(),
    pgn,
    game,
    playerSide: side,
    playedAt: headerDate(game.headers),
  });
}

/**
 * The Player's side in a game whose headers name them: by the Player Profile's username, or one
 * their games were fetched for. A game between two such names (a friend's games fetched too) is
 * the Player's to say.
 */
function playersSide(db: Db, headers: Record<string, string>): Side | undefined {
  const names = [getProfile(db).ratingSource?.username, ...all<{ username: string }>(db, 'SELECT DISTINCT username FROM site_imports').map((r) => r.username)];
  const sides = new Set(names.map((name) => sideOf(headers, name)).filter((side) => side !== undefined));
  return sides.size === 1 ? [...sides][0] : undefined;
}

/** Sets the Player's side in an Imported Game; an Engine Game's side is always known. */
export function setPlayerSide(db: Db, id: number, side: Side): GameSummary {
  const game = gameRow(db, id);
  if (game.source === 'engine') throw new AppError('bad-request', 'The side you played in an Engine Game can’t be changed.');
  if (game.player_side !== side) {
    db.prepare('DELETE FROM practice_turns WHERE game_id = ?').run(id);
    db.prepare('DELETE FROM practice_offers WHERE game_id = ?').run(id);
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

/** Imports one game fetched by username, unless it is already in the list or the Player deleted it. */
export function importSiteGame(
  db: Db,
  clock: Clock,
  source: 'lichess' | 'chesscom',
  sourceId: string,
  game: ParsedGame,
  username: string,
  pgn: string,
): 'imported' | 'duplicate' | 'deleted' {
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
  insertRow(db, clock, {
    kind: 'imported',
    source,
    sourceId,
    pgn,
    game,
    playerSide: side,
    playedAt: headerDate(game.headers) ?? iso(clock),
  });
  return 'imported';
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

export const ENGINE_NAME = (strength: number) => `Engine (${ENGINE_LEVEL_NAMES[strength] ?? `level ${strength}`})`;

export function saveEngineGame(db: Db, clock: Clock, record: EngineGameRecord): { game: GameSummary; duplicate: boolean } {
  if (!/^[\w-]{6,64}$/.test(record.clientId)) throw new AppError('bad-request', 'Engine Game id is not valid.');
  if (one(db, "SELECT 1 FROM deleted_games WHERE source = 'engine' AND source_id = ?", record.clientId)) {
    throw new AppError('not-found', 'This Engine Game was deleted.');
  }
  if (!['1-0', '0-1', '1/2-1/2'].includes(record.result)) {
    throw new AppError('bad-request', 'Only finished Engine Games are saved.');
  }
  const start = INITIAL_FEN;
  const played = playLine(start, record.moves);
  if (played.length !== record.moves.length) throw new AppError('bad-request', `Move ${played.length + 1} of that Engine Game is not legal.`);
  const engine = ENGINE_NAME(record.strength);
  // A retry can have a different timestamp on an older device. Its chess record
  // must still agree before we hand out a link to that game's Review.
  const existing = findBySource(db, 'engine', record.clientId);
  if (existing) {
    const row = gameRow(db, existing.id);
    if (row.moves !== played.map((m) => m.uci).join(' ') || existing.opponent !== engine ||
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
  };
  const pgn = makeSimplePgn(headers, played.map((m) => m.san), record.result);
  return insertGame(db, clock, {
    kind: 'engine',
    source: 'engine',
    sourceId: record.clientId,
    pgn,
    game: { headers, startFen: start, moves: played.map((m) => m.uci), sans: played.map((m) => m.san), result: record.result, finished: true },
    playerSide: record.playerSide,
    playedAt: record.finishedAt,
  });
}
