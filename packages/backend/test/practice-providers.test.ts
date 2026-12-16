// The production adapters, each with a deterministic stand-in at its SDK boundary.
// One normal request and one eligible request on the same board, with no real login or model.
import type { Options, query } from '@anthropic-ai/claude-agent-sdk';
import type { AssistantMessage, Event, Part } from '@opencode-ai/sdk/v2';
import { describe, expect, it } from 'vitest';
import { buildBrief } from '@chess-coach/shared/coach/brief';
import { practiceOptions } from '@chess-coach/shared/coach/engine-tool';
import { game } from '../../shared/test/golden.ts';
import { RealCoach } from '../src/coach/real.ts';
import { CodexCoach } from '../src/coach/codex.ts';
import { PiCoach, type PiSessionLike } from '../src/coach/pi.ts';
import { OpenCodeCoach } from '../src/coach/opencode.ts';
import { parseTextAndStructuredReply } from '../src/coach/parse.ts';
import type { CoachCall, CoachPort } from '../src/coach/port.ts';
import { REPLY_SCHEMA, replySchema, userPrompt } from '../src/coach/prompts.ts';

const { moves } = game('i425hmuv');
const move = moves[20]!;
const brief = buildBrief({
  ask: {
    job: 'why', playerSide: 'white', fen: move.fenBefore, recentMoves: moves.slice(0, 20).map((m) => m.san),
    question: 'I was sure I could take the rook straight back.', move,
    candidates: move.candidates, replies: moves[21]!.candidates,
  },
  profile: { level: 'casual', rating: null, notes: [], goals: [], weaknesses: [] },
});
const base: CoachCall = { job: 'why', model: 'haiku', brief };
const practice = practiceOptions(brief);
const answer = { text: 'White cannot take the rook straight back.', moves: ['f8f7'], arrows: [], highlights: [], note: null };
const names = ['Claude', 'Codex', 'Pi', 'OpenCode v1', 'OpenCode v2'] as const;
type Adapter = (typeof names)[number];

