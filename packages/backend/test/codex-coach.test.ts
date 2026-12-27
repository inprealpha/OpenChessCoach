import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { CodexCoach, CODEX_ISOLATED_CONFIG, type CodexClientLike, type CodexThreadLike } from '../src/coach/codex.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError, type CoachCall } from '../src/coach/port.ts';
import { checkCodex, CODEX_LOGIN_FIX, findCodex } from '../src/codex-check.ts';

const BRIEF: Brief = {
  job: 'why',
  level: 'casual',
  sideToMove: 'white',
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  recentMoves: '1. e4 e5 2. Nf3 Nc6',
  candidates: [],
};

type ClientOptions = { config?: unknown; configOverrides?: string[]; env?: Record<string, string> };

function mockCodex(
  events: Array<Record<string, unknown>> | ((client: ClientOptions) => AsyncIterable<Record<string, unknown>>),
  capture?: {
    clientOptions?: Record<string, unknown>;
    threadOptions?: Record<string, unknown>;
    turnOptions?: Record<string, unknown>;
    prompt?: unknown;
  },
): (opts?: Record<string, unknown>) => CodexClientLike {
  return (opts) => {
    if (capture) capture.clientOptions = opts;
    return {
      startThread(threadOptions) {
        if (capture) capture.threadOptions = threadOptions as Record<string, unknown>;
        const thread: CodexThreadLike = {
          async runStreamed(input, turnOptions) {
            if (capture) {
              capture.prompt = input;
              capture.turnOptions = turnOptions as Record<string, unknown>;
            }
            async function* stream() {
              yield* typeof events === 'function' ? events(opts as ClientOptions) : events;
            }
            return { events: stream() as AsyncGenerator<never> };
          },
        };
        return thread;
      },
    };
  };
}

