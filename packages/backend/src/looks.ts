// What the Player played as the opponent's best answer, in Second chances and after a
// Blunder in an Engine Game: one record, which says whether they still need asking.
import { expecting } from '@chess-coach/shared/chance-answer';
import { isValidFen, playUci, positionKey } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import { CHANCE_RULES } from '@chess-coach/shared/second-chance';
import type { BlunderLook } from '@chess-coach/shared/protocol';
import type { Clock } from './clock.ts';
import { all, type Db } from './db.ts';
import type { AppContext } from './handlers/index.ts';

/** More Blunders than one game holds. */
const MAX_LOOKS = 100;

/** Whether each of the Player's latest answers was good, newest first. */
export function goodAnswers(db: Db): boolean[] {
  return all<{ reply_good: number }>(db, `
    SELECT reply_good, at, id FROM chance_tries WHERE first = 1 AND reply_good IS NOT NULL
    UNION ALL SELECT reply_good, at, id FROM game_looks WHERE reply_good IS NOT NULL
    ORDER BY at DESC, id DESC LIMIT 50`).map((r) => r.reply_good === 1);
}

/**
 * The Player has just met the answer to a position, in a Review or during a game: finding it today would
 * prove nothing. A line in the log of tries that is never a first try, so it waits until tomorrow.
 */
export function answerSeen(db: Db, fen: string, at: number, held = false): void {
  db.prepare('INSERT INTO chance_tries (position, at, uci, grade, first, repeated, held, rules) VALUES (?, ?, NULL, NULL, 0, 0, ?, ?)')
    .run(positionKey(fen), new Date(at).toISOString(), held ? 1 : 0, CHANCE_RULES);
}

/** Keeps what came with a finished Engine Game. A look that makes no sense is left out: it must not cost the Player their game. */
export function saveLooks(db: Db, clock: Clock, gameId: number, looks: readonly BlunderLook[] | undefined): void {
  if (!Array.isArray(looks)) return;
  const now = clock.now().getTime();
  for (const look of looks.slice(0, MAX_LOOKS) as (Partial<BlunderLook> | null)[]) {
    const { position, uci, at, reply, replyMs, takenBack, told } = look ?? {};
    const blunder = typeof position === 'string' && isValidFen(position) && typeof uci === 'string' ? playUci(position, uci) : undefined;
    const when = typeof at === 'string' ? Date.parse(at) : NaN;
    if (!blunder || Number.isNaN(when)) continue;
    const answer = typeof reply === 'string' ? playUci(blunder.fenAfter, reply) : undefined;
    db.prepare('INSERT INTO game_looks (game_id, position, uci, at, reply, reply_ms, taken_back) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      gameId, position!, blunder.uci, new Date(Math.min(when, now)).toISOString(), answer?.uci ?? null,
      answer && Number.isFinite(replyMs) && replyMs! >= 0 ? Math.round(replyMs!) : null, takenBack ? 1 : 0,
    );
    // They were told the better move, or looked for it themselves after taking theirs back.
    if (told || takenBack) answerSeen(db, position!, Math.min(when, now));
  }
}

const judging = new WeakMap<AppContext, Promise<void>>();

/** Judges the answers this desktop's Engine hasn't looked at yet: it is the one that counts, not the device's. */
export function judgeLooks(app: AppContext): Promise<void> {
  const work = (judging.get(app) ?? Promise.resolve()).then(() => judge(app)).catch((err: unknown) => {
    // They wait for the next game.
    if (!app.stopping.aborted) app.log(`Answers after a Blunder: ${err instanceof Error ? err.message : String(err)}`);
  });
  judging.set(app, work);
  return work;
}

async function judge({ db, desktopEngine, stopping }: AppContext): Promise<void> {
  const analyse = (fen: string, multiPv?: number) => desktopEngine.analyse(fen, multiPv, stopping);
  for (const { id, position, uci, reply } of all<{ id: number; position: string; uci: string; reply: string }>(db, 'SELECT id, position, uci, reply FROM game_looks WHERE reply IS NOT NULL AND reply_good IS NULL')) {
    const answer = await expecting(analyse, { move: { ply: 1, fenAfter: playUci(position, uci)!.fenAfter }, replies: [] }, reply);
    if (stopping.aborted) return;
    db.prepare('UPDATE game_looks SET reply_good = ? WHERE id = ?').run(isBadGrade(answer!.grade) ? 0 : 1, id);
  }
}
