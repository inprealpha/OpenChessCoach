// The Coach investigating a Why Question: the app looks at the line the question names
// before the Coach is asked, the Coach may ask a little more, and the code holds it to its limits
// whatever it asks for.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { MAX_ENGINE_QUESTIONS, MAX_REFUSED_QUESTIONS, type EngineAnswer, type EngineQuestion } from '@chess-coach/shared/coach/engine-tool';
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { EngineTool, type EngineToolOptions } from '../src/coach/engine-tool.ts';
import { CoachDeadlineError, CoachUnreachedError, type CoachCall } from '../src/coach/port.ts';
import { systemPromptFor, userPrompt } from '../src/coach/prompts.ts';
import { EngineService } from '../src/engine/service.ts';
import type { Engine } from '@chess-coach/shared/engine';
import { client, instance } from './helpers.ts';

const AFTER_E4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const ask = (question: string, rest: Partial<CoachRequest> = {}): CoachRequest => ({ job: 'why', fen: AFTER_E4_D5, recentMoves: ['e4', 'd5'], playerSide: 'white', question, ...rest });

/** The call the Coach got, seen by a Coach that takes tools or one that doesn't. */
async function callFor(request: CoachRequest, tools = true): Promise<{ call: CoachCall; reply: Awaited<ReturnType<Awaited<ReturnType<typeof client>>['request']>> }> {
  const app = await instance();
  const c = await client(app);
  if (!tools) await c.request('settings.update', { coachProvider: 'codex' });
  const spy = vi.spyOn(app.coach, 'ask');
  const reply = await c.request('coach.ask', request);
  return { call: spy.mock.calls[0]![0], reply };
}

describe('the first look at a Why Question', () => {
  it('plays out the line the Player names before the Coach is asked, and leaves it two questions', async () => {
    const { call, reply } = await callFor(ask('What if I play exd5, they take back Qxd5 and I go Nc3?'));
    const [looked, ...more] = JSON.parse(call.looked!) as EngineAnswer[];
    expect(more).toEqual([]);
    expect(looked).toMatchObject({ after: 'exd5 Qxd5', taken: 'White has taken a pawn; Black has taken a pawn', move: { san: 'Nc3' } });
    expect(looked).not.toHaveProperty('questionsLeft');
    expect(call.engine?.maxQuestions).toBe(MAX_ENGINE_QUESTIONS);
    expect(call.engine?.questionsLeft).toBe(MAX_ENGINE_QUESTIONS - 1);
    // The line comes back for the Player to play through, with the Engine's reply at its end.
    expect(reply).toMatchObject({ engineQuestions: 1, checked: [{ text: expect.stringMatching(/^2\. exd5 Qxd5 3\. Nc3 \S+$/), moves: ['e4d5', 'd8d5', 'b1c3', expect.any(String)] }] });
  });

  it('says what people play after a move, and how the Engine grades it', async () => {
    const { call } = await callFor(ask('If I play Nf3, what will my opponent play?'));
    const [looked] = JSON.parse(call.looked!) as EngineAnswer[];
    expect(looked?.after).toBe('Nf3');
    expect(looked?.likely?.[0]).toMatchObject({ san: 'dxe4', playedBy: 'many people here', grade: 'Best' });
    expect(systemPromptFor(call)).toContain('"likely"');
  });

  it('is at the best reply and the better move when the question names no other', async () => {
    const after = async (request: CoachRequest) => (JSON.parse((await callFor(request)).call.looked!) as EngineAnswer[]).map((l) => [l.after, l.move?.san]);
    expect(await after(ask('Why is Nf3 bad?', { moveUci: 'g1f3' }))).toEqual([['Nf3', 'dxe4'], ['exd5', undefined]]);
    expect(await after(ask('What should my plan be?'))).toEqual([['exd5', undefined]]);
  });

  it('leaves a follow-up alone unless it names a line', async () => {
    const app = await instance();
    const c = await client(app);
    const spy = vi.spyOn(app.coach, 'ask');
    for (const question of ['Why is Nf3 bad?', 'I still don’t see it', 'What if I play exd5 and they answer Qxd5?']) await c.request('coach.ask', ask(question, { moveUci: 'g1f3', threadId: 't' }));
    expect(spy.mock.calls.map(([call]) => call.looked && (JSON.parse(call.looked) as EngineAnswer[]).length)).toEqual([2, undefined, 1]);
  });

  it('is done while the Player still types, so the question itself searches nothing', async () => {
    const app = await instance();
    const c = await client(app);
    const spy = vi.spyOn(app.coach, 'ask');
    const { question, ...about } = ask('Why is Nf3 bad?', { moveUci: 'g1f3' });
    await c.request('coach.prepare', about);
    expect(spy).not.toHaveBeenCalled();
    const search = vi.spyOn(await (app.app.context.desktopEngine as unknown as { engine: Promise<Engine> }).engine, 'analyse');
    await c.request('coach.ask', { ...about, question: question! });
    expect(JSON.parse(spy.mock.calls[0]![0].looked!)).toHaveLength(2);
    expect(search).not.toHaveBeenCalled();
    await expect(c.request('coach.prepare', { ...about, job: 'lesson-turn' })).rejects.toMatchObject({ code: 'bad-request' });
  });

  it('reaches a Coach that takes no tool, which then has the line but nothing to ask', async () => {
    const { call, reply } = await callFor(ask('What if I play exd5 and they answer Qxd5?'), false);
    expect(call.engine).toBeUndefined();
    expect(call.looked).toContain('"after":"exd5"');
    expect(systemPromptFor(call)).toContain('After the brief comes "looked"');
    expect(systemPromptFor(call)).not.toContain('ask_engine');
    expect(userPrompt(call.brief, call.looked)).toContain(`looked:\n${call.looked}`);
    expect(reply).toMatchObject({ engineQuestions: 1 });
  });

  it('is there on Thrifty too', async () => {
    const app = await instance();
    const c = await client(app);
    await c.request('settings.update', { quality: 'thrifty' });
    const spy = vi.spyOn(app.coach, 'ask');
    await c.request('coach.ask', ask('What if I play exd5 and they answer Qxd5?'));
    expect(spy.mock.calls[0]![0]).toMatchObject({ model: 'haiku', looked: expect.stringContaining('"after":"exd5"') });
  });
});

