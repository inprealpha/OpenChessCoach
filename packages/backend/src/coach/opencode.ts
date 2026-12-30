// OpenCode Coach: talks to the local OpenCode CLI, supporting both OpenCode v1 (`@opencode-ai/sdk/v2`
// routes) and OpenCode v2 (`/api/*` HTTP + SSE with server password), reusing local provider logins
// (`opencode auth login`) or OpenCode's built-in free Zen models.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import {
  createOpencodeClient,
  type AssistantMessage,
  type Config,
  type Event,
  type McpRemoteConfig,
  type OutputFormat,
  type Part,
  type PermissionRuleset,
  type ServerOptions,
} from '@opencode-ai/sdk/v2';
import type { CoachRawReply, CoachUsage } from '@chess-coach/shared/coach/types';
import type { CoachModels, CoachStatus } from '@chess-coach/shared/protocol';
import {
  OPENCODE_LOGIN_FIX,
  checkOpenCode,
  listOpenCodeModels,
  isOpenCodeAuthError,
  isOpenCodeLimitError,
  type OpenCodeCheckResult,
} from '../opencode-check.ts';
import { coachFolder } from '../paths.ts';
import { containsInternalText, parseTextAndStructuredReply, toRawReply } from './parse.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError, type CoachCall, type CoachPort } from './port.ts';
import { SimilarModels, similarModels } from './similar-models.ts';
import { fencedReply, replySchema, systemPromptFor, userPrompt } from './prompts.ts';
import { pastTheProxy, serveTools, TOOL_SERVER, type ToolServer } from './tool-server.ts';
import { coachTools, mostCalls } from './tools.ts';

/** Built-in OpenCode tools disabled on v1 sessions so the Coach remains strictly text-only. */
export const OPENCODE_DISABLED_TOOLS: Record<string, boolean> = {
  bash: false,
  read: false,
  edit: false,
  write: false,
  glob: false,
  grep: false,
  webfetch: false,
  websearch: false,
  task: false,
  todowrite: false,
  todoread: false,
  skill: false,
  question: false,
  list: false,
  lsp: false,
  patch: false,
};

/**
 * OpenCode config overrides that keep the Coach strictly text-only: no shell, file, web,
 * plugin, LSP, formatter, snapshot, or MCP access.
 */
export const OPENCODE_ISOLATED_CONFIG: Config = {
  permission: 'deny',
  tools: OPENCODE_DISABLED_TOOLS,
  mcp: {},
  plugin: [],
  share: 'disabled',
  autoupdate: false,
  snapshot: false,
  lsp: false,
  formatter: false,
};

/**
 * Per-session permission rule for v1 sessions: gate every tool call behind `permission.asked`
 * instead of `action: 'deny'`. OpenCode v1.19.6 Zen free models reject requests whose tool list
 * is stripped by `permission: 'deny'` or `tools: OPENCODE_DISABLED_TOOLS` with an infinite
 * `free_tier_limit` retry loop; `action: 'ask'` keeps tool schemas on the wire while our SSE
 * handler immediately rejects any `permission.asked` event and aborts the session before any
 * tool can execute.
 */
const ASK_ALL_PERMISSIONS: PermissionRuleset = [{ permission: '*', pattern: '*', action: 'ask' }];
/** How OpenCode names the app's own tools, the only ones that may run. The last rule that fits wins. */
const OURS = `${TOOL_SERVER}_`;
const ASK_ALL_BUT_OURS: PermissionRuleset = [...ASK_ALL_PERMISSIONS, { permission: `${OURS}*`, pattern: '*', action: 'allow' }];

/**
 * Server-level config passed via `OPENCODE_CONFIG_CONTENT` when spawning `opencode serve`.
 * Intentionally omits global `permission: "deny"` because OpenCode v2 Zen free models reject
 * requests with global deny-all; tool execution is instead blocked per-session and on SSE events.
 */
const OPENCODE_SERVER_CONFIG: Record<string, unknown> = {
  mcp: {},
  share: 'disabled',
  autoupdate: false,
  snapshot: false,
  lsp: false,
  formatter: false,
};

/** Minimal OpenCode v1 client interface used by `OpenCodeCoach`, so tests can inject a deterministic double. */
export interface OpenCodeClientLike {
  session: {
    create(params: {
      directory?: string;
      title?: string;
      permission?: PermissionRuleset;
    }): Promise<{ data?: { id: string }; error?: unknown }>;
    prompt(
      params: {
        sessionID: string;
        directory?: string;
        model?: { providerID: string; modelID: string };
        variant?: string;
        tools?: Record<string, boolean>;
        format?: OutputFormat;
        system?: string;
        parts?: Array<{ type: 'text'; text: string }>;
      },
      options?: { signal?: AbortSignal },
    ): Promise<{ data?: { info: AssistantMessage; parts: Array<Part> }; error?: unknown }>;
    abort(params: { sessionID: string; directory?: string }): Promise<unknown>;
    delete(params: { sessionID: string; directory?: string }): Promise<unknown>;
  };
  mcp?: {
    add(params: { directory?: string; name?: string; config?: McpRemoteConfig }): Promise<{ data?: unknown; error?: unknown }>;
    disconnect(params: { name: string; directory?: string }): Promise<unknown>;
  };
  permission?: {
    reply(params: {
      requestID: string;
      directory?: string;
      reply: 'once' | 'always' | 'reject';
      message?: string;
    }): Promise<unknown>;
  };
  event: {
    subscribe(
      params?: { directory?: string },
      options?: { signal?: AbortSignal },
    ): Promise<{ stream: AsyncGenerator<Event, unknown, unknown> | AsyncIterable<Event> }>;
  };
}

