import { GAMES_LIST_MAX, GAMES_PAGE_SIZE, MAX_PGNS, TOO_MANY_PGNS, type EngineGameRecord, type GameChange, type GameSummary } from '@chess-coach/shared/protocol';
import { AppError } from '../errors.ts';
import { madeAt, type Clock } from '../clock.ts';
import { transaction, type Db } from '../db.ts';
import { correctResult, countGames, deleteGame, getGame, importedThrough, importPgn, importPgns, importSample, listGames, listRevision, saveEngineGame, setImportedThrough, setPlayerSide } from '../games.ts';
import { importGames, type ImportCounts } from '../imports/import-games.ts';
import { lookForNewGames, newGames, stopLooking } from '../imports/new-games.ts';
import { coachWriting, dropReview, explainReview, getReview, invalidateCommentary, reviewInProgress, startReview } from '../reviews.ts';
import { checkReply } from '../check-reply.ts';
import { judgeLooks } from '../looks.ts';
import type { HandlerMap } from './index.ts';

/** A device's clock can be an hour off, which would put its game before or after the wrong ones, and what was played in it on the wrong day. */
function onOurClock(clock: Clock, game: EngineGameRecord, now: number | undefined): EngineGameRecord {
  const finished = Date.parse(game.finishedAt);
  if (!Number.isFinite(now) || !Number.isFinite(finished)) return game;
  const at = madeAt(clock, finished, now!);
  const shifted = (time: string) => (Number.isFinite(Date.parse(time)) ? new Date(Date.parse(time) + at.getTime() - finished).toISOString() : time);
  return { ...game, finishedAt: at.toISOString(), ...(Array.isArray(game.looks) ? { looks: game.looks.map((l) => (l ? { ...l, at: shifted(l.at) } : l)) } : {}) };
}

export const gameHandlers: HandlerMap<
  | 'games.importPgn'
  | 'games.importPgns'
  | 'games.importSample'
  | 'games.importUser'
  | 'games.new'
  | 'games.list'
  | 'games.get'
  | 'games.setSide'
  | 'games.delete'
  | 'games.saveEngineGame'
  | 'review.start'
  | 'review.explain'
  | 'review.get'
  | 'review.reply'
