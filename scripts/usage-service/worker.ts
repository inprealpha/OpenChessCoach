// The service that receives days of use from Players who agreed to share them (ADR 0029), as a
// Cloudflare Worker with a D1 database. It keeps what `readDay` lets through and nothing about the
// request, such as the address it came from. The owner opens the same address in a browser to read it.
import { isUsageId, readDay, type DayOfUse } from '@chess-coach/shared/usage';
import { page } from './page.ts';

/** The part of a D1 database used here. */
export interface Database {
  prepare(sql: string): { bind(...values: string[]): Statement } & Statement;
}
interface Statement {
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
}

export interface Env {
  DB: Database;
  /** What the owner types to read the page. Unset, nobody can. */
  READ_PASSWORD?: string;
}

const MAX_BYTES = 8_000;
const DAY_MS = 86_400_000;

const reply = (status: number, text: string | null = null, headers: Record<string, string> = {}) =>
  new Response(text, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** Compares hashes, so how long it takes says nothing about the password. */
async function same(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = [await hash(a), await hash(b)];
  return x.reduce((different, byte, i) => different | (byte ^ y[i]!), 0) === 0;
}

async function receive(request: Request, env: Env, now: number): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_BYTES) return reply(413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400);
  }
  const forget = (body as { forget?: unknown } | null)?.forget;
  if (forget !== undefined) {
    if (!isUsageId(forget)) return reply(400);
    await env.DB.prepare('DELETE FROM days WHERE id = ?').bind(forget).run();
    return reply(204);
  }
  const day = readDay(body);
  // The desktop sends four weeks back at most, and somewhere it is already tomorrow.
  const age = day ? now - Date.parse(day.day) : NaN;
  if (!day || age > 35 * DAY_MS || age < -2 * DAY_MS) return reply(400);
  await env.DB.prepare('INSERT INTO days (id, day, data) VALUES (?, ?, ?) ON CONFLICT(id, day) DO UPDATE SET data = excluded.data')
    .bind(day.id, day.day, JSON.stringify(day)).run();
  return reply(204);
}

async function read(request: Request, env: Env, now: number): Promise<Response> {
  if (!env.READ_PASSWORD) return reply(503, 'Set READ_PASSWORD first: npx wrangler secret put READ_PASSWORD');
  const [scheme, coded = ''] = (request.headers.get('authorization') ?? '').split(' ');
  let given = '';
  try {
    if (scheme === 'Basic') given = atob(coded).split(':').slice(1).join(':');
  } catch {
    // not base64: no password
  }
  if (!(await same(given, env.READ_PASSWORD))) return reply(401, 'Any name, and the password.', { 'www-authenticate': 'Basic realm="Usage"' });
  const { results } = await env.DB.prepare('SELECT data FROM days ORDER BY day, id').all<{ data: string }>();
  const days = results.map((r) => JSON.parse(r.data) as DayOfUse);
  if (new URL(request.url).pathname === '/days.json') return reply(200, JSON.stringify(days), { 'content-type': 'application/json' });
  return reply(200, page(days, new Date(now).toISOString().slice(0, 10)), {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
}

export default {
  async fetch(request: Request, env: Env, _ctx?: unknown, now = Date.now()): Promise<Response> {
    if (request.method === 'POST') return receive(request, env, now);
    if (request.method === 'GET') return read(request, env, now);
    return reply(405);
  },
};
