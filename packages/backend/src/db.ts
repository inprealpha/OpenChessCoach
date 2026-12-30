// One SQLite file in the owner's data folder is the single source of truth.
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export const DB_FILE = 'coach.sqlite';

/** The schema's steps, in order; exported so a test can take a database back to before one. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    last_seen_at TEXT,
    revoked_at TEXT
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    onboarded INTEGER NOT NULL DEFAULT 0,
    level TEXT NOT NULL DEFAULT 'beginner',
    rating INTEGER,
    rating_site TEXT,
    rating_username TEXT,
    goals TEXT NOT NULL DEFAULT '[]'
  );
  INSERT INTO profile (id) VALUES (1);
  CREATE TABLE coach_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE grade_counts (
    opening TEXT NOT NULL,
    grade TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (opening, grade)
  );
  CREATE TABLE games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('imported', 'engine')),
    source TEXT NOT NULL,
    source_id TEXT NOT NULL,
    pgn TEXT NOT NULL,
    start_fen TEXT NOT NULL,
    moves TEXT NOT NULL,
    white TEXT NOT NULL,
    black TEXT NOT NULL,
    player_side TEXT NOT NULL,
    result TEXT NOT NULL,
    opening TEXT NOT NULL,
    played_at TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    UNIQUE (source, source_id)
  );
  CREATE TABLE graded_moves (
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL,
    side TEXT NOT NULL,
    uci TEXT NOT NULL,
    san TEXT NOT NULL,
    grade TEXT NOT NULL,
    win_loss REAL NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (game_id, ply)
  );
  CREATE TABLE reviews (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    moments TEXT NOT NULL
  );
  CREATE TABLE lesson_progress (
    lesson_id TEXT PRIMARY KEY,
    step INTEGER NOT NULL,
    completed INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE puzzle_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    puzzle_id TEXT NOT NULL,
    opening TEXT NOT NULL,
    solved INTEGER NOT NULL,
    mistakes INTEGER NOT NULL,
    attempted_at TEXT NOT NULL
  );
  CREATE TABLE coach_calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coach TEXT NOT NULL,
    job TEXT NOT NULL,
    model TEXT NOT NULL,
    brief TEXT NOT NULL,
    raw_reply TEXT,
    stripped TEXT,
    at TEXT NOT NULL
  );
  `,
  // A pasted PGN may not say when the game was played. Such games used to take the import time
  // as their date; mark the ones already imported as having no known date.
  `
  ALTER TABLE games ADD COLUMN date_known INTEGER NOT NULL DEFAULT 1;
  UPDATE games SET date_known = 0
   WHERE source = 'pgn'
     AND pgn NOT GLOB '*[[]Date "[0-9][0-9][0-9][0-9].[0-9][0-9].[0-9][0-9]"*'
     AND pgn NOT GLOB '*[[]UTCDate "[0-9][0-9][0-9][0-9].[0-9][0-9].[0-9][0-9]"*';
  `,
  // A PGN date that isn't a real day (such as 2020.02.30) used to be kept as the date; it is
  // unknown now, like a missing one. SQLite rolls such a day over, so it no longer matches itself.
  `
  UPDATE games SET date_known = 0, played_at = imported_at
   WHERE date_known = 1
     AND date(substr(played_at, 1, 10)) IS NOT substr(played_at, 1, 10);
  `,
  // How far each import by username has got, so the next one fetches only newer games. Usernames
  // are stored lowercase: neither site tells two players apart by case.
  `
  CREATE TABLE IF NOT EXISTS site_imports (
    site TEXT NOT NULL,
    username TEXT NOT NULL,
    imported_through INTEGER NOT NULL,
    PRIMARY KEY (site, username)
  );
  `,
  // Lichess games still being played at the last import by username: the import moves past them
  // and asks for each again by id, so a long correspondence game doesn't hold every import back.
  `
  CREATE TABLE IF NOT EXISTS site_import_playing (
    site TEXT NOT NULL,
    username TEXT NOT NULL,
    game_id TEXT NOT NULL,
    PRIMARY KEY (site, username, game_id)
  );
  `,
  // The game list comes a page at a time, newest first: an index keeps a page quick for a
  // Player with tens of thousands of games.
  `
  CREATE INDEX IF NOT EXISTS games_newest ON games (played_at DESC, id DESC);
  `,
  // Games from Lichess or chess.com the Player deleted: an import by username hands some games
  // over again (the newest, or a month with a game still being played), and none of these may
  // come back. A pasted PGN keeps no record, so pasting it again brings it back.
  `
  CREATE TABLE IF NOT EXISTS deleted_games (
    source TEXT NOT NULL,
    source_id TEXT NOT NULL,
    PRIMARY KEY (source, source_id)
  );
  `,
  // With Think deeper on, each question the Coach asked the Engine in a Coach call, and the
  // Engine's answer or why it was refused.
  `
  CREATE TABLE IF NOT EXISTS coach_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id INTEGER NOT NULL,
    question TEXT NOT NULL,
    answer TEXT,
    refused TEXT,
    ms INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS coach_questions_call ON coach_questions (call_id);
  `,
  // Where each Coach call's tempting moves came from (Maia-3, Opus or the fake), the moves, how
  // long the guess took and, for Opus, what it cost. A job that gets none has no row.
  `
  CREATE TABLE IF NOT EXISTS coach_tempting (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id INTEGER NOT NULL,
    source TEXT NOT NULL,
    moves TEXT NOT NULL,
    ms INTEGER NOT NULL,
    usage TEXT
  );
  CREATE INDEX IF NOT EXISTS coach_tempting_call ON coach_tempting (call_id);
  `,
  // Which pool the Player Profile's rating is from, and the Player's blitz rating on that site, so
  // Maia-3 gets a rating on the scale it learned. One row, like the profile.
  `
  CREATE TABLE IF NOT EXISTS rating_pools (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    pool TEXT,
    blitz INTEGER
  );
  `,
  // A Review's overview of the whole game (its text and the moves it names), as JSON. Reviews saved
  // before there was one, or made with it turned off in Settings, have none.
  `
  ALTER TABLE reviews ADD COLUMN overview TEXT;
  `,
  // Think deeper is now on by default (#32). Saving any setting stored every setting, so a stored
  // "off" is almost always the old default rather than a choice: it goes once, and the new default
  // applies. A Player who turns it off again keeps it off.
  `
  DELETE FROM settings WHERE key = 'thinkDeeper';
  `,
  // Whether a game's Review is pitched at the rating its record gives the side it follows, rather
  // than at the Player Profile's level (#33). Off: the Player's own level, as before. And whether a
  // Review's Move Grades counted into the Player Profile, so dropping it takes back only what it
  // added: the sample game's never did, nor does a game the owner didn't play.
  `
  ALTER TABLE profile ADD COLUMN level_from_games INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE reviews ADD COLUMN counted INTEGER NOT NULL DEFAULT 1;
  UPDATE reviews SET counted = 0 WHERE game_id IN (SELECT id FROM games WHERE source = 'sample');
  `,
  // Opus is now the default for Reviews, Why Questions and Lessons (0.5.0), and every install moves
  // to it once (the owner's call): a saved Sonnet for those jobs, the alias or a full model id,
  // becomes Opus. Hints and Live Coaching keep what was saved, a Player who picks Sonnet again keeps
  // it, and a value that isn't JSON is left for the settings reader rather than stopping the start.
  `
  UPDATE settings SET value = json_set(value, '$."review-moment"', 'opus') WHERE key = 'models' AND json_valid(value) AND lower(json_extract(value, '$."review-moment"')) LIKE '%sonnet%';
  UPDATE settings SET value = json_set(value, '$.why', 'opus') WHERE key = 'models' AND json_valid(value) AND lower(json_extract(value, '$.why')) LIKE '%sonnet%';
  UPDATE settings SET value = json_set(value, '$."lesson-turn"', 'opus') WHERE key = 'models' AND json_valid(value) AND lower(json_extract(value, '$."lesson-turn"')) LIKE '%sonnet%';
  `,
  // A completed Second look. One first decision per distinct board, across
  // devices and games. Game deletion removes its attempts. A later attempt
  // still counts as unprompted if the game it followed is deleted. Second chances replaced it:
  // nothing reads these two tables now, and a Player's answers in them are kept.
  `
  CREATE TABLE practice_turns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL,
    position TEXT NOT NULL UNIQUE,
    completed_at TEXT NOT NULL,
    situation TEXT NOT NULL,
    solo INTEGER NOT NULL,
    follows INTEGER UNIQUE REFERENCES practice_turns(id) ON DELETE SET NULL,
    first_move TEXT NOT NULL,
    reply TEXT,
    final_move TEXT NOT NULL,
    first_grade TEXT NOT NULL,
    reply_grade TEXT,
    final_grade TEXT NOT NULL,
    disagreement INTEGER NOT NULL
  );
  CREATE INDEX practice_game ON practice_turns(game_id);
  -- Even a turn opened and left unanswered is no longer fresh. An open
  -- one-move turn can be resumed, never reassigned to a different prompt.
  CREATE TABLE practice_offers (
    position TEXT NOT NULL PRIMARY KEY,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL,
    follows INTEGER UNIQUE REFERENCES practice_turns(id) ON DELETE CASCADE
  );
  CREATE INDEX offers_game ON practice_offers(game_id);
  `,
  // Second chances: the games the desktop looked through, the Player's Mistakes and
  // Blunders in them, and every answer given. When a position comes back is worked out from its
  // tries, never stored, so the two can't disagree. A deleted game takes its mistakes with it.
  `
  CREATE TABLE game_scans (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    scanned_at TEXT NOT NULL,
    decisions INTEGER NOT NULL,
    mistakes INTEGER NOT NULL
  );
  CREATE TABLE second_chances (
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL,
    position TEXT NOT NULL,
    win_loss REAL NOT NULL,
    reach REAL,
    data TEXT NOT NULL,
    PRIMARY KEY (game_id, ply)
  );
  CREATE INDEX chances_position ON second_chances(position);
  CREATE TABLE chance_tries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    position TEXT NOT NULL,
    at TEXT NOT NULL,
    uci TEXT,
    grade TEXT,
    first INTEGER NOT NULL,
    repeated INTEGER NOT NULL
  );
  CREATE INDEX tries_position ON chance_tries(position);
  `,
  // Grades and profile counts are complete before any Coach call. A pending
  // row belongs only to the unfinished explanations, never to legacy Reviews.
  `
  CREATE TABLE IF NOT EXISTS review_pending (
    game_id INTEGER PRIMARY KEY REFERENCES reviews(game_id) ON DELETE CASCADE,
    want_overview INTEGER NOT NULL,
    note TEXT
  );
  `,
  // Older graders could stop at an optional draw. Retire those incomplete
  // Reviews and undo only their counted moves. The original games are intact.
  `
  CREATE TEMP TABLE incomplete_reviews AS
    SELECT g.id, g.opening, g.player_side, r.counted FROM games g JOIN reviews r ON r.game_id = g.id
    WHERE (SELECT COUNT(*) FROM graded_moves m WHERE m.game_id = g.id)
       <> CASE WHEN g.moves = '' THEN 0 ELSE 1 + length(g.moves) - length(replace(g.moves, ' ', '')) END;
  UPDATE grade_counts AS c SET count = count - t.n FROM (
    SELECT r.opening, m.grade, COUNT(*) AS n FROM incomplete_reviews r
    JOIN graded_moves m ON m.game_id = r.id AND m.side = r.player_side
    WHERE r.counted = 1 GROUP BY r.opening, m.grade
  ) AS t WHERE t.opening = c.opening AND t.grade = c.grade;
  DELETE FROM grade_counts WHERE count <= 0;
  DELETE FROM graded_moves WHERE game_id IN (SELECT id FROM incomplete_reviews);
  DELETE FROM reviews WHERE game_id IN (SELECT id FROM incomplete_reviews);
  DROP TABLE incomplete_reviews;
  `,
  // Moves narrow the search, but two opponents can play the same line. The original game
  // id, names and day decide whether to reuse a record. Old notes have no proven source.
  // Second chances again: a desktop that ran the 0.6 test build numbered its own migrations over
  // the one above, so it reaches this one without those tables.
  `
  CREATE INDEX IF NOT EXISTS games_line ON games (source, moves);
  CREATE TABLE IF NOT EXISTS review_notes (
    note_id INTEGER PRIMARY KEY REFERENCES coach_notes(id) ON DELETE CASCADE,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS game_scans (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    scanned_at TEXT NOT NULL,
    decisions INTEGER NOT NULL,
    mistakes INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS second_chances (
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply INTEGER NOT NULL,
    position TEXT NOT NULL,
    win_loss REAL NOT NULL,
    reach REAL,
    data TEXT NOT NULL,
    PRIMARY KEY (game_id, ply)
  );
  CREATE INDEX IF NOT EXISTS chances_position ON second_chances(position);
  CREATE TABLE IF NOT EXISTS chance_tries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    position TEXT NOT NULL,
    at TEXT NOT NULL,
    uci TEXT,
    grade TEXT,
    first INTEGER NOT NULL,
    repeated INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS tries_position ON chance_tries(position);
  `,
  // How many positions the Player held in a game where many go wrong. Null: not looked for yet, as
  // without Maia-3 on this desktop. A try outlives its game, so it says itself whether the position was
  // held, and which rules of practice were in force (CHANCE_RULES); null for tries from before.
  `
  ALTER TABLE game_scans ADD COLUMN held INTEGER;
  ALTER TABLE chance_tries ADD COLUMN held INTEGER;
  ALTER TABLE chance_tries ADD COLUMN rules INTEGER;
  `,
  // What the Player did before the verdict: what they played as the opponent's best answer,
  // the moves they took back before it, and the time each took. Null where they weren't asked.
  // Whether the answer was good is only kept to save the Engine a search: it follows from the rest.
  `
  ALTER TABLE chance_tries ADD COLUMN reply TEXT;
  ALTER TABLE chance_tries ADD COLUMN reply_good INTEGER;
  ALTER TABLE chance_tries ADD COLUMN taken_back TEXT;
  ALTER TABLE chance_tries ADD COLUMN move_ms INTEGER;
  ALTER TABLE chance_tries ADD COLUMN reply_ms INTEGER;
  `,
  // What the Engine's quick look said about each of the Player's decisions in a game, so answering a
  // question about their play is only counting. No answer is kept.
  `
  CREATE TABLE IF NOT EXISTS game_turns (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    turns TEXT NOT NULL
  );
  `,
  // One Coach quality instead of a model for each job, so an install where the Player picked models by
  // hand gets the preset closest to them: the middle one of its models for Reviews, Why Questions and
  // Lessons, with a model that is neither Haiku nor Sonnet counting as Best. Claude's models are under
  // their own key while another Coach is chosen. Think deeper and the overview are no longer settings.
  `
  INSERT OR REPLACE INTO settings (key, value)
  SELECT 'quality', CASE sum(n) - max(n) - min(n) WHEN 0 THEN '"thrifty"' WHEN 1 THEN '"balanced"' ELSE '"best"' END
  FROM (
    SELECT CASE WHEN model LIKE '%haiku%' THEN 0 WHEN model LIKE '%sonnet%' THEN 1 ELSE 2 END AS n FROM (
      SELECT json_extract(CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END, '$."' || job.value || '"') AS model
      FROM settings s, json_each('["review-moment", "why", "lesson-turn"]') job
      WHERE s.key = CASE coalesce((SELECT value FROM settings WHERE key = 'coachProvider'), '"claude"') WHEN '"claude"' THEN 'models' ELSE 'models:claude' END
    )
  ) HAVING count(*) > 0;
  DELETE FROM settings WHERE key IN ('models', 'thinkDeeper', 'reviewOverview') OR key LIKE 'models:%';
  `,
  // Which second chances were on the board, so one opened and left without a move can be counted
  // (counts.ts). Like a try, it outlives its game.
  `
  CREATE TABLE IF NOT EXISTS chance_opens (position TEXT NOT NULL, at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS opens_position ON chance_opens (position);
  `,
  // The Blunders of an Engine Game after which the Player was asked for the opponent's best answer.
  // `reply_good` is null until this desktop's Engine has judged the answer.
  `
  CREATE TABLE IF NOT EXISTS game_looks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    position TEXT NOT NULL,
    uci TEXT NOT NULL,
    at TEXT NOT NULL,
    reply TEXT,
    reply_good INTEGER,
    reply_ms INTEGER,
    taken_back INTEGER NOT NULL
  );
  `,
  // What a Review asks about a choice the Player got right. Null: the game has no such
  // choice. It goes with the Review it was found in.
  `
  CREATE TABLE IF NOT EXISTS testing_moves (
    game_id INTEGER PRIMARY KEY REFERENCES reviews(game_id) ON DELETE CASCADE,
    data TEXT
  );
  `,
  // The Coach's notes about the Player and the Move Grades counted by opening are gone from the Player
  // Profile: what the app says about a Player is counted again from their games.
  `
  DROP TABLE IF EXISTS review_notes;
  DROP TABLE IF EXISTS coach_notes;
  DROP TABLE IF EXISTS grade_counts;
  `,
  // What a day of use shows that no other table does: screens opened and requests that failed (usage.ts).
  `
  CREATE TABLE IF NOT EXISTS day_counts (
    day TEXT NOT NULL,
    name TEXT NOT NULL,
    times INTEGER NOT NULL,
    last_at TEXT NOT NULL,
    PRIMARY KEY (day, name)
  );
  `,
  // What Maia-3 made of the Player's moves in an Engine Game: `LevelGame.moves`, as JSON.
  `
  CREATE TABLE IF NOT EXISTS game_levels (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    moves TEXT NOT NULL
  );
  `,
  // Other people's positions in Second chances: the rating they are for, null for the Player's own.
  `
  ALTER TABLE chance_tries ADD COLUMN level INTEGER;
  `,
  // The Coach is no longer told which moves are tempting.
  'DROP TABLE IF EXISTS coach_tempting;',
  // Positions of Lessons where the Player's first move was a Mistake or a Blunder: `data` is a KnownMistake.
  `
  CREATE TABLE IF NOT EXISTS lesson_misses (
    id INTEGER PRIMARY KEY,
    position TEXT NOT NULL UNIQUE,
    lesson TEXT NOT NULL,
    start_fen TEXT NOT NULL,
    moves TEXT NOT NULL,
    data TEXT NOT NULL
  );
  `,
  // Asked again: the question no longer offers a move that gives a piece away.
  'DELETE FROM testing_moves;',
  // The named ideas in a game, such as a knight fork found or walked into (`IdeaSeen`), as JSON; null: not looked
  // for yet. And what the search that counts says of moves in positions where the Player went wrong more than once.
  `
  ALTER TABLE game_turns ADD COLUMN ideas TEXT;
  CREATE TABLE IF NOT EXISTS checked_moves (
    position TEXT NOT NULL,
    uci TEXT NOT NULL,
    wrong INTEGER NOT NULL,
    PRIMARY KEY (position, uci)
  );
  `,
  // Looked for again: a piece taken back in a trade no longer counts as one left to take.
  'UPDATE game_turns SET ideas = NULL;',
  // The past year is fetched once more, for the move times that weren't kept before.
  "UPDATE meta SET value = json_remove(value, '$.past') WHERE key LIKE 'look:%';",
  // How the Player stood when the game ended, in hundredths of a pawn: whether a resignation came too early. Looked for again.
  'ALTER TABLE game_turns ADD COLUMN ended INTEGER; UPDATE game_turns SET ideas = NULL;',
  // How a piece came to be left to be taken (`Left`). Looked for again.
  'UPDATE game_turns SET ideas = NULL;',
  // What the Engine would have played, and what it answers to a mistake: whether two positions are the same decision. Looked for again.
  `
  UPDATE game_turns SET ideas = NULL;
  DROP TABLE checked_moves;
  CREATE TABLE checked_moves (
    position TEXT NOT NULL,
    uci TEXT NOT NULL,
    wrong INTEGER NOT NULL,
    reply TEXT,
    PRIMARY KEY (position, uci)
  );
  `,
  // A Review no longer asks which of a few good moves is hardest to answer.
  'DROP TABLE IF EXISTS testing_moves;',
  // Whether the best answer to a wrong try takes something that the try left to be taken: how often that
  // happened this week is said to a Player who works on it (work.ts). Null for tries from before.
  `
  ALTER TABLE chance_tries ADD COLUMN left_taken INTEGER;
  `,
  // Other people's positions that are asked in place of one the Player found twice, and which: see `withStandIns` in second-chances.ts.
  `
  CREATE TABLE IF NOT EXISTS stand_ins (
    position TEXT PRIMARY KEY,
    stands_for TEXT NOT NULL UNIQUE
  );
  `,
  // The hard moves the Player found in a game (`HardFind`), as JSON; null: not looked for yet.
  'ALTER TABLE game_turns ADD COLUMN hard_finds TEXT;',
];

/** Tables `coachctl db get` may read. */
export const READABLE_TABLES = [
  'meta',
  'devices',
  'settings',
  'profile',
  'games',
  'site_imports',
  'site_import_playing',
  'deleted_games',
  'graded_moves',
  'reviews',
  'review_pending',
  'lesson_progress',
  'lesson_misses',
  'puzzle_attempts',
  'practice_turns',
  'practice_offers',
  'game_scans',
  'second_chances',
  'chance_tries',
  'stand_ins',
  'chance_opens',
  'day_counts',
  'game_turns',
  'checked_moves',
  'game_looks',
  'game_levels',
  'coach_calls',
  'coach_questions',
  'rating_pools',
] as const;