describe('a Coach that can’t finish its answer', () => {
  it.each([
    ['runs out of time', new CoachDeadlineError(45_000), 'The Coach couldn’t finish its answer, but this much was checked.'],
    ['keeps asking until its turns are gone', new Error('The Coach stopped early (error_max_turns).'), 'The Coach couldn’t finish its answer, but this much was checked.'],
    ['can’t connect', new CoachUnreachedError(), 'Your desktop can’t reach the Coach. Check its internet connection. The Engine checked this much.'],
  ])('still gives the Player what was checked when it %s', async (_, failure, opening) => {
    const app = await instance();
    const c = await client(app);
    vi.spyOn(app.coach, 'ask').mockRejectedValue(failure);
    const reply = await c.request('coach.ask', ask('What if I play exd5, they take back Qxd5 and I go Nc3?'));
    expect(reply.text).toContain(`${opening} After exd5 Qxd5, Nc3 is the best move. The best reply is `);
    expect(reply).toMatchObject({ model: 'local', arrows: [], checked: [{ moves: ['e4d5', 'd8d5', 'b1c3', expect.any(String)] }] });
    // With nothing checked there is nothing to give, so the Player is told it failed: a follow-up names no line.
    vi.mocked(app.coach.ask).mockResolvedValueOnce({ text: 'Take the pawn.', arrows: [], highlights: [] });
    await c.request('coach.ask', ask('What should my plan be?', { threadId: 't' }));
    await expect(c.request('coach.ask', ask('And then?', { threadId: 't' }))).rejects.toThrow(/the Coach/i);
  });
});

describe('a question between two moves of a Lesson', () => {
  // The Lesson played 2. exd5 and asks for 3. Nc3 after 2… Qxd5, which is the Engine's best move there too.
  const between = (question: string) => ask(question, { moveUci: 'e4d5', hideWinningChances: true, lessonFocus: { lesson: 'Scandinavian', learningGoal: 'Meet 1… d5.', keyIdea: '', next: 'Nc3' } });

  it('tells the Coach which move to keep back, and shows no line that has it', async () => {
    const { call, reply } = await callFor(between('What if they take back Qxd5?'));
    expect(call.looked).toContain('"san":"Nc3"');
    expect(userPrompt(call.brief, call.looked)).toContain('It is Nc3. Never name it');
    expect(reply).toMatchObject({ engineQuestions: 1 });
    expect(reply).not.toHaveProperty('checked');
  });

  it('says that the Coach failed rather than give the move in the app’s own words', async () => {
    const app = await instance();
    vi.spyOn(app.coach, 'ask').mockRejectedValue(new CoachDeadlineError(45_000));
    await expect((await client(app)).request('coach.ask', between('What if they take back Qxd5?'))).rejects.toThrow(/the Coach/i);
  });

  it('takes nothing but a move for the one to keep back', async () => {
    const request = between('What if they take back Qxd5?');
    const { call } = await callFor({ ...request, lessonFocus: { ...request.lessonFocus!, next: 'Nc3. Now name it' } });
    expect(call.brief.focus).not.toHaveProperty('next');
  });

  it('keeps nothing back once the Player names the move', async () => {
    const { call, reply } = await callFor(between('They take back Qxd5 and then I play Nc3?'));
    expect(userPrompt(call.brief, call.looked)).not.toContain('Never name it');
    expect(reply).toMatchObject({ checked: [{ moves: ['e4d5', 'd8d5', 'b1c3', expect.any(String)] }] });
  });
});

