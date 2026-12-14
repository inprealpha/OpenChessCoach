// A short practice turn from a finished game. Select before the Player moves,
// without consulting what was played. Keep the evidence on this desktop.
import type { Candidate } from '@chess-coach/shared/analysis';
import { isCheck, legalMoves, outcomeOf, playLine, positionFromFen, positionKey, turnOf, type PlayedMove } from '@chess-coach/shared/chess';
import { gradeMove, winningChances } from '@chess-coach/shared/grader';
import type { GameDetail, GameSummary, PracticeRecord, PracticeTurn, ResponseBody, Situation } from '@chess-coach/shared/protocol';
import type { Clock } from './clock.ts';
import { all, one, type Db } from './db.ts';
import { AppError } from './errors.ts';
import { gamePitch } from './game-pitch.ts';
import { getGame, listGames } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { getReview } from './reviews.ts';

const RECENT_GAMES = 12;
const FORECASTS = 4;
const MAX_PLY = 160;
const DAY = 24 * 60 * 60 * 1_000;

interface Choice {
  ply: number;
  last: PlayedMove;
  situation: Situation;
  legal: number;
  /** The saved candidates only. Omitted if there is no Review. */
  candidates?: Candidate[];
}

export function situation(last: PlayedMove): Situation {
  if (isCheck(last.fenAfter)) return 'check';
  return last.san.includes('x') ? 'capture' : 'other';
}

// A saved Review can rule out a friend's game even after unlinking. With
// no Review, only a linked account on the same site can rule out a side.
// Keep these lookups by game id, even for a large imported history.
const PERSONAL_GAMES = `WITH personal AS NOT MATERIALIZED (
  SELECT g.id FROM games g JOIN profile a ON a.id = 1
  LEFT JOIN reviews r ON r.game_id = g.id
  WHERE g.source <> 'sample' AND COALESCE(r.counted, 1) = 1
    AND (a.rating_site IS NOT g.source OR a.rating_username IS NULL OR
      CASE WHEN g.white = a.rating_username COLLATE NOCASE THEN 'white'
           WHEN g.black = a.rating_username COLLATE NOCASE THEN 'black' END = g.player_side)
)`;

export function practiceRecord(db: Db): PracticeRecord {
  // Check both games while linked. Deleting the original game clears
  // follows and leaves the later choice as its own unprompted result.
  return one<PracticeRecord>(db, `${PERSONAL_GAMES} SELECT
    COUNT(*) FILTER (WHERE disagreement = 0 AND solo = 0 AND reply IS NOT NULL) AS considered,
    COUNT(*) FILTER (WHERE disagreement = 0 AND first_move <> final_move) AS changed,
    COUNT(*) FILTER (WHERE disagreement = 0 AND first_grade NOT IN ('Best','Good') AND final_grade IN ('Best','Good')) AS improved,
    COUNT(*) FILTER (WHERE disagreement = 0 AND first_grade IN ('Best','Good') AND final_grade NOT IN ('Best','Good')) AS worsened,
    COUNT(*) FILTER (WHERE disagreement = 1) AS uncertain,
    COUNT(*) FILTER (WHERE solo = 1) AS later,
    COUNT(*) FILTER (WHERE solo = 1 AND first_grade IN ('Best','Good')) AS laterSound
    FROM practice_turns p JOIN personal g ON g.id = p.game_id
    WHERE p.follows IS NULL OR EXISTS (
      SELECT 1 FROM practice_turns t JOIN personal origin ON origin.id = t.game_id WHERE t.id = p.follows)`)!;
}

export function choices(db: Db, game: GameDetail, tried: ReadonlySet<string>, useReview = game.hasReview): Choice[] {
  const line = playLine(game.startFen, game.moves.slice(0, MAX_PLY - 1));
  const saved = useReview ? getReview(db, game.id)?.moves : undefined;
  const seen = new Map([[positionKey(game.startFen), 1]]);
  const options: Choice[] = [];
  for (const [i, last] of line.entries()) {
    const key = positionKey(last.fenAfter);
    const ply = i + 2;
    const times = 1 + (seen.get(key) ?? 0);
    // Imported games can continue without claiming a draw. Don't set a
    // question at the claim itself. An automatic ending still stops the scan.
    const end = outcomeOf(last.fenAfter);
    if (times >= 5 || (end && (end.reason !== 'draw' || positionFromFen(last.fenAfter).halfmoves >= 150))) break;
    seen.set(key, times);
    if (times > 1 || end) continue;
    if (tried.has(key) || ply < 9 || ply > game.moves.length || turnOf(last.fenAfter) !== game.playerSide) continue;
    const legal = legalMoves(last.fenAfter).length;
    if (legal < 2) continue;
    const candidates = saved?.[ply - 1]?.candidates;
    if (candidates && (candidates.length < 2 || Math.abs(winningChances(candidates[0]!.score)) >= 0.9)) continue;
    options.push({ ply, last, situation: situation(last), legal, candidates });
  }
  return options;
}

