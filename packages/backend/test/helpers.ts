// Protocol test helpers: a verify-mode instance per test and a client that speaks the same
// WebSocket protocol as the web app. Database readback goes straight to the instance's database.
import type { Socket } from 'node:net';
import { afterEach } from 'vitest';
import WebSocket from 'ws';
import type { Analysis } from '@chess-coach/shared/engine';
import { PROTOCOL_VERSION, type RequestBody, type RequestType, type Review } from '@chess-coach/shared/protocol';
import { CoachClient } from '../src/client.ts';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { quietSqliteWarning } from '../src/runtime.ts';
import { remembering } from '../src/verify/remembered-engine.ts';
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
 * cache goes with the instance, so each one searched the same 50 positions again.
 */
const rememberingEngine = async () => remembering(await createNodeEngine(1), searched);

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

/** A finished client frame (1 text, 8 close), masked as clients must, with a zero key so the payload reads as sent. */
function clientFrame(opcode: number, payload: Buffer): Buffer {
  const size = payload.length < 126 ? Buffer.from([0x80 | payload.length]) : Buffer.from([0x80 | 126, payload.length >> 8, payload.length & 255]);
  return Buffer.concat([Buffer.from([0x80 | opcode]), size, Buffer.alloc(4), payload]);
}

/** The app gave up on a request and closed the connection while the desktop was asleep: on waking, the desktop reads both in one go. */
export async function sentAsleep<T extends RequestType>(i: VerifyInstance, type: T, body: RequestBody<T>): Promise<void> {
  const ws = new WebSocket(`${i.url.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(i.token)}`);
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const request = Buffer.from(JSON.stringify({ v: PROTOCOL_VERSION, id: '1', type, ...body }));
  const closed = new Promise((resolve) => ws.once('close', resolve));
  (ws as unknown as { _socket: Socket })._socket.write(Buffer.concat([clientFrame(1, request), clientFrame(8, Buffer.from([0x03, 0xe8]))]));
  await closed;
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