/** Minimal OpenCode v2 HTTP+SSE event emitted by `GET /api/event`. */
export interface OpenCodeV2Event {
  type: string;
  data?: Record<string, unknown>;
}

/** Minimal OpenCode v2 client interface (`/api/*`), so tests can inject a deterministic double. */
export interface OpenCodeV2ClientLike {
  createSession(params: {
    title: string;
    directory: string;
    model?: { providerID: string; id: string; variant?: string };
  }): Promise<{ id: string; model?: { providerID: string; id: string } }>;
  subscribeEvents(signal: AbortSignal): Promise<AsyncIterable<OpenCodeV2Event>>;
  prompt(sessionID: string, text: string, signal: AbortSignal): Promise<void>;
  interrupt(sessionID: string): Promise<void>;
  rejectPermission?(sessionID: string, requestID: string): Promise<void>;
  deleteSession(sessionID: string): Promise<void>;
}

interface LocalServer {
  url: string;
  close(): void | Promise<void>;
  /** Fires on child exit even after startup has already succeeded. */
  exited?: AbortSignal;
}

export type OpenCodeInstanceLike =
  | {
      apiVersion?: 'v1';
      client: OpenCodeClientLike;
      server: LocalServer;
    }
  | {
      apiVersion: 'v2';
      v2Client: OpenCodeV2ClientLike;
      server: LocalServer;
    };

export interface OpenCodeCoachOptions {
  /** Override the `opencode` binary path when found outside PATH. */
  opencodePath?: string;
  /** Injected OpenCode instance factory for deterministic tests. */
  createInstance?: (options?: ServerOptions) => Promise<OpenCodeInstanceLike>;
  /** Injected list of models for deterministic tests. */
  listModels?: typeof listOpenCodeModels;
  /** Injected local availability check for deterministic tests. */
  checkAuth?: () => Promise<OpenCodeCheckResult>;
}

/**
 * Parses a Settings model string for OpenCode:
 * - `''` or `'default'` -> omit model (uses OpenCode's configured default / free model)
 * - `'provider/model'` -> `{ providerID, modelID }`
 * - `'model'` -> `{ providerID: 'opencode', modelID }` (OpenCode's built-in Zen provider)
 */
export function parseOpenCodeModel(model: string): { providerID: string; modelID: string } | undefined {
  const trimmed = model.trim();
  if (!trimmed || trimmed === 'default') return undefined;
  const slash = trimmed.indexOf('/');
  if (slash > 0 && slash < trimmed.length - 1) {
    return {
      providerID: trimmed.slice(0, slash),
      modelID: trimmed.slice(slash + 1),
    };
  }
  return { providerID: 'opencode', modelID: trimmed };
}

/** Parses `opencode serve` startup stdout for either v1 (`opencode server listening on ...`) or v2 (`server listening on ...` + `server password ...`). */
export function parseOpenCodeServerBanner(output: string): {
  apiVersion: 'v1' | 'v2';
  url: string;
  password?: string;
} | undefined {
  let url: string | undefined;
  let apiVersion: 'v1' | 'v2' | undefined;
  let password: string | undefined;
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    const v1 = line.match(/^opencode server listening on\s+(https?:\/\/\S+)/);
    if (v1) {
      apiVersion = 'v1';
      url = v1[1];
      continue;
    }
    const v2 = line.match(/^server listening on\s+(https?:\/\/\S+)/);
    if (v2) {
      apiVersion = 'v2';
      url = v2[1];
      continue;
    }
    const pw = line.match(/^server password\s+(\S+)/);
    if (pw) {
      password = pw[1];
    }
  }
  if (!url || !apiVersion) return undefined;
  if (apiVersion === 'v2' && !password) return undefined;
  return { apiVersion, url, ...(password ? { password } : {}) };
}

interface ParsedOpenCodeError {
  name?: string;
  statusCode?: number;
  retryAfterMs?: number;
  message: string;
}

function formatOpenCodeError(err: unknown): ParsedOpenCodeError {
  if (!err) return { message: 'OpenCode returned an unknown error.' };
  if (err instanceof Error) return { name: err.name, message: err.message };
  if (typeof err === 'string') return { message: err };
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const name =
      (typeof obj.name === 'string' && obj.name) ||
      (typeof obj.type === 'string' && obj.type) ||
      undefined;
    const data = (obj.data && typeof obj.data === 'object' ? obj.data : undefined) as Record<string, unknown> | undefined;
    const statusCode =
      typeof data?.statusCode === 'number'
        ? data.statusCode
        : typeof obj.status === 'number'
          ? obj.status
          : typeof obj.statusCode === 'number'
            ? obj.statusCode
            : undefined;
    const retryAfterMs =
      typeof obj.retryAfterMs === 'number'
        ? obj.retryAfterMs
        : typeof data?.retryAfterMs === 'number'
          ? data.retryAfterMs
          : undefined;
    const msg =
      (typeof data?.message === 'string' && data.message) ||
      (typeof obj.message === 'string' && obj.message) ||
      JSON.stringify(err);
    return {
      ...(name ? { name } : {}),
      ...(statusCode !== undefined ? { statusCode } : {}),
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      message: msg,
    };
  }
  return { message: String(err) };
}

