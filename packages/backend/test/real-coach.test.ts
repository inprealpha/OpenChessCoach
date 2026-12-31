// What the real Coach hands the Claude Agent SDK, checked with a stand-in for the SDK's query:
// no tools but the Engine's, and only where it may ask, with ceilings on its time and output.
// No real model is called.
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Options, query } from '@anthropic-ai/claude-agent-sdk';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { GamesTool } from '../src/coach/games-tool.ts';
import { COACH_OUTPUT_TOKENS, RealCoach, toolName } from '../src/coach/real.ts';
import { EXPIRED_FIX } from '../src/claude-check.ts';
import { CoachUnavailableError, CoachUnreachedError } from '../src/coach/port.ts';
import { EngineTool } from '../src/coach/engine-tool.ts';
import type { EngineService } from '../src/engine/service.ts';
import type { CoachEngine } from '../src/coach/port.ts';

const brief: Brief = {
  job: 'why',
  level: 'casual',
  sideToMove: 'white',
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  recentMoves: '',
  candidates: [],
};
const engine: CoachEngine = { maxQuestions: 3, questionsLeft: 3, maxCalls: 5, exhausted: false, ask: async () => ({ text: '{}', refused: false }) };
const result = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  num_turns: 2,
  total_cost_usd: 0.0123,
  modelUsage: { 'claude-haiku-5-5': {} },
  structured_output: { text: 'Develop a knight.', arrows: [], highlights: [] },
  usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 },
};

/** A stand-in for the SDK's query: records the options, then answers after `delayMs`, or never until aborted. */
function fakeQuery(seen: Options[], delayMs: number | 'never' = 0): typeof query {
  return ((params: { options?: Options }) => {
    const options = params.options ?? {};
    seen.push(options);
    return (async function* () {
      await new Promise<void>((resolve, reject) => {
        options.abortController?.signal.addEventListener('abort', () => reject(new Error('aborted')));
        if (delayMs !== 'never') setTimeout(resolve, delayMs);
      });
      yield result;
    })();
  }) as unknown as typeof query;
}