export type Db = DatabaseSync;

export function openDb(dataDir: string): Db {
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, DB_FILE);
  const db = new DatabaseSync(file);
  // It holds the pairing code, so nobody else with an account on this desktop may read it. SQLite gives its other files the same mode.
  chmodSync(file, 0o600);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrate(db);
  return db;
}

function migrate(db: Db): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
  let version = row?.version ?? 0;
  if (!row) db.prepare('INSERT INTO schema_version (version) VALUES (0)').run();
  while (version < MIGRATIONS.length) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[version] as string);
      version++;
      db.prepare('UPDATE schema_version SET version = ?').run(version);
      db.exec('COMMIT');
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw err;
    }
  }
}

export function getMeta(db: Db, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setMeta(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

export function all<T>(db: Db, sql: string, ...params: SQLInputValue[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function one<T>(db: Db, sql: string, ...params: SQLInputValue[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function transaction<T>(db: Db, fn: () => T): T {
  // Savepoints nest, so a helper such as dropReview can still run
  // independently or commit atomically with its parent Review.
  db.exec('SAVEPOINT app_write');
  try {
    const out = fn();
    db.exec('RELEASE app_write');
    return out;
  } catch (err) {
    // On a full disk SQLite may have undone it all already.
    if (db.isTransaction) db.exec('ROLLBACK TO app_write; RELEASE app_write');
    throw err;
  }
}
