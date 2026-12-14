// The desktop replays the game itself. No Engine facts come from a phone.
import { gradeFromAnalyses, type GradedMove } from '@chess-coach/shared/analysis';
import { outcomeOfLine, playLine, playUci, positionKey, type PlayedMove } from '@chess-coach/shared/chess';
import type { Analysis, Score } from '@chess-coach/shared/engine';
import { GRADE_THRESHOLDS, gradeMove, negateScore, winningChances, type MoveGrade } from '@chess-coach/shared/grader';
import type { PracticeAnswer, PracticeAttempt, PracticeMove } from '@chess-coach/shared/protocol';
import { iso } from './clock.ts';
import { one } from './db.ts';
import { AppError } from './errors.ts';
import { getGame } from './games.ts';
import type { AppContext } from './handlers/index.ts';
import { choices, due, practiceAllowed, practiceRecord } from './practice.ts';
import { getReview } from './reviews.ts';

function illegal(): never {
  throw new AppError('bad-request', 'Those moves don’t fit this turn. Start another turn.');
}

function legal(fen: string, uci: string): PlayedMove {
  if (typeof uci !== 'string' || uci.length > 5) illegal();
  return playUci(fen, uci) ?? illegal();
}

function savedAnalysis(fen: string, move: GradedMove | undefined): Analysis | undefined {
  if (move?.fenBefore !== fen || !move.candidates.length) return undefined;
  return { fen, depth: 0, lines: move.candidates.map(({ pv, score }) => ({ pv, score, depth: 0 })) };
}

const sound = (g: MoveGrade) => g === 'Best' || g === 'Good';

/**
 * Would using the reply search change which side of the record's boundary
 * either decision lands on? Compare the first move with its strongest rival.
 * A revised move must hold up against both. Keep the original grades on screen.
 */
export function searchesDisagree(first: GradedMove, revised: GradedMove | null, reply: Score): boolean {
  const updated = negateScore(reply);
  if ((reply.mate ?? 0) > 0 && (first.playedScore.mate ?? 0) >= 0) return true;
  if (Math.abs(winningChances(first.playedScore) - winningChances(updated)) >= GRADE_THRESHOLDS.Mistake) return true;
  const rival = first.candidates.find((c) => c.uci !== first.uci)?.score;
  const holds = (played: Score, best: Score) =>
    sound(gradeMove({ best, played, isTopMove: false, givesMate: false }).grade);
  if (sound(first.grade) !== (!rival || holds(updated, rival))) return true;
  if (!revised || revised.san.endsWith('#')) return false;
  const stillSound = holds(revised.playedScore, updated) && (!rival || holds(revised.playedScore, rival));
  return sound(revised.grade) !== stillSound;
}

/**
 * Up to two analyses (start and after the first choice). If the reply or
 * revision is missing from the top lines, check the position after that move.
 * Keep the desktop's usual search settings, even for off-list moves.
 * Reuse the same root for both choices. Write only once the answer is complete.
 */
