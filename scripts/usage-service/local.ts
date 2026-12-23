// The usage service on this machine, for tests and for trying the app with it:
//   node scripts/usage-service/local.ts        (then CHESS_COACH_USAGE_URL=http://127.0.0.1:8790 npm start)
// It runs worker.ts itself, with SQLite in place of D1.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import worker, { type Database, type Env } from './worker.ts';

export interface LocalService {
  url: string;
  db: DatabaseSync;
  close(): Promise<void>;
}

export function localDatabase(file = ':memory:'): { db: DatabaseSync; d1: Database } {
  const db = new DatabaseSync(file);
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const statement = (sql: string, values: string[]) => ({
    run: async () => db.prepare(sql).run(...values),
    all: async <T>() => ({ results: db.prepare(sql).all(...values) as T[] }),
  });
  return { db, d1: { prepare: (sql) => ({ ...statement(sql, []), bind: (...values) => statement(sql, values) }) } };
}

export async function serveLocally(options: { port?: number; file?: string; password?: string; now?: () => number } = {}): Promise<LocalService> {
  const { db, d1 } = localDatabase(options.file);
  const env: Env = { DB: d1, READ_PASSWORD: options.password };
  const server = createServer((req, res) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const request = new Request(`http://localhost${req.url ?? '/'}`, {
        method: req.method ?? 'GET',
        headers: Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === 'string'),
        ...(req.method === 'POST' ? { body: Buffer.concat(chunks) } : {}),
      });
      const answer = await worker.fetch(request, env, undefined, options.now?.());
      res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text());
    })().catch((err: unknown) => res.writeHead(500).end(String(err)));
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    db,
    close: async () => {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
      db.close();
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { url } = await serveLocally({ port: 8790, password: 'local' });
  process.stdout.write(`The usage service is at ${url}. Open it in a browser: any name, password "local".\n`);
}