describe('the real Coach', () => {
  it('has no tools at all without the Engine', async () => {
    const seen: Options[] = [];
    const reply = await new RealCoach({ query: fakeQuery(seen) }).ask({ job: 'why', model: 'haiku', brief }, () => {});
    expect(reply.text).toBe('Develop a knight.');
    expect(reply.usage).toMatchObject({ inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40, turns: 2, costUsd: 0.0123, models: ['claude-haiku-5-5'] });
    expect(seen[0]).toMatchObject({ tools: [], allowedTools: [], mcpServers: {}, strictMcpConfig: true, settingSources: [], maxTurns: 3 });
    // The claude.ai account's connectors stay out, and every call has the ceiling on each response:
    // a runaway answer isn't special to the Engine tool.
    expect(seen[0]?.env?.ENABLE_CLAUDEAI_MCP_SERVERS).toBe('false');
    expect(seen[0]?.env?.CLAUDE_CODE_MAX_OUTPUT_TOKENS).toBe(String(COACH_OUTPUT_TOKENS));
    expect(seen[0]?.systemPrompt).not.toContain('ask_engine');
  });

  it('fills in a form with no tools at all, thinking little', async () => {
    const seen: Options[] = [];
    const says = [{ why: 'b7 has no guard', out: 'it guards b7' }];
    const query = ((params: { options: Options }) => {
      seen.push(params.options);
      return (async function* () { yield { ...result, structured_output: { false: says } }; })();
    }) as unknown as typeof import('@anthropic-ai/claude-agent-sdk').query;
    expect(await new RealCoach({ query }).fillIn({ model: 'opus', system: 's', prompt: 'p', schema: {} })).toEqual({ false: says });
    expect(seen[0]).toMatchObject({ model: 'opus', tools: [], allowedTools: [], mcpServers: {}, strictMcpConfig: true, settingSources: [], env: { CLAUDE_CODE_EFFORT_LEVEL: 'low', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' } });
  });

  it('has only the Engine tool when it may ask, a turn per question, and a ceiling on each response', async () => {
    const seen: Options[] = [];
    await new RealCoach({ query: fakeQuery(seen) }).ask({ job: 'why', model: 'haiku', brief, engine }, () => {});
    const options = seen[0];
    // A turn for every call the tool takes, refused ones included, besides the answer's own.
    expect(options).toMatchObject({ tools: [], allowedTools: [toolName('ask_engine')], strictMcpConfig: true, settingSources: [], maxTurns: 3 + engine.maxCalls });
    expect(Object.keys(options?.mcpServers ?? {})).toEqual(['app']);
    expect(options?.env?.CLAUDE_CODE_MAX_OUTPUT_TOKENS).toBe(String(COACH_OUTPUT_TOKENS));
    // The Engine's server is the only one: the claude.ai account's connectors stay out here too.
    expect(options?.env?.ENABLE_CLAUDEAI_MCP_SERVERS).toBe('false');
    // The rest of the environment still reaches Claude Code, so it finds the owner's login.
    expect(options?.env?.PATH).toBe(process.env.PATH);
    expect(options?.systemPrompt).toContain('ask_engine');
  });

  it('can look through the Player’s games when it is given them, and is told how', async () => {
    const seen: Options[] = [];
    const games = new GamesTool('2026-12-27', { games: () => 'none', moves: async () => 'none' });
    await new RealCoach({ query: fakeQuery(seen) }).ask({ job: 'about-player', model: 'haiku', brief: { ...brief, job: 'about-player' }, games }, () => {});
    expect(seen[0]).toMatchObject({ tools: [], allowedTools: [toolName('find_my_games'), toolName('find_my_moves')], maxTurns: 3 + games.maxCalls });
    expect(Object.keys(seen[0]?.mcpServers ?? {})).toEqual(['app']);
    expect(seen[0]?.systemPrompt).toContain('find_my_games');
    expect(seen[0]?.systemPrompt).toContain('2026-12-27');
  });

  it('thinks as much as the app says, whatever level the owner exports for their own Claude Code', async () => {
    vi.stubEnv('CLAUDE_CODE_EFFORT_LEVEL', 'max');
    try {
      const seen: Options[] = [];
      const coach = new RealCoach({ query: fakeQuery(seen) });
      await coach.ask({ job: 'lesson-turn', model: 'haiku', brief }, () => {});
      await coach.ask({ job: 'why', model: 'haiku', brief, engine }, () => {});
      await coach.ask({ job: 'live-coaching', model: 'opus', brief }, () => {});
      expect(seen.map((options) => options.env?.CLAUDE_CODE_EFFORT_LEVEL)).toEqual(['medium', 'low', 'low']);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('stops a call with the Engine tool at its deadline and says why', async () => {
    const coach = new RealCoach({ query: fakeQuery([], 'never'), deadlineMs: 20 });
    await expect(coach.ask({ job: 'why', model: 'haiku', brief, engine }, () => {})).rejects.toThrow(
      'thinking deeper took longer than 0 seconds, so it stopped. Ask again.',
    );
  });

  it('says how to install Claude Code when the only copy is a claude.cmd that names no claude.exe', async () => {
    const shim = join(mkdtempSync(join(tmpdir(), 'npm-')), 'claude.cmd');
    writeFileSync(shim, '@ECHO off\r\nnode "%~dp0\\cli.js" %*\r\n', { mode: 0o755 });
    expect(await new RealCoach({ claudePath: shim }).status()).toEqual({
      state: 'unavailable',
      retryable: true,
      reason: expect.stringMatching(/can’t start this copy of Claude Code.*install\.ps1/),
    });
  });

  it('puts no deadline on a call without the Engine tool', async () => {
    const reply = await new RealCoach({ query: fakeQuery([], 60), deadlineMs: 10 }).ask({ job: 'why', model: 'haiku', brief }, () => {});
    expect(reply.text).toBe('Develop a knight.');
  });

  it('still answers when some of its questions were refused', async () => {
    const stub = { analyse: async (fen: string) => ({ fen, depth: 10, lines: [] }), gradeAsked: async () => ({ move: { uci: 'e2e4', san: 'e4', score: { cp: 0 }, pv: ['e2e4'] }, replies: [] }) };
    const tool = new EngineTool(stub as unknown as EngineService, brief.fen);
    // A model that asks two questions with illegal moves, then three good ones, one turn each, then answers in two turns.
    const model = ((params: { options?: Options }) => {
      const maxTurns = params.options?.maxTurns ?? 0;
      return (async function* () {
        let turns = 0;
        for (const q of [{ move: 'Ke2' }, { line: ['Nf6'] }, {}, { move: 'e4' }, { line: ['d4'] }]) {
          turns++;
          await tool.ask(q);
        }
        turns += 2;
        yield turns > maxTurns ? { ...result, subtype: 'error_max_turns' } : result;
      })();
    }) as unknown as typeof query;
    const reply = await new RealCoach({ query: model }).ask({ job: 'why', model: 'haiku', brief, engine: tool }, () => {});
    expect(reply.text).toBe('Develop a knight.');
    expect(tool.questions).toBe(3);
  });

  /** What the SDK sends while Claude calls a tool, its input in pieces. */
  const event = (event: object) => ({ type: 'stream_event', parent_tool_use_id: null, event });
  const calls = (name: string, ...input: string[]) => [event({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't', name, input: {} } }), ...input.map((partial_json) => event({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } }))];
  const says = (messages: object[]) => (() => (async function* () { yield* messages; })()) as unknown as typeof query;
  const ask = async (messages: object[]) => {
    const deltas: string[] = [];
    const reply = await new RealCoach({ query: says(messages) }).ask({ job: 'why', model: 'haiku', brief, engine }, (d) => deltas.push(d));
    return { deltas, reply };
  };

  it('streams the answer as it is filled in, and nothing Claude says or asks before it', async () => {
    const text = 'Nxe5 leaves f2 open.';
    const { deltas, reply } = await ask([
      event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Let me check Qxf2+ first. ' } }),
      ...calls(toolName('ask_engine'), '{"line":["Qxf2+"],"text":"no"}'),
      ...calls('StructuredOutput', '{"te', 'xt":"Nxe5 leav', 'es f2 open.","arr', 'ows":[],"highlights":["f2"]}'),
      { ...result, structured_output: { text, arrows: [], highlights: ['f2'] } },
    ]);
    expect(deltas).toEqual(['Nxe5 leav', 'es f2 open.']);
    expect(reply).toMatchObject({ text, highlights: ['f2'] });
  });

  it('keeps the words it streamed when Claude has to fill in the rest again', async () => {
    const { deltas, reply } = await ask([
      ...calls('StructuredOutput', '{"text":"It hangs a pawn.","arrows":7}'),
      ...calls('StructuredOutput', '{"text":"Other words.","arrows":[]}'),
      { ...result, structured_output: { text: 'Other words.', arrows: [{ uci: 'e2e4', brush: 'red' }], highlights: [] } },
    ]);
    expect(deltas).toEqual(['It hangs a pawn.']);
    expect(reply).toMatchObject({ text: 'It hangs a pawn.', arrows: [{ uci: 'e2e4', brush: 'red' }] });
  });

  it('ends the call when nothing answers four times, but waits for a slow Claude', async () => {
    const retry = (attempt: number, more = {}) => ({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, retry_delay_ms: 500, error_status: null, error: 'unknown', ...more });
    const four = (more = {}) => [1, 2, 3, 4].map((n) => retry(n, more));
    await expect(ask([...four(), result])).rejects.toThrow(CoachUnreachedError);
    for (const goesOn of [four().slice(0, 3), four({ error_status: 529 }), four({ no_response: { waited_ms: 9000, retry_wait_ms: 9000 } })]) {
      expect((await ask([...goesOn, result])).reply.text).toBe('Develop a knight.');
    }
  });

  it('takes what Claude said when it filled in nothing', async () => {
    expect((await ask([{ ...result, structured_output: undefined, result: 'Develop a knight. ' }])).reply.text).toBe('Develop a knight.');
  });
});


// What Claude Code sent when its saved login had a token Claude no longer took (checked on 0.3.296).
const turnedDown = [
  { type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: 'Failed to authenticate. API Error: 401 OAuth access token is invalid.' }] } },
  { ...result, is_error: true, result: 'Failed to authenticate. API Error: 401 OAuth access token is invalid.' },
];

/** A `claude` whose `auth status` says it is logged in, as it does for a login that has expired. */
function loggedInClaude(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'fake-claude-')), 'claude');
  writeFileSync(path, `#!/bin/sh\necho '{"loggedIn":true,"authMethod":"claude.ai"}'\n`);
  chmodSync(path, 0o755);
  return path;
}

it.skipIf(process.platform === 'win32')('remembers a refused login until a manual recheck without sending model probes', async () => {
  let prompts = 0;
  const refused = (async function* () {
    prompts++;
    yield* turnedDown;
  }) as unknown as typeof query;
  const coach = new RealCoach({ claudePath: loggedInClaude(), query: refused });
  expect(await coach.status()).toEqual({ state: 'ready' });
  await expect(coach.ask({ job: 'why', model: 'haiku', brief }, () => {})).rejects.toThrow(CoachUnavailableError);
  expect(await coach.status()).toEqual({ state: 'unavailable', reason: EXPIRED_FIX, retryable: true });
  await coach.retry();
  expect(await coach.status()).toEqual({ state: 'ready' });
  expect(prompts).toBe(1);
});