async function readJsonError(res: Response): Promise<ParsedOpenCodeError> {
  const text = await res.text().catch(() => '');
  if (text) {
    try {
      const parsed = JSON.parse(text) as unknown;
      const formatted = formatOpenCodeError(parsed);
      return { ...formatted, statusCode: formatted.statusCode ?? res.status };
    } catch {
      return { statusCode: res.status, message: text };
    }
  }
  return { statusCode: res.status, message: `OpenCode server returned HTTP ${res.status}.` };
}

function createOpenCodeV2Client(baseUrl: string, password: string): OpenCodeV2ClientLike {
  const authHeader = basicAuth(password);
  const jsonHeaders = {
    Authorization: authHeader,
    'Content-Type': 'application/json',
  };

  return {
    async createSession(params) {
      const res = await fetch(`${baseUrl}/api/session`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({
          title: params.title,
          location: { directory: params.directory },
          permissions: [{ action: '*', resource: '*', effect: 'ask' }],
          ...(params.model ? { model: params.model } : {}),
        }),
      });
      if (!res.ok) throw await readJsonError(res);
      const body = (await res.json()) as { data?: { id?: string; model?: { providerID: string; id: string } } };
      if (!body.data?.id) throw new Error('OpenCode did not return a session ID.');
      return { id: body.data.id, ...(body.data.model ? { model: body.data.model } : {}) };
    },

    async subscribeEvents(signal) {
      const res = await fetch(`${baseUrl}/api/event`, {
        headers: { Authorization: authHeader, Accept: 'text/event-stream' },
        signal,
      });
      if (!res.ok || !res.body) throw await readJsonError(res);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const onAbort = () => {
        void reader.cancel().catch(() => {});
      };
      signal.addEventListener('abort', onAbort, { once: true });

      async function* stream(): AsyncGenerator<OpenCodeV2Event, void, unknown> {
        let buffer = '';
        try {
          while (!signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() ?? '';
            for (const frame of frames) {
              const dataText = frame
                .split(/\r?\n/)
                .filter((l) => l.startsWith('data:'))
                .map((l) => l.slice(5).trim())
                .join('\n');
              if (!dataText) continue;
              try {
                const parsed = JSON.parse(dataText) as OpenCodeV2Event;
                if (parsed && typeof parsed.type === 'string') yield parsed;
              } catch {
                // Ignore non-JSON SSE comments/heartbeats.
              }
            }
          }
        } finally {
          signal.removeEventListener('abort', onAbort);
          void reader.cancel().catch(() => {});
        }
      }
      return stream();
    },

    async prompt(sessionID, text, signal) {
      const res = await fetch(`${baseUrl}/api/session/${encodeURIComponent(sessionID)}/prompt`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ text }),
        signal,
      });
      if (!res.ok) throw await readJsonError(res);
    },

    async interrupt(sessionID) {
      await fetch(`${baseUrl}/api/session/${encodeURIComponent(sessionID)}/interrupt`, {
        method: 'POST',
        headers: jsonHeaders,
      }).catch(() => {});
    },

    async rejectPermission(sessionID, requestID) {
      await fetch(
        `${baseUrl}/api/session/${encodeURIComponent(sessionID)}/permission/${encodeURIComponent(requestID)}/reply`,
        {
          method: 'POST',
          headers: jsonHeaders,
          body: JSON.stringify({ reply: 'reject' }),
        },
      ).catch(() => {});
    },

    async deleteSession(sessionID) {
      await fetch(`${baseUrl}/api/session/${encodeURIComponent(sessionID)}`, {
        method: 'DELETE',
        headers: { Authorization: authHeader },
      }).catch(() => {});
    },
  };
}

/** Allocates an ephemeral TCP port because `opencode serve --port=0` falls back to port 4096. */
export function pickFreePort(hostname = '127.0.0.1'): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, hostname, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => {
        if (err) reject(err);
        else if (port > 0) resolve(port);
        else reject(new Error('Could not allocate an ephemeral port for OpenCode server.'));
      });
    });
  });
}

const basicAuth = (password: string): string => `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`;

/** Whether the server lets in somebody without its password, as versions do that don't know of one. */
async function answersStrangers(url: string): Promise<boolean> {
  const res = await fetch(`${url}/session`, { signal: AbortSignal.timeout(10_000) });
  await res.body?.cancel();
  return res.status !== 401;
}

