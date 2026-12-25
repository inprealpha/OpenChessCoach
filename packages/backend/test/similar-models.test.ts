import { describe, expect, it } from 'vitest';
import type { Brief } from '@chess-coach/shared/coach/brief';
import { CodexCoach, type CodexClientLike } from '../src/coach/codex.ts';
import { CoachRouter } from '../src/coach/router.ts';
import { similarModels } from '../src/coach/similar-models.ts';
import { modelFor } from '../src/settings.ts';
import { client, instance } from './helpers.ts';

const from = (provider: string, ...ids: string[]) => ids.map((id) => ({ provider, id }));
const CLAUDE = from('anthropic', 'claude-opus-4-5-20251101', 'claude-opus-5', 'claude-opus-5-5', 'claude-opus-5-5-fast', 'claude-sonnet-5', 'claude-haiku-5-5', 'claude-fable-5-2');
const CODEX = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-sol', 'gpt-6.1-terra', 'gpt-5.6-terra', 'gpt-6-luna'].map((id) => ({ id }));

describe('models similar to Claude’s three', () => {
  it('are the newest of each, by the version in the name', () => {
    expect(similarModels(CODEX)).toEqual({ thrifty: 'gpt-6-luna', balanced: 'gpt-6.1-terra', best: 'gpt-6.2-sol' });
    expect(similarModels(CLAUDE)).toEqual({ thrifty: 'anthropic/claude-haiku-5-5', balanced: 'anthropic/claude-sonnet-5', best: 'anthropic/claude-opus-5-5' });
  });

  it('are none when one is missing', () => {
    expect(similarModels(CODEX.slice(0, 5))).toBeUndefined();
    expect(similarModels(from('opencode', 'beam-free'))).toBeUndefined();
  });

  it('never come from an account the owner doesn’t use by default, when several could pay', () => {
    const both = [...CLAUDE, ...CODEX.map((m) => ({ ...m, provider: 'openai' }))];
    expect(similarModels(both)).toBeUndefined();
    expect(similarModels(both, 'openai')?.best).toBe('openai/gpt-6.2-sol');
    expect(similarModels(CLAUDE, 'groq')).toBeUndefined();
  });
});

describe('Codex', () => {
  const BRIEF: Brief = { job: 'why', level: 'casual', sideToMove: 'white', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', recentMoves: '1. e4', candidates: [], maxWords: 60 };

  function codex(listModels: () => Promise<{ id: string }[]>) {
    const asked: (string | undefined)[] = [];
    const createClient = (): CodexClientLike => ({
      startThread(options) {
        asked.push(options?.model);
        return { runStreamed: async () => ({ events: (async function* () {})() }) };
      },
    });
    const coach = new CodexCoach({ createClient, listModels, checkAuth: async () => ({ ok: true, path: 'codex', authSource: 'env' }) });
    return { coach, asked };
  }

  it('answers with the model of the chosen quality, or the owner’s own', async () => {
    const { coach, asked } = codex(async () => CODEX);
    for (const model of ['default', 'best', 'thrifty']) await coach.ask({ job: 'why', model, brief: BRIEF }, () => {}).catch(() => {});
    expect(asked).toEqual([undefined, 'gpt-6.2-sol', 'gpt-6-luna']);
  });

  it('stays on the owner’s own model when it can’t list any', async () => {
    const { coach, asked } = codex(async () => { throw new Error('unknown command'); });
    await coach.ask({ job: 'why', model: 'best', brief: BRIEF }, () => {}).catch(() => {});
    expect(asked).toEqual([undefined]);
    expect(await coach.similarModels()).toBeUndefined();
  });

  it('offers its models in Settings, and keeps its choice apart from Claude’s', async () => {
    const app = await instance({ coachPort: new CoachRouter({ initial: 'codex', providers: { codex: codex(async () => CODEX).coach } }) });
    const c = await client(app);
    expect(modelFor(await c.request('settings.update', { coachProvider: 'codex' }))).toBe('default');
    expect((await c.request('coach.models', {})).models?.best).toBe('gpt-6.2-sol');
    const chosen = await c.request('settings.update', { otherQuality: 'balanced' });
    expect(modelFor(chosen)).toBe('balanced');
    expect(chosen.quality).toBe('best');
    await expect(c.request('settings.update', { otherQuality: 'cheap' as never })).rejects.toMatchObject({ code: 'bad-request' });
  });
});
