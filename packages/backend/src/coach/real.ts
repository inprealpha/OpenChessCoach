// The real Coach: Claude through the Claude Agent SDK, on the owner's own Claude Code login. Never the
// Messages API with that login's token: Anthropic's terms don't allow an app to handle it.
// It has no built-in tools, no file access, no MCP servers of its own or from the
// claude.ai account's connectors, and no settings from disk. Its only possible tools are the
// desktop's Engine and the Player's saved games, as in-process MCP servers.
import { createSdkMcpServer, query, tool, type McpServerConfig, type Options, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { CoachRawReply, CoachUsage } from '@chess-coach/shared/coach/types';
import { MAX_QUESTION_PLIES } from '@chess-coach/shared/coach/engine-tool';
import { z } from 'zod';
import { saidInPlay, type CoachJob, type CoachStatus } from '@chess-coach/shared/protocol';
import { tmpdir } from 'node:os';
import { checkClaude, findClaude, refusedLogin } from '../claude-check.ts';
import { THINK_DEEPER_DEADLINE_MS } from './deadline.ts';
import { GAME_FILTERS, GAMES_TOOL, GAMES_TOOL_DESCRIPTION, type GamesTool } from './games-tool.ts';
import { extractPartialJsonText, toRawReply } from './parse.ts';
import { CoachDeadlineError, CoachLimitError, CoachUnavailableError, CoachUnreachedError, type CoachCall, type CoachEngine, type CoachPort, type FalseWords, type ProofCall } from './port.ts';
import { PROOF_SCHEMA, PROOFREADER, replySchema, systemPromptFor, userPrompt } from './prompts.ts';

/** Turns without the Engine: the answer, and a retry of its structured output. */
const BASE_TURNS = 3;
const ENGINE_SERVER = 'engine';
const ENGINE_TOOL = 'ask_engine';
/** The Agent SDK's own tool that takes the reply. */
const REPLY_TOOL = 'StructuredOutput';
/** The tool's full name. */
export const ENGINE_TOOL_NAME = `mcp__${ENGINE_SERVER}__${ENGINE_TOOL}`;
/**
 * A ceiling far above any normal answer (under 4,000 output tokens and 25 seconds in the off/on
 * comparison): one answer ran away to 130,000 output tokens over ten minutes, repeating
 * itself until the model's own limit, twice.
 */
export const COACH_OUTPUT_TOKENS = 8000;
/**
 * How much Claude thinks before a reply, the level each was measured at. A Player who asks why waits
 * for the answer, and at low effort it is as good and there sooner. At the highest level,
 * which the owner may export for their own coding, four of four explanations on Haiku were still
 * unfinished at the deadline. During a game the sentence has to be there within seconds.
 */
const effortFor = (job: CoachJob): string => (job === 'why' || saidInPlay(job) ? 'low' : 'medium');

/** The desktop's Engine as an in-process MCP server with one tool. It reads no files and opens no connections. */
function engineServer(engine: CoachEngine): McpServerConfig {
  const ask = tool(
    ENGINE_TOOL,
    `Look at the position after a line of moves from the brief's position: the Engine's best moves there, what people at this level often play there, and optionally one move you name. At most ${engine.questionsLeft} questions per answer.`,
    {
      line: z.array(z.string()).max(MAX_QUESTION_PLIES).optional().describe("SAN moves played one after another from the brief's fen. Leave out for the brief's position."),
      move: z.string().optional().describe('One SAN move in the position after the line, to grade and explain.'),
      deeper: z.boolean().optional().describe('Search further ahead, for a position the first look leaves unexplained. Slower.'),
    },
    async (args) => {
      const { text, refused } = await engine.ask({ ...(args.line ? { line: args.line } : {}), ...(args.move ? { move: args.move } : {}), ...(args.deeper ? { deeper: true } : {}) });
      return { content: [{ type: 'text', text }], ...(refused ? { isError: true } : {}) };
    },
    { alwaysLoad: true },
  );
  return createSdkMcpServer({ name: ENGINE_SERVER, version: '1.0.0', tools: [ask], alwaysLoad: true });
}

const GAMES_SERVER = 'games';
/** The other tool, for what the Player typed about their play. */
export const GAMES_TOOL_NAME = `mcp__${GAMES_SERVER}__${GAMES_TOOL}`;

/** The Player's saved games as a second in-process server. It reads the app's own database and nothing else. */
function gamesServer(games: GamesTool): McpServerConfig {
  const find = tool(GAMES_TOOL, GAMES_TOOL_DESCRIPTION, GAME_FILTERS, async (filters) => ({ content: [{ type: 'text', text: games.find(filters) }] }), { alwaysLoad: true });
  return createSdkMcpServer({ name: GAMES_SERVER, version: '1.0.0', tools: [find], alwaysLoad: true });
}

export interface RealCoachOptions {
  /** Path to the `claude` executable the owner logged in with. */
  claudePath?: string;
  /** How long a call with the Engine tool may take. */
  deadlineMs?: number;
  /** The Agent SDK's `query`; tests pass their own to see the options the Coach sends. */
  query?: typeof query;
}

export class RealCoach implements CoachPort {
  readonly name = 'real' as const;
  readonly provider = 'claude' as const;
  readonly supportsEngineTool = true;
  private readonly claudePath: string | undefined;
  private readonly deadlineMs: number;
  private readonly query: typeof query;
  private refused: string | undefined;

  constructor(options: RealCoachOptions = {}) {
    this.claudePath = options.claudePath ?? findClaude();
    this.deadlineMs = options.deadlineMs ?? THINK_DEEPER_DEADLINE_MS;
    this.query = options.query ?? query;
  }

  // A saved login can still be expired. Once refused, ask the Player to sign in
  // and recheck locally. Status and retry never spend a model call.
  async status(): Promise<CoachStatus> {
    if (this.refused) return { state: 'unavailable', reason: this.refused, retryable: true };
    const check = await checkClaude(this.claudePath);
    return check.ok ? { state: 'ready' } : { state: 'unavailable', reason: check.message, retryable: true };
  }

  async retry(): Promise<void> {
    this.refused = undefined;
  }

  /** What every call to Claude shares: no tools, no settings from disk, the owner's login. */
  private callOptions(abort: AbortController, effort: string): Options {
    return {
      tools: [],
      allowedTools: [],
      mcpServers: {},
      strictMcpConfig: true,
      settingSources: [],
      persistSession: false,
      // Without a title Claude Code makes a second request for each call, to name the session.
      title: 'Coach',
      cwd: tmpdir(),
      env: {
        ...process.env,
        // mcpServers: {} doesn't stop the claude.ai account's connectors, which add ~88,000 tokens to a call.
        ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
        // A ceiling on each response, so an answer that runs away can't spend the owner's limits.
        CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(COACH_OUTPUT_TOKENS),
        // In the environment, not `effort`: a level the owner exports for their own coding outranks that option.
        CLAUDE_CODE_EFFORT_LEVEL: effort,
        // Each call is about its own position, so what it stores is hardly ever read again. On a Claude
        // plan Claude Code would store it for an hour, at 1.6 times the price of five minutes.
        FORCE_PROMPT_CACHING_5M: '1',
      },
      abortController: abort,
      ...(this.claudePath ? { pathToClaudeCodeExecutable: this.claudePath } : {}),
    };
  }

  async ask(call: CoachCall, onText: (delta: string) => void): Promise<CoachRawReply> {
    const abort = new AbortController();
    call.signal?.addEventListener('abort', () => abort.abort());
    const { engine, games } = call;
    const started = Date.now();
    let late = false;
    const deadlineMs = call.deadlineMs ?? this.deadlineMs;
    const deadline = engine
      ? setTimeout(() => {
          late = true;
          abort.abort();
        }, deadlineMs)
      : undefined;
    const stream = this.query({
      prompt: userPrompt(call.brief, call.looked),
      options: {
        ...this.callOptions(abort, effortFor(call.job)),
        model: call.model,
        systemPrompt: systemPromptFor(call),
        // No built-in tools, and no MCP servers but the app's own: only their tools are allowed to run.
        allowedTools: [...(engine ? [ENGINE_TOOL_NAME] : []), ...(games ? [GAMES_TOOL_NAME] : [])],
        mcpServers: { ...(engine ? { [ENGINE_SERVER]: engineServer(engine) } : {}), ...(games ? { [GAMES_SERVER]: gamesServer(games) } : {}) },
        includePartialMessages: true,
        // A turn for every call the tool takes, refused ones included; the tool refuses any past
        // them, telling the Coach to answer, before this stops the call.
        maxTurns: BASE_TURNS + (engine ? engine.maxCalls : 0) + (games ? games.maxCalls : 0),
        outputFormat: { type: 'json_schema', schema: replySchema(call.brief) as unknown as Record<string, unknown> },
      },
    });
    // The answer is the first text Claude fills in: it streams, so a later try at the rest can't change it.
    let filled = '';
    let text = '';
    let filling = false;
    let prose = '';
    let structured: unknown;
    let usage: CoachUsage | undefined;
    try {
      for await (const message of stream) {
        const event = message.type === 'stream_event' && !message.parent_tool_use_id ? message.event : undefined;
        if (event?.type === 'content_block_start') {
          filling = !text && event.content_block.type === 'tool_use' && event.content_block.name === REPLY_TOOL;
          if (filling) filled = '';
        } else if (filling && event?.type === 'content_block_delta' && event.delta.type === 'input_json_delta') {
          filled += event.delta.partial_json;
          const now = extractPartialJsonText(filled);
          if (now.length > text.length) onText(now.slice(text.length));
          text = now;
        }
        this.assertGoesOn(message);
        if (message.type === 'result') {
          if (message.subtype !== 'success') throw new Error(`The Coach stopped early (${message.subtype}).`);
          if (message.is_error) throw new Error(message.result || 'The Coach returned an error.');
          structured = (message as { structured_output?: unknown }).structured_output;
          prose = message.result;
          usage = {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
            cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
            cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
            turns: message.num_turns,
            ms: Date.now() - started,
            costUsd: message.total_cost_usd,
            models: Object.keys(message.modelUsage ?? {}),
          };
        }
      }
    } catch (err) {
      if (late) throw new CoachDeadlineError(deadlineMs);
      throw err;
    } finally {
      clearTimeout(deadline);
    }
    if (late) throw new CoachDeadlineError(deadlineMs);
    const reply = toRawReply(structured, prose ?? '');
    return { ...reply, text: (text || reply.text).trim(), ...(usage ? { usage } : {}) };
  }

  async proofread({ model, prompt, signal }: ProofCall): Promise<FalseWords[]> {
    const abort = new AbortController();
    signal?.addEventListener('abort', () => abort.abort(), { once: true });
    const options = {
      ...this.callOptions(abort, 'low'),
      model,
      systemPrompt: PROOFREADER,
      maxTurns: BASE_TURNS,
      outputFormat: { type: 'json_schema' as const, schema: PROOF_SCHEMA as unknown as Record<string, unknown> },
    };
    for await (const message of this.query({ prompt, options })) {
      this.assertGoesOn(message);
      if (message.type === 'result' && message.subtype === 'success') return (message.structured_output as { false: FalseWords[] }).false;
    }
    throw new Error('The second reading stopped early.');
  }

  /** Ends the call when Claude refuses it. */
  private assertGoesOn(message: SDKMessage): void {
    const stop = callStopped(message);
    if (stop?.state === 'limit') throw new CoachLimitError('Your Claude usage limit has been reached.', stop.resetsAt);
    if (stop?.state === 'unreached') throw new CoachUnreachedError('No connection to Claude.');
    if (stop?.state === 'refused') {
      // Remembered, so the Coach stays unavailable rather than looking ready to the next Player.
      this.refused = stop.message;
      throw new CoachUnavailableError(stop.message);
    }
  }
}

/**
 * Claude Code tries a lost connection again after about 0.5, 1, 2, 5 and 9 seconds and so on, for minutes, and says
 * nothing. Four failures take about four seconds: longer than a hiccup, and a Player is waiting.
 */
const CONNECTION_TRIES = 4;

/** Whether a message from Claude ends the call: the usage limit is reached, Claude turned the login down, or it can't be reached. */
function callStopped(message: SDKMessage): { state: 'refused'; message: string } | { state: 'unreached' } | { state: 'limit'; resetsAt?: Date } | undefined {
  if (message.type === 'rate_limit_event' && message.rate_limit_info.status === 'rejected') {
    const resets = message.rate_limit_info.resetsAt;
    return { state: 'limit', ...(resets ? { resetsAt: new Date(resets * 1000) } : {}) };
  }
  // Without a status nothing answered, except where Claude did connect and only the answer is slow.
  if (message.type === 'system' && message.subtype === 'api_retry') {
    return message.error_status === null && !message.no_response && message.attempt >= CONNECTION_TRIES ? { state: 'unreached' } : undefined;
  }
  if (message.type !== 'assistant' || !message.error) return undefined;
  if (message.error === 'rate_limit') return { state: 'limit' };
  const refused = refusedLogin(message.error);
  return refused ? { state: 'refused', message: refused } : undefined;
}