async function run(adapter: Adapter, call: CoachCall, bareJson = false) {
  const output = call.practice ? { ...answer, practiceQuestion: 'take' } : answer;
  const json = JSON.stringify(output);
  const fenced = bareJson ? json : answer.text + '\n\n```json\n' + json + '\n```';
  const chunks = [fenced.slice(0, 1), fenced.slice(1, -6), fenced.slice(-6)];
  let prompt = '';
  let schema: unknown;
  const server = { url: 'local', close() {} };
  function provider(): CoachPort {
    switch (adapter) {
      case 'Claude':
        return new RealCoach({
          query: (async function* (params: { prompt: string; options: Options }) {
            prompt = params.prompt;
            schema = params.options.outputFormat?.schema;
            // A model may repeat structured data in its plain text before the SDK result arrives.
            if (call.practice) for (const text of [answer.text + '\n', json.slice(0, 1), json.slice(1)]) {
              yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } };
            }
            yield { type: 'result', subtype: 'success', structured_output: output, usage: {}, num_turns: 1 };
          }) as unknown as typeof query,
        });
      case 'Codex':
        return new CodexCoach({ createClient: () => ({
          startThread: () => ({
            async runStreamed(text, options) {
              prompt = text;
              schema = options?.outputSchema;
              return { events: (async function* () {
                const item = { type: 'agent_message', id: 'message', text: json } as const;
                yield { type: 'item.updated', item } as const;
                yield { type: 'item.completed', item } as const;
              })() };
            },
          }),
        }) });
      case 'Pi': {
        let emit: Parameters<PiSessionLike['subscribe']>[0];
        return new PiCoach({ createSession: async (options) => ({
          subscribe(listener) { emit = listener; return () => {}; },
          async prompt(text) {
            prompt = options.systemPrompt + text;
            for (const delta of chunks) emit({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } } as never);
            emit({ type: 'message_end' } as never);
          },
          async abort() {}, dispose() {}, getLastAssistantText: () => fenced,
        }) });
      }
      case 'OpenCode v1':
        return new OpenCodeCoach({ createInstance: async () => ({ server, client: {
          session: {
            create: async () => ({ data: { id: 's' } }),
            async prompt(params) {
              prompt = params.parts![0]!.text;
              schema = params.format?.type === 'json_schema' && params.format.schema;
              const structured = bareJson ? { ...output, text: '' } : output;
              const parts = bareJson ? [{ type: 'text', id: 'p', sessionID: 's', messageID: 'm', text: json } as Part] : [];
              return { data: { info: { structured, id: 'm', sessionID: 's', role: 'assistant' } as AssistantMessage, parts } };
            },
            async abort() {}, async delete() {},
          },
          event: { subscribe: async () => ({ stream: (async function* () {
            if (call.practice) for (const delta of chunks) yield {
              type: 'message.part.delta', properties: { sessionID: 's', messageID: 'm', partID: 'p', field: 'text', delta },
            } as Event;
          })() }) },
        } }) });
      case 'OpenCode v2':
        return new OpenCodeCoach({ createInstance: async () => ({ server, apiVersion: 'v2', v2Client: {
          createSession: async () => ({ id: 's' }),
          subscribeEvents: async () => (async function* () {
            for (const delta of chunks) yield { type: 'session.text.delta', data: { sessionID: 's', delta } };
            yield { type: 'session.text.ended', data: { sessionID: 's', role: 'assistant', text: fenced } };
            yield { type: 'session.execution.succeeded', data: { sessionID: 's' } };
          })(),
          async prompt(_id, text) { prompt = text; },
          async interrupt() {}, async deleteSession() {},
        } }) });
    }
  }
  const deltas: string[] = [];
  const raw = await provider().ask(call, (text) => deltas.push(text));
  expect(deltas.join('').trim()).toBe(adapter === 'Claude' && !call.practice ? '' : answer.text);
  expect(raw).toMatchObject(output);
  return { prompt, schema };
}

describe('practice on a typed Why Question', () => {
  it.each(names)('%s adds only the applicable choice to the existing structured answer', async (name) => {
    const normal = await run(name, base);
    const eligible = await run(name, { ...base, practice });
    expect(normal.prompt).not.toContain('practiceQuestion');
    expect(eligible.prompt).toContain(userPrompt(brief, practice));
    expect(eligible.prompt).toContain('practiceQuestion to null');
    expect(eligible.prompt).toContain('After Bxf7+, exceptKing=2');
    expect(eligible.prompt).toContain('After Bxf7+ Rxf7, take=0');
    if (name === 'Pi' || name === 'OpenCode v2') {
      expect(eligible.prompt).toContain('"practiceQuestion":null');
      await run(name, { ...base, practice }, true);
    } else {
      expect(normal.schema).toEqual(REPLY_SCHEMA);
      expect(eligible.schema).toEqual(replySchema(practice));
      if (name === 'OpenCode v1') await run(name, { ...base, practice }, true);
    }
  });

  it('requires a nullable key on strict schemas, and accepts no prose, arrays or unknown keys as a choice', () => {
    expect(replySchema([{ question: 'stay', count: 0 }])).toEqual({
      ...REPLY_SCHEMA, required: [...REPLY_SCHEMA.required, 'practiceQuestion'],
      properties: { ...REPLY_SCHEMA.properties, practiceQuestion: { type: ['string', 'null'], enum: ['stay', null] } },
    });
    for (const practiceQuestion of ['later', ['take'], { question: 'take' }, null, false]) {
      expect(parseTextAndStructuredReply(JSON.stringify({ ...answer, practiceQuestion }))).toEqual(answer);
    }
    expect(parseTextAndStructuredReply('practiceQuestion: take')).not.toHaveProperty('practiceQuestion');
    expect(parseTextAndStructuredReply('Answer.\n```json\n{"practiceQuestion":"take"')).toEqual({ ...answer, text: 'Answer.', moves: [] });
  });
});
