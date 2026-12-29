// Saves the games a site hands over, batch by batch: the one path behind an import by username and
// the automatic look for new games.
import { clockComment } from '@chess-coach/shared/move-times';
import type { ParsedGame } from '@chess-coach/shared/pgn';
import type { RatingSite, ResponseBody } from '@chess-coach/shared/protocol';
import { transaction } from '../db.ts';
import { importSiteGame, playingGames, setPlaying } from '../games.ts';
import type { AppContext } from '../handlers/index.ts';
import { fetchGamesSince, KEPT_ANSWER_MS, type SiteGame } from '@chess-coach/shared/sites';

export type ImportCounts = ResponseBody<'games.importUser'>;

export interface ImportRun {
  site: RatingSite;
  username: string;
  /** The time (ms, as the site orders games) to fetch from; 0 for the whole history. */
  since: number;
  /** Only games before this time, for a stretch of the past. */
  until?: number;
  signal: AbortSignal;
  /** Counted up as batches are saved, so a run that fails halfway still says what it brought in. */
  counts: ImportCounts;
  progress?: (done: number, total: number) => void;
  /**
   * Called inside each batch's own transaction, with the time every finished game is now imported
   * up to and the ids of the games that are new to the list.
   */
  saved: (through: number, ids: number[]) => void;
  /** Called for each game that somebody is playing against the clock at this moment. */
  playing?: () => void;
}

/** Saves the games as they come, and gives the time since when one can still be missing (see `fetchGamesSince`). */
export async function importGames(app: AppContext, run: ImportRun): Promise<number | undefined> {
  const { db, clock } = app;
  const { site, username, since, counts } = run;
  let fetched = 0;
  // Games arrive oldest first, so the import has reached the newest game so far, unless a
  // chess.com game still being played came before it: that one must be fetched again next time.
  let newest = since;
  let firstUnfinished = Infinity;
  const onBatch = (batch: SiteGame[], unread: number, rechecked: string[]) => {
    // Counted once the batch is saved, so a batch that fails counts nothing.
    const ids: number[] = [];
    let duplicates = 0;
    let skippedUnfinished = 0;
    let batchNewest = newest;
    let batchFirstUnfinished = firstUnfinished;
    transaction(db, () => {
      for (const id of rechecked) setPlaying(db, site, username, id, false);
      for (const g of batch) {
        if (!g.finished) {
          // Never import a game that is still going (no help in live games).
          skippedUnfinished++;
          // Without one, a game goes on for days.
          if (/^\d+\+\d+$/.test(g.game.headers.TimeControl ?? '')) run.playing?.();
          // Lichess can be asked for it again by id, so the import moves past it; chess.com
          // can't, so the import stops just before it.
          if (g.site === 'lichess') {
            setPlaying(db, site, username, g.sourceId, true);
            if (!rechecked.length) batchNewest = Math.max(batchNewest, g.time);
          } else batchFirstUnfinished = Math.min(batchFirstUnfinished, g.time);
          continue;
        }
        // A game asked for again by id is older than the import point already reached.
        if (!rechecked.length) batchNewest = Math.max(batchNewest, g.time);
        setPlaying(db, site, username, g.sourceId, false);
        const result = importSiteGame(db, clock, g.site, g.sourceId, g.game, username, rebuildPgn(g.game));
        // A game the Player deleted counts as neither.
        if (result === 'duplicate') duplicates++;
        else if (result !== 'deleted') ids.push(result.id);
      }
      run.saved(Math.max(since, Math.min(batchNewest, batchFirstUnfinished - 1)), ids);
    });
    newest = batchNewest;
    firstUnfinished = batchFirstUnfinished;
    counts.imported += ids.length;
    counts.duplicates += duplicates;
    counts.skippedUnfinished += skippedUnfinished;
    counts.unreadable += unread;
    fetched += batch.length + unread;
    run.progress?.(fetched, 0);
  };
  // A game that came from chess.com's PGN file comes once more from its real answer, which says more.
  const from = site === 'chesscom' ? Math.max(0, since - KEPT_ANSWER_MS) : since;
  return fetchGamesSince({ fetch: app.fetch, signal: run.signal, now: () => clock.now().getTime(), ...(run.until === undefined ? {} : { until: run.until }) }, site, username, from, onBatch, playingGames(db, site, username));
}

function escapePgnTag(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** The game as it is saved: the site's comments go, apart from each move's clock time. */
function rebuildPgn({ headers, sans, clocks, result }: ParsedGame): string {
  const head = Object.entries(headers)
    .map(([k, v]) => `[${k} "${escapePgnTag(v)}"]`)
    .join('\n');
  const body: string[] = [];
  sans.forEach((s, i) => {
    if (i % 2 === 0) body.push(`${i / 2 + 1}.`);
    body.push(s);
    const clock = clocks[i];
    if (clock !== undefined) body.push(clockComment(clock));
  });
  return `${head}\n\n${body.join(' ')} ${result}\n`;
}