/** OpenCode's server can run commands, so it starts with a password and isn't used without one. */
export async function startOpenCodeServer(
  opencodePath: string | undefined,
  options: ServerOptions = {},
): Promise<OpenCodeInstanceLike> {
  const hostname = options.hostname ?? '127.0.0.1';
  const port = options.port && options.port > 0 ? options.port : await pickFreePort(hostname);
  const timeoutMs = options.timeout ?? 15_000;
  const bin = opencodePath || 'opencode';
  const password = randomBytes(32).toString('base64url');
  // npm can launch a wrapper whose child owns the server and inherits both pipes.
  const ownGroup = process.platform !== 'win32';

  const proc = spawn(bin, ['serve', `--hostname=${hostname}`, `--port=${port}`], {
    windowsHide: true,
    cwd: coachFolder(),
    detached: ownGroup,
    env: {
      ...pastTheProxy(),
      OPENCODE_CONFIG_CONTENT: JSON.stringify(OPENCODE_SERVER_CONFIG),
      // Else a config, a plugin or an AGENTS.md in the Player's home folder joins the Coach's call.
      OPENCODE_DISABLE_PROJECT_CONFIG: '1',
      OPENCODE_SERVER_USERNAME: 'opencode',
      OPENCODE_SERVER_PASSWORD: password,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const ended = new AbortController();
  proc.once('exit', () => ended.abort());
  proc.once('error', () => ended.abort());

  const close = () => new Promise<void>((resolve) => {
    const pid = proc.pid;
    if (!pid || ended.signal.aborted) return resolve();
    const stop = (signal: NodeJS.Signals) => {
      try {
        if (ownGroup) process.kill(-pid, signal);
        else proc.kill(signal);
      } catch {
        // The child may already have exited.
      }
    };
    // A cancelled generation can leave OpenCode ignoring SIGTERM. Wait for close,
    // including inherited pipes, then bound shutdown to this app's own process group.
    const timer = setTimeout(() => {
      stop('SIGKILL');
      proc.stdout.destroy();
      proc.stderr.destroy();
      proc.unref();
      resolve();
    }, 1_500);
    proc.once('close', () => { clearTimeout(timer); resolve(); });
    stop('SIGTERM');
  });

  const banner = await new Promise<{ apiVersion: 'v1' | 'v2'; url: string; password?: string }>((resolve, reject) => {
    let output = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void close().then(() => reject(new Error(`Timeout waiting for OpenCode server to start after ${timeoutMs}ms`)));
    }, timeoutMs);

    const check = () => {
      if (settled) return;
      const parsed = parseOpenCodeServerBanner(output);
      if (parsed) {
        settled = true;
        clearTimeout(timer);
        resolve(parsed);
      }
    };

    proc.stdout?.on('data', (chunk: Buffer) => {
      if (settled) return;
      output += chunk.toString('utf8');
      check();
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      if (settled) return;
      output += chunk.toString('utf8');
      check();
    });
    proc.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`OpenCode server exited with code ${code ?? 'unknown'}.`));
    });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
  });

  if (banner.apiVersion === 'v2' && banner.password) {
    return {
      apiVersion: 'v2',
      v2Client: createOpenCodeV2Client(banner.url, banner.password),
      server: { url: banner.url, close, exited: ended.signal },
    };
  }

  try {
    if (await answersStrangers(banner.url)) throw new CoachUnavailableError(TOO_OLD);
  } catch (err) {
    await close();
    throw err;
  }
  const client = createOpencodeClient({ baseUrl: banner.url, headers: { Authorization: basicAuth(password) } }) as unknown as OpenCodeClientLike;
  return {
    apiVersion: 'v1',
    client,
    server: { url: banner.url, close, exited: ended.signal },
  };
}

/** How OpenCode v2 takes a tool hasn't been tried, so there the Coach answers without. */
const withoutTools = ({ engine: _, games: __, board: ___, ...call }: CoachCall): CoachCall => call;

const TOO_OLD = 'This OpenCode is too old for the Coach: its local server has no password. Update OpenCode, then choose Check again.';
const STOPPED = 'OpenCode stopped on the desktop. Choose Check again to restart it, then ask your question again.';

export class OpenCodeCoach implements CoachPort {
  readonly name = 'opencode' as const;
  readonly provider = 'opencode' as const;

  private readonly opencodePath: string | undefined;
  private readonly createInstance: (options?: ServerOptions) => Promise<OpenCodeInstanceLike>;
  private readonly checkAuth: () => Promise<OpenCodeCheckResult>;
  private readonly similar: SimilarModels;
  private instancePromise: Promise<OpenCodeInstanceLike> | undefined;
  private instance: OpenCodeInstanceLike | undefined;
  private unavailableReason: string | undefined;
  private stoppedReason: string | undefined;
  private listener?: () => void;

  constructor(options: OpenCodeCoachOptions = {}) {
    this.opencodePath = options.opencodePath;
    this.createInstance =
      options.createInstance ?? ((opts) => startOpenCodeServer(this.opencodePath, opts));
    this.checkAuth = options.checkAuth ?? (() => checkOpenCode());
    this.similar = new SimilarModels(async () => similarModels(await (options.listModels ?? listOpenCodeModels)(this.opencodePath)));
  }

  watch(listener: () => void): void {
    this.listener = listener;
  }

  private dropped(inst: OpenCodeInstanceLike): void {
    if (this.instance !== inst) return;
    this.instance = undefined;
    this.instancePromise = undefined;
    this.stoppedReason = STOPPED;
    this.listener?.();
  }