describe('CodexCoach', () => {
  it('streams deduplicated text deltas, parses structured JSON, enforces safe sandbox options, and maps usage', async () => {
    const capture: {
      clientOptions?: Record<string, unknown>;
      threadOptions?: Record<string, unknown>;
      turnOptions?: Record<string, unknown>;
      prompt?: unknown;
    } = {};
    const finalJson = JSON.stringify({
      text: 'Bb5 develops cleanly and pressures c6.',
      arrows: [{ uci: 'f1b5', brush: 'green' }],
      highlights: ['c6'],
    });

    const coach = new CodexCoach({
      listServers: async () => [],
      createClient: mockCodex(
        [
          { type: 'item.updated', item: { type: 'agent_message', text: '{"text":"Bb5 develops' } },
          { type: 'item.updated', item: { type: 'agent_message', text: '{"text":"Bb5 develops cleanly' } },
          { type: 'item.completed', item: { type: 'agent_message', text: finalJson } },
          {
            type: 'turn.completed',
            usage: { input_tokens: 120, output_tokens: 45, cached_input_tokens: 30, cache_write_input_tokens: 10 },
          },
        ],
        capture,
      ),
      checkAuth: async () => ({ ok: true, path: '/usr/bin/codex', authSource: 'codex-auth' }),
    });

    const deltas: string[] = [];
    const reply = await coach.ask({ job: 'why', model: 'gpt-5.4-mini', brief: BRIEF }, (d) => deltas.push(d));

    expect(coach.name).toBe('codex');
    expect(coach.provider).toBe('codex');
    expect(deltas.join('')).toBe('Bb5 develops cleanly and pressures c6.');
    expect(reply.text).toBe('Bb5 develops cleanly and pressures c6.');
    expect(reply.arrows).toEqual([{ uci: 'f1b5', brush: 'green' }]);
    expect(reply.highlights).toEqual(['c6']);
    expect(reply.usage).toMatchObject({
      inputTokens: 120,
      outputTokens: 45,
      cacheReadTokens: 30,
      cacheWriteTokens: 10,
      turns: 1,
      models: ['gpt-5.4-mini'],
    });

    // Safe isolated client & read-only sandbox options
    expect(capture.clientOptions).toMatchObject({ config: CODEX_ISOLATED_CONFIG });
    expect(capture.threadOptions).toMatchObject({
      model: 'gpt-5.4-mini',
      sandboxMode: 'read-only',
      skipGitRepoCheck: true,
      networkAccessEnabled: false,
      webSearchMode: 'disabled',
      approvalPolicy: 'never',
    });
    expect(capture.turnOptions?.outputSchema).toBeDefined();
  });

  it('rejects unexpected local tool execution items from Codex', async () => {
    const coach = new CodexCoach({
      listServers: async () => [],
      createClient: mockCodex([
        { type: 'item.started', item: { id: '1', type: 'command_execution', command: 'cat /etc/passwd', aggregated_output: '', status: 'in_progress' } },
      ]),
      checkAuth: async () => ({ ok: true, path: '/usr/bin/codex', authSource: 'codex-auth' }),
    });

    await expect(coach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow(
      /unexpected local tool call/i,
    );
  });

  it('omits model option when model is default and forwards abort signal', async () => {
    const capture: { threadOptions?: Record<string, unknown>; turnOptions?: Record<string, unknown> } = {};
    const ac = new AbortController();
    const coach = new CodexCoach({
      listServers: async () => [],
      createClient: mockCodex(
        [{ type: 'item.completed', item: { type: 'agent_message', text: '{"text":"Solid move."}' } }],
        capture,
      ),
      checkAuth: async () => ({ ok: true, path: '/usr/bin/codex', authSource: 'env' }),
    });

    const reply = await coach.ask({ job: 'why', model: 'default', brief: BRIEF, signal: ac.signal }, () => {});
    expect(reply.text).toBe('Solid move.');
    expect(capture.threadOptions?.model).toBeUndefined();
    ac.abort();
    expect((capture.turnOptions?.signal as AbortSignal).aborted).toBe(true);
  });

  it('maps auth failures to CoachUnavailableError and updates status()', async () => {
    const coach = new CodexCoach({
      listServers: async () => [],
      createClient: mockCodex([{ type: 'turn.failed', error: { message: '401 Unauthorized: token expired' } }]),
      checkAuth: async () => ({ ok: false, code: 'not-logged-in', message: CODEX_LOGIN_FIX }),
    });

    await expect(coach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toBeInstanceOf(CoachUnavailableError);
    const st = await coach.status();
    expect(st.state).toBe('unavailable');
    expect(st.provider).toBe('codex');
    expect(st.reason).toContain('codex login');
  });

  it('maps rate-limit errors to CoachLimitError', async () => {
    const coach = new CodexCoach({
      listServers: async () => [],
      createClient: mockCodex([{ type: 'turn.failed', error: { message: 'Rate limit exceeded (429)' } }]),
      checkAuth: async () => ({ ok: true, path: '/usr/bin/codex', authSource: 'codex-auth' }),
    });

    await expect(coach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toBeInstanceOf(CoachLimitError);
  });
});

describe("CodexCoach's tools", () => {
  const answer = { type: 'item.completed', item: { type: 'agent_message', text: '{"text":"Solid move."}' } };
  const started = (server: string) => ({ type: 'item.started', item: { type: 'mcp_tool_call', server, tool: 'ask_engine' } });
  const engine = (): CoachCall['engine'] => ({ maxQuestions: 2, questionsLeft: 2, maxCalls: 3, exhausted: false, ask: async (q) => ({ text: `Looked at ${q.move}.`, refused: false }) });
  const coachWith = (events: Parameters<typeof mockCodex>[0], servers: string[] = []) =>
    new CodexCoach({ listServers: async () => servers, createClient: mockCodex(events), checkAuth: async () => ({ ok: true, path: '/usr/bin/codex', authSource: 'env' }) });
  const call = (more: Partial<CoachCall> = {}): CoachCall => ({ job: 'why', model: 'default', brief: BRIEF, engine: engine()!, ...more });

  it('are served to Codex while it answers, and gone afterwards', async () => {
    let ask: (() => Promise<Response>) | undefined;
    const coach = coachWith(async function* ({ configOverrides, env }) {
      const [setting] = configOverrides!;
      const [, url, variable] = /url="([^"]+)",bearer_token_env_var="([^"]+)"/.exec(setting!)!;
      const token = env![variable!]!;
      expect(setting).not.toContain(token);
      ask = () => fetch(url!, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ id: 1, method: 'tools/call', params: { name: 'ask_engine', arguments: { move: 'Bb5' } } }) });
      expect(await (await ask()).json()).toMatchObject({ result: { content: [{ text: 'Looked at Bb5.' }] } });
      yield { type: 'item.completed', item: { type: 'agent_message', text: 'Let me look.' } };
      yield started('openchesscoach_call');
      yield answer;
    });
    const shown: string[] = [];
    expect((await coach.ask(call(), (d) => shown.push(d))).text).toBe('Solid move.');
    expect(shown).toEqual(['Solid move.']);
    await expect(ask!()).rejects.toThrow();
  });

  it("leave none of the owner's own servers on", async () => {
    let setting = '';
    const coach = coachWith(async function* ({ configOverrides }) { setting = configOverrides![0]!; yield answer; }, ['mail', 'my.files']);
    await coach.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {});
    expect(setting).toBe('mcp_servers={"mail"={enabled=false},"my.files"={enabled=false}}');
    await expect(coachWith([started('mail'), answer]).ask(call(), () => {})).rejects.toThrow(/unexpected local tool call/);
  });

  it('end the answer of a Coach that only goes on asking, and of one that is late', async () => {
    await expect(coachWith(Array.from({ length: 4 }, () => started('openchesscoach_call'))).ask(call(), () => {})).rejects.toThrow(/kept calling tools/);
    const late = coachWith(async function* () { await new Promise((_, reject) => { setTimeout(() => reject(new Error('aborted')), 60); }); yield answer; });
    await expect(late.ask(call({ deadlineMs: 20 }), () => {})).rejects.toBeInstanceOf(CoachDeadlineError);
  });

  it('need a Codex that knows the settings which shut the rest off', async () => {
    const old = coachWith([{ type: 'error', message: 'Codex Exec exited with code 1: Error loading config.toml: data did not match any variant' }]);
    await expect(old.ask(call(), () => {})).rejects.toThrow(/0\.150 or newer/);
  });
});

