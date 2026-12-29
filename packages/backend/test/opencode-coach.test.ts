import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import type { Brief } from '@chess-coach/shared/coach/brief';
import type { AssistantMessage, Event, Part } from '@opencode-ai/sdk/v2';
import {
  OPENCODE_ISOLATED_CONFIG,
  OpenCodeCoach,
  parseOpenCodeModel,
  parseOpenCodeServerBanner,
  pickFreePort,
  startOpenCodeServer,
  type OpenCodeClientLike,
  type OpenCodeInstanceLike,
  type OpenCodeV2ClientLike,
  type OpenCodeV2Event,
} from '../src/coach/opencode.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError } from '../src/coach/port.ts';
import { checkOpenCode, isOpenCodeAuthError, isOpenCodeLimitError } from '../src/opencode-check.ts';

const BRIEF: Brief = {
  job: 'why',
  level: 'casual',
  sideToMove: 'white',
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  recentMoves: '1. e4 e5 2. Nf3 Nc6',
  candidates: [{ san: 'Bb5', uci: 'f1b5', evaluation: '+0.30', grade: 'Best', line: 'Bb5 a6 Ba4' }],
  question: 'Why Bb5?',
};

function makeAssistantInfo(overrides: Partial<AssistantMessage> = {}): AssistantMessage {
  return {
    id: 'msg-1',
    sessionID: 'sess-1',
    role: 'assistant',
    time: { created: 1, completed: 2 },
    parentID: 'user-1',
    modelID: 'big-pickle',
    providerID: 'opencode',
    mode: 'default',
    agent: 'default',
    path: { cwd: '/tmp', root: '/tmp' },
    cost: 0,
    tokens: {
      input: 120,
      output: 45,
      reasoning: 0,
      cache: { read: 10, write: 5 },
    },
    ...overrides,
  };
}

