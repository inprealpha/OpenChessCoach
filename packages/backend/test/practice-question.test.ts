// The same call the Ask box makes, via a paired device and the desktop's own Stockfish.
// The scripted Coach proposes a key. No test here assumes a model understood the words.
import { describe, expect, it, vi } from 'vitest';
import { PRACTICE_QUESTIONS, REVIEW_REFLECTIONS, type CoachRequest, type PracticeQuestion } from '@chess-coach/shared/coach/types';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { coachHandlers } from '../src/handlers/coach.ts';
import { importSiteGame } from '../src/games.ts';
import { updateProfile } from '../src/profile.ts';
import { client, instance, rows } from './helpers.ts';

const fen = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
const pgn = `[White "Alice"]
[Black "Bob"]
[Result "0-1"]
[SetUp "1"]
[FEN "${fen}"]

11. Bxf7+ Rxf7 0-1`;
const why: CoachRequest = {
  job: 'why', typedQuestion: true, question: 'I thought only the king could take.',
  gameId: 1, fen, playerSide: 'white', moveUci: 'c4f7', recentMoves: [],
};

async function setup(gamePgn = pgn) {
  const app = await instance({ seed: 'empty' });
  const c = await client(app);
  await c.request('settings.update', { thinkDeeper: false });
  const { db } = app.app;
  const link = (username: string | null) => updateProfile(db, {
    rating: username ? { site: 'lichess', username, rating: 1150 } : null,
  });
  link('Alice');
  importSiteGame(db, app.clock, 'lichess', 'mine', parseSinglePgn(gamePgn), 'Alice', gamePgn);
  const propose = (practiceQuestion: PracticeQuestion = 'other') => app.coach.script({ kind: 'reply', reply: { practiceQuestion } });
  return { app, c, link, propose };
}