  /** Concurrent checks share the same bounded local restart. Never replay a prompt. */
  async retry(): Promise<void> {
    this.unavailableReason = undefined;
    if (!this.stoppedReason) return;
    try {
      await this.getInstance();
    } catch (err) {
      this.stoppedReason = err instanceof CoachUnavailableError && err.message === TOO_OLD ? TOO_OLD : 'Could not restart OpenCode. Check that it is installed or choose another Coach in Settings.';
    }
  }

  private async getInstance(): Promise<OpenCodeInstanceLike> {
    if (this.instance) return this.instance;
    if (!this.instancePromise) {
      const pending = this.createInstance({
        hostname: '127.0.0.1',
        port: 0,
        timeout: 15_000,
        config: OPENCODE_ISOLATED_CONFIG,
      })
        .then(async (inst) => {
          if (this.instancePromise !== pending || inst.server.exited?.aborted) {
            await inst.server.close();
            throw new CoachUnavailableError(STOPPED);
          }
          this.instance = inst;
          this.stoppedReason = undefined;
          inst.server.exited?.addEventListener('abort', () => this.dropped(inst), { once: true });
          return inst;
        })
        .catch((err: unknown) => {
          const reason = err instanceof CoachUnavailableError ? err.message : STOPPED;
          if (this.instancePromise === pending) {
            this.instancePromise = undefined;
            this.stoppedReason = reason;
            this.listener?.();
          }
          throw new CoachUnavailableError(reason);
        });
      this.instancePromise = pending;
    }
    return this.instancePromise;
  }

  /** Stops the background local OpenCode server if this Coach started one. */
  async close(): Promise<void> {
    const inst = this.instance;
    const pending = this.instancePromise;
    this.instance = undefined;
    this.instancePromise = undefined;
    try {
      if (inst) await inst.server.close();
      else await pending; // A launch still waiting for its banner closes itself in getInstance.
    } catch {
      // Ignore shutdown errors.
    }
  }

  similarModels(): Promise<CoachModels | undefined> {
    return this.similar.list();
  }

  async status(): Promise<CoachStatus> {
    const reason = this.stoppedReason ?? this.unavailableReason;
    if (reason) return { state: 'unavailable', provider: 'opencode', retryable: true, reason };
    const check = await this.checkAuth();
    if (this.stoppedReason) return { state: 'unavailable', provider: 'opencode', retryable: true, reason: this.stoppedReason };
    return check.ok ? { state: 'ready', provider: 'opencode' } : { state: 'unavailable', provider: 'opencode', reason: check.message };
  }

  async ask(call: CoachCall, onText: (delta: string) => void): Promise<CoachRawReply> {
    const started = Date.now();
    const workingDirectory = mkdtempSync(join(coachFolder(), 'chess-coach-opencode-'));
    const { model, effort: variant } = await this.similar.pick(call.model);
    const modelSpec = parseOpenCodeModel(model);

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (call.signal) {
      if (call.signal.aborted) controller.abort();
      else call.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const deadlineTimer =
      call.deadlineMs && call.deadlineMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, call.deadlineMs)
        : undefined;

    let inst: OpenCodeInstanceLike | undefined;
    const onExit = () => controller.abort(new CoachUnavailableError(STOPPED));
    try {
      controller.signal.throwIfAborted();
      inst = await this.getInstance();
      if (inst.server.exited?.aborted) onExit();
      inst.server.exited?.addEventListener('abort', onExit, { once: true });
      controller.signal.throwIfAborted();
      const ctx = { started, workingDirectory, modelSpec, variant, signal: controller.signal, isTimedOut: () => timedOut };
      const answer = inst.apiVersion === 'v2'
        ? await this.askV2(inst.v2Client, withoutTools(call), ctx)
        : await this.askV1(inst.client, call, ctx);
      controller.signal.throwIfAborted();
      // Nothing heard on the event stream is safe to display until the request succeeds.
      if (!answer.text.trim() || containsInternalText(answer.text)) {
        throw new Error('OpenCode did not return a readable answer.');
      }
      onText(answer.text);
      return answer;
    } catch (err) {
      if (inst?.server.exited?.aborted) throw new CoachUnavailableError(STOPPED);
      if (
        err instanceof CoachUnavailableError ||
        err instanceof CoachLimitError ||
        err instanceof CoachDeadlineError
      ) {
        throw err;
      }
      if (timedOut && call.deadlineMs) throw new CoachDeadlineError(call.deadlineMs);
      if (call.signal?.aborted) throw err;
      throw this.mapError(formatOpenCodeError(err));
    } finally {
      inst?.server.exited?.removeEventListener('abort', onExit);
      if (deadlineTimer) clearTimeout(deadlineTimer);
      if (call.signal) call.signal.removeEventListener('abort', onExternalAbort);
      rmSync(workingDirectory, { recursive: true, force: true });
    }
  }

