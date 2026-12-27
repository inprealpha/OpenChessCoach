import { describe, expect, it } from 'vitest';
import type { Brief } from '@chess-coach/shared/coach/brief';
import type { CoachRawReply } from '@chess-coach/shared/coach/types';
import { CoachLimitError, CoachUnavailableError, type CoachCall, type CoachPort } from '../src/coach/port.ts';
import { CoachRouter } from '../src/coach/router.ts';
import { client, instance, rows } from './helpers.ts';

const BRIEF: Brief = {
  job: 'why',
  level: 'casual',
  sideToMove: 'white',
  fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
  recentMoves: '1. e4',
  candidates: [],
};

function stubPort(
  name: CoachPort['name'],
  provider: 'claude' | 'codex' | 'pi' | 'opencode',
  replyText: string,
): CoachPort & { fireBack: () => void } {
  let listener: (() => void) | undefined;
  return {
    name,
    provider,
    async status() {
      return { state: 'ready', provider };
    },
    async ask(_call: CoachCall, onText: (d: string) => void): Promise<CoachRawReply> {
      onText(replyText);
      return { text: replyText, arrows: [], highlights: [] };
    },
    watch(fn) {
      listener = fn;
    },
    fireBack() {
      listener?.();
    },
  };
}

describe('CoachRouter', () => {
  const question = { job: 'why' as const, fen: BRIEF.fen, recentMoves: ['e4'], threadId: 'same' };

  it.each(['limit', 'refused', 'answer'])('keeps a late %s and its history on the original provider', async (result) => {
    const opencode = stubPort('opencode', 'opencode', 'Old answer.');
    const codex = stubPort('codex', 'codex', 'Develop a knight.');
    const router = new CoachRouter({ initial: 'opencode', providers: { opencode, codex } });
    const app = await instance({ coachPort: router });
    app.app.context.desktopEngine.factsFor = async () => ({ ...question, candidates: [] });
    const c = await client(app);
    await c.request('settings.update', { coachProvider: 'opencode' });
    const deltas: string[] = [];
    let finish!: () => void;
    const arrived = new Promise<void>((resolve) => {
      opencode.ask = async (_call, show) => {
        show('Brief: input echo');
        await new Promise<void>((resume) => { finish = resume; resolve(); });
        if (result === 'limit') throw new CoachLimitError('limited', new Date(app.clock.now().getTime() + 2_500));
        if (result === 'refused') throw new CoachUnavailableError('Please sign in.');
        return { text: 'Old answer.', arrows: [], highlights: [] };
      };
    });
    const old = c.request('coach.ask', question, (t) => deltas.push(t));
    await arrived;
    await c.request('settings.update', { coachProvider: 'codex' });
    finish();
    if (result === 'answer') expect((await old).text).toBe('Old answer.');
    else await expect(old).rejects.toMatchObject({ code: result === 'limit' ? 'coach-limit' : 'coach-unavailable' });
    expect(deltas.join('')).toBe(result === 'answer' ? 'Old answer.' : '');
    expect(c.events.findLast((e) => e.kind === 'coach-status')).toMatchObject({ kind: 'coach-status', status: { provider: 'codex', state: 'ready' } });
    expect((await c.request('coach.ask', question)).text).toBe('Develop a knight.');
    expect((await (await client(app)).request('coach.ask', question)).text).toBe('Develop a knight.');
    const logged = rows<{ coach: string; brief: string }>(app, 'SELECT coach, brief FROM coach_calls ORDER BY id');
    expect(logged.map((row) => row.coach)).toEqual(['opencode', 'codex', 'codex']);
    expect(logged[1]?.brief).not.toContain('Old answer.');
    if (result !== 'limit') return;
    await c.request('settings.update', { coachProvider: 'opencode' });
    expect(c.events.findLast((e) => e.kind === 'coach-status')).toMatchObject({ status: { provider: 'opencode', state: 'limit-reached' } });
    app.clock.advance(2_500);
    await expect.poll(() => c.events.findLast((e) => e.kind === 'coach-status')).toMatchObject({ status: { provider: 'opencode', state: 'ready' } });
  });

  it('stops a call when the desktop closes, so that no program goes on answering', async () => {
    const port = stubPort('codex', 'codex', 'Answer.');
    const app = await instance({ coachPort: port });
    const c = await client(app);
    let begun = (_: AbortSignal | undefined) => {};
    const signal = new Promise<AbortSignal | undefined>((resolve) => { begun = resolve; });
    port.ask = (call) => new Promise((_, reject) => {
      call.signal?.addEventListener('abort', () => reject(new Error('Stopped.')));
      begun(call.signal);
    });
    const asked = c.request('coach.ask', question).catch(() => undefined);
    const during = await signal;
    await app.app.close();
    expect(during?.aborted).toBe(true);
    await asked;
  });

  it('stops a hung call without replaying it or sending late answers', async () => {
    const port = stubPort('opencode', 'opencode', 'Answer.');
    const app = await instance({ coachPort: port });
    const service = app.app.context.coach;
    const calls: CoachCall[] = [];
    const deltas: string[] = [];
    port.ask = async (call, show) => {
      calls.push(call);
      await new Promise<void>((resolve) => call.signal?.addEventListener('abort', () => resolve()));
      show('Late answer.');
      return { text: 'Late answer.', arrows: [], highlights: [] };
    };
    const ask = service.ask({ ...question, job: 'why', candidates: [] }, (s) => deltas.push(s), { deadlineMs: 20 });
    await expect(ask).rejects.toMatchObject({ code: 'coach-error' });
    expect(calls.map((x) => x.signal?.aborted)).toEqual([true]);
    expect(deltas).toEqual([]);
    expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
  });

  it('delegates to the active provider, switches live, lists all providers, and forwards recovery events', async () => {
    const claude = stubPort('real', 'claude', 'From Claude');
    const codex = stubPort('codex', 'codex', 'From Codex');

    const router = new CoachRouter({
      providers: { claude, codex },
      initial: 'claude',
      unavailableReasons: { pi: 'Pi is not logged in.', opencode: 'OpenCode CLI not found.' },
    });

    expect(router.provider).toBe('claude');
    expect((await router.ask({ job: 'why', model: 'haiku', brief: BRIEF }, () => {})).text).toBe('From Claude');

    // Switch to Codex
    router.switchProvider('codex');
    expect(router.provider).toBe('codex');
    expect((await router.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).text).toBe('From Codex');

    // Switching to an unavailable provider reports unavailable status and throws CoachUnavailableError on ask()
    router.switchProvider('pi');
    expect(await router.status()).toEqual({ state: 'unavailable', provider: 'pi', reason: 'Pi is not logged in.' });
    await expect(router.ask({ job: 'why', model: 'default', brief: BRIEF }, () => {})).rejects.toThrow(/Pi is not logged in/);
    router.switchProvider('codex');

    // List providers includes available and unavailable entries
    const list = router.listProviders();
    expect(list).toEqual([
      { provider: 'claude', label: 'Claude', available: true },
      { provider: 'codex', label: 'Codex', available: true },
      { provider: 'pi', label: 'Pi', available: false, reason: 'Pi is not logged in.' },
      { provider: 'opencode', label: 'OpenCode', available: false, reason: 'OpenCode CLI not found.' },
    ]);

    // Recovery watch forwards only from the currently active provider
    let changes = 0;
    router.watch(() => changes++);
    claude.fireBack();
    expect(changes).toBe(0);
    codex.fireBack();
    expect(changes).toBe(1);
  });
});