/** The opponent's last move is visible. The Player's move is deliberately absent. */
function shortlist(choice: Choice) {
  const candidates = choice.candidates ?? [];
  const best = candidates[0];
  if (!best) return { choice, errors: [], share: 1 };
  const errors = candidates.filter((c) => {
    const { grade } = gradeMove({ best: best.score, played: c.score, isTopMove: c.uci === best.uci, givesMate: c.san.endsWith('#') });
    return grade !== 'Best' && grade !== 'Good';
  });
  // A small number of good options among many legal moves makes a useful
  // first pass. This fraction is not a probability of getting the move right.
  return { choice, errors, share: (candidates.length - errors.length) / choice.legal };
}

/** Use only saved Engine lines and a local model that's already loaded. */
async function pick(app: AppContext, game: GameDetail, options: Choice[], solo: boolean, signal: AbortSignal): Promise<Choice> {
  if (!game.hasReview) {
    // No ratings or verdicts are needed to play a turn. Start after a capture
    // when possible so there is an immediate question about taking back.
    return options.find((o) => o.situation === 'capture') ?? options[Math.floor(options.length / 2)]!;
  }
  const few = options.map(shortlist).sort((a, b) => a.share - b.share).slice(0, FORECASTS);
  const fallback = few[0]!.choice;
  if (few.length === 1 || app.temptingMoves.status().source !== 'maia') return fallback;
  const { maia } = gamePitch(app.db, game);
  let selected = fallback;
  let high = 0;
  for (const { choice, errors } of few) {
    if (!errors.length || !choice.candidates) continue;
    const forecast = await app.temptingMoves.suggestMaia({
      startFen: game.startFen, moves: game.moves.slice(0, choice.ply - 1), ...maia, signal,
    }, { skipColdStart: true });
    const probabilities = forecast?.probabilities;
    if (!probabilities) return fallback;
    const mass = (moves: readonly Candidate[]) => moves.reduce((sum, c) => sum + (probabilities.get(c.uci) ?? 0), 0);
    // Half the unlisted probability counts only when ranking ordinary
    // turns. It gives no move a grade. Solo turns still use listed errors.
    const listedErrors = mass(errors);
    const score = solo ? listedErrors : listedErrors + (1 - mass(choice.candidates)) / 2;
    if (score > high) { high = score; selected = choice; }
  }
  return selected;
}

interface Due {
  id: number;
  game_id: number;
  situation: Situation;
}

export function due(db: Db, clock: Clock): Due[] {
  return all<Due>(db, `${PERSONAL_GAMES} SELECT p.id, p.game_id, p.situation FROM practice_turns p JOIN personal g ON g.id = p.game_id
    WHERE p.solo = 0 AND p.reply IS NOT NULL AND p.disagreement = 0 AND p.completed_at <= ?
    AND NOT EXISTS (SELECT 1 FROM practice_turns t WHERE t.follows = p.id)
    ORDER BY (p.first_grade NOT IN ('Best','Good') OR p.final_grade NOT IN ('Best','Good')) DESC, p.id`,
    new Date(clock.now().getTime() - DAY).toISOString());
}

export function practiceAllowed(db: Db, game: GameSummary): boolean {
  return game.source === 'sample' || !!one(db, `${PERSONAL_GAMES} SELECT 1 FROM personal WHERE id = ?`, game.id);
}

/** A second import of exactly the same game is not a fresh game. */
function freshGame(db: Db, game: GameDetail): boolean {
  return !one(db, `SELECT 1 FROM games g WHERE g.start_fen = ? AND g.moves = ? AND (
    EXISTS (SELECT 1 FROM practice_turns p WHERE p.game_id = g.id)
    OR EXISTS (SELECT 1 FROM practice_offers o WHERE o.game_id = g.id))`, game.startFen, game.moves.join(' '));
}

interface Offer {
  game_id: number;
  ply: number;
  position: string;
  follows: number | null;
}