  private async askV2(
    client: OpenCodeV2ClientLike,
    call: CoachCall,
    ctx: {
      started: number;
      workingDirectory: string;
      modelSpec: { providerID: string; modelID: string } | undefined;
      /** How hard the model thinks, as OpenCode names it. */
      variant: string | undefined;
      signal: AbortSignal;
      isTimedOut: () => boolean;
    },
  ): Promise<CoachRawReply> {
    let sessionID: string | undefined;
    const streamAbort = new AbortController();
    const onRunAbort = () => {
      streamAbort.abort();
      if (sessionID) void client.interrupt(sessionID);
    };
    ctx.signal.addEventListener('abort', onRunAbort, { once: true });

    try {
      const created = await client.createSession({
        title: `OpenChessCoach ${call.job}`,
        directory: ctx.workingDirectory,
        ...(ctx.modelSpec ? { model: { providerID: ctx.modelSpec.providerID, id: ctx.modelSpec.modelID, ...(ctx.variant ? { variant: ctx.variant } : {}) } } : {}),
      });
      sessionID = created.id;

      // Subscribe before prompting to observe tool attempts, failed executions and the final answer.
      ctx.signal.throwIfAborted();
      const stream = await client.subscribeEvents(streamAbort.signal);
      const answers = new Map<string, string>();
      let assistantStep = false;
      let unexpectedTool: string | undefined;
      let executionError: ParsedOpenCodeError | undefined;
      let executionSucceeded = false;
      let executionInterrupted = false;
      let streamErr: unknown;
      let stepModel: { providerID: string; id: string } | undefined;
      let usageInfo:
        | { cost?: number; tokens?: { input?: number; output?: number; cache?: { read?: number; write?: number } } }
        | undefined;

      const donePromise = (async () => {
        try {
          for await (const ev of stream) {
            if (streamAbort.signal.aborted) break;
            const d = ev.data;
            if (!d || d.sessionID !== sessionID) continue;

            if (ev.type === 'session.text.ended') {
              // v2 can omit roles on step-scoped output. A user message, a draft delta,
              // or unscoped text is never evidence of the assistant's final answer.
              if (d.role !== undefined ? d.role !== 'assistant' : !assistantStep) continue;
              if (typeof d.text !== 'string' || !d.text.trim()) continue;
              const key = JSON.stringify([d.messageID, d.partID]);
              if (answers.has(key) && answers.get(key) !== d.text) {
                streamErr = new Error('OpenCode returned conflicting answers.');
                break;
              }
              answers.set(key, d.text);
            } else if (ev.type === 'session.step.started') {
              assistantStep = d.role === undefined || d.role === 'assistant';
              answers.clear();
              const m = d.model as { providerID?: unknown; id?: unknown } | undefined;
              if (m && typeof m.providerID === 'string' && typeof m.id === 'string') {
                stepModel = { providerID: m.providerID, id: m.id };
              }
            } else if (ev.type === 'session.usage.updated') {
              usageInfo = {
                ...(typeof d.cost === 'number' ? { cost: d.cost } : {}),
                ...(d.tokens && typeof d.tokens === 'object'
                  ? {
                      tokens: d.tokens as {
                        input?: number;
                        output?: number;
                        cache?: { read?: number; write?: number };
                      },
                    }
                  : {}),
              };
            } else if (ev.type === 'session.tool.called' || ev.type === 'session.permission') {
              const toolName =
                (typeof d.tool === 'string' && d.tool) ||
                (typeof d.action === 'string' && d.action) ||
                'tool';
              unexpectedTool = toolName;
              if (ev.type === 'session.permission' && typeof d.requestID === 'string') {
                void client.rejectPermission?.(sessionID, d.requestID);
              }
              void client.interrupt(sessionID);
              break;
            } else if (ev.type === 'session.execution.failed') {
              executionError = formatOpenCodeError(d.error ?? 'OpenCode execution failed.');
              break;
            } else if (ev.type === 'session.execution.succeeded') {
              executionSucceeded = true;
              break;
            } else if (ev.type === 'session.execution.interrupted') {
              executionInterrupted = true;
              break;
            }
          }
        } catch (err) {
          if (!streamAbort.signal.aborted) {
            streamErr = err;
          }
        }
      })();

      const fullPrompt = `${systemPromptFor(call)}\n\nAnswer directly in plain language without calling any tools.\n${fencedReply(call.brief, call.starts)}\n\n${userPrompt(call.brief, call.looked)}`;
      ctx.signal.throwIfAborted();
      await client.prompt(sessionID, fullPrompt, ctx.signal);
      await donePromise;
      streamAbort.abort();

      if (ctx.isTimedOut() && call.deadlineMs) throw new CoachDeadlineError(call.deadlineMs);
      if (ctx.signal.aborted) {
        throw ctx.signal.reason instanceof Error ? ctx.signal.reason : new Error('OpenCode request aborted.');
      }
      if (unexpectedTool) {
        throw new Error(`OpenCode attempted an unexpected tool call (${unexpectedTool}) during Coach reply.`);
      }
      if (executionError) throw this.mapError(executionError);
      if (streamErr) throw this.mapError(formatOpenCodeError(streamErr));
      if (executionInterrupted) {
        throw new Error('OpenCode execution was interrupted before completing the Coach reply.');
      }
      if (!executionSucceeded) {
        throw new Error('OpenCode stream disconnected before completing the Coach reply.');
      }

      if (answers.size !== 1) throw new Error('OpenCode did not return one completed answer.');
      const parsed = parseTextAndStructuredReply([...answers.values()][0]!);

      const resolvedModel = created.model ?? stepModel;
      const modelLabel = resolvedModel
        ? `${resolvedModel.providerID}/${resolvedModel.id}`
        : ctx.modelSpec
          ? `${ctx.modelSpec.providerID}/${ctx.modelSpec.modelID}`
          : 'opencode';

      const usage: CoachUsage | undefined = usageInfo?.tokens
        ? {
            costUsd: usageInfo.cost ?? 0,
            inputTokens: usageInfo.tokens.input ?? 0,
            outputTokens: usageInfo.tokens.output ?? 0,
            cacheReadTokens: usageInfo.tokens.cache?.read ?? 0,
            cacheWriteTokens: usageInfo.tokens.cache?.write ?? 0,
            ms: Date.now() - ctx.started,
            turns: 1,
            models: [modelLabel],
          }
        : undefined;

      this.unavailableReason = undefined;
      return usage ? { ...parsed, usage } : parsed;
    } finally {
      ctx.signal.removeEventListener('abort', onRunAbort);
      streamAbort.abort();
      if (sessionID) await client.deleteSession(sessionID).catch(() => {});
    }
  }

