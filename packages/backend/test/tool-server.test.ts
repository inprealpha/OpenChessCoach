import { afterEach, describe, expect, it } from 'vitest';
import { GamesTool } from '../src/coach/games-tool.ts';
import type { CoachCall } from '../src/coach/port.ts';
import { pastTheProxy, serveTools, type ToolServer } from '../src/coach/tool-server.ts';
import { coachTools } from '../src/coach/tools.ts';

const asked: unknown[] = [];
const call = {
  engine: { maxQuestions: 2, questionsLeft: 2, maxCalls: 4, exhausted: false, ask: async (q) => { asked.push(q); return { text: 'No more.', refused: true }; } },
  games: new GamesTool('2026-12-27', { games: ({ opening }) => `3 games in the ${opening}`, moves: async ({ where }) => `2 moves where ${where}` }),
} as CoachCall;

let server: ToolServer | undefined;
afterEach(() => { server?.close(); server = undefined; asked.length = 0; });

async function send(message: unknown, { token = server!.token, method = 'POST' } = {}) {
  const res = await fetch(server!.url, { method, headers: { Authorization: `Bearer ${token}` }, ...(method === 'POST' ? { body: typeof message === 'string' ? message : JSON.stringify(message) } : {}) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) as Record<string, unknown> : undefined };
}
const run = (name: string, args: unknown) => send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });

describe('the tool server', () => {
  it('is reached past a proxy, which would read its token', () => {
    expect(pastTheProxy({ HTTP_PROXY: 'http://proxy' })).toEqual({ HTTP_PROXY: 'http://proxy', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' });
    expect(pastTheProxy({ no_proxy: 'intra.net' }).NO_PROXY).toBe('intra.net,127.0.0.1');
  });

  it('lists the tools of its call and runs them', async () => {
    server = await serveTools(coachTools(call));
    expect((await send({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).body).toMatchObject({ id: 0, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } });
    expect((await send({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    const { result } = (await send({ jsonrpc: '2.0', id: 'a', method: 'tools/list' })).body as { result: { tools: { name: string }[] } };
    expect(result.tools.map((t) => t.name)).toEqual(['ask_engine', 'find_my_games', 'find_my_moves']);
    expect((await run('find_my_games', { opening: 'Caro-Kann' })).body).toMatchObject({ result: { content: [{ type: 'text', text: '3 games in the Caro-Kann' }], isError: false } });
    expect((await run('find_my_moves', { where: 'move < 9' })).body).toMatchObject({ result: { content: [{ text: '2 moves where move < 9' }], isError: false } });
    expect((await run('ask_engine', { line: ['e4'] })).body).toMatchObject({ result: { content: [{ text: 'No more.' }], isError: true } });
    expect(asked).toEqual([{ line: ['e4'] }]);
  });

  it('has only what the call has, and takes only what fits', async () => {
    server = await serveTools(coachTools({ ...call, games: undefined } as unknown as CoachCall));
    expect((await run('find_my_games', {})).body).toHaveProperty('error');
    expect((await run('ask_engine', { line: 'e4' })).body).toMatchObject({ result: { isError: true } });
    expect(asked).toEqual([]);
    server.close();
    server = await serveTools([{ name: 'broken', description: '', args: {}, run: async () => { throw new Error('secret path'); } }]);
    expect((await run('broken', {})).body).toMatchObject({ result: { isError: true, content: [{ text: 'That didn’t work. Answer without it.' }] } });
    expect((await send('not json')).status).toBe(400);
    expect((await send('x'.repeat(100_000))).status).toBe(400);
  });

  it('answers nobody without its token, only on this computer, and no more once closed', async () => {
    server = await serveTools(coachTools(call));
    expect(new URL(server.url).hostname).toBe('127.0.0.1');
    expect((await send({ id: 1, method: 'tools/list' }, { token: 'guess' })).status).toBe(401);
    expect((await send(undefined, { method: 'GET' })).status).toBe(405);
    server.close();
    await expect(send({ id: 1, method: 'tools/list' })).rejects.toThrow();
  });
});
