// Codex Coach: talks to the local Codex CLI via `@openai/codex-sdk`, preserving the owner's
// ChatGPT subscription login (`~/.codex/auth.json`) or `OPENAI_API_KEY` / `CODEX_API_KEY`.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Codex, type CodexOptions, type ThreadEvent, type ThreadOptions, type TurnOptions } from '@openai/codex-sdk';
import type { CoachRawReply, CoachUsage } from '@chess-coach/shared/coach/types';
import type { CoachModels, CoachStatus } from '@chess-coach/shared/protocol';
import {
  CODEX_LOGIN_FIX,
  checkCodex,
  listCodexModels,
  listCodexServers,
  isCodexAuthError,
  isCodexLimitError,
  type CodexCheckResult,
} from '../codex-check.ts';
import { SimilarModels, similarModels } from './similar-models.ts';
import { parseTextAndStructuredReply } from './parse.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError, type CoachCall, type CoachPort } from './port.ts';
import { replySchema, systemPromptFor, userPrompt } from './prompts.ts';
import { pastTheProxy, serveTools, TOOL_SERVER, type ToolServer } from './tool-server.ts';
import { coachTools } from './tools.ts';

/** Minimal thread interface used by `CodexCoach`, so tests can inject a deterministic double. */
export interface CodexThreadLike {
  runStreamed(input: string, turnOptions?: TurnOptions): Promise<{ events: AsyncIterable<ThreadEvent> }>;
}

/** Minimal client interface used by `CodexCoach`. */
export interface CodexClientLike {
  startThread(options?: ThreadOptions): CodexThreadLike;
}

/**
 * What of Codex the Coach goes without: its shell, and everything else that could act on the computer,
 * read its files, or run what the owner set up for their own coding. Codex has no single switch for it.
 */
export const CODEX_ISOLATED_CONFIG = {
  features: {
    shell_tool: false,
    unified_exec: false,
    view_image: false,
    image_generation: false,
    apps: false,
    plugins: false,
    hooks: false,
    computer_use: false,
    browser_use: false,
    // Newer models reach a tool only through a script, and see no more than the names. This gives them ours as they are.
    code_mode: { direct_only_tool_namespaces: [`mcp__${TOOL_SERVER}`] },
  },
  agents: { enabled: false },
  skills: { include_instructions: false },
};

/** Where Codex reads the tool server's token: on its command line other users of the computer could see it. */
const TOKEN_VAR = 'OPENCHESSCOACH_TOOL_TOKEN';

/**
 * The owner's own MCP servers off, by name, and the app's on. Codex adds what it is given here to the
 * owner's config, so an empty list would leave all of theirs running and offered to the Coach.
 */
function mcpServers(theirs: readonly string[], ours: ToolServer | undefined): string {
  return `mcp_servers={${[
    ...theirs.map((name) => `${JSON.stringify(name)}={enabled=false}`),
    ...(ours ? [`${TOOL_SERVER}={url=${JSON.stringify(ours.url)},bearer_token_env_var="${TOKEN_VAR}",default_tools_approval_mode="approve"}`] : []),
  ].join(',')}}`;
}

export interface CodexCoachOptions {
  /** Override the `codex` binary path when found outside PATH. */
  codexPath?: string;
  /** Injected Codex client factory for deterministic tests. */
  createClient?: (options?: CodexOptions) => CodexClientLike;
  /** Injected list of models for deterministic tests. */
  listModels?: typeof listCodexModels;
  /** Injected names of the owner's own MCP servers for deterministic tests. */
  listServers?: typeof listCodexServers;
  /** Injected local credential check for deterministic tests. */
  checkAuth?: () => Promise<CodexCheckResult>;
}

function buildCodexPrompt(call: CoachCall): string {
  return `${systemPromptFor(call)}\n\nReturn a single JSON object matching the required output schema.\n\n${userPrompt(call.brief, call.looked)}`;
}

export class CodexCoach implements CoachPort {
  readonly name = 'codex' as const;
  readonly provider = 'codex' as const;

  private readonly codexPath: string | undefined;
  private readonly createClient: (options?: CodexOptions) => CodexClientLike;
  private readonly checkAuth: () => Promise<CodexCheckResult>;
  private readonly listServers: typeof listCodexServers;
  private readonly similar: SimilarModels;
  private unavailableReason: string | undefined;

  constructor(options: CodexCoachOptions = {}) {
    this.codexPath = options.codexPath;
    this.createClient = options.createClient ?? ((opts) => new Codex(opts));
    this.checkAuth = options.checkAuth ?? (() => checkCodex());
    this.listServers = options.listServers ?? listCodexServers;
    this.similar = new SimilarModels(async () => similarModels(await (options.listModels ?? listCodexModels)(this.codexPath)));
  }

  similarModels(): Promise<CoachModels | undefined> {
    return this.similar.list();
  }

