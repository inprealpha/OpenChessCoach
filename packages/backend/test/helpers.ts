// Protocol test helpers: a verify-mode instance per test and a client that speaks the same
// WebSocket protocol as the web app. Database readback goes straight to the instance's database.
import { afterEach } from 'vitest';
import { EngineCancelled, type Analysis, type Engine } from '@chess-coach/shared/engine';
import type { Review } from '@chess-coach/shared/protocol';
import { CoachClient } from '../src/client.ts';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { quietSqliteWarning } from '../src/runtime.ts';
import { startVerifyInstance, type VerifyInstance, type VerifyOptions } from '../src/verify/instance.ts';

quietSqliteWarning();

const running: VerifyInstance[] = [];
const clients: CoachClient[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
  for (const i of running.splice(0)) await i.stop();
});

/** Finished searches of this test file's process, by position, depth and number of lines. */
const searched = new Map<string, Analysis>();

/**
 * The Engine the test instances share. Most tests Review the same seeded game, and an instance's own
 * cache goes with the instance, so each one searched the same 50 positions again. Verify mode's
 * Engine forgets everything before every search and searches to a fixed depth, so the same search has
 * the same result; this one runs each search once per test file and repeats its answer.
 */
async function rememberingEngine(): Promise<Engine> {
  const engine = await createNodeEngine(1);
  return {
    async analyse(fen, options, onProgress) {
      const { depth, multiPv, nodes, movetime, signal } = options;
      if (!depth || nodes || movetime || onProgress) return engine.analyse(fen, options, onProgress);
      const key = JSON.stringify([fen, depth, multiPv]);
      let found = searched.get(key);
      if (!found) {
        // Only finished searches are kept: a cancelled one rejects here, a stopped one falls short.
        found = await engine.analyse(fen, options);
        if (found.depth === depth) searched.set(key, found);
      } else {
        // As with a real search, the backend gets to read its messages in between.
        await new Promise((resolve) => setImmediate(resolve));
        if (signal?.aborted) throw new EngineCancelled();
      }
      return structuredClone(found);
    },
    bestMove: (fen, options) => engine.bestMove(fen, options),
    threat: (fen, options) => engine.threat(fen, options),
    stop: () => engine.stop(),
    dispose: () => engine.dispose(),
  };
}

/** For a test that acts while the Engine is working, or that is about the Engine itself: every search runs. */
export const REAL_ENGINE = { engineStarter: () => createNodeEngine(1) } satisfies VerifyOptions;

export async function instance(options: VerifyOptions = {}): Promise<VerifyInstance> {
  const i = await startVerifyInstance({ chunkDelayMs: 0, engineStarter: rememberingEngine, ...options });
  running.push(i);
  return i;
}

export async function client(i: VerifyInstance, token = i.token): Promise<CoachClient> {
  const c = await CoachClient.connect(i.url, token);
  clients.push(c);
  return c;
}

/** Reviews a game as a Player who reads all of it does: graded, then the Coach's overview and each key moment. */
export async function reviewed(c: CoachClient, gameId: number): Promise<Review> {
  const { moments } = await c.request('review.start', { gameId });
  await c.request('review.explain', { gameId });
  for (const { ply } of moments) await c.request('review.explain', { gameId, ply });
  return (await c.request('review.get', { gameId })).review!;
}

export function rows<T = Record<string, unknown>>(i: VerifyInstance, sql: string, ...params: (string | number)[]): T[] {
  return i.app.db.prepare(sql).all(...params) as T[];
}

/** The tables a later migration drops, as a desktop from before it has them. */
export const DROPPED_TABLES = `
  CREATE TABLE grade_counts (opening TEXT NOT NULL, grade TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (opening, grade));
  CREATE TABLE coach_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, created_at TEXT NOT NULL);`;

/** Older migration fixtures must also undo the tables that later migrations add, and bring back those they drop. */
export function withoutLaterTables(db: VerifyInstance['app']['db']): void {
  db.exec('DROP TABLE practice_offers; DROP TABLE practice_turns; DROP TABLE game_scans; DROP TABLE second_chances; DROP TABLE chance_tries; DROP TABLE game_turns; DROP TABLE chance_opens; DROP TABLE day_counts;');
  db.exec(DROPPED_TABLES);
}