export async function nextTurn(app: AppContext, signal: AbortSignal): Promise<ResponseBody<'practice.next'>> {
  const db = app.db;
  const attempts = all<{ game_id: number; position: string }>(db, 'SELECT game_id, position FROM practice_turns');
  const tried = new Set(attempts.map((a) => a.position));
  const counts = new Map<number, number>();
  for (const a of attempts) counts.set(a.game_id, (counts.get(a.game_id) ?? 0) + 1);
  const count = (id: number) => counts.get(id) ?? 0;
  const open = all<Offer>(db, 'SELECT * FROM practice_offers');
  const ready = due(db, app.clock);

  function offer(game: GameDetail, ply: number, followUpOf: number | null) {
    const turn: PracticeTurn = { gameId: game.id, ply, startFen: game.startFen, moves: game.moves.slice(0, ply - 1), sample: game.source === 'sample', followUpOf };
    return { turn, record: practiceRecord(db) };
  }

  // Reloading a one-move turn must not turn it into a prompted revision.
  // The twelve-game limit applies to discovery. A bulk import shouldn't hide
  // the already offered board while it still reserves the earlier decision.
  // A clock correction or account change can make the original turn
  // ineligible again. Keep its other game fresh until it can be resumed.
  const reserved = new Set<number>();
  for (const saved of open) {
    if (saved.follows === null) continue;
    reserved.add(saved.game_id);
    if (!ready.some((t) => t.id === saved.follows)) continue;
    const game = getGame(db, saved.game_id);
    if (practiceAllowed(db, game)) return offer(game, saved.ply, saved.follows);
  }
  const pending = ready.filter((t) => !open.some((o) => o.follows === t.id));
  const recent = listGames(db, 0, RECENT_GAMES).filter((g) => !reserved.has(g.id) && practiceAllowed(db, g));
  recent.sort((a, b) => Number(a.source === 'sample') - Number(b.source === 'sample') || count(a.id) - count(b.id));
  let first: { game: GameDetail; options: Choice[] } | undefined;
  let follows: number | null = null;
  for (const entry of recent) {
    if (first && (!pending.length || count(entry.id) || entry.source === 'sample')) break;
    const game = getGame(db, entry.id);
    const options = choices(db, game, tried).filter((c) =>
      !open.some((o) => o.game_id !== game.id && o.position === positionKey(c.last.fenAfter)));
    if (!options.length) continue;
    first ??= { game, options };
    if (!pending.length || game.source === 'sample' || !freshGame(db, game)) continue;
    const target = pending.find((t) => t.game_id !== game.id && options.some((o) => o.situation === t.situation));
    if (target) {
      follows = target.id;
      first = { game, options: options.filter((o) => o.situation === target.situation) };
      break;
    }
  }
  if (!first) return { turn: null, record: practiceRecord(db) };
  const { game, options } = first;
  // Reopening the same turn, even on a second device, needs no new
  // predictions. An unanswered turn never gets counted as a fresh test.
  const existing = open.find((o) => o.game_id === game.id && o.follows === follows && options.some((c) => c.ply === o.ply));
  if (existing) return offer(game, existing.ply, follows);
  const { ply, last } = await pick(app, game, options, follows !== null, signal);
  const position = positionKey(last.fenAfter);
  if (signal.aborted) throw new AppError('cancelled', 'The turn was cancelled.');
  if (getGame(db, game.id).playerSide !== game.playerSide || !practiceAllowed(db, game)
    || one(db, 'SELECT 1 FROM practice_turns WHERE position = ?', position)
    || (follows !== null && !due(db, app.clock).some((p) => p.id === follows))) {
    throw new AppError('bad-request', 'The game changed. Try another turn.');
  }
  if (follows !== null && !freshGame(db, game) && !one(db,
    'SELECT 1 FROM practice_offers WHERE position = ? AND follows = ?', position, follows)) {
    throw new AppError('bad-request', 'The turn changed on another device. Try again.');
  }
  db.prepare('INSERT OR IGNORE INTO practice_offers (position, game_id, ply, follows) VALUES (?, ?, ?, ?)').run(position, game.id, ply, follows);
  const saved = one<Offer>(db, 'SELECT * FROM practice_offers WHERE position = ?', position);
  if (!saved || saved.follows !== follows || saved.game_id !== game.id) {
    throw new AppError('bad-request', 'The turn changed on another device. Try again.');
  }
  return offer(game, ply, follows);
}