  private async askV1(
    client: OpenCodeClientLike,
    call: CoachCall,
    ctx: {
      started: number;
      workingDirectory: string;
      modelSpec: { providerID: string; modelID: string } | undefined;
      /** How hard the model thinks, as OpenCode names it. */
      variant: string | undefined;
      signal: AbortSignal;
      isTimedOut: () => boolean;
    },
  ): Promise<CoachRawReply> {
    let sessionID: string | undefined;
    let server: ToolServer | undefined;
    const tools = coachTools(call);
    const calls = new Set<string>();
    try {
      if (tools.length) {
        server = await serveTools(tools);
        // Known only in this call's own folder, so no other session sees it.
        ctx.signal.throwIfAborted();
        // OpenCode first starts the owner's own servers, and one of them may never answer.
        const stopped = new Promise<never>((_, reject) => { ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason), { once: true }); });
        stopped.catch(() => {});
        const added = await Promise.race([stopped, client.mcp?.add({
          directory: ctx.workingDirectory,
          name: TOOL_SERVER,
          config: { type: 'remote', url: server.url, headers: { Authorization: `Bearer ${server.token}` }, oauth: false },
        })]);
        if (added?.error) throw this.mapError(formatOpenCodeError(added.error));
      }
      const created = await client.session.create({
        directory: ctx.workingDirectory,
        title: `OpenChessCoach ${call.job}`,
        permission: tools.length ? ASK_ALL_BUT_OURS : ASK_ALL_PERMISSIONS,
      });
      if (created.error || !created.data?.id) {
        const err = formatOpenCodeError(created.error ?? 'Failed to create OpenCode session.');
        throw this.mapError(err);
      }
      sessionID = created.data.id;
      ctx.signal.throwIfAborted();

      const streamAbort = new AbortController();
      const promptAbort = new AbortController();
      const onRunAbort = () => {
        streamAbort.abort();
        promptAbort.abort();
        if (sessionID) {
          void client.session.abort({ sessionID, directory: ctx.workingDirectory }).catch(() => {});
        }
      };
      if (ctx.signal.aborted) onRunAbort();
      else ctx.signal.addEventListener('abort', onRunAbort, { once: true });

      // A session feed contains every role and part, including the prompt. v1 supplies
      // the authoritative assistant message in the prompt response. Only observe the
      // feed for tools, permissions and failures, never for answer text.
      let streamError: ParsedOpenCodeError | undefined;
      let unexpectedTool: string | undefined;

      const streamTask = (async () => {
        try {
          const sub = await client.event.subscribe({ directory: ctx.workingDirectory }, { signal: streamAbort.signal });
          for await (const event of sub.stream) {
            if (streamAbort.signal.aborted) break;
            if (event.type === 'message.part.updated') {
              const part = event.properties.part;
              if (part.sessionID !== sessionID) continue;
              if (part.type !== 'tool') continue;
              const ours = tools.length > 0 && part.tool.startsWith(OURS);
              if (ours) calls.add(part.callID);
              if (ours ? calls.size > mostCalls(call) : part.tool !== 'StructuredOutput') {
                unexpectedTool = part.tool;
                streamAbort.abort();
                promptAbort.abort();
                void client.session.abort({ sessionID, directory: ctx.workingDirectory }).catch(() => {});
                break;
              }
            } else if (event.type === 'permission.asked') {
              if (event.properties.sessionID !== sessionID) continue;
              unexpectedTool = event.properties.permission || 'tool';
              streamAbort.abort();
              promptAbort.abort();
              void client.permission
                ?.reply({ requestID: event.properties.id, directory: ctx.workingDirectory, reply: 'reject' })
                .catch(() => {});
              void client.session.abort({ sessionID, directory: ctx.workingDirectory }).catch(() => {});
              break;
            } else if (event.type === 'session.status') {
              if (event.properties.sessionID !== sessionID) continue;
              const status = event.properties.status;
              if (status.type === 'retry') {
                streamError = { message: status.message || 'OpenCode tried to repeat the request.' };
                streamAbort.abort();
                promptAbort.abort();
                void client.session.abort({ sessionID, directory: ctx.workingDirectory }).catch(() => {});
                break;
              }
            } else if (event.type === 'session.error') {
              if (event.properties.sessionID !== sessionID) continue;
              streamError = formatOpenCodeError(event.properties.error);
            }
          }
        } catch {
          // Expected when streamAbort fires after prompt finishes.
        }
      })();