describe('findCodex', () => {
  const dirs = [mkdtempSync(join(tmpdir(), 'codex a-')), mkdtempSync(join(tmpdir(), 'codex b-'))] as const;
  const file = (path: string, text = '') => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    return path;
  };

  it('takes the first codex in the folders it is given', () => {
    expect(findCodex(dirs, 'linux')).toBeUndefined();
    const second = file(join(dirs[1], 'codex'));
    expect(findCodex(dirs, 'linux')).toBe(second);
    const first = file(join(dirs[0], 'codex'));
    expect(findCodex(dirs, 'linux')).toBe(first);
  });

  it("follows npm's codex on Windows to the program behind it, which Node can start", () => {
    file(join(dirs[0], 'codex.cmd'));
    expect(findCodex(dirs, 'win32')).toBeUndefined();
    const pkg = join(dirs[0], 'node_modules', '@openai', 'codex');
    const [name, triple] = process.arch === 'arm64' ? ['codex-win32-arm64', 'aarch64-pc-windows-msvc'] : ['codex-win32-x64', 'x86_64-pc-windows-msvc'];
    file(join(pkg, 'package.json'), '{}');
    file(join(pkg, 'node_modules', '@openai', name, 'package.json'), '{}');
    const exe = file(join(pkg, 'node_modules', '@openai', name, 'vendor', triple, 'bin', 'codex.exe'));
    expect(realpathSync(findCodex(dirs, 'win32') ?? '')).toBe(realpathSync(exe));
  });
});

describe('checkCodex', () => {
  it('says how to install Codex when it is missing, even with a key', async () => {
    const res = await checkCodex({ findCli: () => undefined, env: { OPENAI_API_KEY: 'sk-test' } });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('missing-cli');
      expect(res.message).toContain('codex login');
    }
  });

  it('reports ok with env authSource when OPENAI_API_KEY is set', async () => {
    const res = await checkCodex({ findCli: () => '/usr/bin/codex', env: { OPENAI_API_KEY: 'sk-test' } });
    expect(res).toEqual({ ok: true, path: '/usr/bin/codex', authSource: 'env' });
  });

  it('reports ok with codex-auth when auth.json has a valid access token', async () => {
    const res = await checkCodex({
      findCli: () => '/usr/bin/codex',
      env: {},
      fileExists: () => true,
      readFile: () => JSON.stringify({ tokens: { access_token: 'tok-123' } }),
    });
    expect(res).toEqual({ ok: true, path: '/usr/bin/codex', authSource: 'codex-auth' });
  });

  it('reports not-logged-in when no env key and no auth.json exists', async () => {
    const res = await checkCodex({
      findCli: () => '/usr/bin/codex',
      env: {},
      fileExists: () => false,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('not-logged-in');
      expect(res.message).toContain('codex login');
    }
  });
});