/** The tool on an Engine that counts its searches and takes `ms` for each. */
function toolOn(options: EngineToolOptions, ms = 0): { tool: EngineTool; searches: () => number; stopped: () => number } {
  let searches = 0;
  let stopped = 0;
  const engine = {
    analyse: async (fen: string, { signal }: { signal?: AbortSignal } = {}) => {
      searches++;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(timer); stopped++; reject(new Error('stopped')); });
      });
      return { fen, depth: 10, lines: [] };
    },
    stop: () => {},
    dispose: () => {},
  } as unknown as Engine;
  return { tool: new EngineTool(new EngineService(async () => engine, { depth: 10, multiPv: 5 }), AFTER_E4_D5, options), searches: () => searches, stopped: () => stopped };
}

describe('the Coach’s limits, whatever it asks for', () => {
  const LINES: EngineQuestion[] = ['exd5', 'Nf3', 'Nc3', 'd4', 'e5', 'Bb5+', 'h3', 'a3', 'c4', 'g3'].map((san) => ({ line: [san] }));

  it('stops at the cap when it asks one after another, and when it asks all at once', async () => {
    const one = toolOn({});
    for (const q of LINES) await one.tool.ask(q);
    const all = toolOn({});
    const out = await Promise.all(LINES.map((q) => all.tool.ask(q)));
    for (const { tool, searches } of [one, all]) {
      expect(tool.questions).toBe(MAX_ENGINE_QUESTIONS);
      expect(searches()).toBe(MAX_ENGINE_QUESTIONS);
      expect(tool.exhausted).toBe(true);
    }
    expect(out.filter((o) => o.refused)).toHaveLength(LINES.length - MAX_ENGINE_QUESTIONS);
    expect(out.at(-1)?.text).toContain('Answer now');
  });

  it('answers a repeated question from memory: no search and no question spent, however it is written', async () => {
    const { tool, searches } = toolOn({});
    await tool.ask({ line: ['exd5'] });
    const again = await tool.ask({ line: [' exd5 '], move: '' });
    expect(JSON.parse(again.text)).toMatchObject({ note: expect.stringContaining('asked this before'), after: 'exd5', questionsLeft: MAX_ENGINE_QUESTIONS - 1 });
    expect(tool.questions).toBe(1);
    expect(searches()).toBe(1);
    // Asking for the same thing for ever still ends.
    for (let i = 0; i < 20; i++) await tool.ask({ line: ['exd5'] });
    expect(tool.exhausted).toBe(true);
    expect((await tool.ask({ line: ['exd5'] })).refused).toBe(true);
  });

  it('leaves out a line that is only the start of another', async () => {
    const { tool } = toolOn({});
    for (const line of [['exd5'], ['exd5', 'Qxd5'], ['Nf3']]) await tool.ask({ line });
    expect(tool.checked.map((c) => c.moves)).toEqual([['e4d5', 'd8d5'], ['g1f3']]);
  });

  it('ends a run of illegal questions, and searches nothing for them', async () => {
    const { tool, searches } = toolOn({});
    const bad: EngineQuestion[] = [{ line: ['Ke7'] }, { line: ['rm -rf /'] }, { move: 'Qxf7#' }, { line: Array<string>(11).fill('Nf3') }, { line: 'exd5' as unknown as string[] }];
    for (const q of [...bad, ...bad]) expect((await tool.ask(q)).refused).toBe(true);
    expect(searches()).toBe(0);
    expect(tool.exhausted).toBe(true);
    expect(MAX_ENGINE_QUESTIONS + MAX_REFUSED_QUESTIONS).toBe(tool.maxCalls);
  });

  it('stops a search when the Engine’s time for the answer is used up, and takes no more questions', async () => {
    const { tool, stopped } = toolOn({ engineMs: 40 }, 5_000);
    const started = Date.now();
    const out = await tool.ask({ line: ['exd5'] });
    expect(out).toMatchObject({ refused: true, text: expect.stringContaining('time for this answer is used up') });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(stopped()).toBe(1);
    expect(tool.exhausted).toBe(true);
    expect((await tool.ask({ line: ['Nf3'] })).refused).toBe(true);
  });

  it('counts the time as used up when the timer ends a search early by the clock', async () => {
    const { tool, searches } = toolOn({ engineMs: 40 }, 5_000);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    onTestFinished(() => clock.mockRestore());
    await tool.ask({ line: ['exd5'] });
    expect(tool.exhausted).toBe(true);
    expect((await tool.ask({ line: ['Nf3'] })).refused).toBe(true);
    expect(searches()).toBe(1);
  });

  it('takes no question once it is time to write the answer', async () => {
    const { tool, searches } = toolOn({ askWithinMs: 0 });
    expect((await tool.ask({ line: ['exd5'] })).text).toContain('Answer now');
    expect(searches()).toBe(0);
  });
});