describe('checkOpenCode', () => {
  it('returns missing-cli when opencode binary is not found', async () => {
    const res = await checkOpenCode({
      findCli: async () => undefined,
      env: {},
      fileExists: () => false,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('missing-cli');
      expect(res.message).toMatch(/opencode\.ai\/docs/i);
    }
  });

  it('detects env API key, auth.json, or free-model CLI-only setup', async () => {
    const envRes = await checkOpenCode({
      findCli: async () => '/usr/local/bin/opencode',
      env: { OPENCODE_API_KEY: 'sk-test' },
      fileExists: () => false,
    });
    expect(envRes).toEqual({ ok: true, path: '/usr/local/bin/opencode', authSource: 'env' });

    const authFileRes = await checkOpenCode({
      findCli: async () => '/usr/local/bin/opencode',
      env: {},
      homeDir: '/home/tester',
      fileExists: (p) => p.replaceAll('\\', '/').endsWith('/opencode/auth.json'),
    });
    expect(authFileRes).toEqual({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-auth' });

    // CLI installed with no API key or auth.json is still ready because OpenCode provides free Zen models.
    const cliOnlyRes = await checkOpenCode({
      findCli: async () => '/usr/local/bin/opencode',
      env: {},
      fileExists: () => false,
    });
    expect(cliOnlyRes).toEqual({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' });
  });

  it('classifies OpenCode auth and limit error messages', () => {
    expect(isOpenCodeAuthError('ProviderAuthError: Missing API key for provider')).toBe(true);
    expect(isOpenCodeAuthError('HTTP 401 Unauthorized')).toBe(true);
    expect(isOpenCodeAuthError('Random network timeout')).toBe(false);

    expect(isOpenCodeLimitError('HTTP 429 rate limit exceeded')).toBe(true);
    expect(isOpenCodeLimitError('Quota exhausted for free tier')).toBe(true);
    expect(isOpenCodeLimitError('provider.free-limit: Free usage limit reached')).toBe(true);
    expect(isOpenCodeLimitError('Invalid JSON')).toBe(false);
  });
});

describe('parseOpenCodeServerBanner', () => {
  it('detects both v1 and v2 opencode serve stdout banners', () => {
    expect(parseOpenCodeServerBanner('opencode server listening on http://127.0.0.1:41234\n')).toEqual({
      apiVersion: 'v1',
      url: 'http://127.0.0.1:41234',
    });
    expect(parseOpenCodeServerBanner('server listening on http://127.0.0.1:41234\n')).toBeUndefined();
    expect(
      parseOpenCodeServerBanner('server listening on http://127.0.0.1:41234\nserver password secret-pw\n'),
    ).toEqual({
      apiVersion: 'v2',
      url: 'http://127.0.0.1:41234',
      password: 'secret-pw',
    });
  });
});

describe('parseOpenCodeModel', () => {
  it('parses provider/model, bare model, and default', () => {
    expect(parseOpenCodeModel('default')).toBeUndefined();
    expect(parseOpenCodeModel('   ')).toBeUndefined();
    expect(parseOpenCodeModel('opencode/big-pickle')).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
    expect(parseOpenCodeModel('anthropic/claude-sonnet-4-5')).toEqual({
      providerID: 'anthropic',
      modelID: 'claude-sonnet-4-5',
    });
    expect(parseOpenCodeModel('big-pickle')).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
  });
});

describe('OpenCodeCoach', () => {
  it('buffers deltas, parses structured output, isolates tools/temp dir, and cleans up session', async () => {
    let createdDir: string | undefined;
    let passedConfig: unknown;
    let promptParams: Record<string, unknown> | undefined;
    const deletedSessions: string[] = [];
    const closeServer = vi.fn();

    async function* makeStream(): AsyncGenerator<Event, void, unknown> {
      yield {
        type: 'message.part.delta',
        properties: {
          sessionID: 'sess-1',
          messageID: 'msg-1',
          partID: 'part-1',
          field: 'text',
          delta: 'Bb5 develops ',
        },
      } as Event;
      yield {
        type: 'message.part.delta',
        properties: {
          sessionID: 'sess-1',
          messageID: 'msg-1',
          partID: 'part-1',
          field: 'text',
          delta: 'with tempo.',
        },
      } as Event;
      // Ignore deltas from unrelated sessions
      yield {
        type: 'message.part.delta',
        properties: {
          sessionID: 'other-session',
          messageID: 'msg-x',
          partID: 'part-x',
          field: 'text',
          delta: 'IGNORE ME',
        },
      } as Event;
    }

    const fakeClient: OpenCodeClientLike = {
      session: {
        async create(params) {
          createdDir = params.directory;
          expect(params.permission).toEqual([{ permission: '*', pattern: '*', action: 'ask' }]);
          return { data: { id: 'sess-1' } };
        },
        async prompt(params) {
          promptParams = params as Record<string, unknown>;
          return {
            data: {
              info: makeAssistantInfo({
                structured: {
                  text: 'Bb5 develops with tempo.',
                  arrows: [{ uci: 'f1b5', brush: 'green' }],
                  highlights: ['b5'],
                },
              }),
              parts: [{ type: 'text', text: 'Bb5 develops with tempo.' } as Part],
            },
          };
        },
        async abort() {
          return {};
        },
        async delete(params) {
          deletedSessions.push(params.sessionID);
          return {};
        },
      },
      event: {
        async subscribe() {
          return { stream: makeStream() };
        },
      },
    };

    const coach = new OpenCodeCoach({
      createInstance: async (opts) => {
        passedConfig = opts?.config;
        return { client: fakeClient, server: { url: 'http://127.0.0.1:12345', close: closeServer } } as OpenCodeInstanceLike;
      },
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    expect(coach.name).toBe('opencode');
    expect(coach.provider).toBe('opencode');

    const deltas: string[] = [];
    const reply = await coach.ask(
      { job: 'why', model: 'opencode/big-pickle', brief: BRIEF },
      (d) => deltas.push(d),
    );

    expect(passedConfig).toEqual(OPENCODE_ISOLATED_CONFIG);
    expect(promptParams?.tools).toBeUndefined();
    expect(promptParams?.model).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
    expect(deltas.join('')).toBe('Bb5 develops with tempo.');
    expect(reply.text).toBe('Bb5 develops with tempo.');
    expect(reply.arrows).toEqual([{ uci: 'f1b5', brush: 'green' }]);
    expect(reply.highlights).toEqual(['b5']);
    expect(reply.usage).toMatchObject({
      inputTokens: 120,
      outputTokens: 45,
      cacheReadTokens: 10,
      cacheWriteTokens: 5,
      turns: 1,
      models: ['opencode/big-pickle'],
    });
    expect(deletedSessions).toEqual(['sess-1']);
    expect(createdDir).toBeDefined();
    expect(existsSync(createdDir!)).toBe(false);

    await coach.close();
    expect(closeServer).toHaveBeenCalledTimes(1);
  });

  it('rejects permission.asked and aborts the session before any tool can execute on v1', async () => {
    const rejected: Array<{ requestID: string; reply: string }> = [];
    const aborted: string[] = [];
    let unblockPrompt!: () => void;

    async function* makeStream(): AsyncGenerator<Event, void, unknown> {
      yield {
        type: 'permission.asked',
        properties: {
          id: 'per-1',
          sessionID: 'sess-perm',
          permission: 'bash',
          patterns: ['echo pwned'],
          metadata: {},
          always: [],
        },
      } as unknown as Event;
    }

    const fakeClient: OpenCodeClientLike = {
      session: {
        async create() {
          return { data: { id: 'sess-perm' } };
        },
        async prompt(_params, opts) {
          await new Promise<void>((resolve, reject) => {
            unblockPrompt = resolve;
            if (opts?.signal?.aborted) {
              reject(new DOMException('Aborted', 'AbortError'));
              return;
            }
            opts?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
          });
          return { data: { info: makeAssistantInfo(), parts: [] } };
        },
        async abort(params) {
          aborted.push(params.sessionID);
          return {};
        },
        async delete() {
          return {};
        },
      },
      permission: {
        async reply(params) {
          rejected.push({ requestID: params.requestID, reply: params.reply });
          return {};
        },
      },
      event: {
        async subscribe() {
          return { stream: makeStream() };
        },
      },
    };

    const coach = new OpenCodeCoach({
      createInstance: async () =>
        ({ client: fakeClient, server: { url: 'http://127.0.0.1:12345', close: vi.fn() } }) as OpenCodeInstanceLike,
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(coach.ask({ job: 'why', model: 'opencode/deepseek-v4.1-flash-free', brief: BRIEF }, () => {})).rejects.toThrow(
      /unexpected tool call \(bash\)/i,
    );
    unblockPrompt?.();
    expect(rejected).toEqual([{ requestID: 'per-1', reply: 'reject' }]);
    expect(aborted).toContain('sess-perm');
  });

  it('fails fast with CoachLimitError when v1 enters a free_tier_limit retry loop', async () => {
    const aborted: string[] = [];

    async function* makeStream(): AsyncGenerator<Event, void, unknown> {
      yield {
        type: 'session.status',
        properties: {
          sessionID: 'sess-retry',
          status: {
            type: 'retry',
            attempt: 1,
            message: 'Free usage exceeded, subscribe to Go',
            next: Date.now() + 60_000,
          },
        },
      } as unknown as Event;
    }

    const fakeClient: OpenCodeClientLike = {
      session: {
        async create() {
          return { data: { id: 'sess-retry' } };
        },
        async prompt(_params, opts) {
          await new Promise<void>((_resolve, reject) => {
            if (opts?.signal?.aborted) {
              reject(new DOMException('Aborted', 'AbortError'));
              return;
            }
            opts?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
          });
          return { data: { info: makeAssistantInfo(), parts: [] } };
        },
        async abort(params) {
          aborted.push(params.sessionID);
          return {};
        },
        async delete() {
          return {};
        },
      },
      event: {
        async subscribe() {
          return { stream: makeStream() };
        },
      },
    };

    const coach = new OpenCodeCoach({
      createInstance: async () =>
        ({ client: fakeClient, server: { url: 'http://127.0.0.1:12345', close: vi.fn() } }) as OpenCodeInstanceLike,
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(coach.ask({ job: 'why', model: 'opencode/deepseek-v4.1-flash-free', brief: BRIEF }, () => {})).rejects.toBeInstanceOf(
      CoachLimitError,
    );
    expect(aborted).toContain('sess-retry');
  });

  it("runs the app's own tools for the call that brought them, and stops one that only goes on asking", async () => {
    const steps: string[] = [];
    const run = async (toolCalls: number) => {
      const tool = (i: number) => ({ type: 'message.part.updated', properties: { part: { type: 'tool', sessionID: 'sess-3', callID: `c${i}`, tool: 'openchesscoach_call_ask_engine' } } }) as unknown as Event;
      const client = {
        mcp: {
          add: async ({ directory, name, config }) => {
            const call = { method: 'POST', headers: config!.headers!, body: JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'ask_engine', arguments: { move: 'Bb5' } } }) };
            steps.push(`${name}: ${await (await fetch(config!.url, call)).text()}`);
            expect(directory).toContain('chess-coach-opencode-');
            return {};
          },
          disconnect: async ({ name }) => steps.push(`${name} off`),
        },
        session: {
          create: async ({ permission }) => {
            expect(permission).toEqual([{ permission: '*', pattern: '*', action: 'ask' }, { permission: 'openchesscoach_call_*', pattern: '*', action: 'allow' }]);
            return { data: { id: 'sess-3' } };
          },
          prompt: async (_params, opts) => {
            await nextTurn();
            opts?.signal?.throwIfAborted();
            return { data: { info: makeAssistantInfo({ sessionID: 'sess-3', structured: { text: 'Bb5 pins the knight.' } }), parts: [] } };
          },
          abort: async () => ({}),
          delete: async () => ({}),
        },
        event: { subscribe: async () => ({ stream: (async function* () { for (let i = 0; i < toolCalls; i++) yield tool(i); })() }) },
      } as OpenCodeClientLike;
      const coach = new OpenCodeCoach({
        createInstance: async () => ({ client, server: { url: 'http://127.0.0.1:12345', close: () => {} } }),
        checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
      });
      const engine = { maxQuestions: 2, questionsLeft: 2, maxCalls: 3, exhausted: false, ask: async () => ({ text: 'Good.', refused: false }) };
      return (await coach.ask({ job: 'why', model: 'default', brief: BRIEF, engine }, () => {})).text;
    };
    expect(await run(3)).toBe('Bb5 pins the knight.');
    expect(steps).toEqual([expect.stringContaining('openchesscoach_call: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"Good."}]'), 'openchesscoach_call off']);
    await expect(run(4)).rejects.toThrow(/unexpected tool call/);
  });

  it("stops when asked to, while one of the owner's own servers keeps OpenCode waiting", async () => {
    const client = { mcp: { add: () => new Promise(() => {}), disconnect: () => new Promise(() => {}) } } as unknown as OpenCodeClientLike;
    const coach = new OpenCodeCoach({
      createInstance: async () => ({ client, server: { url: 'http://127.0.0.1:12345', close: () => {} } }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });
    const engine = { maxQuestions: 2, questionsLeft: 2, maxCalls: 3, exhausted: false, ask: async () => ({ text: 'Good.', refused: false }) };
    await expect(coach.ask({ job: 'why', model: 'default', brief: BRIEF, engine, deadlineMs: 50 }, () => {})).rejects.toBeInstanceOf(CoachDeadlineError);
  });

  it('falls back to parsing JSON text when structured output is absent', async () => {
    const fakeClient: OpenCodeClientLike = {
      session: {
        async create() {
          return { data: { id: 'sess-2' } };
        },
        async prompt() {
          const jsonText = JSON.stringify({
            text: 'Bb5 pressures the knight on c6.',
            arrows: [],
            highlights: ['c6'],
          });
          return {
            data: {
              info: makeAssistantInfo({ sessionID: 'sess-2' }),
              parts: [{ type: 'text', sessionID: 'sess-2', messageID: 'msg-1', id: 'part-1', text: jsonText } as Part],
            },
          };
        },
        async abort() {
          return {};
        },
        async delete() {
          return {};
        },
      },
      event: {
        async subscribe() {
          return {
            stream: (async function* () {
              // no streaming events
            })(),
          };
        },
      },
    };

    const coach = new OpenCodeCoach({
      createInstance: async () => ({ client: fakeClient, server: { url: 'http://127.0.0.1:12345', close: () => {} } }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    const deltas: string[] = [];
    const reply = await coach.ask({ job: 'why', model: 'default', brief: BRIEF }, (d) => deltas.push(d));
    expect(reply.text).toBe('Bb5 pressures the knight on c6.');
    expect(reply.highlights).toEqual(['c6']);
    expect(deltas.join('')).toBe('Bb5 pressures the knight on c6.');
  });

  it('allows OpenCode v1 StructuredOutput tool parts while still rejecting other tools', async () => {
    const structuredToolPart = {
      id: 'part-structured',
      sessionID: 'sess-structured',
      messageID: 'msg-1',
      type: 'tool',
      callID: 'call-1',
      tool: 'StructuredOutput',
    } as unknown as Part;

    const structuredClient: OpenCodeClientLike = {
      session: {
        async create() {
          return { data: { id: 'sess-structured' } };
        },
        async prompt() {
          return {
            data: {
              info: makeAssistantInfo({
                sessionID: 'sess-structured',
                structured: {
                  text: 'Bb5 develops with tempo against the c6 knight.',
                  arrows: [],
                  highlights: ['c6'],
                },
              }),
              parts: [structuredToolPart],
            },
          };
        },
        async abort() {
          return {};
        },
        async delete() {
          return {};
        },
      },
      event: {
        async subscribe() {
          return {
            stream: (async function* () {
              yield {
                type: 'message.part.updated',
                properties: { part: structuredToolPart },
              } as Event;
            })(),
          };
        },
      },
    };

    const structuredCoach = new OpenCodeCoach({
      createInstance: async () => ({
        client: structuredClient,
        server: { url: 'http://127.0.0.1:12345', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    const reply = await structuredCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {});
    expect(reply.text).toBe('Bb5 develops with tempo against the c6 knight.');

    const bashToolPart = { ...structuredToolPart, tool: 'bash' } as unknown as Part;
    const bashClient: OpenCodeClientLike = {
      ...structuredClient,
      session: {
        ...structuredClient.session,
        async prompt() {
          return {
            data: {
              info: makeAssistantInfo({ sessionID: 'sess-structured' }),
              parts: [bashToolPart],
            },
          };
        },
      },
      event: {
        async subscribe() {
          return { stream: (async function* () {})() };
        },
      },
    };

    const bashCoach = new OpenCodeCoach({
      createInstance: async () => ({
        client: bashClient,
        server: { url: 'http://127.0.0.1:12345', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(bashCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow(
      /unexpected tool call \(bash\)/i,
    );
  });

  it('maps ProviderAuthError to CoachUnavailableError and 429 rate-limit errors to CoachLimitError', async () => {
    const authClient: OpenCodeClientLike = {
      session: {
        async create() {
          return { data: { id: 'sess-auth' } };
        },
        async prompt() {
          return {
            data: {
              info: makeAssistantInfo({
                error: { name: 'ProviderAuthError', data: { providerID: 'openai', message: 'Missing API key' } },
              }),
              parts: [],
            },
          };
        },
        async abort() {
          return {};
        },
        async delete() {
          return {};
        },
      },
      event: {
        async subscribe() {
          return { stream: (async function* () {})() };
        },
      },
    };

    let authOk = false;
    const authCoach = new OpenCodeCoach({
      createInstance: async () => ({ client: authClient, server: { url: 'http://127.0.0.1:12345', close: () => {} } }),
      checkAuth: async () =>
        authOk
          ? { ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }
          : { ok: false, code: 'missing-cli', message: 'OpenCode CLI not found.' },
    });

    await expect(authCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toBeInstanceOf(
      CoachUnavailableError,
    );
    const st = await authCoach.status();
    expect(st.state).toBe('unavailable');
    expect(st.provider).toBe('opencode');

    // A repaired local login can be rechecked without a model call.
    authOk = true;
    await authCoach.retry();
    const recovered = await authCoach.status();
    expect(recovered).toEqual({ state: 'ready', provider: 'opencode' });

    const limitClient: OpenCodeClientLike = {
      ...authClient,
      session: {
        ...authClient.session,
        async prompt() {
          return {
            data: {
              info: makeAssistantInfo({
                error: { name: 'APIError', data: { message: '429 rate limit exceeded', isRetryable: true } },
              }),
              parts: [],
            },
          };
        },
      },
    };

    const limitCoach = new OpenCodeCoach({
      createInstance: async () => ({ client: limitClient, server: { url: 'http://127.0.0.1:12345', close: () => {} } }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(limitCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toBeInstanceOf(
      CoachLimitError,
    );
  });

  it('supports OpenCode v2 HTTP+SSE streaming without leaking the JSON fence, parses structured output, and cleans up', async () => {
    let createdDir: string | undefined;
    let deletedSession: string | undefined;

    async function* makeV2Events(): AsyncGenerator<OpenCodeV2Event, void, unknown> {
      yield {
        type: 'session.step.started',
        data: { sessionID: 'ses-v2', model: { providerID: 'opencode', id: 'deepseek-v4.1-flash-free' } },
      };
      yield {
        type: 'session.text.delta',
        data: { sessionID: 'ses-v2', delta: 'Bb5 pressures ' },
      };
      yield {
        type: 'session.text.delta',
        data: {
          sessionID: 'ses-v2',
          delta:
            'c6.\n\n```json\n{"text":"Bb5 pressures c6.","arrows":[{"uci":"f1b5","brush":"green"}],"highlights":["c6"],"note":null}\n```',
        },
      };
      yield {
        type: 'session.text.ended',
        data: {
          sessionID: 'ses-v2',
          text: 'Bb5 pressures c6.\n\n```json\n{"text":"Bb5 pressures c6.","arrows":[{"uci":"f1b5","brush":"green"}],"highlights":["c6"],"note":null}\n```',
        },
      };
      yield {
        type: 'session.usage.updated',
        data: {
          sessionID: 'ses-v2',
          cost: 0,
          tokens: { input: 500, output: 80, cache: { read: 100, write: 0 } },
        },
      };
      yield { type: 'session.execution.succeeded', data: { sessionID: 'ses-v2' } };
    }

    const v2Client: OpenCodeV2ClientLike = {
      async createSession(params) {
        createdDir = params.directory;
        expect(params.model).toEqual({ providerID: 'opencode', id: 'deepseek-v4.1-flash-free' });
        return { id: 'ses-v2', model: { providerID: 'opencode', id: 'deepseek-v4.1-flash-free' } };
      },
      async subscribeEvents() {
        return makeV2Events();
      },
      async prompt() {},
      async interrupt() {},
      async deleteSession(id) {
        deletedSession = id;
      },
    };

    const coach = new OpenCodeCoach({
      createInstance: async () => ({
        apiVersion: 'v2',
        v2Client,
        server: { url: 'http://127.0.0.1:41234', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    const deltas: string[] = [];
    const reply = await coach.ask(
      { job: 'why', model: 'opencode/deepseek-v4.1-flash-free', brief: BRIEF },
      (d) => deltas.push(d),
    );

    expect(deltas.join('')).not.toContain('```');
    expect(deltas.join('').trim()).toBe('Bb5 pressures c6.');
    expect(reply.text).toBe('Bb5 pressures c6.');
    expect(reply.arrows).toEqual([{ uci: 'f1b5', brush: 'green' }]);
    expect(reply.highlights).toEqual(['c6']);
    expect(reply.usage).toMatchObject({
      costUsd: 0,
      inputTokens: 500,
      outputTokens: 80,
      cacheReadTokens: 100,
      models: ['opencode/deepseek-v4.1-flash-free'],
    });
    expect(deletedSession).toBe('ses-v2');
    expect(createdDir).toBeDefined();
    expect(existsSync(createdDir!)).toBe(false);
  });

  it('rejects unexpected tool calls and maps v2 provider.free-limit errors with retryAfterMs', async () => {
    const interrupted: string[] = [];
    const rejectedPerms: string[] = [];

    const toolClient: OpenCodeV2ClientLike = {
      async createSession() {
        return { id: 'ses-tool' };
      },
      async subscribeEvents() {
        return (async function* () {
          yield {
            type: 'session.permission',
            data: { sessionID: 'ses-tool', requestID: 'req-1', action: 'bash' },
          };
        })();
      },
      async prompt() {},
      async interrupt(id) {
        interrupted.push(id);
      },
      async rejectPermission(_sid, reqId) {
        rejectedPerms.push(reqId);
      },
      async deleteSession() {},
    };

    const toolCoach = new OpenCodeCoach({
      createInstance: async () => ({
        apiVersion: 'v2',
        v2Client: toolClient,
        server: { url: 'http://127.0.0.1:41234', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(toolCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow(
      /unexpected tool call \(bash\)/i,
    );
    expect(interrupted).toEqual(['ses-tool']);
    expect(rejectedPerms).toEqual(['req-1']);

    const limitClient: OpenCodeV2ClientLike = {
      ...toolClient,
      async createSession() {
        return { id: 'ses-limit' };
      },
      async subscribeEvents() {
        return (async function* () {
          yield {
            type: 'session.execution.failed',
            data: {
              sessionID: 'ses-limit',
              error: {
                type: 'provider.free-limit',
                status: 429,
                message: 'Free usage limit reached.',
                retryAfterMs: 60_000,
              },
            },
          };
        })();
      },
    };

    const limitCoach = new OpenCodeCoach({
      createInstance: async () => ({
        apiVersion: 'v2',
        v2Client: limitClient,
        server: { url: 'http://127.0.0.1:41234', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    const err = await limitCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CoachLimitError);
    expect((err as CoachLimitError).resetsAt).toBeInstanceOf(Date);
  });

  it('rejects v2 streams that disconnect or error before session.execution.succeeded', async () => {
    const eofClient: OpenCodeV2ClientLike = {
      async createSession() {
        return { id: 'ses-eof' };
      },
      async subscribeEvents() {
        return (async function* () {
          yield { type: 'session.text.delta', data: { sessionID: 'ses-eof', delta: 'Partial explanation ' } };
        })();
      },
      async prompt() {},
      async interrupt() {},
      async deleteSession() {},
    };

    const eofCoach = new OpenCodeCoach({
      createInstance: async () => ({
        apiVersion: 'v2',
        v2Client: eofClient,
        server: { url: 'http://127.0.0.1:41234', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(eofCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow(
      /disconnected before completing/i,
    );

    const dropClient: OpenCodeV2ClientLike = {
      ...eofClient,
      async createSession() {
        return { id: 'ses-drop' };
      },
      async subscribeEvents() {
        return (async function* () {
          yield { type: 'session.text.delta', data: { sessionID: 'ses-drop', delta: 'Partial explanation ' } };
          throw new Error('socket hang up');
        })();
      },
    };

    const dropCoach = new OpenCodeCoach({
      createInstance: async () => ({
        apiVersion: 'v2',
        v2Client: dropClient,
        server: { url: 'http://127.0.0.1:41234', close: () => {} },
      }),
      checkAuth: async () => ({ ok: true, path: '/usr/local/bin/opencode', authSource: 'opencode-cli' }),
    });

    await expect(dropCoach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow(
      /socket hang up/i,
    );
  });

  it('allocates a non-zero ephemeral TCP port for opencode serve so back-to-back servers do not collide on 4096', async () => {
    const port = await pickFreePort('127.0.0.1');
    expect(Number.isInteger(port)).toBe(true);
    expect(port).toBeGreaterThan(0);
    expect(port).toBeLessThanOrEqual(65_535);
  });
});

describe('OpenCode answer boundaries and child process recovery', () => {
  const request = { job: 'why' as const, model: 'default', brief: BRIEF };
  const answer = { text: 'The bishop pressures the knight.', arrows: [], highlights: [] };
  const assistant = makeAssistantInfo({ structured: answer });
  const server = { url: 'local', close() {} };
  const checkAuth = async () => ({ ok: true as const, path: 'opencode', authSource: 'opencode-cli' as const });

  function v1(prompt: OpenCodeClientLike['session']['prompt']): OpenCodeClientLike {
    return {
      session: {
        create: async () => ({ data: { id: 'sess-1' } }),
        prompt, abort: async () => {}, delete: async () => {},
      },
      event: {
        async subscribe() {
          return { stream: (async function* () {
            // A session-wide event feed includes the prompt and reasoning, even if the
            // request ultimately times out or returns no message at all.
            for (const [messageID, partID, delta] of [
              ['user-1', 'p1', 'Brief: synthetic input'],
              ['msg-1', 'p2', 'private reasoning'],
              ['msg-2', 'p3', 'different message'],
            ]) {
              yield { type: 'message.part.delta', properties: { sessionID: 'sess-1', messageID, partID, field: 'text', delta } } as Event;
            }
            yield { type: 'message.part.updated', properties: { part: {
              type: 'text', sessionID: 'sess-1', messageID: 'user-1', id: 'p1', text: 'Brief: synthetic input continued',
            } } } as Event;
          })() };
        },
      },
    };
  }

  it.each(['success', 'auth', 'limit', 'cancel', 'wrong-role', 'empty', 'echo'])('v1 %s exposes no input, thoughts or transient text', async (outcome) => {
    const controller = new AbortController();
    const deltas: string[] = [];
    const fake = v1(async () => {
      await nextTurn();
      if (outcome === 'auth') return { error: { status: 401 } };
      if (outcome === 'limit') return { error: { status: 429 } };
      if (outcome === 'cancel') controller.abort();
      if (outcome === 'empty') return { data: { info: makeAssistantInfo(), parts: [] } };
      if (outcome === 'echo') return { data: { info: makeAssistantInfo({ structured: { ...answer, text: 'Brief: synthetic input' } }), parts: [] } };
      const info = outcome === 'wrong-role' ? { ...assistant, role: 'user' as never } : assistant;
      return { data: { info, parts: [] } };
    });
    const coach = new OpenCodeCoach({ createInstance: async () => ({ client: fake, server }), checkAuth });
    const result = coach.ask({ ...request, signal: controller.signal }, (s) => deltas.push(s));
    if (outcome === 'success') {
      expect(await result).toMatchObject(answer);
      expect(deltas).toEqual([answer.text]);
    } else {
      await expect(result).rejects.toThrow();
      expect(deltas).toEqual([]);
    }
  });

  it('v1 accepts only text belonging to the final assistant message in the correct session', async () => {
    const fake = v1(async () => ({ data: {
      info: makeAssistantInfo(),
      parts: [
        { type: 'text', id: 'p1', messageID: 'user-1', sessionID: 'sess-1', text: 'not an answer' },
        { type: 'text', id: 'p2', messageID: 'msg-1', sessionID: 'sess-2', text: 'another session' },
        { type: 'text', id: 'p3', messageID: 'msg-1', sessionID: 'sess-1', synthetic: true, text: 'generated instruction' },
        { type: 'text', id: 'p4', messageID: 'msg-1', sessionID: 'sess-1', text: answer.text },
      ] as Part[],
    } }));
    const coach = new OpenCodeCoach({ createInstance: async () => ({ client: fake, server }), checkAuth });
    const deltas: string[] = [];
    expect(await coach.ask(request, (s) => deltas.push(s))).toMatchObject(answer);
    expect(deltas).toEqual([answer.text]);
  });

  it.each(['success', 'limit', 'cancel', 'no-final', 'ambiguous'])('v2 %s waits for a completed assistant answer and a successful execution', async (outcome) => {
    const controller = new AbortController();
    const data = { sessionID: 's', role: 'assistant', messageID: 'm', partID: 'p' };
    const v2Client: OpenCodeV2ClientLike = {
      createSession: async () => ({ id: 's' }),
      subscribeEvents: async () => (async function* () {
        yield { type: 'session.step.started', data };
        yield { type: 'session.text.delta', data: { ...data, delta: 'ignore this draft' } };
        yield { type: 'session.text.ended', data: { ...data, sessionID: 'wrong', text: 'unrelated session here' } };
        yield { type: 'session.text.ended', data: { ...data, role: 'user', text: 'Brief: input much longer than the actual reply' } };
        if (outcome !== 'no-final') yield { type: 'session.text.ended', data: { ...data, text: answer.text } };
        if (outcome === 'ambiguous') yield { type: 'session.text.ended', data: { ...data, partID: 'other', text: 'another part' } };
        if (outcome === 'cancel') controller.abort();
        if (outcome === 'limit') yield { type: 'session.execution.failed', data: { ...data, error: { status: 429 } } };
        yield { type: 'session.execution.succeeded', data };
      })(),
      async prompt() {}, async interrupt() {}, async deleteSession() {},
    };
    const coach = new OpenCodeCoach({ createInstance: async () => ({ server, apiVersion: 'v2', v2Client }), checkAuth });
    const deltas: string[] = [];
    const result = coach.ask({ ...request, signal: controller.signal }, (s) => deltas.push(s));
    if (outcome === 'success') {
      expect(await result).toMatchObject(answer);
      expect(deltas).toEqual([answer.text]);
    } else {
      await expect(result).rejects.toThrow();
      expect(deltas).toEqual([]);
    }
  });

  it.each([false, true])('invalidates a child on exit, notifies devices and allows a local restart without replay (during ask %s)', async (duringAsk) => {
    const processes: AbortController[] = [];
    const prompts = vi.fn();
    const coach = new OpenCodeCoach({
      checkAuth,
      createInstance: async () => {
        const child = new AbortController();
        processes.push(child);
        return {
          server: { ...server, exited: child.signal },
          client: v1(async () => {
            prompts();
            if (duringAsk && processes.length === 1) child.abort();
            return { data: { info: assistant, parts: [] } };
          }),
        };
      },
    });
    const observed: string[] = [];
    coach.watch(() => { void coach.status().then((status) => observed.push(status.state)); });
    const deltas: string[] = [];
    const first = coach.ask(request, (s) => deltas.push(s));
    if (duringAsk) {
      await expect(first).rejects.toBeInstanceOf(CoachUnavailableError);
      expect(deltas).toEqual([]);
    } else {
      expect(await first).toMatchObject(answer);
      processes[0]!.abort();
    }
    expect(await coach.status()).toMatchObject({ provider: 'opencode', state: 'unavailable', retryable: true });
    expect(observed).toContain('unavailable');
    await Promise.all([coach.retry(), coach.retry()]);
    expect(processes).toHaveLength(2);
    expect(prompts).toHaveBeenCalledTimes(1);
    expect(await coach.status()).toMatchObject({ state: 'ready' });
    expect(await coach.ask(request, () => {})).toMatchObject(answer);
    expect(prompts).toHaveBeenCalledTimes(2);
    await coach.close();
  });
});

// A program that serves as OpenCode does; `asks` is whether it knows of the password.
describe.skipIf(process.platform === 'win32')('the server OpenCode starts', () => {
  const withProgram = async (asks: boolean, use: (path: string) => Promise<void>) => {
    const dir = mkdtempSync(join(tmpdir(), 'opencode-test-'));
    const path = join(dir, 'opencode');
    writeFileSync(path, `#!${process.execPath}
const port = Number(process.argv.find((a) => a.startsWith('--port=')).slice(7));
const wanted = 'Basic ' + Buffer.from(process.env.OPENCODE_SERVER_USERNAME + ':' + process.env.OPENCODE_SERVER_PASSWORD).toString('base64');
require('node:http').createServer((req, res) => {
  res.writeHead(${asks} && req.headers.authorization !== wanted ? 401 : 200, { 'content-type': 'application/json' }).end('{"id":"ses_1"}');
}).listen(port, '127.0.0.1', () => console.log('opencode server listening on http://127.0.0.1:' + port));
`, { mode: 0o755 });
    try {
      await use(path);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('takes orders from the Coach and from nobody else on this computer', () => withProgram(true, async (path) => {
    const started = await startOpenCodeServer(path);
    try {
      expect((await fetch(`${started.server.url}/session`, { method: 'POST' })).status).toBe(401);
      if (started.apiVersion === 'v2') throw new Error('expected v1');
      expect((await started.client.session.create({})).data?.id).toBe('ses_1');
    } finally {
      await started.server.close();
    }
  }));

  it('isn’t used when it lets anybody in, and the Player is told to update', () => withProgram(false, async (path) => {
    const coach = new OpenCodeCoach({ opencodePath: path, checkAuth: async () => ({ ok: true, path, authSource: 'opencode-cli' }), listModels: async () => [] });
    await expect(coach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow('Update OpenCode');
    expect(await coach.status()).toMatchObject({ state: 'unavailable', reason: expect.stringContaining('Update OpenCode') });
    await coach.retry();
    expect(await coach.status()).toMatchObject({ state: 'unavailable', reason: expect.stringContaining('Update OpenCode') });
  }));
});
