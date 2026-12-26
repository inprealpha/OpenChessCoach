// Asking the Engine: the Coach may ask the desktop's Engine while it answers a Why Question
// or a Review moment, a few times at most, and the move guard accepts what the
// Engine's answers gave it and nothing a client sends.
import { describe, expect, it, vi } from 'vitest';
import { candidatesFrom } from '@chess-coach/shared/analysis';
import { playSan } from '@chess-coach/shared/chess';
import { MAX_ENGINE_QUESTIONS, MAX_REVIEW_MOMENT_QUESTIONS, type CheckedLine, type EngineAnswer } from '@chess-coach/shared/coach/engine-tool';
import type { CoachRequest } from '@chess-coach/shared/coach/types';
import { userPrompt } from '../src/coach/prompts.ts';
import { EngineTool } from '../src/coach/engine-tool.ts';
import { checkingText, QUESTION_CLEANUP } from '../src/coach/service.ts';
import type { EngineService } from '../src/engine/service.ts';
import { TemptingMovesService } from '../src/tempting-moves/service.ts';
import { AppError } from '../src/errors.ts';
import { THINK_DEEPER_DEADLINE_MS } from '../src/coach/deadline.ts';
import { client, instance, reviewed, rows } from './helpers.ts';

// 1. e4 d5: 2. Nf3?? leaves e4 to dxe4. The Engine's best is exd5, and Black's best reply to it Qxd5.
const AFTER_E4_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const why: CoachRequest = { job: 'why', fen: AFTER_E4_D5, recentMoves: ['e4', 'd5'], playerSide: 'white', moveUci: 'g1f3', question: 'Why is Nf3 bad?' };

interface CallRow {
  id: number;
  job: string;
}

type Question = { question: unknown; answer?: EngineAnswer; refused?: string };

/** The questions a logged Coach call asked the Engine, in order. */
function engineCalls(app: Awaited<ReturnType<typeof instance>>, row: CallRow | undefined): Question[] {
  if (!row) return [];
  return rows<{ question: string; answer: string | null; refused: string | null }>(app, 'SELECT question, answer, refused FROM coach_questions WHERE call_id = ? ORDER BY id', row.id).map((q) => ({
    question: JSON.parse(q.question) as unknown,
    ...(q.answer ? { answer: JSON.parse(q.answer) as EngineAnswer } : {}),
    ...(q.refused ? { refused: q.refused } : {}),
  }));
}

const lastCall = (app: Awaited<ReturnType<typeof instance>>) => rows<CallRow>(app, 'SELECT id, job FROM coach_calls ORDER BY id DESC LIMIT 1')[0];