> = {
  'games.importPgn': async (req, { app }) => {
    if (typeof req.pgn !== 'string') throw new AppError('bad-request', 'Paste a PGN first.');
    const match = importPgn(app.db, app.clock, req.pgn, req.playerSide, req.resolution);
    if (req.resolution?.action !== 'correct' || !match.conflict?.canCorrect) return match;
    const { id } = match.game;
    const { result } = match.conflict;
    notReviewing(app.db, id);
    return transaction(app.db, () => {
      const game = correctResult(app.db, id, result);
      invalidateCommentary(app.db, id);
      return { game, duplicate: true, corrected: true };
    });
  },

  'games.importPgns': async (req, { app, progress }) => {
    if (typeof req.pgn !== 'string') throw new AppError('bad-request', 'Paste a PGN first.');
    if (req.names !== undefined && !(Array.isArray(req.names) && req.names.every((n) => typeof n === 'string'))) throw new AppError('bad-request', 'Pick your names from the list.');
    if (req.pgn.length > MAX_PGNS) throw new AppError('invalid-pgn', TOO_MANY_PGNS);
    return importPgns(app.db, app.clock, req.pgn, req.names, progress);
  },

  'games.importSample': async (_req, { app }) => importSample(app.db, app.clock),

  'games.importUser': async (req, { app, progress, signal }) => {
    if (req.site !== 'lichess' && req.site !== 'chesscom') throw new AppError('bad-request', 'Pick Lichess or chess.com.');
    // What the Player asks for goes before the automatic look for new games.
    await stopLooking(app);
    const { site, username } = req;
    // The first import brings the whole history; later ones carry on from where the last stopped.
    const since = importedThrough(app.db, site, username);
    const counts: ImportCounts = { imported: 0, duplicates: 0, skippedUnfinished: 0, unreadable: 0 };
    try {
      await importGames(app, { site, username, since, signal, counts, progress, saved: (through) => {
        if (through > since) setImportedThrough(app.db, site, username, through);
      } });
    } catch (err) {
      const { imported } = counts;
      // What was fetched before the failure is saved, and the next import carries on from there.
      if (err instanceof AppError && imported) {
        throw new AppError(err.code, `${err.message} The ${imported} ${imported === 1 ? 'game' : 'games'} fetched before that ${imported === 1 ? 'is' : 'are'} in your list, and fetching again carries on from there.`);
      }
      throw err;
    }
    return counts;
  },

  'games.new': async (req, { app }) => {
    const arrived = req.look === true ? await lookForNewGames(app) : 0;
    if (arrived) app.broadcast({ kind: 'elsewhere' });
    return { ...newGames(app), arrived };
  },

  'games.list': async (req, { app }) => {
    const offset = req.offset ?? 0;
    const limit = req.limit ?? GAMES_PAGE_SIZE;
    if (!Number.isInteger(offset) || offset < 0) throw new AppError('bad-request', 'The game list starts at 0 or later.');
    if (!Number.isInteger(limit) || limit < 1 || limit > GAMES_LIST_MAX) throw new AppError('bad-request', `Ask for 1 to ${GAMES_LIST_MAX} games at a time.`);
    return { games: listGames(app.db, offset, limit), total: countGames(app.db), revision: listRevision(app.db) };
  },

  'games.get': async (req, { app }) => getGame(app.db, Number(req.gameId)),

  'games.setSide': async (req, { app }) => {
    const gameId = Number(req.gameId);
    if (req.playerSide !== 'white' && req.playerSide !== 'black') throw new AppError('bad-request', 'Pick White or Black.');
    const game = getGame(app.db, gameId);
    // The side it already has: its Review still applies.
    if (game.playerSide === req.playerSide) return setPlayerSide(app.db, gameId, req.playerSide);
    notReviewing(app.db, gameId);
    checkChange(game, req);
    return transaction(app.db, () => {
      dropReview(app.db, gameId);
      return setPlayerSide(app.db, gameId, req.playerSide);
    });
  },

  'games.delete': async (req, { app }) => {
    const gameId = Number(req.gameId);
    const game = getGame(app.db, gameId);
    notReviewing(app.db, gameId);
    checkChange(game, req);
    transaction(app.db, () => {
      dropReview(app.db, gameId);
      deleteGame(app.db, gameId);
    });
    return { total: countGames(app.db) };
  },

  'games.saveEngineGame': async (req, { app }) => {
    const saved = saveEngineGame(app.db, app.clock, onOurClock(app.clock, req.game, req.now));
    void judgeLooks(app);
    return saved;
  },

  // A Review outlives the request that asked for it: a closed tab, a reload or a dropped
  // connection leaves it to finish and be saved, and asking again joins it. It stops only when
  // the desktop app does.
  'review.start': async (req, { app, progress }) =>
    startReview({ db: app.db, clock: app.clock, engine: app.desktopEngine }, Number(req.gameId), progress, app.stopping),

  // The Coach's words outlive the request in the same way: they are paid for, so they are saved.
  'review.explain': async (req, { app }) => {
    if (req.ply !== undefined && !Number.isInteger(req.ply)) throw new AppError('bad-request', 'That is not a move.');
    return explainReview({ db: app.db, clock: app.clock, coach: app.coach, engine: app.desktopEngine, tempting: app.temptingMoves }, Number(req.gameId), req.ply, app.stopping);
  },

  'review.get': async (req, { app }) => {
    const gameId = Number(req.gameId);
    const review = getReview(app.db, gameId);
    return { review, beingMade: reviewInProgress(app.db, gameId) };
  },

  'review.reply': async (req, { app, signal }) => checkReply(app, req, signal),
};

/** A confirmation must cover everything that will be removed, even when another
 * device started a Review after the dialog opened. */
function checkChange(game: GameSummary, req: GameChange): void {
  if (req.expectedSide !== undefined && game.playerSide !== req.expectedSide) {
    throw new AppError('needs-confirm', 'The side you played has changed. Check the game again.');
  }
  if (game.hasReview && req.dropReview !== true) {
    throw new AppError('needs-confirm', 'This change removes the Review and its Move Grades from your Player Profile.');
  }
}

/** A game whose Review is being made can't change under it: that Review would count the wrong moves. */
function notReviewing(db: Db, gameId: number): void {
  if (reviewInProgress(db, gameId) || coachWriting(db, gameId)) throw new AppError('bad-request', 'This game’s Review is being made right now. Try again once it’s done.');
}
