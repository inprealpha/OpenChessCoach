import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { COUNT_NAMES, readDay, type DayOfUse } from '@chess-coach/shared/usage';
import { usageAddress } from '../../packages/backend/src/usage.ts';
import { page, testers, weeksAfter } from '../usage-service/page.ts';
import { localDatabase, serveLocally, type LocalService } from '../usage-service/local.ts';
import worker from '../usage-service/worker.ts';

const TODAY = '2026-03-10';
const now = () => Date.parse(`${TODAY}T12:00:00Z`);

const day = (over: Partial<DayOfUse> = {}): DayOfUse => ({
  id: randomUUID(), day: TODAY, app: '0.6.0', system: 'linux', coach: 'off', linked: false, phone: false,
  screens: { menu: 1 }, last: 'menu', failed: {}, ...over,
  counts: { ...(Object.fromEntries(COUNT_NAMES.map((n) => [n, 0])) as DayOfUse['counts']), ...over.counts },
});

let service: LocalService | undefined;
afterEach(async () => {
  await service?.close();
  service = undefined;
});
const send = (body: unknown) => fetch(service!.url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }).then((r) => r.status);
const kept = () => service!.db.prepare('SELECT id, day, data FROM days ORDER BY day').all() as { id: string; day: string; data: string }[];
const signIn = (password: string) => ({ headers: { authorization: `Basic ${btoa(`me:${password}`)}` } });

it('keeps the newest version of a day, and nothing it doesn’t know', async () => {
  service = await serveLocally({ now });
  const first = day();
  expect(await send(first)).toBe(204);
  const newer = { ...first, screens: { menu: 2, board: 1 }, last: 'board' as const };
  expect(await send({ ...newer, username: 'someone', counts: { ...newer.counts, elo: 1500 } })).toBe(204);
  expect(kept()).toEqual([{ id: first.id, day: TODAY, data: expect.any(String) }]);
  expect(JSON.parse(kept()[0]!.data)).toEqual(newer);
});

it('refuses what isn’t a day of use', async () => {
  service = await serveLocally({ now });
  const good = day();
  for (const bad of [
    'not json', 'null', '[]', {}, { ...good, id: 'Abc' }, { ...good, id: "'; DROP TABLE days; --" }, { ...good, day: '2026-02-31' },
    { ...good, day: '2025-03-10' }, { ...good, day: '2026-03-14' }, { ...good, app: '<b>0.6</b>' }, { ...good, last: 'constructor' },
    { ...good, screens: { '<script>': 1 } }, { ...good, counts: { ...good.counts, reviews: -1 } }, { ...good, counts: { ...good.counts, reviews: 'many' } },
    { ...good, failed: { '<img>': 1 } }, { ...good, coach: 'someone' }, { forget: 'everyone' },
  ]) expect(await send(bad), JSON.stringify(bad)).toBe(400);
  expect(await send(' '.repeat(9000))).toBe(413);
  expect(kept()).toEqual([]);
});

it('deletes everything from an install that asks, and nobody else’s', async () => {
  service = await serveLocally({ now });
  const [leaving, staying] = [day(), day()];
  await send(leaving);
  await send({ ...leaving, day: '2026-03-09' });
  await send(staying);
  expect(await send({ forget: leaving.id })).toBe(204);
  expect(kept().map((r) => r.id)).toEqual([staying.id]);
});

it('shows the page only for the password, and to nobody while none is set', async () => {
  service = await serveLocally({ now, password: 'a:long one' });
  await send(day());
  expect((await fetch(service.url)).status).toBe(401);
  expect((await fetch(service.url, signIn('wrong'))).status).toBe(401);
  const read = await fetch(service.url, signIn('a:long one'));
  expect(read.status).toBe(200);
  expect(await read.text()).toContain('1 install has shared 1 day of use');
  expect(await (await fetch(`${service.url}days.json`, signIn('a:long one'))).json()).toEqual([expect.objectContaining({ day: TODAY })]);
  const unset = await worker.fetch(new Request('http://x/', signIn('')), { DB: localDatabase().d1 });
  expect(unset.status).toBe(503);
});

it('counts a week only for those who have had the app that long', () => {
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  const all = testers([
    day({ id: a, day: '2026-02-20' }), day({ id: a, day: '2026-02-28' }),
    day({ id: b, day: '2026-02-20' }),
    day({ id: c, day: '2026-03-08' }),
  ]);
  expect(weeksAfter(all, TODAY)).toEqual([{ week: 2, of: 2, used: 1 }]);
});

it('says how far each one got, where those who left stopped, and what failed', () => {
  const gone = randomUUID();
  const html = page([
    day({ id: gone, day: '2026-02-20', screens: { 'first-run': 1 }, last: 'first-run' }),
    day({ linked: true, counts: { chances: 5, left: 2, firstTries: 3 } as DayOfUse['counts'], failed: { 'coach.ask': 4 } }),
  ], TODAY);
  for (const row of [
    '<td>Got past the first screens</td><td>1 of 2</td>', '<td>Tried a move in one</td><td>1 of 2</td>', '<td>Finished a Lesson</td><td>0 of 2</td>',
    '<td>Welcome</td><td>1</td></tr></table>', '<td>coach.ask</td><td>4</td><td>1</td><td>0.6.0</td>',
  ]) expect(html).toContain(row);
  expect(html).toContain('Of 5 second chances of their own opened, 2 were left');
});

it('is in the README as soon as the app has an address to send to', () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
  expect(readme.includes('How you use the app is sent to nobody')).toBe(usageAddress({}) === '');
});

it('has the same words for a day that was read again', () => {
  const sent = day({ failed: { hello: 1 } });
  expect(readDay(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
});