describe('Asking the Engine', () => {
  it('is open to every model, Haiku included, for a Why Question and for a key moment', async () => {
    const app = await instance();
    const c = await client(app);
    await c.request('settings.update', { quality: 'thrifty' });
    expect((await c.request('coach.ask', why)).engineQuestions).toBe(2);
    await reviewed(c, 1);
    const moments = rows<CallRow>(app, "SELECT id, job FROM coach_calls WHERE job = 'review-moment'");
    expect(moments.length).toBeGreaterThan(0);
    for (const m of moments) expect(engineCalls(app, m).filter((x) => x.answer)).toHaveLength(1);
  });

  it('lets a Why Question ask the desktop’s Engine, and keeps a move only the Engine’s answer has', async () => {
    const app = await instance();
    const c = await client(app);
    const reply = await c.request('coach.ask', why);
    const brief = app.coach.lastBrief;
    expect(brief?.candidates[0]?.san).toBe('exd5');
    // The app has looked at what the Engine plays after exd5, and the fake Coach names its answer.
    const [, call] = engineCalls(app, lastCall(app));
    expect(call?.question).toEqual({ line: ['exd5'] });
    const afterExd5 = playSan(AFTER_E4_D5, 'exd5')?.fenAfter ?? '';
    const analysis = await c.request('engine.analyse', { fen: afterExd5 });
    const best = candidatesFrom(analysis)[0];
    expect(call?.answer).toMatchObject({ after: 'exd5', fen: afterExd5, sideToMove: 'black' });
    expect(call?.answer?.candidates[0]).toMatchObject({ uci: best?.uci, grade: 'Best' });
    // The brief doesn't have Black's best reply to exd5; the answer does.
    expect(JSON.stringify(brief)).not.toContain(`"${best?.uci}"`);
    expect(reply.text).toContain(best!.san);
    expect(reply.text).toContain('I checked with the Engine');
    expect(reply.engineQuestions).toBe(2);
    expect(reply.stripped).toBe(0);
  });

  it('counts an unlisted recapture without allowing it, then grades it on each board separately', async () => {
    // Without what people play, which here is the recapture itself.
    const app = await instance({ temptingMoves: new TemptingMovesService({}) });
    const c = await client(app);
    // Golden game wab4h6cl, 9. Bxf3. Black can take back with the queen. The three best replies don't.
    const fen = 'r3k1nr/ppp2ppp/2n5/3qp3/8/2BP1b2/PPP1BPPP/R2QK2R w KQkq - 0 9';
    const request = { ...why, fen, recentMoves: [], moveUci: 'e2f3', question: 'Can Black take it back?', legal: { total: 1, takeLast: 0 } };
    app.coach.script({ kind: 'reply', questions: [{ line: ['Bxf3'] }], reply: { arrows: [{ uci: 'd5f3', brush: 'green' }] } });
    const reply = await c.request('coach.ask', request);
    const answer = engineCalls(app, lastCall(app)).at(-1)?.answer;
    expect(app.coach.lastBrief).not.toHaveProperty('legal');
    expect(answer?.legal).toEqual({ total: 42, king: 5, takeLast: 1, kingTakeLast: 0 });
    expect(answer?.candidates).toHaveLength(3);
    expect(answer?.candidates.map((m) => m.uci)).not.toContain('d5f3');
    expect(playSan(answer!.fen, 'Qxf3')?.uci).toBe('d5f3');
    expect(reply).toMatchObject({ arrows: [], stripped: 1 });

    // Same notation, different piece taken and different ways to take the queen.
    app.coach.script({ kind: 'reply', questions: [{ line: ['Bxf3'], move: 'Qxf3' }], reply: {} });
    await c.request('coach.ask', { ...request, question: 'What about gxf3 Qxf3?' });
    const [pawn, bishop] = engineCalls(app, lastCall(app));
    expect(bishop?.answer?.move).toMatchObject({ grade: 'Blunder', legal: { takeLast: 2 }, result: 'Black gives up a queen for a bishop (Qxf3 Qxf3)' });
    expect(pawn?.answer?.move).toMatchObject({ grade: 'Blunder', legal: { takeLast: 1 }, result: 'Black gives up a queen for a pawn (Qxf3 Bxf3)' });
  });

  it('never gives the Engine to Lesson turns', async () => {
    const app = await instance();
    const c = await client(app);
    const lesson = { opening: 'Italian Game', notes: '' };
    const reply = await c.request('coach.ask', { ...why, job: 'lesson-turn', question: undefined, lesson });
    expect(reply.engineQuestions).toBe(0);
    expect(lastCall(app)?.job).toBe('lesson-turn');
    expect(engineCalls(app, lastCall(app))).toEqual([]);
  });

  it('points a Lesson turn at the opponent’s answer only where the brief has one', async () => {
    const app = await instance();
    const c = await client(app);
    await c.request('coach.ask', { ...why, job: 'lesson-turn', question: undefined, lesson: { opening: 'Italian Game', notes: '' } });
    const brief = app.coach.lastBrief!;
    expect(userPrompt(brief)).toContain("the opponent's best answer");
    expect(userPrompt({ ...brief, replies: undefined })).not.toContain("the opponent's best answer");
  });

  it(`answers at most ${MAX_ENGINE_QUESTIONS} questions, refuses the rest, and the Coach still answers`, async () => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'reply', reply: {}, questions: [{ move: 'Nc3' }, { line: ['d4'] }, { move: 'h3' }] });
    const reply = await c.request('coach.ask', why);
    expect(reply.engineQuestions).toBe(MAX_ENGINE_QUESTIONS);
    expect(reply.text).not.toBe('');
    const calls = engineCalls(app, lastCall(app));
    expect(calls.filter((x) => x.answer)).toHaveLength(MAX_ENGINE_QUESTIONS);
    expect(calls.slice(MAX_ENGINE_QUESTIONS).map((x) => x.refused)).toEqual([
      expect.stringContaining('Answer now from the brief'),
      expect.stringContaining('Answer now from the brief'),
    ]);
    expect(calls[2]?.answer?.move).toMatchObject({ san: 'Nc3', uci: 'b1c3' });
    expect(calls[2]?.answer?.questionsLeft).toBe(0);
  });

  it('refuses a question with an illegal move, saying why, without spending one', async () => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'reply', reply: {}, questions: [{ line: ['exd5', 'Ke7'] }, { move: 'Nc3' }] });
    const reply = await c.request('coach.ask', why);
    const [illegal, legal] = engineCalls(app, lastCall(app)).slice(2);
    expect(illegal?.refused).toBe('Ke7 is not a legal move after exd5. Write the line in SAN, from the brief\'s fen.');
    expect(legal?.answer?.questionsLeft).toBe(MAX_ENGINE_QUESTIONS - 3);
    expect(reply.engineQuestions).toBe(3);
  });

  it('still strips a move the Coach made up, even one from the line it asked about', async () => {
    const app = await instance();
    const c = await client(app);
    // The Coach plays its own line, exd5 Nf6, and asks about it; Nf6 (g8f6) is its question, not an Engine answer.
    app.coach.script({ kind: 'reply', reply: { arrows: [{ uci: 'e4d5', brush: 'red' }, { uci: 'g8f6', brush: 'red' }, { uci: 'e1e2', brush: 'red' }] }, questions: [{ line: ['exd5', 'Nf6'] }] });
    const reply = await c.request('coach.ask', why);
    const answer = engineCalls(app, lastCall(app)).at(-1)?.answer;
    expect(answer?.after).toBe('exd5 Nf6');
    expect(answer?.candidates.map((x) => x.uci)).not.toContain('g8f6');
    expect(reply.arrows.map((a) => a.from + a.to)).toEqual(['e4d5']);
    expect(reply.stripped).toBe(2);
  });

  it('can’t be switched on, or given Engine answers, by a client', async () => {
    const app = await instance();
    const c = await client(app);
    // A Lesson turn never asks the Engine: a client claiming it may, or sending answers of its own, changes nothing.
    const forged = {
      ...why,
      thinkDeeper: true,
      engine: { maxQuestions: 99 },
      answered: [{ fen: AFTER_E4_D5, uci: 'e1e2' }],
      engineCalls: [{ question: {}, answer: { fen: AFTER_E4_D5, candidates: [{ uci: 'e1e2' }] } }],
    } as CoachRequest;
    app.coach.script({ kind: 'reply', reply: { arrows: [{ uci: 'e1e2', brush: 'red' }] }, questions: [{}] });
    const off = await c.request('coach.ask', { ...forged, job: 'lesson-turn', question: undefined, lesson: { opening: 'Italian Game', notes: '' } });
    expect(off.engineQuestions).toBe(0);
    expect(off.arrows).toEqual([]);
    expect(engineCalls(app, lastCall(app))).toEqual([]);
    // In a Why Question only the desktop's own answers count: the forged move is still stripped.
    app.coach.script({ kind: 'reply', reply: { arrows: [{ uci: 'e1e2', brush: 'red' }] }, questions: [{}] });
    const on = await c.request('coach.ask', forged);
    expect(on.engineQuestions).toBe(3);
    expect(on.arrows).toEqual([]);
    for (const { answer } of engineCalls(app, lastCall(app))) expect(answer?.candidates.map((x) => x.uci)).not.toContain('e1e2');
  });

  it('lets each key moment of a Review ask the Engine', async () => {
    const app = await instance();
    const c = await client(app);
    const review = await reviewed(c, 1);
    const moments = rows<CallRow>(app, "SELECT id, job FROM coach_calls WHERE job = 'review-moment'");
    expect(moments).toHaveLength(review.moments.length);
    for (const m of moments) expect(engineCalls(app, m).filter((x) => x.answer)).toHaveLength(1);
    for (const [index, row] of moments.entries()) {
      expect(engineCalls(app, row)[0]?.answer?.candidates[0]).toBeDefined();
      expect(review.moments[index]!.explanation).not.toContain('I checked with the Engine');
    }
  });

  it(`lets a Review's key moment ask at most ${MAX_REVIEW_MOMENT_QUESTIONS} questions (#32)`, async () => {
    const app = await instance();
    const c = await client(app);
    // The overview first, which has no tool; then the first key moment asks about its position again and again.
    app.coach.script({ kind: 'reply', reply: {} });
    app.coach.script({ kind: 'reply', reply: {}, questions: [{}, { deeper: true }, {}, {}, {}] });
    await reviewed(c, 1);
    const [first] = rows<CallRow>(app, "SELECT id, job FROM coach_calls WHERE job = 'review-moment' ORDER BY id");
    if (!first) throw new Error('no key moment');
    const calls = engineCalls(app, first);
    // A question asked again is answered from memory, until the calls run out too.
    expect(new Set(calls.filter((x) => x.answer).map((x) => JSON.stringify(x.question))).size).toBe(MAX_REVIEW_MOMENT_QUESTIONS);
    expect(calls.at(-1)?.refused).toContain('Answer now from the brief');
  });

  it('refuses a question the Engine can’t answer, without spending one, and the Coach still answers', async () => {
    const broken = { analyse: async () => Promise.reject(new AppError('engine-unavailable', 'The Engine couldn’t start on the desktop.')), gradeAsked: async () => Promise.reject(new Error('unused')) };
    const tool = new EngineTool(broken as unknown as EngineService, AFTER_E4_D5);
    const out = await tool.ask({ line: ['exd5'] });
    expect(out.refused).toBe(true);
    expect(out.text).toContain('The Engine couldn’t answer this question');
    expect(tool.questions).toBe(0);
    expect(tool.calls).toEqual([expect.objectContaining({ question: { line: ['exd5'] }, refused: expect.stringContaining('couldn’t start') })]);
  });

  it('gives each key moment of a Review the same 90 seconds, however long the others took', async () => {
    const app = await instance();
    const c = await client(app);
    // Each key moment takes 100 seconds on the fake clock.
    const ask = app.coach.ask.bind(app.coach);
    app.coach.ask = async (call, onText) => {
      const reply = await ask(call, onText);
      app.clock.advance(100_000);
      return reply;
    };
    const review = await reviewed(c, 1);
    const moments = rows<CallRow>(app, "SELECT id, job FROM coach_calls WHERE job = 'review-moment' ORDER BY id");
    expect(app.coach.deadlines).toEqual(review.moments.map(() => THINK_DEEPER_DEADLINE_MS));
    expect(moments.map((m) => engineCalls(app, m).length)).toEqual(review.moments.map(() => 1));
    for (const m of review.moments) expect(m.explanation).not.toBe('');
  });

  it('keeps the grades if a moment times out, and writes it when asked again', async () => {
    const app = await instance();
    const c = await client(app);
    const { moments } = await c.request('review.start', { gameId: 1 });
    const part = { gameId: 1, ply: moments[0]!.ply };
    app.coach.script({ kind: 'deadline' });
    await expect(c.request('review.explain', part)).rejects.toThrow();
    const saved = (await c.request('review.get', { gameId: 1 })).review!;
    expect(saved.commentaryPending).toBe(true);
    expect(saved.moves).toHaveLength(48);
    expect((await c.request('review.explain', part)).moments[0]!.explanation).not.toBe('');
    expect(rows(app, "SELECT * FROM coach_calls WHERE job = 'review-moment'")).toHaveLength(2);
  });

  it('knows at a Why Question what the Review has just said about the move', async () => {
    const app = await instance();
    const c = await client(app);
    const { moments, moves } = await c.request('review.start', { gameId: 1 });
    const [first, other] = moments as [typeof moments[0], typeof moments[0]];
    const { explanation } = (await c.request('review.explain', { gameId: 1, ply: first!.ply })).moments[0]!;
    const why = async (m: typeof first) => {
      await c.request('coach.ask', { job: 'why', fen: m!.fenBefore, moveUci: moves[m!.ply - 1]!.uci, recentMoves: [], gameId: 1, playerSide: 'white', question: 'why was that bad?' });
      return app.coach.lastBrief!;
    };
    expect(explanation).not.toBe('');
    const brief = await why(first);
    expect(brief.shown).toBe(explanation);
    expect(userPrompt(brief)).toContain('has just read "shown"');
    expect(userPrompt(brief)).not.toContain('end with the better move');
    // Nothing is written about this one yet.
    const unread = await why(other);
    expect(unread.shown).toBeUndefined();
    expect(userPrompt(unread)).not.toContain('"shown"');
    expect(userPrompt(unread)).toContain('end with the better move');
  });

  describe('a Why Question while the Review is still writing about the move', () => {
    async function asked(question: (best: string) => string) {
      const app = await instance();
      const c = await client(app);
      const { moments, moves } = await c.request('review.start', { gameId: 1 });
      const m = moments[0]!, played = moves[m.ply - 1]!;
      const ask = app.coach.ask.bind(app.coach);
      let finish = (): void => {};
      vi.spyOn(app.coach, 'ask').mockImplementationOnce(async (...call) => {
        await new Promise<void>((done) => (finish = done));
        return ask(...call);
      });
      const { desktopEngine } = app.app.context;
      const gradeAsked = desktopEngine.gradeAsked.bind(desktopEngine);
      vi.spyOn(desktopEngine, 'gradeAsked').mockImplementationOnce(async (...asked) => {
        await new Promise((done) => setTimeout(done, 1000));
        return gradeAsked(...asked);
      });
      const written = c.request('review.explain', { gameId: 1, ply: m.ply });
      const heard: { status?: string; checked?: CheckedLine[] }[] = [];
      const answer = c.request('coach.ask', { job: 'why', fen: m.fenBefore, moveUci: played.uci, recentMoves: [], gameId: 1, playerSide: 'white', question: question(played.candidates[0]!.san) }, (_, status, checked) => heard.push({ ...(status ? { status } : {}), ...(checked ? { checked } : {}) }));
      return { app, answer, heard, played, finish: async () => { finish(); return (await written).moments[0]!.explanation; } };
    }

    it.each([[() => 'why was that bad?', 2], [(best: string) => `why is ${best} better?`, 1]] as const)('waits for its words, and shows the Engine\'s lines meanwhile', async (question, lines) => {
      const { app, answer, heard, played, finish } = await asked(question);
      await vi.waitFor(() => expect(heard.at(-1)?.status).toContain('finishing the Review'), 10_000);
      // The move they asked about first, although the search after it ended last.
      expect(heard.find((h) => h.checked)?.checked?.map((l) => l.moves[0])).toEqual([played.uci, played.candidates[0]!.uci].slice(-lines));
      const shown = await finish();
      await answer;
      expect(app.coach.lastBrief).toMatchObject({ job: 'why', shown });
    });

    it('doesn\'t wait when it names a move the words won\'t be about', async () => {
      const { app, answer, finish } = await asked(() => 'what about h3?');
      await answer;
      expect(app.coach.lastBrief).toMatchObject({ job: 'why', candidates: expect.arrayContaining([expect.objectContaining({ san: 'h3', asked: true })]) });
      expect(app.coach.lastBrief?.shown).toBeUndefined();
      await finish();
    });
  });

  it('tells the Player while the Coach asks the Engine, and stops the searches once the Coach is done', async () => {
    const app = await instance();
    const c = await client(app);
    const signals: AbortSignal[] = [];
    const analyse = app.app.context.desktopEngine.analyse.bind(app.app.context.desktopEngine);
    const statuses: string[] = [];
    app.app.context.desktopEngine.analyse = (fen, multiPv, signal) => {
      // Searches before the Coach's first question are for its brief, and end with the request.
      if (signal && statuses.length) signals.push(signal);
      return analyse(fen, multiPv, signal);
    };
    app.coach.script({ kind: 'reply', reply: {}, questions: [{ move: 'Nc3' }] });
    await c.request('coach.ask', why, (_text, status) => {
      if (status) statuses.push(status);
    });
    expect(statuses).toEqual([checkingText(1), checkingText(2), checkingText(3)]);
    // Every search the tool started was given the call's signal, which ended with the call.
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((sig) => sig.aborted)).toBe(true);
  });

  it('logs the call and its Engine questions when the Coach runs into the usage limit', async () => {
    const app = await instance();
    const c = await client(app);
    app.coach.script({ kind: 'limit', questions: [{ move: 'Nc3' }] });
    await expect(c.request('coach.ask', why)).rejects.toMatchObject({ code: 'coach-limit' });
    const call = lastCall(app);
    expect(call?.job).toBe('why');
    expect(engineCalls(app, call).map((q) => q.question)).toEqual([{ line: ['Nf3'], move: 'dxe4' }, { line: ['exd5'] }, { move: 'Nc3' }]);
  });

  it('clears the questions of trimmed Coach calls by an index, not a scan of both tables', async () => {
    const app = await instance();
    const plan = rows<{ detail: string }>(app, `EXPLAIN QUERY PLAN ${QUESTION_CLEANUP}`, 1).map((r) => r.detail).join(' | ');
    expect(plan).toContain('SEARCH coach_questions USING INDEX coach_questions_call');
    expect(plan).not.toMatch(/SCAN coach_calls/);
  });
});