  async status(): Promise<CoachStatus> {
    if (this.unavailableReason) {
      const check = await this.checkAuth();
      if (check.ok) {
        this.unavailableReason = undefined;
        return { state: 'ready', provider: 'codex' };
      }
      return { state: 'unavailable', provider: 'codex', reason: this.unavailableReason };
    }
    const check = await this.checkAuth();
    if (!check.ok) return { state: 'unavailable', provider: 'codex', reason: check.message };
    return { state: 'ready', provider: 'codex' };
  }

  async ask(call: CoachCall, onText: (delta: string) => void): Promise<CoachRawReply> {
    const started = Date.now();
    const { model, effort } = await this.similar.pick(call.model.trim());
    const workingDirectory = mkdtempSync(join(tmpdir(), 'chess-coach-codex-'));
    const threadOptions: ThreadOptions = {
      ...(model && model !== 'default' ? { model } : {}),
      ...(effort ? { modelReasoningEffort: effort } : {}),
      sandboxMode: 'read-only',
      workingDirectory,
      skipGitRepoCheck: true,
      networkAccessEnabled: false,
      webSearchMode: 'disabled',
      approvalPolicy: 'never',
    };

    const { engine, games, deadlineMs } = call;
    const late = deadlineMs ? AbortSignal.timeout(deadlineMs) : undefined;
    const signal = AbortSignal.any([call.signal, late].filter((s) => s !== undefined));
    // The tools refuse what is past their limits and tell the Coach to answer. This stops one that goes on.
    let callsLeft = (engine?.maxCalls ?? 0) + (games?.maxCalls ?? 0);
    let finalRawText = '';
    let usage: CoachUsage | undefined;
    let server: ToolServer | undefined;

    try {
      const tools = coachTools(call);
      const theirs = await this.listServers(this.codexPath, workingDirectory, signal);
      server = tools.length ? await serveTools(tools) : undefined;
      const thread = this.createClient({
        ...(this.codexPath ? { codexPathOverride: this.codexPath } : {}),
        config: CODEX_ISOLATED_CONFIG,
        configOverrides: [mcpServers(theirs, server)],
        ...(server ? { env: { ...pastTheProxy(), [TOKEN_VAR]: server.token } } : {}),
      }).startThread(threadOptions);
      const { events } = await thread.runStreamed(buildCodexPrompt(call), { outputSchema: replySchema(call.brief) as unknown as Record<string, unknown>, signal });
      for await (const event of events) {
        if (event.type === 'item.started' || event.type === 'item.updated' || event.type === 'item.completed') {
          const { item } = event;
          if (item.type === 'command_execution' || item.type === 'file_change' || (item.type === 'mcp_tool_call' && item.server !== TOOL_SERVER)) {
            throw new Error('Codex attempted an unexpected local tool call during a Coach reply.');
          }
          if (event.type === 'item.started' && item.type === 'mcp_tool_call' && --callsLeft < 0) throw new Error('Codex kept calling tools instead of answering.');
          // Before a tool call Codex may say what it is about to do. Its last message is the answer.
          if (event.type === 'item.completed' && item.type === 'agent_message') finalRawText = item.text;
        } else if (event.type === 'turn.completed') {
          usage = {
            costUsd: 0,
            inputTokens: event.usage.input_tokens,
            outputTokens: event.usage.output_tokens,
            cacheReadTokens: event.usage.cached_input_tokens ?? 0,
            cacheWriteTokens: event.usage.cache_write_input_tokens ?? 0,
            turns: 1,
            ms: Date.now() - started,
            models: model && model !== 'default' ? [model] : ['codex'],
          };
        } else if (event.type === 'turn.failed') {
          this.throwMappedError(event.error.message);
        } else if (event.type === 'error') {
          this.throwMappedError(event.message);
        }
      }
    } catch (err) {
      if (late?.aborted && !call.signal?.aborted) throw new CoachDeadlineError(deadlineMs!);
      if (err instanceof CoachLimitError || err instanceof CoachUnavailableError) throw err;
      if (call.signal?.aborted) throw err;
      this.throwMappedError(err instanceof Error ? err.message : String(err));
    } finally {
      server?.close();
      rmSync(workingDirectory, { recursive: true, force: true });
    }

    const parsed = parseTextAndStructuredReply(finalRawText);
    if (parsed.text) onText(parsed.text);
    this.unavailableReason = undefined;
    return { ...parsed, ...(usage ? { usage } : {}) };
  }

  private throwMappedError(message: string): never {
    if (message.includes('Error loading config.toml')) {
      throw new CoachUnavailableError('Codex on the desktop couldn’t start with the app’s settings. The Coach needs Codex 0.150 or newer. Update it, then ask again.');
    }
    if (isCodexLimitError(message)) {
      throw new CoachLimitError('Your Codex usage limit has been reached.');
    }
    if (isCodexAuthError(message)) {
      const reason = `Codex is not logged in on the desktop. ${CODEX_LOGIN_FIX}`;
      this.unavailableReason = reason;
      throw new CoachUnavailableError(reason);
    }
    throw new Error(message || 'Codex did not return a reply.');
  }
}