export async function checkTurn(
  app: Pick<AppContext, 'db' | 'clock' | 'desktopEngine'>,
  attempt: PracticeAttempt,
  signal: AbortSignal,
  connected: () => boolean,
): Promise<PracticeAnswer> {
  const { db, clock, desktopEngine } = app;
  const { gameId, ply, followUpOf } = attempt;
  if (!Number.isSafeInteger(gameId) || !Number.isSafeInteger(ply) || (followUpOf !== null && !Number.isSafeInteger(followUpOf))) illegal();
  const game = getGame(db, gameId);
  // A Review may have finished since the turn was shown. It can change
  // which turns to offer next, never whether this one was legal.
  const choice = choices(db, game, new Set(), false).find((c) => c.ply === ply);
  if (!choice) illegal();
  const { last, situation } = choice;
  const position = positionKey(last.fenAfter);
  const solo = followUpOf !== null;

  function current(): void {
    if (!connected() || signal.aborted) throw new AppError('cancelled', 'The turn was cancelled.');
    if (getGame(db, gameId).playerSide !== game.playerSide || !practiceAllowed(db, game)) illegal();
    if (one(db, 'SELECT 1 FROM practice_turns WHERE position = ?', position)) {
      throw new AppError('bad-request', 'This position has already been checked. Try another turn.');
    }
    if (!one(db, 'SELECT 1 FROM practice_offers WHERE position = ? AND game_id = ? AND ply = ? AND follows IS ?',
      position, gameId, ply, followUpOf)) illegal();
    if (solo) {
      if (game.source === 'sample' || one(db, 'SELECT 1 FROM practice_turns WHERE game_id = ?', gameId)) illegal();
      if (!due(db, clock).some((t) => t.id === followUpOf && t.game_id !== gameId && t.situation === situation)) illegal();
    }
  }
  current();
  const { startFen } = game;
  const history = playLine(startFen, game.moves.slice(0, ply - 1));
  const firstMove = legal(last.fenAfter, attempt.first);
  const finalMove = legal(last.fenAfter, attempt.final);
  const afterFirst = [...history, firstMove];
  const replyNeeded = !solo && !outcomeOfLine(startFen, afterFirst);
  if (!replyNeeded && (attempt.reply !== null || firstMove.uci !== finalMove.uci)) illegal();
  const replyMove = attempt.reply === null ? null : legal(firstMove.fenAfter, attempt.reply);
  if (replyNeeded && !replyMove) illegal();

  const saved = game.hasReview ? getReview(db, gameId)?.moves : undefined;
  async function analyse(fen: string, index: number): Promise<Analysis> {
    if (signal.aborted) throw new AppError('cancelled', 'The turn was cancelled.');
    return savedAnalysis(fen, saved?.[index]) ?? desktopEngine.analyse(fen, undefined, signal);
  }
  async function grade(m: PlayedMove, before: Analysis, path: PlayedMove[], after?: Analysis): Promise<PracticeMove> {
    const end = outcomeOfLine(startFen, [...path, m]);
    if (!end && !after && !before.lines.some((l) => l.pv[0] === m.uci)) {
      after = await analyse(m.fenAfter, path.length + 1);
    }
    const graded = gradeFromAnalyses(path.length + 1, m.uci, before, after, { startFen, moves: path });
    const pv = graded.candidates.find((c) => c.uci === m.uci)?.pv;
    const line = end ? [m.uci] : pv ?? [m.uci, ...(after?.lines[0]?.pv ?? [])];
    return { ...graded, line };
  }
  const root = await analyse(last.fenAfter, ply - 1);
  const replies = replyMove ? await analyse(firstMove.fenAfter, ply) : undefined;
  const first = await grade(firstMove, root, history, replies);
  const reply = replyMove && replies ? await grade(replyMove, replies, afterFirst) : null;
  const revised = finalMove.uci === first.uci ? null : await grade(finalMove, root, history);

  // Show the same reply when stepping forward and when grading the
  // Player's prediction. A root line can suggest a reply that the
  // separate search already rules out, even with similar root scores.
  const counter = reply?.candidates[0];
  if (counter) first.line = [first.uci, ...counter.pv];
  const disagreement = !!counter && searchesDisagree(first, revised, counter.score);

  // A paired device may have finished this turn, changed sides, or deleted
  // the game while the Engine was thinking. No await between check and write.
  current();
  db.prepare(`INSERT INTO practice_turns
    (game_id, ply, position, completed_at, situation, solo, follows, first_move, reply, final_move, first_grade, reply_grade, final_grade, disagreement)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(gameId, ply, position, iso(clock), situation, Number(solo), followUpOf, first.uci, reply?.uci ?? null,
      finalMove.uci, first.grade, reply?.grade ?? null, revised?.grade ?? first.grade, Number(disagreement));
  db.prepare('DELETE FROM practice_offers WHERE position = ?').run(position);
  return { first, reply, revised, disagreement, played: game.moves.slice(ply - 1, ply + 1), situation, record: practiceRecord(db) };
}