describe('suggesting a question for practice', () => {
  it('tests 11.Bxf7+ and the first listed Rxf7 on the sample without treating it as the Player’s own game', async () => {
    const app = await instance({ seed: 'empty' });
    const c = await client(app);
    await c.request('settings.update', { thinkDeeper: false });
    const { game } = await c.request('games.importSample', {});
    const gameId = game.id;
    const profile = await c.request('profile.get', {});
    const review = await c.request('review.start', { gameId });
    expect(review.counted).toBe(false);
    const recentMoves = review.moves.slice(0, 20).map((m) => m.san);
    const ask = vi.spyOn(app.coach, 'ask');
    const search = vi.spyOn(app.app.context.desktopEngine, 'analyse');
    const questions = [
      'I thought only the king could take.',
      'I thought the king had no legal choice but to take.',
      'I thought I had forced the king to move.',
      'I thought White could take that rook straight back.',
    ];
    for (const [i, practiceQuestion] of PRACTICE_QUESTIONS.entries()) {
      const req = { ...why, question: questions[i], recentMoves, gameId, opening: game.opening };
      search.mockClear();
      await c.request('coach.ask', { ...req, typedQuestion: undefined });
      const normal = search.mock.calls.slice();
      expect(ask.mock.lastCall?.[0].practice).toBeUndefined();
      search.mockClear();
      app.coach.script({ kind: 'reply', reply: { text: 'The rook can take.', practiceQuestion, note: 'Save it.' } });
      const deltas: string[] = [];
      const reply = await c.request('coach.ask', req, (text) => deltas.push(text));
      expect(search.mock.calls).toEqual(normal);
      expect(reply).toMatchObject({ text: 'The rook can take.', practiceQuestion, engineQuestions: 0, note: null });
      if (practiceQuestion === 'take') expect(reply.practiceReplyUci).toBe('f8f7');
      else expect(reply).not.toHaveProperty('practiceReplyUci');
      expect(deltas.join('')).toBe(reply.text);
      expect(app.coach.lastBrief).toMatchObject({ ownGame: false, move: { san: 'Bxf7+' }, allowNote: false });
      expect(app.coach.lastBrief?.replies?.[0]?.san).toBe('Rxf7');
      expect(ask.mock.lastCall?.[0].practice).toEqual([
        { question: 'other', count: 1 }, { question: 'exceptKing', count: 2 },
        { question: 'stay', count: 1 }, { question: 'take', count: 0 },
      ]);
    }
    expect(ask).toHaveBeenCalledTimes(8);
    // A fabricated history can have the right length and lead to a genuine board.
    app.coach.script({ kind: 'reply', reply: { practiceQuestion: 'other' } });
    const forged = { ...why, gameId, recentMoves: ['a4', ...recentMoves.slice(1)] };
    expect(await c.request('coach.ask', forged)).not.toHaveProperty('practiceQuestion');
    expect(ask.mock.lastCall?.[0].practice).toBeUndefined();
    // 5.d4 exd4 has immediate recaptures, but no check. On 1.e4 there is no test at all.
    for (const ply of [9, 1]) {
      const m = review.moves[ply - 1]!;
      const req = { ...why, gameId, recentMoves: recentMoves.slice(0, ply - 1), fen: m.fenBefore, moveUci: m.uci };
      app.coach.script({ kind: 'reply', reply: { practiceQuestion: 'other' } });
      expect(await c.request('coach.ask', req)).not.toHaveProperty('practiceQuestion');
      expect(ask.mock.lastCall?.[0].practice).toEqual(ply === 9 ? [{ question: 'take', count: 3 }] : undefined);
    }
    expect(await c.request('profile.get', {})).toEqual(profile);
    expect((await c.request('review.get', { gameId })).review).toEqual(review);
    expect(rows(app, 'SELECT counted FROM reviews')).toEqual([{ counted: 0 }]);
    expect(rows(app, 'SELECT * FROM coach_questions')).toEqual([]);
    expect(JSON.stringify(rows(app, 'SELECT * FROM coach_calls'))).not.toMatch(/practiceQuestion|typedQuestion/);
  });

  it('requires a saved, counted, own-side Review and the exact move, position and typed question', async () => {
    const { app, c, link, propose } = await setup();
    propose();
    expect(await c.request('coach.ask', why)).not.toHaveProperty('practiceQuestion');
    const review = await c.request('review.start', { gameId: 1 });
    expect(review.counted).toBe(true);
    const ask = vi.spyOn(app.coach, 'ask');
    const controls = [
      { job: 'hint' }, { job: 'lesson-turn' }, { job: 'live' }, { job: 'review-moment' },
      { hideWinningChances: true }, { lessonFocus: { lesson: 'Check', learningGoal: 'Answer a check', keyIdea: 'Look for a block' } },
      { typedQuestion: undefined }, { typedQuestion: 'true' }, { question: undefined }, { question: '  ' },
      ...REVIEW_REFLECTIONS.map((question) => ({ question })),
      { gameId: undefined }, { gameId: 99 }, { playerSide: 'black' }, { playerSide: undefined },
      { fen: fen.replace('0 11', '0 12') }, { moveUci: 'c4b5' }, { recentMoves: ['e4'] },
      { moveUci: 'f8f7', fen: review.moves[1]!.fenBefore, playerSide: 'black', recentMoves: ['Bxf7+'] },
      { grade: 'Best' }, { practiceQuestion: 'stay' }, { replies: [{ uci: 'g8f7' }] }, { opening: 'Unrelated' },
    ];
    for (const change of controls) {
      propose();
      const response = await c.request('coach.ask', { ...why, ...change } as CoachRequest);
      expect(response, JSON.stringify(change)).not.toHaveProperty('practiceQuestion');
      expect(ask.mock.lastCall?.[0].practice).toBeUndefined();
    }
    for (const username of ['Bob', 'Eve']) {
      link(username);
      expect((await c.request('review.get', { gameId: 1 })).review?.counted).toBe(true);
      propose();
      expect(await c.request('coach.ask', why)).not.toHaveProperty('practiceQuestion');
    }
    link('ALICE');
    propose();
    expect((await c.request('coach.ask', why)).practiceQuestion).toBe('other');
    // A friend's saved Review stays uncounted, even after unlinking.
    link('Eve');
    importSiteGame(app.app.db, app.clock, 'lichess', 'friend', parseSinglePgn(pgn), 'Alice', pgn);
    expect((await c.request('review.start', { gameId: 2 })).counted).toBe(false);
    for (const username of ['Alice', null]) {
      link(username);
      expect((await c.request('review.get', { gameId: 2 })).review?.counted).toBe(false);
      propose();
      expect(await c.request('coach.ask', { ...why, gameId: 2 })).not.toHaveProperty('practiceQuestion');
    }
  });

  it('allows a reviewed check the second time and stops when the same board ends the game', async () => {
    const { c, propose } = await setup(`[White "Alice"]
[Black "Bob"]
[Result "1/2-1/2"]
[SetUp "1"]
[FEN "6k1/8/8/8/8/8/8/4R2K w - - 0 1"]

1. Rg1+ Kh7 2. Rf1 Kg8 3. Rg1+ Kh7 4. Rf1 Kg8 5. Rg1+ 1/2-1/2`);
    const { moves } = await c.request('review.start', { gameId: 1 });
    for (const i of [4, 8]) {
      const m = moves[i]!;
      const req = { ...why, question: 'I thought the king had to move.', recentMoves: moves.slice(0, i).map((x) => x.san), fen: m.fenBefore, moveUci: m.uci };
      propose('stay');
      expect((await c.request('coach.ask', req)).practiceQuestion).toBe(i === 4 ? 'stay' : undefined);
    }
  });

  it('checks the same source again after the call, including a closing device before the abort', async () => {
    const { app, c, link, propose } = await setup();
    const gameId = 1;
    await c.request('review.start', { gameId });
    const controller = new AbortController();
    let connected = true;
    const ask = (onText: () => void, signal = new AbortController().signal) => {
      propose();
      return coachHandlers['coach.ask'](why, {
        app: app.app.context, device: { id: 'paired', name: 'phone' }, signal, connected: () => connected,
        delta: onText, progress: () => {}, setToken: () => {},
      });
    };
    await expect(ask(() => controller.abort(), controller.signal)).rejects.toMatchObject({ code: 'cancelled' });
    expect(await ask(() => { connected = false; })).not.toHaveProperty('practiceQuestion');
    connected = true;
    expect(await ask(() => link('Bob'))).not.toHaveProperty('practiceQuestion');
    link('Alice');
    expect((await ask(() => {})).practiceQuestion).toBe('other');

    // A second device switches sides while the provider is returning a usable answer.
    const normal = app.coach.ask.bind(app.coach);
    vi.spyOn(app.coach, 'ask').mockImplementationOnce(async (call, onText) => {
      const reply = await normal(call, onText);
      expect(call.practice).toBeDefined();
      await c.request('games.setSide', { gameId, playerSide: 'black', dropReview: true });
      return reply;
    });
    expect(await ask(() => {})).not.toHaveProperty('practiceQuestion');
  });

  it('keeps the existing answer, guard, question limit and history separate from the proposed question', async () => {
    const { app, c, propose } = await setup();
    await c.request('review.start', { gameId: 1 });
    await c.request('settings.update', { thinkDeeper: true });
    const req = { ...why, threadId: 'one' };
    const text = 'Black can answer with the rook.';
    const questions = [{ line: ['Bxf7+'] }];
    const reply = { text, practiceQuestion: 'other' as const, moves: ['f8f7'], arrows: [] };
    app.coach.script({ kind: 'reply', reply, questions });
    expect(await c.request('coach.ask', req)).toMatchObject({ text, practiceQuestion: 'other', engineQuestions: 1 });
    expect(rows(app, 'SELECT question FROM coach_questions')).toEqual([{ question: JSON.stringify(questions[0]) }]);
    expect(await c.request('coach.ask', { ...req, question: 'Why?' })).not.toHaveProperty('practiceQuestion');
    expect(app.coach.lastBrief?.summary).toBe(`Player asked: ${why.question}. Coach said: ${text}`);

    app.coach.script({ kind: 'reply', reply, questions: [{ line: ['Ke3'] }] });
    expect(await c.request('coach.ask', req)).not.toHaveProperty('practiceQuestion');
    app.coach.script({ kind: 'reply', questions: [], reply: {
      ...reply, moves: ['f8f7', 'a3a4'], arrows: [{ uci: 'a3a4', brush: 'blue' }],
    } });
    const guarded = await c.request('coach.ask', req);
    expect(guarded).toMatchObject({ moves: ['f8f7'], arrows: [], stripped: 2 });
    expect(guarded).not.toHaveProperty('practiceQuestion');
    propose('unknown' as PracticeQuestion);
    expect(await c.request('coach.ask', req)).not.toHaveProperty('practiceQuestion');
    app.coach.script({ kind: 'reply', reply: { ...reply, text: ' ' } });
    await expect(c.request('coach.ask', req)).rejects.toMatchObject({ code: 'coach-error' });
    app.coach.script({ kind: 'deadline' });
    await expect(c.request('coach.ask', req)).rejects.toMatchObject({ code: 'coach-error' });
    app.coach.script({ kind: 'limit' });
    await expect(c.request('coach.ask', req)).rejects.toMatchObject({ code: 'coach-limit' });
    expect(JSON.stringify(rows(app, 'SELECT * FROM coach_calls'))).not.toMatch(/practiceQuestion|typedQuestion/);
  });
});