      try {
        let promptResult: { data?: { info: AssistantMessage; parts: Array<Part> }; error?: unknown };
        try {
          promptResult = await client.session.prompt(
            {
              sessionID,
              directory: ctx.workingDirectory,
              ...(ctx.modelSpec ? { model: ctx.modelSpec } : {}),
              ...(ctx.variant ? { variant: ctx.variant } : {}),
              format: {
                type: 'json_schema',
                schema: replySchema(call.brief, call.starts) as unknown as Record<string, unknown>,
                retryCount: 0,
              },
              system: systemPromptFor(call),
              parts: [{ type: 'text', text: userPrompt(call.brief, call.looked) }],
            },
            { signal: promptAbort.signal },
          );
        } catch (err) {
          streamAbort.abort();
          await streamTask;
          if (ctx.isTimedOut() && call.deadlineMs) throw new CoachDeadlineError(call.deadlineMs);
          if (unexpectedTool) {
            throw new Error(`OpenCode attempted an unexpected tool call (${unexpectedTool}) during Coach reply.`, {
              cause: err,
            });
          }
          if (streamError) throw this.mapError(streamError);
          throw err;
        }

        streamAbort.abort();
        await streamTask;

        if (ctx.isTimedOut() && call.deadlineMs) throw new CoachDeadlineError(call.deadlineMs);
        if (unexpectedTool) {
          throw new Error(`OpenCode attempted an unexpected tool call (${unexpectedTool}) during Coach reply.`);
        }
        ctx.signal.throwIfAborted();
        if (streamError) {
          throw this.mapError(streamError);
        }
        if (promptResult.error) {
          throw this.mapError(formatOpenCodeError(promptResult.error));
        }

        const data = promptResult.data;
        if (!data) throw new Error('OpenCode returned an empty response.');

        const { info, parts } = data;
        if (info.error) {
          throw this.mapError(formatOpenCodeError(info.error));
        }
        if (info.role !== 'assistant' || info.sessionID !== sessionID || !info.id) {
          throw new Error('OpenCode did not return an assistant message for this session.');
        }
        const toolPart = parts.find((p) => p.type === 'tool' && p.tool !== 'StructuredOutput' && !(tools.length && p.tool.startsWith(OURS)));
        if (toolPart && toolPart.type === 'tool') {
          throw new Error(`OpenCode attempted an unexpected tool call (${toolPart.tool}) during Coach reply.`);
        }

        const textFromParts = parts
          .filter((p): p is Extract<Part, { type: 'text' }> =>
            p.type === 'text' && !p.ignored && !p.synthetic && p.sessionID === sessionID && p.messageID === info.id)
          .map((p) => p.text)
          .join('');

        const prose = parseTextAndStructuredReply(textFromParts);
        const rawReply = info.structured && typeof info.structured === 'object'
          ? toRawReply(info.structured, prose.text)
          : prose;

        const modelLabel =
          info.providerID && info.modelID
            ? `${info.providerID}/${info.modelID}`
            : ctx.modelSpec
              ? `${ctx.modelSpec.providerID}/${ctx.modelSpec.modelID}`
              : 'opencode';

        const usage: CoachUsage | undefined = info.tokens
          ? {
              costUsd: typeof info.cost === 'number' ? info.cost : 0,
              inputTokens: info.tokens.input ?? 0,
              outputTokens: info.tokens.output ?? 0,
              cacheReadTokens: info.tokens.cache?.read ?? 0,
              cacheWriteTokens: info.tokens.cache?.write ?? 0,
              ms: Date.now() - ctx.started,
              turns: 1,
              models: [modelLabel],
            }
          : undefined;

        this.unavailableReason = undefined;
        return usage ? { ...rawReply, usage } : rawReply;
      } finally {
        ctx.signal.removeEventListener('abort', onRunAbort);
        streamAbort.abort();
        await streamTask;
      }
    } finally {
      if (sessionID) {
        await client.session.delete({ sessionID, directory: ctx.workingDirectory }).catch(() => {});
      }
      if (server) {
        server.close();
        void client.mcp?.disconnect({ name: TOOL_SERVER, directory: ctx.workingDirectory }).catch(() => {});
      }
    }
  }

  private mapError(err: ParsedOpenCodeError): Error {
    const combined = err.name ? `${err.name}: ${err.message}` : err.message;
    if (
      err.name === 'ProviderAuthError' ||
      err.name === 'provider.auth' ||
      err.statusCode === 401 ||
      err.statusCode === 403 ||
      isOpenCodeAuthError(combined)
    ) {
      const reason = `OpenCode could not authenticate. ${OPENCODE_LOGIN_FIX}`;
      this.unavailableReason = reason;
      return new CoachUnavailableError(reason);
    }
    if (err.statusCode === 429 || err.name === 'provider.free-limit' || isOpenCodeLimitError(combined)) {
      const resetsAt = err.retryAfterMs && err.retryAfterMs > 0 ? new Date(Date.now() + err.retryAfterMs) : undefined;
      return new CoachLimitError(`OpenCode provider rate or usage limit reached. (${err.message})`, resetsAt);
    }
    return new Error(err.message);
  }
}
